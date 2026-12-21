<?php
declare(strict_types=1);
// Only synthetic data in a disposable database; never use a real session or meter.
$dir=sys_get_temp_dir().'/ep-profile-test-'.bin2hex(random_bytes(8));mkdir($dir,0700);putenv('ENERGY_DATA_DIR='.$dir);
register_shutdown_function(function()use($dir){foreach(glob($dir.'/*') as $p)unlink($p);rmdir($dir);});
putenv('ENERGY_RECOVERY_FILE='.$dir.'/deletions.jsonl');
file_put_contents($dir.'/deletions.jsonl',json_encode(['format'=>1,'lineage'=>str_repeat('a',32)])."\n");
require dirname(__DIR__).'/private/bootstrap.php';
require dirname(__DIR__).'/private/account-profile.php';
function ck(bool $b,string $label): void {if(!$b)throw new RuntimeException($label);}
function denied(callable $fn,int $code): void {try{$fn();}catch(RequestError $e){ck($e->status===$code,'Wrong rejection status '.$e->status);return;}throw new RuntimeException('Request was accepted');}
$d=db();$pw='profile-test-password-2026';$hash=password_hash($pw,PASSWORD_DEFAULT);
for($u=1;$u<=2;$u++){
    query($d,'INSERT INTO users(id,email,password_hash) VALUES(?,?,?)',[$u,"user$u@example.test",$hash]);
    query($d,'INSERT INTO properties(id,user_id,name) VALUES(?,?,?)',[$u,$u,"Home $u"]);
    query($d,'INSERT INTO configurations(id,property_id,name,snapshot) VALUES(?,?,?,?)',[$u,$u,'Test','{}']);
    query($d,'INSERT INTO configuration_backups(user_id,property_id,original_id,name,snapshot,revision,reason) VALUES(?,?,?,?,?,?,?)',[$u,$u,$u,'Backup','{}',1,'test']);
    query($d,'INSERT INTO rooms(property_id,room_key,name,height) VALUES(?,?,?,?)',[$u,'room','Test room',2.4]);
    query($d,'INSERT INTO property_energy(property_id,settings) VALUES(?,?)',[$u,'{}']);
    query($d,'INSERT INTO property_energy_backups(property_id,settings,revision) VALUES(?,?,?)',[$u,'{}',1]);
    query($d,'INSERT INTO property_appliances(property_id,items) VALUES(?,?)',[$u,'[]']);
    query($d,'INSERT INTO appliance_category_state(property_id,categories,assignments) VALUES(?,?,?)',[$u,'[]','{}']);
    query($d,'INSERT INTO account_category_state(user_id,categories) VALUES(?,?)',[$u,'[]']);
    query($d,'INSERT INTO account_last_configuration(user_id,configuration_id) VALUES(?,?)',[$u,$u]);
    query($d,'INSERT INTO measurement_datasets(property_id,name,year,readings) VALUES(?,?,?,?)',[$u,'Data',2026,'[]']);
    query($d,'INSERT INTO hw_register(property_id,items) VALUES(?,?)',[$u,'[]']);
    query($d,'INSERT INTO hw_connections(property_id,meter_id,api_version) VALUES(?,?,?)',[$u,"meter$u",'v1']);
    query($d,'INSERT INTO hw_pairing(code_hash,meter_id,api_version,expires) VALUES(?,?,?,?)',["pair$u","meter$u",'v1',time()+600]);
    query($d,'INSERT INTO hw_legacy_imports(property_id,sha256) VALUES(?,?)',[$u,str_repeat((string)$u,64)]);
    query($d,'INSERT INTO remember_tokens(token_hash,user_id,auth_version,expires) VALUES(?,?,?,?)',[str_repeat((string)$u,64),$u,1,time()+600]);
    // Revoked historical remote connection can coexist with a current local one.
    query($d,'INSERT INTO remote_devices(id,property_id,name,token_hash,created_at,revoked_at) VALUES(?,?,?,?,?,?)',["remote$u",$u,'Meter',str_repeat((string)$u,63).'a',1,2]);
    query($d,'INSERT INTO remote_samples(device_id,slot,t,power_w) VALUES(?,?,?,?)',["remote$u",1,10,123]);
}
// Additional property must be removed too, without touching another account's data.
query($d,"INSERT INTO properties(id,user_id,name) VALUES(3,1,'Additional home')");
$activeToken=str_repeat('c',64);
query($d,'INSERT INTO remote_devices(id,property_id,name,token_hash,created_at) VALUES(?,?,?,?,?)',['remote3',3,'Active meter',hash('sha256',$activeToken),time()]);
query($d,'INSERT INTO remote_samples(device_id,slot,t,power_w) VALUES(?,?,?,?)',['remote3',1,10,123]);

