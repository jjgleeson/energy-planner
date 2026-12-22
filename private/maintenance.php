<?php
declare(strict_types=1);
// Run as the application service user, never through the document root.
if(PHP_SAPI!=='cli')exit(1);
require_once __DIR__.'/bootstrap.php';
function cleanup_expired(PDO $d,int $now): array {
    $out=['remote_samples'=>0,'remember_tokens'=>0,'hw_pairing'=>0,'rate_limits'=>0,'revisions'=>0];
    // Multiple short transactions keep normal writes responsive. The next
    // scheduled run resumes any backlog; reads independently enforce 30 days.
    for($i=0;$i<20;$i++){
        $n=transaction($d,fn()=>query($d,'DELETE FROM remote_samples WHERE (device_id,slot) IN (SELECT device_id,slot FROM remote_samples WHERE slot<? ORDER BY slot LIMIT 50000)',[intdiv($now-REMOTE_RETENTION,10)])->rowCount());
        $out['remote_samples']+=$n;if($n<50000)break;
    }
    transaction($d,function()use($d,$now,&$out){
        $out['remote_hourly']=query($d,'DELETE FROM remote_hourly WHERE hour_start<?',[$now-HOURLY_RETENTION])->rowCount();
        foreach(['remember_tokens','hw_pairing','rate_limits'] as $table)$out[$table]=query($d,"DELETE FROM $table WHERE expires<=?",[$now])->rowCount();
    });
    $keep=planner_limits()['retain_revisions'];
    if($keep>0)foreach($d->query('SELECT id FROM users')->fetchAll(PDO::FETCH_COLUMN) as $u){
        $out['revisions']+=transaction($d,fn()=>prune_revisions($d,(int)$u,$keep));
    }
    return $out;
}
function cleanup_demo_sessions(int $now): int {
    $root=demo_root();if(is_link($root)||!is_dir($root))return 0;
    $path=$root.'/.lock';if(is_link($path))throw new RuntimeException('Invalid demo lock.');
    $lock=fopen($path,'c+');if(!$lock||!flock($lock,LOCK_EX)){if($lock)fclose($lock);throw new RuntimeException('Demo lock unavailable.');}
    $n=0;
    try{
        foreach(scandir($root)?:[] as $name){
            $dir=demo_dir($name);if(!$dir)continue;
            $expiry=is_link($dir.'/expires')?false:@file_get_contents($dir.'/expires',false,null,0,20);
            if($expiry===false||(int)$expiry<=$now){demo_remove($name);if(!is_dir($dir))$n++;}
        }
    }finally{fclose($lock);}
    return $n;
}
function maintenance_run(): void {
    $lock=fopen('/run/lock/energy-planner-runtime.lock','r');
    if(!$lock||!flock($lock,LOCK_SH|LOCK_NB)){if($lock)fclose($lock);echo "Deployment in progress; will retry on next scheduled run.\n";return;}
    try{
        if(!is_file(data_dir().'/energy.sqlite'))throw new RuntimeException('Application database missing.');
        $now=time();$out=cleanup_expired(db(),$now);$out['demo_sessions']=cleanup_demo_sessions($now);
        if(is_file(data_dir().'/external-api.sqlite')){
            $ext=external_db();
            transaction($ext,function()use($ext,$now,&$out){
                $out['external_cache']=query($ext,'DELETE FROM cache WHERE expires<=?',[$now])->rowCount();
                $out['external_calls']=query($ext,'DELETE FROM calls WHERE at<=CAST(? AS REAL)',[$now-86400])->rowCount();
            });
        }
        echo json_encode($out,JSON_THROW_ON_ERROR)."\n";
    }finally{fclose($lock);}
}
if(realpath($_SERVER['SCRIPT_FILENAME']??'')===__FILE__){
    try{maintenance_run();}catch(Throwable $e){fwrite(STDERR,"Energy Planner maintenance failed: ".$e->getMessage()."\n");exit(1);}
}
