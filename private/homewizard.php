<?php
declare(strict_types=1);
// No user-provided network address, shell invocation or direct meter credential in PHP.
function hw_id(mixed $v): string {
    if(!is_string($v)||!preg_match('/^[a-f0-9]{32}$/D',$v))fail('Invalid appliance ID.');
    return $v;
}
function hw_snapshot_ids(array $s): array {
    $seen=[];
    foreach($s['data'] as &$r){
        $id=$r['monitorId']??bin2hex(random_bytes(16));
        hw_id($id);
        if(isset($seen[$id]))fail('Duplicate appliance ID.');
        $seen[$id]=true;$r['monitorId']=$id;
    }unset($r);
    return $s;
}
function hw_phase(mixed $v): string {
    if(!in_array($v,['Unknown','None','L1','L2','L3','L1 + L2','L1 + L3','L2 + L3','3 phases'],true))fail('Invalid phase.');
    return $v;
}
function hw_state(PDO $d,int $pid): array {
    $r=query($d,'SELECT revision,items FROM hw_register WHERE property_id=?',[$pid])->fetch();
    return $r?['revision'=>(int)$r['revision'],'items'=>json_decode($r['items'],true,64,JSON_THROW_ON_ERROR)]:['revision'=>0,'items'=>[]];
}
function hw_store(PDO $d,int $pid,array $items,int $rev): int {
    if(count($items)>1000)fail('Register limit reached.');
    $json=json_encode(array_values($items),JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE);
    if(strlen($json)>CONFIG_LIMIT)fail('Register too large.');
    query($d,'INSERT INTO hw_register(property_id,revision,items) VALUES(?,?,?) ON CONFLICT(property_id) DO UPDATE SET revision=excluded.revision,items=excluded.items',[$pid,$rev+1,$json]);
    return $rev+1;
}
function hw_planner(PDO $d,int $u,int $pid,int $cid): array {
    if($cid){$r=config_owned($d,$u,$cid);if((int)$r['property_id']!==$pid)fail('Configuration not found.',404);}
    $state=appliance_state($d,$pid);
    if($state['status']==='conflict')fail('Conflicting appliance lists. Select the authoritative configuration before saving.',409);
    $rows=$cid?appliance_merge($state['items'],json_decode($r['snapshot'],true,64,JSON_THROW_ON_ERROR)['data']):$state['items'];
    $out=[];foreach($rows as $a){
        if(!isset($a['monitorId']))fail('Save this configuration before assigning phases.',409);
        $id=hw_id($a['monitorId']);
        $out[$id]=['id'=>$id,'name'=>$a['name'],'roomId'=>$a['roomId']??'','status'=>$cid?$a['status']:'unknown','source'=>'planner','rated_w'=>isset($a['power'])&&is_numeric($a['power'])&&is_finite((float)$a['power'])&&(float)$a['power']>=0?(float)$a['power']:null];
    }
    return $out;
}
function hw_register_view(PDO $d,int $u,int $pid,int $cid): array {
    $p=hw_planner($d,$u,$pid,$cid);$s=hw_state($d,$pid);$items=array_column($s['items'],null,'id');
    $rooms=rooms_for($d,$pid);$roomMap=array_column($rooms,'name','id');
    $rows=[];$categories=category_state($d,$pid);$labels=array_column($categories['categories'],null,'id');
    foreach($p as $id=>$a){
        $m=$items[$id]??[];$category=$categories['assignments'][$id]??'';$rows[]=$a+['phase'=>$m['phase']??'Unknown','group_number'=>$m['group_number']??'','verification'=>$m['verification']??null,'category_id'=>$category,'category'=>$labels[$category]??null,'room'=>$roomMap[$a['roomId']]??''];
    }
    return ['rows'=>$rows,'rooms'=>array_map(fn($r)=>['id'=>$r['id'],'name'=>$r['name']],$rooms),'revision'=>$s['revision']];
}
function hw_connection(PDO $d,int $pid): ?array {
    $r=query($d,'SELECT meter_id,api_version,connected_at,history_from FROM hw_connections WHERE property_id=?',[$pid])->fetch();return $r?:null;
}
function hw_cache(): ?array {
    // Produced by a non-PHP local reader, inaccessible in the document root.
    $path='/var/lib/energy-planner-hw/live.json';
    if(!is_file($path)||filesize($path)>2000000)return null;
    $raw=@file_get_contents($path);if($raw===false)return null;
    try{$x=json_decode($raw,true,64,JSON_THROW_ON_ERROR);}catch(Throwable){return null;}
    return is_array($x)?$x:null;
}
function hw_dispatch(PDO $d,int $u,array $x,string $action): array {
    $pid=int_id($x['property_id']??null);property_owned($d,$u,$pid);
    $cid=$x['configuration_id']??0;if(!is_int($cid)||$cid<0)fail('Invalid configuration.');
    switch($action){
    case 'hw_status':
        $r=hw_connection($d,$pid);if(!$r&&($remote=remote_active($d,$pid)))return ['connected'=>true,'source'=>'remote','device_id'=>$remote['id'],'name'=>$remote['name'],'history_from'=>max((int)$remote['created_at'],time()-REMOTE_RETENTION),'last_seen'=>$remote['last_seen']];return ['connected'=>(bool)$r,'source'=>$r?'local':null,'api_version'=>$r['api_version']??null,'connected_at'=>$r['connected_at']??null,'history_from'=>$r['history_from']??null];
    case 'hw_connect':
        $code=$x['code']??null;if(!is_string($code)||!preg_match('/^[A-Fa-f0-9]{32}$/D',$code))fail('Enter a valid pairing code.');
        if(!rate_allow($d,'hw-connect',(string)$u,10,600))fail('Try again later.',429);
        return account_transaction($d,$u,function()use($d,$pid,$code){
            if(hw_connection($d,$pid)||remote_active($d,$pid))fail('Disconnect the existing meter first.',409);
            $hash=hash('sha256',strtolower($code));$r=query($d,'SELECT * FROM hw_pairing WHERE code_hash=? AND expires>?',[$hash,time()])->fetch();
            if(!$r)fail('Invalid or expired pairing code.',404);
            if(query($d,'SELECT 1 FROM hw_connections WHERE meter_id=?',[$r['meter_id']])->fetchColumn())fail('Meter is already assigned. Contact the administrator.',409);
            query($d,'INSERT INTO hw_connections(property_id,meter_id,api_version,history_from) VALUES(?,?,?,?)',[$pid,$r['meter_id'],$r['api_version'],$r['history_from']]);
            query($d,'DELETE FROM hw_pairing WHERE meter_id=?',[$r['meter_id']]);return ['connected'=>true];
        });
    case 'hw_disconnect':
        query($d,'DELETE FROM hw_connections WHERE property_id=?',[$pid]);return ['connected'=>false];
    case 'hw_live':
        $r=hw_connection($d,$pid);if(!$r&&($remote=remote_active($d,$pid)))return remote_live($d,$remote);if(!$r)return ['status'=>'disconnected','latest'=>null,'history'=>[]];
        $val=hw_cache();
        if(!$val||($val['meter_id']??null)!==$r['meter_id'])return ['status'=>'no_data','latest'=>null,'history'=>[]];
        $payload=$val['data']??[];
        // Do not disclose samples from before this property's authorization.
        // UTC timestamps are generated by SQLite. A newly connected property fills
        // its own 15-minute window rather than seeing a prior owner's history.
        $since=$r['history_from']===null?strtotime($r['connected_at'].' UTC'):(int)$r['history_from'];
        $payload['history']=array_values(array_filter($payload['history']??[],fn($p)=>($p['t']??0)>=$since));
        if(($payload['latest']['t']??0)<$since){$payload['latest']=null;$payload['status']='no_data';}
        if(($payload['last_poll']??0)<$since)$payload['last_poll']=null;
        if(time()-(int)($val['generated']??0)>20)$payload['status']='stale';
        return $payload;
    case 'hw_register':return hw_register_view($d,$u,$pid,$cid);
    case 'hw_phase_summary':
        if(demo_active())return ['state'=>'disconnected'];
        $now=time();$r=hw_connection($d,$pid);
        $live=hw_dispatch($d,$u,$x,'hw_live');
        $current=($live['status']??'')==='live'?$live['latest']:null;
        if(!$r){
            $remote=remote_active($d,$pid);
            if(!$remote)return ['state'=>'disconnected'];
            $lo=max($now-604800,(int)$remote['created_at']);$parts=[];
            foreach([1,2,3] as $i){$f="current_l".$i."_a";$parts[]="COUNT($f) AS n$i, AVG($f) AS avg$i, MAX($f) AS max$i";}
            $q=query($d,'SELECT MIN(CASE WHEN current_l1_a IS NOT NULL OR current_l2_a IS NOT NULL OR current_l3_a IS NOT NULL THEN t END) AS first, MAX(CASE WHEN current_l1_a IS NOT NULL OR current_l2_a IS NOT NULL OR current_l3_a IS NOT NULL THEN t END) AS last,'.implode(',',$parts).' FROM remote_samples WHERE device_id=? AND slot>=? AND t>=? AND t<=?',[$remote['id'],intdiv($lo,10),$lo,$now])->fetch();
            $stats=[];foreach([1,2,3] as $i)$stats[]=['count'=>(int)$q["n$i"],'avg'=>$q["avg$i"]===null?null:(float)$q["avg$i"],'max'=>$q["max$i"]===null?null:(float)$q["max$i"]];
            return ['state'=>'ready','stats'=>$stats,'from'=>$lo,'to'=>$now,'first'=>$q['first'],'last'=>$q['last'],'current'=>$current,'source'=>'remote'];
        }
        $since=$r['history_from']===null?strtotime($r['connected_at'].' UTC'):(int)$r['history_from'];
        $request=['scope'=>hash('sha256',json_encode([$u,$pid,$r['meter_id'],$r['connected_at'],$since],JSON_THROW_ON_ERROR)),'meter'=>$r['meter_id'],'since'=>$since,'action'=>'summary'];
        session_write_close();
        $sock=@stream_socket_client('unix:///var/lib/energy-planner-hw/export.sock',$errno,$error,2);
        if(!$sock)return ['state'=>'unavailable','current'=>$current];
        try{
            stream_set_timeout($sock,4);fwrite($sock,json_encode($request,JSON_THROW_ON_ERROR)."\n");
            $line=fgets($sock,8192);$result=$line?json_decode($line,true):null;
            return (is_array($result)&&isset($result['state'])?$result:['state'=>'unavailable'])+['current'=>$current,'source'=>'local'];
        }finally{fclose($sock);}
    case 'hw_set_group':
        return account_transaction($d,$u,function()use($d,$u,$pid,$cid,$x){
            $p=hw_planner($d,$u,$pid,$cid);$s=hw_state($d,$pid);$items=array_column($s['items'],null,'id');
            $id=hw_id($x['id']??null);$group=$x['group_number']??null;$expected=$x['expected_group_number']??null;
            if(!is_string($group)||strlen($group)>120||preg_match('/[\x00-\x1f\x7f]/',$group)||!is_string($expected))fail('Invalid group number.');
            $group=trim($group);if(!isset($p[$id]))fail('Appliance not found.',409);
            $m=$items[$id]??['id'=>$id,'source'=>'planner','phase'=>'Unknown'];$old=$m['group_number']??'';
            if($old!==$expected&&$old!==$group)fail('Group number changed in another session. Reload and retry.',409);
            if($old!==$group){$m['group_number']=$group;$items[$id]=$m;hw_store($d,$pid,$items,$s['revision']);}
            return ['id'=>$id,'group_number'=>$group];
        });
    case 'hw_verify_phase':
        if(demo_active())fail('Phase verification requires real meter readings.',409);
        $before=$x['before']??null;$after=$x['after']??null;
        if(!is_numeric($before)||!is_numeric($after)||$before>=$after||$before<time()-900||$after>time()+10)fail('Capture two recent readings in order.',409);
        $live=hw_dispatch($d,$u,$x,'hw_live');$samples=[];
        if(($live['status']??'')!=='live')fail('Fresh meter data required.',409);
        foreach($live['history']??[] as $q){
            if((float)$q['t']===(float)$before)$samples['before']=$q;
            if((float)$q['t']===(float)$after)$samples['after']=$q;
        }
        if(!isset($samples['before'],$samples['after']))fail('Readings expired or unavailable. Capture again.',409);
        $deltas=[];foreach([1,2,3] as $i){$delta=[];foreach(['power_l'.$i.'_w','current_l'.$i.'_a'] as $f){$a=$samples['before'][$f]??null;$b=$samples['after'][$f]??null;$delta[]=is_numeric($a)&&is_numeric($b)?(float)$b-(float)$a:null;}$deltas[]=['w'=>$delta[0],'a'=>$delta[1]];}
        if(!array_filter($deltas,fn($v)=>$v['w']!==null||$v['a']!==null))fail('No comparable phase measurements.',409);
        return account_transaction($d,$u,function()use($d,$u,$pid,$cid,$x,$before,$after,$deltas){
            $p=hw_planner($d,$u,$pid,$cid);$s=hw_state($d,$pid);$items=array_column($s['items'],null,'id');
            $id=hw_id($x['id']??null);$phase=hw_phase($x['phase']??null);$expected=hw_phase($x['expected_phase']??null);
            if(in_array($phase,['Unknown','None'],true)||!isset($p[$id]))fail('Select an appliance and phase.',409);
            $m=$items[$id]??['id'=>$id,'source'=>'planner','phase'=>'Unknown'];
            if($m['phase']!==$expected)fail('Phase changed in another session. Reload and retry.',409);
            $m['phase']=$phase;$m['verification']=['phase'=>$phase,'before'=>(float)$before,'after'=>(float)$after,'deltas'=>$deltas,'confirmed_at'=>time()];
            $items[$id]=$m;hw_store($d,$pid,$items,$s['revision']);
            return ['id'=>$id,'phase'=>$phase,'verification'=>$m['verification']];
        });
    case 'hw_set_phase':
        return account_transaction($d,$u,function()use($d,$u,$pid,$cid,$x){
            $p=hw_planner($d,$u,$pid,$cid);$s=hw_state($d,$pid);$items=array_column($s['items'],null,'id');
            $id=hw_id($x['id']??null);$phase=hw_phase($x['phase']??null);$expected=hw_phase($x['expected_phase']??null);
            if(!isset($p[$id]))fail('Add the appliance in Appliances and save the configuration first.',409);
            $current=$items[$id]['phase']??'Unknown';
            if($current!==$expected&&$current!==$phase)fail('Phase changed in another session. Reload and retry.',409);
            $revision=$s['revision'];if($current!==$phase){$m=$items[$id]??['id'=>$id,'source'=>'planner'];$m['phase']=$phase;unset($m['verification']);$items[$id]=$m;$revision=hw_store($d,$pid,$items,$revision);}
            return ['id'=>$id,'phase'=>$phase,'revision'=>$revision];
        });
    default:fail('Unknown HomeWizard action.');
    }
}
