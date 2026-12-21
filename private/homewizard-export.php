<?php
declare(strict_types=1);
// Only the authenticated same-origin API can request an export.
// No browser-supplied path, IP, shell command, or meter identity is used.
function hw_export_dispatch(PDO $d,int $u,array $x,string $action): array {
    $pid=int_id($x['property_id']??null);property_owned($d,$u,$pid);
    $r=hw_connection($d,$pid);if(!$r)fail('Connect HomeWizard first.',409);
    $since=$r['history_from']===null?strtotime($r['connected_at'].' UTC'):(int)$r['history_from'];
    $request=['scope'=>hash('sha256',json_encode([$u,$pid,$r['meter_id'],$r['connected_at'],$since],JSON_THROW_ON_ERROR)),'meter'=>$r['meter_id']];
    if($action==='hw_export_start'){
        $seconds=$x['seconds']??null;$start=$x['start']??null;$end=$x['end']??null;
        if(!is_int($seconds)||!in_array($seconds,[1,10,30,60,300,900,3600,86400],true))fail('Invalid export resolution.');
        foreach([$start,$end] as $v)if(!is_string($v)||!preg_match('/^\d{4}-\d{2}-\d{2}$/D',$v))fail('Invalid export date.');
        $tz=new DateTimeZone('Europe/Stockholm');
        $a=DateTimeImmutable::createFromFormat('!Y-m-d',$start,$tz);$b=DateTimeImmutable::createFromFormat('!Y-m-d',$end,$tz);
        if(!$a||!$b||$a->format('Y-m-d')!==$start||$b->format('Y-m-d')!==$end||$b<$a||$a->diff($b)->days+1>($seconds===1?7:31))fail('Choose up to 7 days at 1s or 31 days at other resolutions.');
        if($b>new DateTimeImmutable('today',$tz))fail('Export end date cannot be in the future.');
        if(!rate_allow($d,'hw-export',(string)$u,20,3600))fail('Too many export requests; try later.',429);
        $request+=['action'=>'start','start'=>$start,'end'=>$end,'seconds'=>$seconds,'since'=>$since];
    }elseif(in_array($action,['hw_export_status','hw_export_download'],true)){
        $job=$x['job']??null;if(!is_string($job)||!preg_match('/^[a-f0-9]{32}$/D',$job))fail('Invalid export job.');
        $request+=['action'=>$action==='hw_export_status'?'status':'download','job'=>$job];
    }else fail('Unknown export action.');
    // Release the user's session lock so normal live updates can continue.
    session_write_close();
    $sock=@stream_socket_client('unix:///var/lib/energy-planner-hw/export.sock',$errno,$error,3);
    if(!$sock)fail('Historical export service unavailable. Check the HomeWizard bridge.',503);
    try {
        stream_set_timeout($sock,30);
        $raw=json_encode($request,JSON_THROW_ON_ERROR)."\n";
        if(fwrite($sock,$raw)!==strlen($raw))fail('Export request failed.',503);
        $line=fgets($sock,8192);
        if(!$line)fail('Historical export service unavailable.',503);
        $result=json_decode($line,true,32,JSON_THROW_ON_ERROR);
        if(!is_array($result))fail('Historical export service unavailable.',503);
        if(isset($result['error']))fail((string)$result['error'],409);
        if($action!=='hw_export_download')return $result;
        $size=$result['size']??null;
        if(($result['state']??null)!=='ready'||!is_int($size)||$size<=0||$size>536870912)fail('Invalid or oversized export.',409);
        header('Content-Type: application/zip');header('Content-Disposition: attachment; filename="homewizard-export.zip"');
        header('Content-Length: '.$size);
        while(ob_get_level()>0){if(!@ob_end_clean())break;}
        @set_time_limit(120);
        $remaining=$size;
        while($remaining>0 && !connection_aborted()){
            $data=fread($sock,min(1048576,$remaining));
            if($data===false||$data==='')break;
            echo $data;$remaining-=strlen($data);flush();
        }
        // A truncated response cannot pass Content-Length/download/ZIP verification.
        exit;
    }finally{fclose($sock);}
}
