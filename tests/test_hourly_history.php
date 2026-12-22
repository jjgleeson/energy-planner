<?php
declare(strict_types=1);
$dir=sys_get_temp_dir().'/ep-hourly-'.bin2hex(random_bytes(6));mkdir($dir,0700);putenv('ENERGY_DATA_DIR='.$dir);
register_shutdown_function(function()use($dir){foreach(glob($dir.'/*') as $f)unlink($f);rmdir($dir);});
require dirname(__DIR__).'/private/bootstrap.php';
function ck(bool $b,string $label): void {if(!$b)throw new RuntimeException($label);}
$d=db();query($d,"INSERT INTO users(id,email,password_hash) VALUES(1,'one@example.test','fixture'),(2,'two@example.test','fixture')");
query($d,"INSERT INTO properties(id,user_id,name) VALUES(1,1,'One'),(2,2,'Two')");
$token=str_repeat('a',64);$now=intdiv(time(),3600)*3600;$base=$now-7200;
query($d,"INSERT INTO remote_devices(id,property_id,name,token_hash,created_at) VALUES('meter',1,'P1',?,?)",[hash('sha256',$token),$base-3600]);
remote_ingest($d,$token,['samples'=>[['t'=>$base-10,'energy_import_kwh'=>10],['t'=>$base+3590,'energy_import_kwh'=>12],['t'=>$base+7190,'energy_import_kwh'=>13]]],$now);
remote_ingest($d,$token,['samples'=>[['t'=>$base+3500,'energy_import_kwh'=>11],['t'=>$base+3590,'energy_import_kwh'=>99]]],$now+3);
$rows=query($d,'SELECT * FROM remote_hourly ORDER BY hour_start')->fetchAll();
ck(count($rows)===3,'hourly buckets');$hours=hourly_counter_series($rows,$base,$now,$base-3600);
ck(count($hours)===2&&$hours[0]['kwh']===2.0&&$hours[1]['kwh']===1.0,'out of order and duplicate samples');ck(count(hourly_counter_series($rows,$base,$now,$base))===1,'pairing scope');
$tz=new DateTimeZone('Europe/Stockholm');$day=(new DateTimeImmutable('@'.$base))->setTimezone($tz)->format('Y-m-d');
try{hw_hourly($d,2,['property_id'=>1,'start'=>$day,'end'=>$day]);throw new RuntimeException('cross account read accepted');}catch(RequestError $e){ck($e->status===404,'property scope');}
$req=external_request('https://elprisersverige.nu/api/v1/prices/SE3/2026-10-25?resolution=hour');
$dt=new DateTimeImmutable('2026-10-25',$tz);$items=[];for($t=$dt->getTimestamp();$t<$dt->modify('+1 day')->getTimestamp();$t+=3600)$items[]=['start'=>gmdate('c',$t),'sekPerKwh'=>0.5];
ck(count($items)===25,'DST fixture');if($day>'2026-10-25'){ck(historical_price_ttl($req,['days'=>[['date'=>'2026-10-25','intervals'=>$items]]])===2592000,'complete historical price cache');array_pop($items);ck(historical_price_ttl($req,['days'=>[['date'=>'2026-10-25','intervals'=>$items]]])===300,'incomplete not cached long');}
echo "PASS hourly meter ingest, duplicate and out-of-order data, ownership and price-cache validation.\n";
