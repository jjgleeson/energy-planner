<?php
declare(strict_types=1);
// Datasets are property-owned, independent of scenarios and included in full DB backups.
function measurement_rows(PDO $d,int $pid): array {
    $rows=query($d,'SELECT id,name,year,readings,baseline,revision,modified_at FROM measurement_datasets WHERE property_id=? ORDER BY year DESC,name',[$pid])->fetchAll();
    foreach($rows as &$r){$r['readings']=json_decode($r['readings'],true,64,JSON_THROW_ON_ERROR);foreach(['id','year','revision'] as $key)$r[$key]=(int)$r[$key];if($r['baseline']!==null)$r['baseline']=(float)$r['baseline'];}unset($r);
    return $rows;
}
function measurement_dispatch(PDO $d,int $u,array $x,string $action): array {
    $pid=int_id($x['property_id']??null);property_owned($d,$u,$pid);
    if($action==='measurement_list')return ['datasets'=>measurement_rows($d,$pid)];
    return transaction($d,function()use($d,$pid,$x,$action){
        $id=$x['id']??0;
        if(!is_int($id)||$id<0)fail('Invalid dataset ID.');
        $old=$id?query($d,'SELECT revision FROM measurement_datasets WHERE property_id=? AND id=?',[$pid,$id])->fetch():null;
        if($id&&!$old)fail('Dataset not found.',404);
        if($id&&($x['revision']??null)!==(int)$old['revision'])fail('Dataset changed. Reload before saving.',409);
        if($action==='measurement_delete'){
            if(!$id)fail('Dataset not found.',404);
            query($d,'DELETE FROM measurement_datasets WHERE property_id=? AND id=?',[$pid,$id]);
            return ['datasets'=>measurement_rows($d,$pid)];
        }
        if($action!=='measurement_save')fail('Unknown measurement action.');
        $name=label_value($x['name']??null);$year=$x['year']??null;$values=$x['readings']??null;$base=$x['baseline']??null;
        if(!is_int($year)||$year<1900||$year>2200||!arr_of($values,12,fn($v)=>$v===null||between($v,0,1000000000))||($base!==null&&!between($base,0,1000000)))fail('Invalid measurement data.');
        if(count(array_filter($values,fn($v)=>$v!==null))===0)fail('Enter at least one measured month.');
        // Do not store a partial current/future month as if it were a completed monthly total.
        $monthNow=(new DateTimeImmutable('now',new DateTimeZone('Europe/Stockholm')))->format('Y-m');
        foreach($values as $i=>$v)if($v!==null&&sprintf('%04d-%02d',$year,$i+1)>=$monthNow)fail('Only completed calendar months can be saved.');

        if(query($d,'SELECT 1 FROM measurement_datasets WHERE property_id=? AND name=? AND id<>?',[$pid,$name,$id])->fetchColumn())fail('A dataset with this name already exists.',409);
        $raw=json_encode($values,JSON_THROW_ON_ERROR);
        if($id)query($d,'UPDATE measurement_datasets SET name=?,year=?,readings=?,baseline=?,revision=revision+1,modified_at=CURRENT_TIMESTAMP WHERE property_id=? AND id=?',[$name,$year,$raw,$base,$pid,$id]);
        else{
            if(query($d,'SELECT count(*) FROM measurement_datasets WHERE property_id=?',[$pid])->fetchColumn()>=100)fail('Dataset limit reached.',409);
            query($d,'INSERT INTO measurement_datasets(property_id,name,year,readings,baseline) VALUES(?,?,?,?,?)',[$pid,$name,$year,$raw,$base]);$id=(int)$d->lastInsertId();
        }
        return ['id'=>$id,'datasets'=>measurement_rows($d,$pid)];
    });
}
function weather_history(PDO $d,int $u,array $x): array {
    $pid=int_id($x['property_id']??null);property_owned($d,$u,$pid);
    $c=config_owned($d,$u,int_id($x['configuration_id']??null));
    if((int)$c['property_id']!==$pid)fail('Configuration not found.',404);
    $s=hydrate_energy($d,$pid,json_decode($c['snapshot'],true,64,JSON_THROW_ON_ERROR));$daily=$s['daily']??[];
    $date=function($v){if(!is_string($v)||!preg_match('/^\d{4}-\d{2}-\d{2}$/D',$v))fail('Invalid weather date.');$dt=DateTimeImmutable::createFromFormat('!Y-m-d',$v,new DateTimeZone('UTC'));if(!$dt||$dt->format('Y-m-d')!==$v)fail('Invalid weather date.');return $dt;};
    $a=$date($x['start']??null);$b=$date($x['end']??null);
    if($a>$b||$a->diff($b)->days>400||$b>new DateTimeImmutable('today',new DateTimeZone('UTC')))fail('Invalid historical weather range.');
    if(!rate_allow($d,'weather-history',(string)$u,15,3600))fail('Weather request limit reached. Try later.',429);
    $ctx=stream_context_create(['http'=>['timeout'=>20,'follow_location'=>0,'header'=>"Accept: application/json\r\nUser-Agent: EnergyPlanner/0.5.25\r\n"]]);
    $get=function(string $url,int $max)use($ctx){$raw=@file_get_contents($url,false,$ctx,0,$max+1);if($raw===false||strlen($raw)>$max)fail('Historical weather is unavailable. Try again or import weather CSV.',502);try{return json_decode($raw,true,32,JSON_THROW_ON_ERROR);}catch(JsonException){fail('Invalid weather response.',502);}};
    $coords=preg_split('/\s*[,; ]\s*/',trim($daily['coords']??''));
    if(count($coords)===2&&is_numeric($coords[0])&&is_numeric($coords[1])){[$lat,$lon]=array_map('floatval',$coords);}
    else{
        $postcode=preg_replace('/\s/','',$daily['postcode']??'');
        if(!preg_match('/^[0-9]{5}$/D',$postcode))fail('Save coordinates or a Swedish postcode in Properties first.');
        $p=$get('https://api.zippopotam.us/se/'.$postcode,65536)['places'][0]??null;
        $lat=isset($p['latitude'])?(float)$p['latitude']:NAN;$lon=isset($p['longitude'])?(float)$p['longitude']:NAN;
    }
    if(!between($lat,-90,90)||!between($lon,-180,180))fail('Invalid saved coordinates.');
    // Explicitly private/non-commercial default; deployment can disable online weather.
    if(getenv('ENERGY_WEATHER_MODE')==='disabled')fail('Online weather is disabled. Import an hourly weather CSV.',503);
    if(($x['noncommercial']??false)!==true)fail('Confirm non-commercial weather access or import a CSV.');
    $url='https://archive-api.open-meteo.com/v1/archive?'.http_build_query(['latitude'=>$lat,'longitude'=>$lon,'start_date'=>$a->format('Y-m-d'),'end_date'=>$b->format('Y-m-d'),'hourly'=>'temperature_2m','timezone'=>'GMT','timeformat'=>'unixtime']);
    $r=$get($url,1500000);
    $times=$r['hourly']['time']??null;$temps=$r['hourly']['temperature_2m']??null;
    if(!is_array($times)||!is_array($temps)||count($times)!==count($temps)||count($times)>10000||!count($times))fail('Historical weather has no valid hourly data.',502);
    return ['times'=>$times,'temperatures'=>$temps,'source'=>'Open-Meteo historical weather (reanalysis/model data)'];
}
// Preview is client-side, but only explicitly selected, eligible appliance IDs can be changed.
function calibration_apply(PDO $d,int $u,array $x): array {
    $pid=int_id($x['property_id']??null);property_owned($d,$u,$pid);
    $id=int_id($x['configuration_id']??null);$factor=$x['factor']??null;$ids=$x['appliance_ids']??null;
    if(!between($factor,.5,1.5)||!is_array($ids)||!array_is_list($ids)||!count($ids)||count($ids)>50)fail('Invalid calibration selection.');
    foreach($ids as $key)hw_id($key);
    if(count(array_unique($ids))!==count($ids))fail('Duplicate calibration appliance.');
    return transaction($d,function()use($d,$u,$pid,$id,$factor,$ids,$x){
        $r=config_owned($d,$u,$id);if((int)$r['property_id']!==$pid)fail('Configuration not found.',404);
        $energy=property_energy_state($d,$pid);$apps=appliance_state($d,$pid);
        if(($x['confirm_shared']??null)!==true)fail('Confirm applying calibration to every configuration in the property.',409);
        if($apps['status']==='conflict'||$apps['revision']!==($x['appliances_revision']??null))fail('Property appliances changed in another session. Reload before saving.',409);
        if((int)$r['revision']!==($x['configuration_revision']??null)||$energy['revision']!==($x['property_revision']??null)||$energy['status']==='conflict')fail('Configuration changed. Re-run calibration.',409);
        $snapshot=hydrate_energy($d,$pid,hydrate_rooms($d,$pid,appliance_hydrate($d,$pid,json_decode($r['snapshot'],true,64,JSON_THROW_ON_ERROR))));
        if(($x['rooms']??null)!=$snapshot['rooms'])fail('Rooms changed. Re-run calibration.',409);
        $applied=[];
        foreach($snapshot['data'] as &$a){
            if(!in_array($a['monitorId'],$ids,true))continue;
            $off=($a['scheduleBackground']['enabled']??false)===false&&(($a['periodsEnabled']??false)===false||count($a['periods']??[])===0);
            if(($a['modelKind']??'thermal')!=='thermal'||$a['status']!=='active'||!in_array($a['method'],['pump','resistance','floor'],true)||$off||!in_array(true,$a['months'],true)||!finite($a['scale'])||$a['scale']<=0)fail('Selected appliance is not eligible for calibration.',409);
            $a['scale']=(float)$a['scale']*$factor;$applied[]=$a['monitorId'];
        }unset($a);
        if(count($applied)!==count($ids))fail('Selected appliance is no longer available.',409);
        $snapshot=validate_snapshot($snapshot);
        // No new scenario: shared appliance write backs up every affected configuration.
        $state=appliance_save($d,$u,$pid,$snapshot,$x['appliances_revision']);
        return ['id'=>$id,'appliances_revision'=>$state['revision'],'applied'=>$applied];
    });
}
