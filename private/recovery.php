<?php
declare(strict_types=1);
// Recovery journal is independent of the database and full backup archive.
// Numeric account identifiers are scoped to one random installation lineage;
// restore preserves the deleted-ID high-water mark to prevent reuse.
function recovery_file(): string {
    // CLI regression fixtures may supply an isolated journal; the deployed web
    // application and administrative tooling always use the same fixed path.
    return (PHP_SAPI==='cli'?getenv('ENERGY_RECOVERY_FILE'):false)?:'/var/lib/energy-planner-recovery/deletions.jsonl';
}
function recovery_open() {
    $path=recovery_file();
    if(is_link($path)||!is_file($path))throw new RuntimeException('Recovery journal missing. Contact the administrator.');
    $f=fopen($path,'r+b');
    if(!$f||!flock($f,LOCK_EX)){if($f)fclose($f);throw new RuntimeException('Recovery journal unavailable.');}
    try {
        $header=json_decode(fgets($f)?:'',true,8,JSON_THROW_ON_ERROR);
        if(($header['format']??null)!==1||!is_string($header['lineage']??null)||!preg_match('/^[a-f0-9]{32}$/D',$header['lineage']))throw new RuntimeException('Recovery journal invalid.');
        $pending=[];
        while(($line=fgets($f))!==false){
            if(!str_ends_with($line,"\n"))throw new RuntimeException('Incomplete recovery journal.');
            $row=json_decode($line,true,8,JSON_THROW_ON_ERROR);
            $event=$row['event']??null;$id=$row['id']??null;$op=$row['operation']??null;
            if(!is_int($id)||$id<1||!is_string($op)||!preg_match('/^[a-f0-9]{32}$/D',$op))throw new RuntimeException('Invalid recovery journal record.');
            if($event==='pending'&&!isset($pending[$op]))$pending[$op]=$id;
            elseif(in_array($event,['committed','cancelled'],true)&&($pending[$op]??null)===$id)unset($pending[$op]);
            else throw new RuntimeException('Invalid recovery journal sequence.');
        }
        if($pending)throw new RuntimeException('Interrupted account deletion requires administrator reconciliation.');
        return $f;
    } catch(Throwable $e){fclose($f);throw $e;}
}
function recovery_event($f,string $event,int $id,string $operation): void {
    $line=json_encode(['event'=>$event,'id'=>$id,'operation'=>$operation],JSON_THROW_ON_ERROR)."\n";
    if(fseek($f,0,SEEK_END)!==0||fwrite($f,$line)!==strlen($line)||!fflush($f)||!fsync($f))throw new RuntimeException('Could not durably record account deletion.');
}
