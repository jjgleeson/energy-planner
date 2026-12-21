<?php
declare(strict_types=1);
// Actual PHP/SQLite quota, retention, scheduled cleanup and external-service
// limiter regressions. All data is synthetic; no provider network requests.
$dir=sys_get_temp_dir().'/ep-hardening-test-'.bin2hex(random_bytes(8));mkdir($dir,0700);
putenv('ENERGY_DATA_DIR='.$dir);putenv('ENERGY_LIMITS_FILE='.$dir.'/limits.json');
file_put_contents($dir.'/limits.json',json_encode(['properties'=>1,'configurations'=>2,'backup_revisions'=>8,'storage_bytes'=>4096]));
register_shutdown_function(function()use($dir){foreach(glob($dir.'/*') as $p)unlink($p);rmdir($dir);});
require dirname(__DIR__).'/private/maintenance.php';
function ck(bool $b,string $label): void {if(!$b)throw new RuntimeException($label);}
function denied(callable $fn,int $code): void {try{$fn();}catch(RequestError $e){ck($e->status===$code,'Wrong rejection status '.$e->status);return;}throw new RuntimeException('Request was accepted');}
$d=db();
query($d,"INSERT INTO users(id,email,password_hash) VALUES(1,'one@example.test','fixture'),(2,'two@example.test','fixture')");
query($d,"INSERT INTO properties(id,user_id,name) VALUES(1,1,'One'),(2,2,'Two'),(3,1,'Legacy property')");
denied(fn()=>account_transaction($d,1,fn()=>query($d,"INSERT INTO properties(user_id,name) VALUES(1,'Too many')")),409);
ck(account_usage($d,1)['properties']===2,'legacy rows retained, additional property rejected');
account_transaction($d,1,fn()=>query($d,"UPDATE properties SET name='Renamed' WHERE id=1"));
account_transaction($d,1,fn()=>query($d,"INSERT INTO configurations(property_id,name,snapshot) VALUES(1,'A','{}'),(1,'B','{}')"));
denied(fn()=>account_transaction($d,1,fn()=>query($d,"INSERT INTO configurations(property_id,name,snapshot) VALUES(3,'C','{}')")),409);
denied(fn()=>account_transaction($d,1,fn()=>query($d,"UPDATE configurations SET snapshot=? WHERE name='A'",[str_repeat('x',4097)])),409);
ck(query($d,"SELECT snapshot FROM configurations WHERE name='A'")->fetchColumn()==='{}','over-quota mutation rolled back');
ck(account_usage($d,2)['properties']===1,'account usage is isolated');
for($i=1;$i<=4;$i++){
    query($d,"INSERT INTO configuration_backups(user_id,property_id,original_id,name,snapshot,revision,reason) VALUES(1,1,1,'A','{}',?,'save')",[$i]);
    query($d,"INSERT INTO property_energy_backups(property_id,settings,revision) VALUES(1,'{}',?)",[$i]);
}
query($d,"INSERT INTO configuration_backups(user_id,property_id,original_id,name,snapshot,revision,reason) VALUES(2,2,99,'Other','{}',1,'save')");
ck(prune_revisions($d,1,0)===0,'default retention preserves old revisions');
denied(fn()=>account_transaction($d,1,fn()=>query($d,"INSERT INTO configuration_backups(user_id,property_id,original_id,name,snapshot,revision,reason) VALUES(1,1,1,'A','{}',5,'save')")),409);
ck(prune_revisions($d,1,2)===4,'explicit retention keeps latest two per config and per property');
ck((int)query($d,"SELECT MIN(revision) FROM configuration_backups WHERE user_id=1")->fetchColumn()===3,'oldest revisions removed first');
ck((int)query($d,"SELECT count(*) FROM configuration_backups WHERE user_id=2")->fetchColumn()===1,'other revisions untouched');
$now=1700000000;
query($d,"INSERT INTO remote_devices(id,property_id,name,token_hash,created_at) VALUES('remote',1,'P1','fixture',1)");
foreach([$now-REMOTE_RETENTION-100,$now-100] as $at)query($d,"INSERT INTO remote_samples(device_id,slot,t,power_w) VALUES('remote',?,?,100)",[intdiv($at,10),$at]);
query($d,"INSERT INTO remember_tokens(token_hash,user_id,auth_version,expires) VALUES('old',1,1,?),('new',2,1,?)",[$now-1,$now+1]);
query($d,"INSERT INTO rate_limits(bucket,attempts,expires) VALUES('old',1,?),('new',1,?)",[$now-1,$now+1]);
query($d,"INSERT INTO hw_pairing(code_hash,meter_id,api_version,expires) VALUES('old','meter','v1',?),('new','meter','v1',?)",[$now-1,$now+1]);
$out=cleanup_expired($d,$now);
ck($out['remote_samples']===1&&$out['remember_tokens']===1&&$out['rate_limits']===1&&$out['hw_pairing']===1&&$out['revisions']===0,'independent scheduled cleanup removes only expired data by default');
ck((int)$d->query('SELECT count(*) FROM remote_samples')->fetchColumn()===1,'recent remote sample retained');
ck((int)$d->query('SELECT count(*) FROM configuration_backups')->fetchColumn()===3,'no automatic pruning without opt-in');
$nom=external_request('https://nominatim.openstreetmap.org/search?postalcode=12345&country=Sweden&format=json&limit=1&addressdetails=1');
$weather=external_request('https://archive-api.open-meteo.com/v1/archive?latitude=59.1&longitude=18.2&start_date=2025-01-01&end_date=2025-12-31&hourly=temperature_2m&timezone=GMT&timeformat=unixtime');
ck($weather['cost']>1,'long weather range counted conservatively');
foreach(['https://127.0.0.1/','https://nominatim.openstreetmap.org.evil.test/search','https://api.zippopotam.us@evil.test/se/12345','https://api.zippopotam.us/se/12345?url=https://evil.test','https://archive-api.open-meteo.com/v1/archive?latitude=0'] as $bad)denied(fn()=>external_request($bad),400);
$ext=external_db();$a=hash('sha256','a');$b=hash('sha256','b');
ck(external_reserve($ext,$nom,'first',$a,1000.0)===null,'first lookup allowed');
denied(fn()=>external_reserve($ext,$nom,'second',$b,1000.5),429);
ck(external_reserve($ext,$nom,'second',$b,1001.2)===null,'different account shares one global Nominatim rate gate');
external_store($ext,'cached','{"ok":true}',60);
ck(external_reserve($ext,$nom,'cached',$b,(float)time())==='{"ok":true}','cache hits make no upstream reservation');
echo "PASS storage quotas, grandfathering, transactional rollback, optional revision retention, scheduled cleanup, allowed routes and global API limits.\n";
