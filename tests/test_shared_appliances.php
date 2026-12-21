<?php
declare(strict_types=1);
// Mandatory installer preflight, using a disposable local database.
$dir=sys_get_temp_dir().'/ep-shared-appliances-'.bin2hex(random_bytes(6));mkdir($dir,0700);putenv('ENERGY_DATA_DIR='.$dir);putenv('ENERGY_LIMITS_FILE='.$dir.'/no-operator-policy.json');
register_shutdown_function(function()use($dir){foreach(glob($dir.'/*') as $p)unlink($p);rmdir($dir);});
require dirname(__DIR__).'/private/bootstrap.php';
function ck(bool $b,string $label): void {if(!$b)throw new RuntimeException($label);}
function denied(callable $fn,int $code): void {try{$fn();}catch(RequestError $e){ck($e->status===$code,'Wrong rejection status');return;}throw new RuntimeException('Request accepted');}
$d=db();$u=demo_seed($d,'en');$pid=(int)query($d,'SELECT id FROM properties')->fetchColumn();
$configs=query($d,'SELECT * FROM configurations ORDER BY id')->fetchAll();$a=$configs[0];$b=$configs[1];
$s=validate_snapshot(json_decode($a['snapshot'],true));$oldB=json_decode($b['snapshot'],true);
$seedIds=array_column($s['data'],'monitorId');$seedCount=count($seedIds);$seedRoomIds=array_column(rooms_for($d,$pid),'id');
ck($seedCount>=2,'demo includes both heating appliances');
$first=$s['data'][0]['monitorId'];$second=$s['data'][1]['monitorId'];
$oldB['data'][0]['status']='inactive';
query($d,'UPDATE configurations SET snapshot=? WHERE id=?',[appliance_encode($oldB),$b['id']]);

