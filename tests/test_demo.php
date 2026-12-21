<?php
declare(strict_types=1);
// Mandatory target-side PHP fixture; never access the production database.
$root=sys_get_temp_dir().'/ep-demo-test-'.bin2hex(random_bytes(6));mkdir($root,0700);putenv('ENERGY_DATA_DIR='.$root);
function cleanup_test_dir(string $p): void {if(!is_dir($p)||is_link($p))return;foreach(scandir($p)?:[] as $n){if($n==='.'||$n==='..')continue;$x=$p.'/'.$n;if(is_dir($x)&&!is_link($x))cleanup_test_dir($x);else @unlink($x);}@rmdir($p);}
register_shutdown_function(fn()=>cleanup_test_dir($root));
require dirname(__DIR__).'/private/bootstrap.php';
function check_demo(bool $v,string $why): void {if(!$v)throw new RuntimeException($why);}
$_SESSION=[];
$real=db();query($real,"INSERT INTO users(email,password_hash) VALUES('real@example.test','fixture')");$realId=(int)$real->lastInsertId();
query($real,"INSERT INTO properties(user_id,name) VALUES(?,'Private real home')",[$realId]);
$a=demo_create('sv');$b=demo_create('en');
check_demo($a['token']!==$b['token'],'independent sessions');
$_SESSION=['demo_token'=>$a['token'],'demo_expires'=>$a['expires'],'uid'=>$a['uid']];
$da=db();$property=query($da,'SELECT * FROM properties')->fetch();
check_demo($property['name']==='Demobostad – 55 m²','Swedish seed property');
$rooms=rooms_for($da,(int)$property['id']);check_demo(count($rooms)===3,'three rooms');
$config=query($da,'SELECT * FROM configurations')->fetch();$s=validate_snapshot(json_decode($config['snapshot'],true));
check_demo(count($s['data'])===5,'two heat sources and three electrical appliances');
$alternates=query($da,'SELECT snapshot FROM configurations ORDER BY id')->fetchAll();check_demo(count($alternates)===2,'two example configurations');
$alt=json_decode($alternates[1]['snapshot'],true);check_demo($alt['data'][0]['monitorId']===$s['data'][0]['monitorId']&&$alt['data'][1]['monitorId']===$s['data'][1]['monitorId'],'same physical appliances in both demo scenarios');
check_demo($alt['data'][0]['periods'][0]['temp']!==$s['data'][0]['periods'][0]['temp'],'different illustrative temperature schedules');
check_demo($s['data'][0]['method']==='pump'&&$s['data'][1]['method']==='resistance','plausible methods');
check_demo($s['data'][0]['roomId']!==$s['data'][1]['roomId'],'distinct rooms');
check_demo(count(hw_register_view($da,$a['uid'],(int)$property['id'],(int)$config['id'])['rows'])===5,'phase register synced');
check_demo(hw_register_view($da,$a['uid'],(int)$property['id'],(int)$config['id'])['rows'][0]['category']['id']==='heating','shared heating category');
check_demo(array_column($s['data'],'monitorId')===array_column($alt['data'],'monitorId'),'all five shared physical demo appliances');
$demoRows=array_column(hw_register_view($da,$a['uid'],(int)$property['id'],(int)$config['id'])['rows'],null,'id');
$tv=$s['data'][2];$fridge=$s['data'][3];$cooker=$s['data'][4];
check_demo($tv['modelKind']==='fixed'&&$tv['power']===100&&$tv['operatingWatts']===0.5&&$tv['fixedSchedule']['periods'][0]['watts']===100,'TV schedule and standby');
check_demo($fridge['modelKind']==='fixed'&&$fridge['power']===300&&$fridge['operatingWatts']===20&&$fridge['fixedSchedule']['continuous'],'fridge electrical model');
check_demo($cooker['modelKind']==='cycle'&&$cooker['power']===7000&&$cooker['cycleKwh']===1.5&&$cooker['cycleMinutes']===60,'cooker cycle');
check_demo($tv['roomId']==='demo-living'&&$fridge['roomId']==='demo-kitchen'&&$cooker['roomId']===$fridge['roomId'],'demo room assignments');
check_demo($demoRows[$tv['monitorId']]['category']['id']==='other'&&$demoRows[$fridge['monitorId']]['category']['id']==='kitchen'&&$demoRows[$cooker['monitorId']]['category']['id']==='kitchen'&&$demoRows[$cooker['monitorId']]['phase']==='3 phases','fictional categories and phase assignments');
check_demo(!hw_connection($da,(int)$property['id']),'no real HomeWizard binding');
query($da,"UPDATE properties SET name='Changed in guest A'");
$_SESSION=['demo_token'=>$b['token'],'demo_expires'=>$b['expires'],'uid'=>$b['uid']];
$dbb=db();check_demo(query($dbb,'SELECT name FROM properties')->fetchColumn()==='Demo home – 55 m²','guest isolation');
check_demo(query($dbb,'SELECT count(*) FROM users')->fetchColumn()==1,'one demo account');
$_SESSION=[];
check_demo(query(db(),'SELECT name FROM properties')->fetchColumn()==='Private real home','production isolation');
check_demo(query(db(),'SELECT count(*) FROM users')->fetchColumn()==1,'no demo users in main db');
$_SESSION=['demo_token'=>$a['token'],'demo_expires'=>time()-1,'uid'=>$a['uid']];
try{db();throw new LogicException('Expired demo accepted');}catch(RuntimeException $e){check_demo($e->getMessage()==='Demo session expired.','expired demo refused');}
$_SESSION=[];
demo_remove($a['token']);demo_remove($b['token']);
check_demo(demo_dir($a['token'])===null&&demo_dir($b['token'])===null,'logout cleanup');
echo "PASS: two populated demo databases, distinct visitors, real database isolation, expiration and cleanup.\n";
