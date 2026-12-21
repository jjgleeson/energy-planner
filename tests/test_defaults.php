<?php
declare(strict_types=1);
$dir=sys_get_temp_dir().'/ep-defaults-'.bin2hex(random_bytes(8));mkdir($dir,0700);putenv('ENERGY_DATA_DIR='.$dir);
register_shutdown_function(function()use($dir){foreach(glob($dir.'/*') as $p)unlink($p);rmdir($dir);});
require dirname(__DIR__).'/private/bootstrap.php';
function ck(bool $b,string $label): void {if(!$b)throw new RuntimeException($label);}
$d=db();ck($d->query('PRAGMA user_version')->fetchColumn()==14,'schema unchanged');
query($d,"INSERT INTO users(id,email,password_hash) VALUES(1,'one@example.test','fixture')");
query($d,"INSERT INTO properties(id,user_id,name) VALUES(1,1,'New'),(2,1,'Existing'),(3,1,'Legacy')");
$p=energy_settings(new_property_settings());ck($p['daily']['energyTax']===36,'new tax');
ck($p['tariff']['year']===(int)(new DateTimeImmutable('now',new DateTimeZone('Europe/Stockholm')))->format('Y'),'year');
ck($p['tariff']['months']===array_fill(0,12,false),'new months');ck($p['tariff']['weekdays']===array_fill(0,7,false),'new weekdays');
ck(write_energy($d,1,$p,0)['revision']===1,'new settings saved');
$legacy=$p;$legacy['daily']=['energyTax'=>0,'taxIsManual'=>false,'postcode'=>'13647','tariffVat'=>false];$legacy['tariff']['year']=2030;$legacy['tariff']['months'][0]=true;$legacy['weather']['temps'][0]=-12;
$raw=json_encode($legacy,JSON_THROW_ON_ERROR);
query($d,'INSERT INTO property_energy(property_id,settings,revision) VALUES(?,?,?)',[2,$raw,9]);
$s=property_energy_state($d,2);
ck($s['revision']===9,'revision preserved');ck($s['settings']['daily']['energyTax']===0,'zero preserved');
ck(!isset($s['settings']['daily']['taxIsManual']),'retired flag ignored');ck($s['settings']['tariff']['year']===2030&&$s['settings']['tariff']['months'][0]===true&&$s['settings']['weather']['temps'][0]===-12,'custom settings preserved');
ck(query($d,'SELECT settings FROM property_energy WHERE property_id=2')->fetchColumn()===$raw,'read did not rewrite saved data');
unset($legacy['daily']['energyTax']);$raw3=json_encode($legacy,JSON_THROW_ON_ERROR);
query($d,'INSERT INTO property_energy(property_id,settings,revision) VALUES(?,?,?)',[3,$raw3,4]);
ck(!array_key_exists('energyTax',property_energy_state($d,3)['settings']['daily']),'missing legacy tax remains unset');
ck(count(category_defaults())===8,'central category definitions');
echo "PASS default property and legacy preservation\n";