ck(appliance_state($d,$pid)['status']==='uniform','different schedules and statuses do not conflict');
$s['data'][0]['modelDetails'] = "Exact model\nhttps://example.com/manual";$s['data'][0]['name']='Updated pump';$s['data'][0]['standbyWatts']=12.5;$s['data'][0]['scale']=115;$s['data'][0]['power']=1250;$s['data'][0]['scheduleBackground']['temp']=21;
$new=$s['data'][1];$new['monitorId']=str_repeat('f',32);$new['name']='New heater';$newId=$new['monitorId'];$s['data'][]=$new;
$state=transaction($d,fn()=>appliance_save($d,$u,$pid,$s,0,(int)$a['id']));
query($d,'UPDATE configurations SET snapshot=?,revision=revision+1 WHERE id=?',[appliance_encode($s),$a['id']]);
$after=query($d,'SELECT * FROM configurations WHERE id=?',[$b['id']])->fetch();$sb=json_decode($after['snapshot'],true);
ck($state['revision']===1,'property revision established');
ck($sb['data'][0]['name']==='Updated pump'&&$sb['data'][0]['scale']===115&&$sb['data'][0]['power']===1250,'all model fields shared');
ck($sb['data'][0]['standbyWatts']===12.5,'standby shared across configurations');
ck(validate_snapshot($s)['data'][0]['standbyWatts']===12.5,'standby survives snapshot validation');
$invalid=$s;$invalid['data'][0]['standbyWatts']=-1;denied(fn()=>validate_snapshot($invalid),400);
ck($sb['data'][0]['modelDetails']===$s['data'][0]['modelDetails'],'model details shared across configurations');
ck(validate_snapshot($s)['data'][0]['modelDetails']===$s['data'][0]['modelDetails'],'model details survive snapshot validation');
$invalid=$s;$invalid['data'][0]['modelDetails']=array();denied(fn()=>validate_snapshot($invalid),400);
ck($sb['data'][0]['periods']===$oldB['data'][0]['periods']&&$sb['data'][0]['scheduleBackground']===$oldB['data'][0]['scheduleBackground'],'schedule preserved');
ck($sb['data'][0]['status']==='inactive','shared edits preserve sibling status');
$sbById=array_column($sb['data'],null,'monitorId');
ck(count($sbById)===$seedCount+1&&isset($sbById[$newId])&&$sbById[$newId]['status']==='inactive'&&!$sbById[$newId]['periodsEnabled']&&!$sbById[$newId]['scheduleBackground']['enabled']&&$sbById[$newId]['periods']===[]&&!in_array(true,$sbById[$newId]['months'],true),'new appliance has no schedule in sibling');
ck(array_keys($sbById)===array_merge($seedIds,[$newId]),'all existing appliances are retained');
$oldBById=array_column($oldB['data'],null,'monitorId');
foreach(array_slice($seedIds,1) as $existingId)ck(appliance_equal($sbById[$existingId],$oldBById[$existingId]),'unrelated sibling appliance unchanged');
ck((int)$after['revision']===(int)$b['revision']+1,'sibling revision invalidated');
$hwWithScenario=array_column(hw_register_view($d,$u,$pid,(int)$a['id'])['rows'],null,'id');
$hwWithoutScenario=array_column(hw_register_view($d,$u,$pid,0)['rows'],null,'id');
ck(array_keys($hwWithScenario)===array_merge($seedIds,[$newId])&&array_keys($hwWithoutScenario)===array_keys($hwWithScenario)&&$hwWithoutScenario[$first]['phase']==='L1','same HomeWizard inventory without scenario');
ck(hw_register_view($d,$u,$pid,(int)$b['id'])['rows'][0]['category']['id']==='heating','same category');
denied(fn()=>transaction($d,fn()=>appliance_save($d,$u,$pid,$s,0)),409);
$onlySchedule=$s;$onlySchedule['data'][0]['scheduleBackground']['temp']=10;
ck(transaction($d,fn()=>appliance_save($d,$u,$pid,$onlySchedule,1,(int)$a['id']))['revision']===1,'schedule edit leaves shared revision unchanged');
$restored=transaction($d,fn()=>appliance_restore($d,$u,$pid,$oldB));ck($restored['data'][0]['name']==='Updated pump'&&$restored['data'][0]['periods']===$oldB['data'][0]['periods'],'restore preserves current register');
$local=$s;$local['data'][0]['status']='unknown';
ck(transaction($d,fn()=>appliance_save($d,$u,$pid,$local,1,(int)$a['id']))['revision']===1,'status-only edit leaves shared revision unchanged');
query($d,'UPDATE configurations SET snapshot=? WHERE id=?',[appliance_encode($local),$a['id']]);
ck(appliance_hydrate($d,$pid,$local)['data'][0]['status']==='unknown','hydration keeps local status');
$otherSnapshot=json_decode(query($d,'SELECT snapshot FROM configurations WHERE id=?',[$b['id']])->fetchColumn(),true);
ck($otherSnapshot['data'][0]['status']==='inactive','status-only edit does not alter sibling snapshot');
ck(hw_planner($d,$u,$pid,(int)$a['id'])[$first]['status']==='unknown'&&hw_planner($d,$u,$pid,(int)$b['id'])[$first]['status']==='inactive','HomeWizard status uses selected scenario');
ck($restored['data'][0]['status']==='inactive','restore preserves scenario status');
// Only previewed, eligible appliances can be updated by calibration; no new configuration.
foreach($s['data'] as &$row){if($row['monitorId']!==$newId)continue;$row['scheduleBackground']['enabled']=false;$row['periodsEnabled']=false;}unset($row);
query($d,'UPDATE configurations SET snapshot=?,revision=revision+1 WHERE id=?',[appliance_encode($s),$a['id']]);
$ar=query($d,'SELECT * FROM configurations WHERE id=?',[$a['id']])->fetch();
$energy=property_energy_state($d,$pid);
$cal=['property_id'=>$pid,'configuration_id'=>(int)$a['id'],'configuration_revision'=>(int)$ar['revision'],'property_revision'=>$energy['revision'],'appliances_revision'=>1,'confirm_shared'=>true,'rooms'=>rooms_for($d,$pid),'factor'=>1.1,'appliance_ids'=>[$new['monitorId']]];
denied(fn()=>calibration_apply($d,$u,$cal),409);
$cal['appliance_ids']=[$first];$appResult=calibration_apply($d,$u,$cal);
ck($appResult['id']===(int)$a['id']&&$appResult['applied']===[$first],'only selected appliance applied');
ck((int)query($d,'SELECT count(*) FROM configurations WHERE property_id=?',[$pid])->fetchColumn()===2,'calibration creates no configuration');
$calA=appliance_hydrate($d,$pid,json_decode(query($d,'SELECT snapshot FROM configurations WHERE id=?',[$a['id']])->fetchColumn(),true));
$calB=appliance_hydrate($d,$pid,json_decode(query($d,'SELECT snapshot FROM configurations WHERE id=?',[$b['id']])->fetchColumn(),true));
ck(abs($calA['data'][0]['scale']-126.5)<.00001&&$calB['data'][0]['scale']===$calA['data'][0]['scale'],'shared scale updated');
$calAById=array_column($calA['data'],null,'monitorId');$beforeCalById=array_column($s['data'],null,'monitorId');
ck($calB['data'][0]['status']==='inactive'&&!$calAById[$newId]['periodsEnabled']&&!$calAById[$newId]['scheduleBackground']['enabled'],'disabled new appliance and sibling status untouched');
foreach($beforeCalById as $deviceId=>$beforeDevice){if($deviceId===$first)continue;ck(appliance_equal($calAById[$deviceId],$beforeDevice),'nonselected appliance settings untouched');}
$s=$calA;

$s['data']=array_values(array_filter($s['data'],fn($r)=>$r['monitorId']!==$second));
transaction($d,fn()=>appliance_save($d,$u,$pid,$s,2,(int)$a['id']));
$remainingIds=array_values(array_filter(array_merge($seedIds,[$newId]),fn($id)=>$id!==$second));
ck(array_column(hw_register_view($d,$u,$pid,0)['rows'],'id')===$remainingIds,'delete shared appliance');
$restored=transaction($d,fn()=>appliance_restore($d,$u,$pid,$oldB));ck(!in_array($second,array_column($restored['data'],'monitorId'),true),'backup cannot resurrect deleted device');
query($d,'DELETE FROM configurations WHERE property_id=?',[$pid]);ck(array_column(appliance_state($d,$pid)['items'],'monitorId')===$remainingIds,'inventory survives deleting all configurations');
$rooms=rooms_for($d,$pid);ck(array_column($rooms,'id')===$seedRoomIds,'rooms remain property-owned');
query($d,'INSERT INTO properties(user_id,name) VALUES(?,?)',[$u,'Other']);$other=(int)$d->lastInsertId();
ck(appliance_state($d,$other)['items']===[],'other property isolated');
echo "PASS: shared inventory, full model fields, sibling schedules, revisions, HomeWizard IDs, restore, deletion and property isolation.\n";
