<?php
declare(strict_types=1);
// Outbound-only connector. Never accepts a meter address or credential for server-side polling.
const REMOTE_FIELDS=['power_w','power_l1_w','current_l1_a','voltage_l1_v','power_l2_w','current_l2_a','voltage_l2_v','power_l3_w','current_l3_a','voltage_l3_v','energy_import_kwh','energy_export_kwh'];
const REMOTE_RETENTION=2592000; // 30 days of 10-second observations, NOT local logger data.
function remote_active(PDO $d,int $pid): ?array {
    return query($d,'SELECT id,name,created_at,last_seen FROM remote_devices WHERE property_id=? AND revoked_at IS NULL',[$pid])->fetch()?:null;
}
function remote_list(PDO $d,int $pid): array {
    return query($d,'SELECT id,name,created_at,last_seen,revoked_at FROM remote_devices WHERE property_id=? ORDER BY created_at DESC',[$pid])->fetchAll();
}
function remote_dispatch(PDO $d,int $u,array $x,string $action): array {
    $pid=int_id($x['property_id']??null);property_owned($d,$u,$pid);
    if(demo_active())fail('Remote connections are disabled in Demo.',403);
    if($action==='remote_list')return ['devices'=>remote_list($d,$pid)];
    return account_transaction($d,$u,function()use($d,$pid,$x,$action){
        if($action==='remote_create'){
            if(hw_connection($d,$pid)||remote_active($d,$pid))fail('Disconnect the existing meter first.',409);
            if(query($d,'SELECT count(*) FROM remote_devices WHERE property_id=?',[$pid])->fetchColumn()>=20)fail('Connector limit reached. Contact the administrator.',409);
            $name=label_value($x['name']??null);
            $token=bin2hex(random_bytes(32));$id=bin2hex(random_bytes(16));
            query($d,'INSERT INTO remote_devices(id,property_id,name,token_hash,created_at) VALUES(?,?,?,?,?)',[$id,$pid,$name,hash('sha256',$token),time()]);
            return ['token'=>$token,'device_id'=>$id];
        }
        if($action==='remote_revoke'){
            $id=hw_id($x['device_id']??null);
            if(!query($d,'SELECT 1 FROM remote_devices WHERE id=? AND property_id=? AND revoked_at IS NULL',[$id,$pid])->fetchColumn())fail('Connector not found.',404);
            query($d,'UPDATE remote_devices SET revoked_at=? WHERE id=? AND property_id=?',[time(),$id,$pid]);
            return ['devices'=>remote_list($d,$pid)];
        }
        fail('Unknown remote connector action.');
    });
}
function remote_ingest(PDO $d,string $token,array $x,?int $now=null): array {
    $now??=time();
    if(!preg_match('/^[a-f0-9]{64}$/D',$token))fail('Invalid connector token.',401);
    $hash=hash('sha256',$token);
    // Reject unauthenticated callers before taking a write lock.
    if(!query($d,'SELECT 1 FROM remote_devices WHERE token_hash=? AND revoked_at IS NULL',[$hash])->fetchColumn())fail('Invalid connector token.',401);
    $samples=$x['samples']??null;
    if(!is_array($samples)||!array_is_list($samples)||count($samples)<1||count($samples)>120)fail('Expected 1–120 samples.');
    $rows=[];
    foreach($samples as $s){
        $t=$s['t']??null;
        if(!obj($s)||!is_int($t)||$t>$now+30||$t<$now-REMOTE_RETENTION)fail('Sample timestamp out of range.');
        $row=[intdiv($t,10),$t];$present=false;
        foreach(REMOTE_FIELDS as $k){
            $v=$s[$k]??null;
            if($v!==null&&!between($v,str_starts_with($k,'energy_')||str_starts_with($k,'voltage_')?0:-1000000000,1000000000))fail('Invalid sample field.');
            $row[]=$v;if($v!==null)$present=true;
        }
        if(!$present)fail('Empty sample.');
        $rows[]=$row;
    }
    return transaction($d,function()use($d,$hash,$rows,$now){
        $dev=query($d,'SELECT id,last_seen,created_at FROM remote_devices WHERE token_hash=? AND revoked_at IS NULL',[$hash])->fetch();
        if(!$dev)fail('Invalid connector token.',401);
        if($dev['last_seen']!==null&&$now-(int)$dev['last_seen']<2)fail('Wait before sending another batch.',429);
        foreach($rows as $r)if($r[1]<(int)$dev['created_at']-30)fail('Sample predates connector pairing.');
        $stmt=$d->prepare('INSERT OR IGNORE INTO remote_samples(device_id,slot,t,'.implode(',',REMOTE_FIELDS).') VALUES('.implode(',',array_fill(0,3+count(REMOTE_FIELDS),'?')).')');
        $hourly=$d->prepare('INSERT INTO remote_hourly(device_id,hour_start,last_t,last_kwh,min_kwh,max_kwh) VALUES(?,?,?,?,?,?)
            ON CONFLICT(device_id,hour_start) DO UPDATE SET
            last_kwh=CASE WHEN excluded.last_t>last_t THEN excluded.last_kwh ELSE last_kwh END,
            last_t=MAX(last_t,excluded.last_t),min_kwh=MIN(min_kwh,excluded.min_kwh),max_kwh=MAX(max_kwh,excluded.max_kwh)');
        foreach($rows as $r){
            $stmt->execute([$dev['id'],...$r]);
            $v=$r[2+array_search('energy_import_kwh',REMOTE_FIELDS,true)];
            if($stmt->rowCount()&&$v!==null)$hourly->execute([$dev['id'],intdiv($r[1],3600)*3600,$r[1],$v,$v,$v]);
        }
        query($d,'UPDATE remote_devices SET last_seen=? WHERE id=?',[$now,$dev['id']]);
        // Global bounded cleanup at most hourly. Every read also enforces retention.
        $last=(int)query($d,'SELECT last_run FROM remote_maintenance WHERE id=1')->fetchColumn();
        if($now-$last>=3600){
            query($d,'DELETE FROM remote_samples WHERE (device_id,slot) IN (SELECT device_id,slot FROM remote_samples WHERE slot<? ORDER BY slot LIMIT 50000)',[intdiv($now-REMOTE_RETENTION,10)]);
            query($d,'DELETE FROM remote_hourly WHERE hour_start<?',[$now-HOURLY_RETENTION]);
            query($d,'INSERT INTO remote_maintenance(id,last_run) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET last_run=excluded.last_run',[$now]);
        }
        return ['accepted'=>count($rows)];
    });
}
function remote_live(PDO $d,array $device): array {
    $now=time();$history=query($d,'SELECT t,'.implode(',',REMOTE_FIELDS).' FROM remote_samples WHERE device_id=? AND slot>=? ORDER BY slot',[$device['id'],intdiv($now-900,10)])->fetchAll();
    foreach($history as &$r){$r['t']=(int)$r['t'];foreach(REMOTE_FIELDS as $k)if($r[$k]!==null)$r[$k]=(float)$r[$k];}unset($r);
    $latest=$history?end($history):null;
    return ['history'=>$history,'latest'=>$latest,'status'=>!$latest?'no_data':($now-$latest['t']>35?'stale':'live'),'server_now'=>$now,'last_poll'=>$device['last_seen'],'window_seconds'=>900];
}
function remote_export(PDO $d,int $u,array $x): never {
    if(demo_active())fail('Remote exports are disabled in Demo.',403);
    $pid=int_id($x['property_id']??null);property_owned($d,$u,$pid);
    $id=hw_id($x['device_id']??null);
    if(!query($d,'SELECT 1 FROM remote_devices WHERE property_id=? AND id=?',[$pid,$id])->fetchColumn())fail('Connector not found.',404);
    $tz=new DateTimeZone('Europe/Stockholm');
    $date=function($v)use($tz){if(!is_string($v)||!preg_match('/^\d{4}-\d{2}-\d{2}$/D',$v))fail('Invalid date.');$dt=DateTimeImmutable::createFromFormat('!Y-m-d',$v,$tz);if(!$dt||$dt->format('Y-m-d')!==$v)fail('Invalid date.');return $dt;};
    $start=$date($x['start']??null);$end=$date($x['end']??null)->modify('+1 day');
    $sec=$x['seconds']??null;if(!in_array($sec,[10,30,60,300,900,3600,86400],true)||$end<=$start||$start->diff($end)->days>31||$end>(new DateTimeImmutable('today',$tz))->modify('+1 day'))fail('Invalid export range or resolution.');
    $lo=max($start->getTimestamp(),time()-REMOTE_RETENTION);$hi=$end->getTimestamp();
    $q=query($d,'SELECT t,'.implode(',',REMOTE_FIELDS).' FROM remote_samples WHERE device_id=? AND slot>=? AND slot<=? AND t>=? AND t<? ORDER BY slot',[$id,intdiv($lo,10),intdiv($hi,10),$lo,$hi]);
    session_write_close();
    header('Content-Type: text/csv; charset=utf-8');header('Content-Disposition: attachment; filename="homewizard-remote.csv"');header('Cache-Control: no-store');
    $out=fopen('php://output','wb');$fields=array_slice(REMOTE_FIELDS,0,-2);$header=['timestamp_utc','samples'];
    foreach($fields as $k){$header[]=$k.'_mean';$header[]=$k.'_max';}
    $header[]='energy_import_kwh_last';$header[]='energy_export_kwh_last';fputcsv($out,$header,',','"','');
    $bucket=null;$count=0;$sums=[];$counts=[];$max=[];$last=[];
    $flush=function()use($out,$fields,&$bucket,&$count,&$sums,&$counts,&$max,&$last){if(!$count)return;$row=[gmdate('c',$bucket),$count];foreach($fields as $k){$row[]=isset($counts[$k])?$sums[$k]/$counts[$k]:null;$row[]=$max[$k]??null;}$row[]=$last['energy_import_kwh']??null;$row[]=$last['energy_export_kwh']??null;fputcsv($out,$row,',','"','');};
    while($r=$q->fetch()){
        $t=(int)$r['t'];$b=$sec===86400?(new DateTimeImmutable('@'.$t))->setTimezone($tz)->setTime(0,0)->getTimestamp():intdiv($t,$sec)*$sec;
        if($bucket!==$b){$flush();$bucket=$b;$count=0;$sums=[];$counts=[];$max=[];$last=[];}
        $count++;
        foreach($fields as $k){if($r[$k]===null)continue;$v=(float)$r[$k];$sums[$k]=($sums[$k]??0)+$v;$counts[$k]=($counts[$k]??0)+1;$max[$k]=max($max[$k]??$v,$v);}
        foreach(['energy_import_kwh','energy_export_kwh'] as $k)if($r[$k]!==null)$last[$k]=$r[$k];
    }
    $flush();fclose($out);exit;
}