denied(fn()=>profile_delete_account($d,1,1,$pw,null),400);
denied(fn()=>profile_delete_account($d,1,1,'incorrect password','1'),403);
denied(fn()=>profile_delete_account($d,1,2,$pw,'1'),403);
$_SESSION=['demo_token'=>'fixture'];denied(fn()=>profile_delete_account($d,1,1,$pw,'1'),403);$_SESSION=[];
ck((int)$d->query('SELECT count(*) FROM users')->fetchColumn()===2,'rejected attempts are non-destructive');
profile_delete_account($d,1,1,$pw,'1');
foreach(['users'=>'id','properties'=>'user_id','configuration_backups'=>'user_id','account_category_state'=>'user_id','account_last_configuration'=>'user_id','remember_tokens'=>'user_id','configurations'=>'property_id','rooms'=>'property_id','property_energy'=>'property_id','property_energy_backups'=>'property_id','property_appliances'=>'property_id','appliance_category_state'=>'property_id','measurement_datasets'=>'property_id','hw_register'=>'property_id','hw_connections'=>'property_id','hw_legacy_imports'=>'property_id','remote_devices'=>'property_id'] as $table=>$field){
    ck((int)query($d,"SELECT count(*) FROM $table WHERE $field=1")->fetchColumn()===0,"deleted own $table");
    ck((int)query($d,"SELECT count(*) FROM $table WHERE $field=2")->fetchColumn()===1,"preserved other $table");
}
ck((int)$d->query("SELECT count(*) FROM properties WHERE id=3")->fetchColumn()===0,'removed all own properties');
ck((int)$d->query("SELECT count(*) FROM remote_samples WHERE device_id='remote1'")->fetchColumn()===0,'remote history removed');
ck((int)$d->query("SELECT count(*) FROM remote_samples WHERE device_id='remote2'")->fetchColumn()===1,'other remote history preserved');
ck((int)$d->query("SELECT count(*) FROM remote_samples WHERE device_id='remote3'")->fetchColumn()===0,'active connector history removed');
denied(fn()=>remote_ingest($d,$activeToken,['samples'=>[['t'=>time(),'power_w'=>100]]]),401);

ck(!$d->query("SELECT 1 FROM hw_pairing WHERE meter_id='meter1'")->fetchColumn(),'own meter pairing expired');
ck((bool)$d->query("SELECT 1 FROM hw_pairing WHERE meter_id='meter2'")->fetchColumn(),'other pairing preserved');
ck($d->query('PRAGMA foreign_key_check')->fetch()===false,'no orphaned records');
denied(fn()=>property_owned($d,1,1),404);
denied(fn()=>profile_delete_account($d,1,1,$pw,'1'),403);
// A database failure after the durable intent must cancel the intent rather
// than cause an unrelated account to disappear during a later restore.
query($d,'INSERT INTO users(id,email,password_hash) VALUES(3,?,?)',['rollback@example.test',$hash]);
$d->exec("CREATE TRIGGER reject_fixture_delete BEFORE DELETE ON users WHEN old.id=3 BEGIN SELECT RAISE(ABORT,'fixture error'); END");
$failed=false;
try{profile_delete_account($d,3,1,$pw,'1');}catch(PDOException $ex){$failed=true;}
ck($failed&&(bool)query($d,'SELECT 1 FROM users WHERE id=3')->fetchColumn(),'transaction failed without deleting account');
ck(str_contains(file_get_contents($dir.'/deletions.jsonl'),'"event":"cancelled","id":3'),'failed deletion intent cancelled');
$d->exec('DROP TRIGGER reject_fixture_delete');
// Limit repeated password attempts even when the session is otherwise valid.
for($i=0;$i<5;$i++)denied(fn()=>profile_delete_account($d,2,1,'incorrect password','1'),403);
denied(fn()=>profile_delete_account($d,2,1,$pw,'1'),429);
ck((int)$d->query('SELECT count(*) FROM users WHERE id=2')->fetchColumn()===1,'rate limit never deletes the other account');
ck(str_contains(file_get_contents($dir.'/deletions.jsonl'),'"event":"committed"'),'durable deletion marker');
echo "PASS confirmed password-protected account deletion, demo rejection, session version, cascade, multiple properties and other-account isolation.\n";
