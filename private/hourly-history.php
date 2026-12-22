<?php
declare(strict_types=1);
// Only counter differences from near-boundary observations are returned.
// No interpolation across missing hours or resets.
const HOURLY_RETENTION=34560000; // 400 days
const HOURLY_TOLERANCE=120;
function hourly_counter_series(array $rows,int $lo,int $hi,int $since): array {
    $out=[];$previous=null;
    foreach($rows as $r){
        $h=(int)$r['hour_start'];$t=(int)$r['last_t'];$v=(float)$r['last_kwh'];
        if($h>=$lo&&$h+3600<=$hi&&$h>=$since&&$previous!==null
            &&(int)$previous['hour_start']===$h-3600&&(int)$previous['last_t']>=$since
            &&(int)$previous['last_t']>=$h-HOURLY_TOLERANCE&&$t>=$h+3600-HOURLY_TOLERANCE
            &&(float)$r['min_kwh']>=(float)$previous['last_kwh']-1e-8
            &&(float)$r['max_kwh']<=$v+1e-8&&$v>=(float)$previous['last_kwh']){
            $out[]=['t'=>$h,'kwh'=>round($v-(float)$previous['last_kwh'],6)];
        }
        $previous=$r;
    }
    return $out;
}
function hw_hourly(PDO $d,int $u,array $x): array {
    $pid=int_id($x['property_id']??null);property_owned($d,$u,$pid);
    if(demo_active())return ['state'=>'disconnected','hours'=>[]];
    $tz=new DateTimeZone('Europe/Stockholm');
    $date=function($v)use($tz){
        if(!is_string($v)||!preg_match('/^\d{4}-\d{2}-\d{2}$/D',$v))fail('Invalid date.');
        $dt=DateTimeImmutable::createFromFormat('!Y-m-d',$v,$tz);
        if(!$dt||$dt->format('Y-m-d')!==$v)fail('Invalid date.');
        return $dt;
    };
    $a=$date($x['start']??null);$b=$date($x['end']??null);
    if($b<$a||$a->diff($b)->days>30||$b>(new DateTimeImmutable('today',$tz))->modify('+1 day'))fail('Invalid hourly range.');
    $lo=$a->getTimestamp();$hi=min($b->modify('+1 day')->getTimestamp(),intdiv(time(),3600)*3600);
    if($hi<=$lo)return ['state'=>'ready','hours'=>[]];
    if(!rate_allow($d,'hw-hourly',(string)$u,120,3600))fail('Too many hourly requests; try later.',429);
    $r=hw_connection($d,$pid);
    if(!$r){
        $dev=remote_active($d,$pid);
        if(!$dev)return ['state'=>'disconnected','hours'=>[]];
        $since=max((int)$dev['created_at'],time()-HOURLY_RETENTION);
        $rows=query($d,'SELECT hour_start,last_t,last_kwh,min_kwh,max_kwh FROM remote_hourly WHERE device_id=? AND hour_start>=? AND hour_start<? ORDER BY hour_start',[$dev['id'],max($lo-3600,intdiv($since,3600)*3600),$hi])->fetchAll();
        return ['state'=>'ready','hours'=>hourly_counter_series($rows,$lo,$hi,$since),'source'=>'remote'];
    }
    $since=$r['history_from']===null?strtotime($r['connected_at'].' UTC'):(int)$r['history_from'];
    $request=['scope'=>hash('sha256',json_encode([$u,$pid,$r['meter_id'],$r['connected_at'],$since],JSON_THROW_ON_ERROR)),
        'meter'=>$r['meter_id'],'since'=>$since,'action'=>'hourly','start'=>$a->format('Y-m-d'),'end'=>($b>new DateTimeImmutable('today',$tz)?new DateTimeImmutable('today',$tz):$b)->format('Y-m-d')];
    session_write_close();
    $sock=@stream_socket_client('unix:///var/lib/energy-planner-hw/export.sock',$errno,$error,2);
    if(!$sock)return ['state'=>'unavailable','hours'=>[]];
    try{
        stream_set_timeout($sock,4);fwrite($sock,json_encode($request,JSON_THROW_ON_ERROR)."\n");
        $line=fgets($sock,131072);$result=$line?json_decode($line,true):null;
        if(!is_array($result)||!in_array($result['state']??null,['ready','pending','unavailable'],true))return ['state'=>'unavailable','hours'=>[]];
        return $result+['hours'=>[],'source'=>'local'];
    }finally{fclose($sock);}
}
