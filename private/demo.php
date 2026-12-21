<?php
declare(strict_types=1);
// Each anonymous visitor receives a separate, disposable SQLite database.
// Never use the production database to store or resolve demo properties.
const DEMO_LIFETIME=7200;
const DEMO_MAX_SESSIONS=40;
function demo_root(): string {return data_dir().'/demo-sessions';}
function demo_dir(mixed $token): ?string {
    if(!is_string($token)||!preg_match('/^[a-f0-9]{32}$/D',$token))return null;
    $root=demo_root();$dir=$root.'/'.$token;
    if(is_link($root)||is_link($dir)||!is_dir($dir))return null;
    return $dir;
}
function demo_active(): bool {return isset($_SESSION['demo_token']);}
function demo_database_path(): string {
    $dir=demo_dir($_SESSION['demo_token']??null);
    if(!$dir||!is_file($dir.'/energy.sqlite')||is_link($dir.'/energy.sqlite')||
       (int)($_SESSION['demo_expires']??0)<=time())throw new RuntimeException('Demo session expired.');
    return $dir.'/energy.sqlite';
}
function demo_remove(mixed $token): void {
    $dir=demo_dir($token);if(!$dir)return;
    // Remove only the exact disposable SQLite database files and expiry marker.
    foreach(['energy.sqlite','energy.sqlite-wal','energy.sqlite-shm','energy.sqlite-journal','expires'] as $name){
        $p=$dir.'/'.$name;if(is_file($p)||is_link($p))@unlink($p);
    }
    @rmdir($dir);
}
function demo_snapshot(string $language): array {
    $sv=$language==='sv';$days=[0,1,2,3,4,5,6];
    $room1=['id'=>'demo-living','name'=>$sv?'Vardagsrum':'Living room','length'=>6,'width'=>5,'height'=>2.4,'doors'=>1,'windows'=>2,'airChanges'=>0.5,'notes'=>$sv?'Exempelrum på 30 m².':'Illustrative 30 m² room.'];
    $room2=['id'=>'demo-bedroom','name'=>$sv?'Sovrum':'Bedroom','length'=>4,'width'=>3.75,'height'=>2.4,'doors'=>1,'windows'=>1,'airChanges'=>0.5,'notes'=>$sv?'Exempelrum på 15 m².':'Illustrative 15 m² room.'];
    $room3=['id'=>'demo-kitchen','name'=>$sv?'Kök':'Kitchen','length'=>4,'width'=>2.5,'height'=>2.4,'doors'=>1,'windows'=>1,'airChanges'=>0.5,'notes'=>$sv?'Exempelrum på 10 m².':'Illustrative 10 m² room.'];
    $base=['status'=>'active','boost'=>'off','rated'=>'','hours'=>24,'days'=>7,'begin'=>0,'begin2'=>0,'hours2'=>0,'duty'=>100,'quality'=>'Estimated','annual'=>0,'scale'=>100,'monthly'=>array_fill(0,12,0),'months'=>array_fill(0,12,true),'schedule'=>'','notes'=>$sv?'Illustrativa modellvärden, inte uppmätt förbrukning.':'Illustrative model values, not measured usage.','gain'=>2,'backgroundMode'=>'outdoor','backgroundTemp'=>18,'ambient'=>18,'exposure'=>1,'t1'=>22,'b1'=>5,'h1'=>1,'t2'=>19.5,'b2'=>18,'h2'=>3.5,'thermalMode'=>'manual','periodsEnabled'=>true];
    $pump=array_replace($base,['monitorId'=>bin2hex(random_bytes(16)),'name'=>$sv?'Luftvärmepump':'Air-source heat pump','roomId'=>$room1['id'],'method'=>'pump','power'=>1100,'target'=>20,'loss'=>32,'mass'=>2.0,'cop'=>[1.9,2.2,2.6,3.0,3.6,4.1,4.5],'scheduleBackground'=>['enabled'=>true,'temp'=>18],'periods'=>[['start'=>6,'end'=>22,'temp'=>20,'days'=>$days,'comment'=>'']]]);
    $radiator=array_replace($base,['monitorId'=>bin2hex(random_bytes(16)),'name'=>$sv?'Elradiator':'Electric radiator','roomId'=>$room2['id'],'method'=>'resistance','power'=>800,'target'=>19,'loss'=>18,'mass'=>1.0,'cop'=>array_fill(0,7,1),'scheduleBackground'=>['enabled'=>true,'temp'=>17],'periods'=>[['start'=>18,'end'=>23,'temp'=>19,'days'=>$days,'comment'=>'']]]);
    // Fictional electrical appliances; maximum connected power is independent of modelled consumption.
    $electrical=array_replace($base,['method'=>'resistance','target'=>20,'loss'=>0,'mass'=>0,'cop'=>array_fill(0,7,1),'scheduleBackground'=>['enabled'=>false,'temp'=>18],'periodsEnabled'=>false,'periods'=>[]]);
    $tv=array_replace($electrical,['monitorId'=>bin2hex(random_bytes(16)),'name'=>$sv?'LED-TV 55 tum':'55-inch LED TV','roomId'=>$room1['id'],'power'=>100,'modelKind'=>'fixed','operatingWatts'=>0.5,'fixedSchedule'=>['continuous'=>true,'periods'=>[['start'=>18,'end'=>22,'watts'=>100,'days'=>$days,'comment'=>'']]]]);
    $fridge=array_replace($electrical,['monitorId'=>bin2hex(random_bytes(16)),'name'=>$sv?'Kyl/Frys':'Fridge-freezer','roomId'=>$room3['id'],'power'=>300,'modelKind'=>'fixed','operatingWatts'=>20,'fixedSchedule'=>['continuous'=>true,'periods'=>[]]]);
    $cooker=array_replace($electrical,['monitorId'=>bin2hex(random_bytes(16)),'name'=>$sv?'Spis (häll och ugn)':'Electric cooker (hob and oven)','roomId'=>$room3['id'],'power'=>7000,'modelKind'=>'cycle','cycleKwh'=>1.5,'cycleMinutes'=>60,'cycleSchedule'=>['periods'=>[['start'=>17,'days'=>$days,'comment'=>'']]]]);
    $year=(int)(new DateTimeImmutable('now',new DateTimeZone('Europe/Stockholm')))->format('Y');
    // Example Swedish climate/tariff inputs, not a customer's address or actual tariff.
    return ['format'=>'energy-consumption-planner','schemaVersion'=>1,'appVersion'=>46,'scheduleSchema'=>3,
        'rooms'=>[$room1,$room2,$room3],'data'=>[$pump,$radiator,$tv,$fridge,$cooker],
        'thermalDefaults'=>['insulation'=>'normal','construction'=>'medium','exposure'=>'normal','ventilation'=>'natural'],
        'weather'=>['temps'=>[-1.5,-1.6,1.2,6,11.1,15.4,18.3,17.3,12.7,7.2,3.2,0.1],'daily'=>3.6,'diurnal'=>[2.5,2.9,3.65,4.9,5.35,5,4.95,4.65,4.05,3.1,2.25,2.35]],
        'tariff'=>['year'=>$year,'start'=>'06:00','end'=>'22:00','weekdays'=>[false,true,true,true,true,true,false],'months'=>array_fill(0,12,true),'exclusions'=>''],
        'daily'=>['postcode'=>'','coords'=>'59.33,18.07','zone'=>'SE3','high'=>85,'low'=>35,'markup'=>10,'energyTax'=>planner_defaults()['property']['daily']['energyTax'],'tariffVat'=>true],
        'ui'=>['dark'=>false,'viewDay'=>-1]];
}
function demo_seed(PDO $d,string $language): int {
    $s=validate_snapshot(demo_snapshot($language));$sv=$language==='sv';
    return transaction($d,function()use($d,$s,$language,$sv){
        // No known or reusable account password, and no demo user in the main database.
        query($d,'INSERT INTO users(email,password_hash,last_login,language) VALUES(?,?,CURRENT_TIMESTAMP,?)',['demo@example.invalid',password_hash(bin2hex(random_bytes(24)),PASSWORD_DEFAULT),$language]);
        $uid=(int)$d->lastInsertId();
        query($d,'INSERT INTO properties(user_id,name) VALUES(?,?)',[$uid,$sv?'Demobostad – 55 m²':'Demo home – 55 m²']);$pid=(int)$d->lastInsertId();
        $s=save_rooms_snapshot($d,$pid,$s);write_energy($d,$pid,energy_settings($s),0);
        query($d,'INSERT INTO configurations(property_id,name,snapshot) VALUES(?,?,?)',[$pid,$sv?'Exempel – tre rum':'Example – three rooms',json_encode($s,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE)]);
        $alternative=$s; $alternative['data'][0]['periods'][0]['temp']=19; $alternative['data'][1]['scheduleBackground']['temp']=16; $alternative['data'][1]['periods'][0]['temp']=18;
        query($d,"INSERT INTO configurations(property_id,name,snapshot,modified_at) VALUES(?,?,?,datetime('now','-1 second'))",[$pid,$sv?'Exempel – tre rum (alternativ)':'Example – three rooms (alternative)',json_encode($alternative,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE)]);
        $phases=['L1','L2','L1','L3','3 phases'];$categories=['heating','heating','other','kitchen','kitchen'];
        $register=[];$cat=category_state($d,$pid);
        foreach($s['data'] as $i=>$a){
            $register[]=['id'=>$a['monitorId'],'source'=>'planner','phase'=>$phases[$i]];
            $cat['assignments'][$a['monitorId']]=$categories[$i];
        }
        hw_store($d,$pid,$register,0);category_store($d,$pid,$cat);
        return $uid;
    });
}
function demo_create(string $language): array {
    umask(0077);$root=demo_root();
    if(is_link($root)||(!is_dir($root)&&!@mkdir($root,0700)&&!is_dir($root)))throw new RuntimeException('Demo storage unavailable.');
    if(is_link($root.'/.lock'))throw new RuntimeException('Invalid demo storage.');
    $lock=fopen($root.'/.lock','c+');if(!$lock||!flock($lock,LOCK_EX))throw new RuntimeException('Demo storage unavailable.');
    $token=null;
    try {
        $count=0;
        foreach(scandir($root)?:[] as $name){
            $dir=demo_dir($name);if(!$dir)continue;
            $expiry=is_link($dir.'/expires')?false:@file_get_contents($dir.'/expires',false,null,0,20);
            if($expiry===false||(int)$expiry<=time()){demo_remove($name);continue;}
            $count++;
        }
        if($count>=DEMO_MAX_SESSIONS)fail('Demo is busy. Please try again later.',429);
        $token=bin2hex(random_bytes(16));$dir=$root.'/'.$token;$expiry=time()+DEMO_LIFETIME;
        if(!mkdir($dir,0700)||file_put_contents($dir.'/expires',(string)$expiry)===false)throw new RuntimeException('Demo storage unavailable.');
        $demo=open_database($dir.'/energy.sqlite');$uid=demo_seed($demo,$language);$demo=null;
        return ['token'=>$token,'expires'=>$expiry,'uid'=>$uid];
    }catch(Throwable $e){if($token)demo_remove($token);throw $e;}
    finally{flock($lock,LOCK_UN);fclose($lock);}
}
