<?php
declare(strict_types=1);
// Physical appliance inventory/model is property-owned. Operating schedules and status belong to scenarios.
const APPLIANCE_SCHEDULE_KEYS = ['status','months','fixedSchedule','cycleSchedule','scheduleBackground','periodsEnabled','periods','schedule','target','hours','days','begin','begin2','hours2','boost','t1','b1','h1','t2','b2','h2'];
function appliance_shared(array $rows): array {
    $out=[];foreach($rows as $a){foreach(APPLIANCE_SCHEDULE_KEYS as $k)unset($a[$k]);unset($a['categoryDraft']);$out[]=$a;}
    return $out;
}
function appliance_normalize(mixed $v): mixed {
    if(!is_array($v))return $v;
    if(!array_is_list($v))ksort($v);
    foreach($v as &$x)$x=appliance_normalize($x);unset($x);return $v;
}
function appliance_equal(array $a,array $b): bool {
    return json_encode(appliance_normalize($a),JSON_THROW_ON_ERROR)===json_encode(appliance_normalize($b),JSON_THROW_ON_ERROR);
}
function appliance_clean_rows(PDO $d,int $pid,array $rows): array {
    $keys=array_fill_keys(array_column(rooms_for($d,$pid),'id'),true);
    foreach($rows as &$a){unset($a['categoryDraft']);if(!empty($a['roomId'])&&!isset($keys[$a['roomId']]))$a['roomId']='';}unset($a);
    return $rows;
}
function appliance_state(PDO $d,int $pid): array {
    $r=query($d,'SELECT revision,items FROM property_appliances WHERE property_id=?',[$pid])->fetch();
    if($r)return ['status'=>'saved','revision'=>(int)$r['revision'],'items'=>appliance_clean_rows($d,$pid,json_decode($r['items'],true,64,JSON_THROW_ON_ERROR))];
    $first=null;$different=false;$candidates=[];
    foreach(query($d,'SELECT id,name,snapshot FROM configurations WHERE property_id=? ORDER BY id',[$pid])->fetchAll() as $c){
        $rows=appliance_clean_rows($d,$pid,json_decode($c['snapshot'],true,64,JSON_THROW_ON_ERROR)['data']);
        $candidates[]=['id'=>(int)$c['id'],'name'=>$c['name']];
        if($first===null)$first=$rows;elseif(!appliance_equal(appliance_shared($first),appliance_shared($rows)))$different=true;
    }
    if($different)return ['status'=>'conflict','revision'=>0,'candidates'=>$candidates,'items'=>[]];
    return ['status'=>$first===null?'empty':'uniform','revision'=>0,'items'=>$first??[]];
}
function appliance_no_schedule(array $a): array {
    // A newly added appliance is inactive, with no operating schedule in existing scenarios.
    $a['status']='inactive';
    $a['scheduleBackground']['enabled']=false;$a['periodsEnabled']=false;$a['periods']=[];$a['months']=array_fill(0,12,false);
    unset($a['fixedSchedule'],$a['cycleSchedule']);$a['schedule']='';$a['boost']='off';return $a;
}
function appliance_merge(array $templates,array $scenario): array {
    $old=array_column($scenario,null,'monitorId');$out=[];
    foreach($templates as $a){
        $id=hw_id($a['monitorId']??null);unset($a['categoryDraft']);
        if(isset($old[$id]))foreach(APPLIANCE_SCHEDULE_KEYS as $k){if(array_key_exists($k,$old[$id]))$a[$k]=$old[$id][$k];else unset($a[$k]);}
        else $a=appliance_no_schedule($a);
        $out[]=$a;
    }
    return $out;
}
function appliance_hydrate(PDO $d,int $pid,array $snap): array {
    $state=appliance_state($d,$pid);
    if($state['status']!=='conflict'&&$state['status']!=='empty')$snap['data']=appliance_merge($state['items'],$snap['data']);
    return $snap;
}
function appliance_encode(mixed $v): string {
    $raw=json_encode($v,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE);
    if(strlen($raw)>CONFIG_LIMIT)fail('Configuration exceeds 2 MB.',413);return $raw;
}
// Called within the same transaction as configuration save/create. Revisions on affected
// sibling configurations protect stale saves, analysis and calibration from overwriting edits.
function appliance_write(PDO $d,int $u,int $pid,array $rows,int $revision,int $skip=0,bool $resolve=false): array {
    $state=appliance_state($d,$pid);
    if($state['status']==='conflict'&&!$resolve)fail('Conflicting appliance lists. Select the authoritative configuration before saving.',409);
    if($state['revision']!==$revision)fail('Property appliances changed in another session. Reload before saving.',409);
    $rows=appliance_clean_rows($d,$pid,$rows);
    if($state['status']==='saved'&&appliance_equal(appliance_shared($rows),appliance_shared($state['items'])))return $state;
    $raw=appliance_encode($rows);$next=$revision+1;
    query($d,'INSERT INTO property_appliances(property_id,revision,items) VALUES(?,?,?) ON CONFLICT(property_id) DO UPDATE SET revision=excluded.revision,items=excluded.items',[$pid,$next,$raw]);
    foreach(query($d,'SELECT * FROM configurations WHERE property_id=? ORDER BY id',[$pid])->fetchAll() as $c){
        if((int)$c['id']===$skip)continue;
        $old=json_decode($c['snapshot'],true,64,JSON_THROW_ON_ERROR);$s=$old;
        $s['data']=appliance_merge($rows,$old['data']);
        if(appliance_equal($s['data'],$old['data']))continue;
        // Room catalogue is authoritative; never write a stale room assignment.
        $checked=validate_snapshot(hydrate_rooms($d,$pid,$s));$s['data']=$checked['data'];$s['rooms']=$checked['rooms'];
        backup_config($d,$u,$c,'shared_appliances');
        query($d,'UPDATE configurations SET snapshot=?,revision=revision+1,modified_at=CURRENT_TIMESTAMP WHERE id=?',[appliance_encode($s),$c['id']]);
    }
    return ['status'=>'saved','revision'=>$next,'items'=>$rows];
}
function appliance_save(PDO $d,int $u,int $pid,array $snap,mixed $revision,int $skip=0): array {
    if(!is_int($revision)||$revision<0)fail('Appliance revision required. Reload the dashboard.',409);
    return appliance_write($d,$u,$pid,$snap['data'],$revision,$skip);
}
function appliance_restore(PDO $d,int $u,int $pid,array $snap): array {
    $state=appliance_state($d,$pid);
    if($state['status']==='conflict')fail('Conflicting appliance lists. Select the authoritative configuration before saving.',409);
    if($state['status']==='empty')appliance_write($d,$u,$pid,$snap['data'],0);
    return validate_snapshot(hydrate_rooms($d,$pid,appliance_hydrate($d,$pid,$snap)));
}
