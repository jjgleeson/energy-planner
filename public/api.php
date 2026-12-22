<?php
declare(strict_types=1);
require (getenv('ENERGY_CODE_DIR') ?: getenv('HEATING_CODE_DIR') ?: '/usr/local/share/energy-planner').'/bootstrap.php';
require __DIR__.'/i18n.php';
start_session();header('Content-Type: application/json; charset=utf-8');
function respond(array $r,int $status=200): never {http_response_code($status);echo json_encode($r,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE);exit;}
try {
    $u=uid();if(!$u)fail('Sign in again.',401);
    if($_SERVER['REQUEST_METHOD']!=='POST')fail('POST required.',405);
    if(!csrf_ok($_SERVER['HTTP_X_CSRF_TOKEN']??''))fail('Session expired. Reload and sign in again.',403);
    if(!str_starts_with($_SERVER['CONTENT_TYPE']??'','application/json'))fail('JSON required.',415);
    $raw=file_get_contents('php://input',false,null,0,CONFIG_LIMIT+1);if(strlen($raw)>CONFIG_LIMIT)fail('Configuration exceeds 2 MB.',413);
    try{$x=json_decode($raw,true,64,JSON_THROW_ON_ERROR);}catch(JsonException){fail('Invalid JSON.');}
    if(!obj($x))fail('Invalid request.');$d=db();$action=$x['action']??'';
    if(demo_active()&&($action==='hw_connect'||(is_string($action)&&str_starts_with($action,'hw_export_'))))fail('HomeWizard connection and exports are disabled in Demo.',403);
    if(is_string($action)&&str_starts_with($action,'category_'))respond(category_dispatch($d,$u,$x,$action));
    if($action==='calibration_create')fail('Reload the dashboard before applying calibration.',409);
    if($action==='calibration_apply')respond(calibration_apply($d,$u,$x));
    if($action==='external_data'){
        session_write_close(); // authenticated/CSRF-checked above; allow parallel data requests
        respond(['data'=>external_fetch($x['url']??null)]);
    }
    if($action==='weather_history')respond(weather_history($d,$u,$x));
    if($action==='remote_export')remote_export($d,$u,$x);
    if(is_string($action)&&str_starts_with($action,'remote_'))respond(remote_dispatch($d,$u,$x,$action));
    if(is_string($action)&&str_starts_with($action,'measurement_'))respond(measurement_dispatch($d,$u,$x,$action));
    if($action==='hw_hourly')respond(hw_hourly($d,$u,$x));
    if(is_string($action)&&str_starts_with($action,'hw_export_')){require_once (getenv('ENERGY_CODE_DIR') ?: getenv('HEATING_CODE_DIR') ?: '/usr/local/share/energy-planner').'/homewizard-export.php';respond(hw_export_dispatch($d,$u,$x,$action));}
    if(is_string($action)&&str_starts_with($action,'hw_'))respond(hw_dispatch($d,$u,$x,$action));
    switch($action){
        case 'climate_lookup':
            $code=$x['postcode']??'';if(!is_string($code)||!preg_match('/^[0-9]{5}$/D',$code))fail('Enter a valid five-digit Swedish postcode.');if(!rate_allow($d,'climate-lookup',(string)$u,20,3600))fail('Climate lookup failed. Existing values are unchanged.',429);respond(climate_lookup($code));
        case 'language_set':
            $language=hp_language($x['language']??null);if($language===null)fail('Invalid language.');
            query($d,'UPDATE users SET language=? WHERE id=?',[$language,$u]);respond(['language'=>$language]);
        case 'list':
            $properties=query($d,'SELECT id,name FROM properties WHERE user_id=? ORDER BY name',[$u])->fetchAll();
            $configs=query($d,'SELECT c.id,c.property_id,c.name,c.revision,c.modified_at FROM configurations c JOIN properties p ON p.id=c.property_id WHERE p.user_id=? ORDER BY c.name',[$u])->fetchAll();
            $backups=query($d,'SELECT b.id,b.property_id,b.name,b.revision,b.reason,b.created_at FROM configuration_backups b JOIN properties p ON p.id=b.property_id WHERE b.user_id=? AND p.user_id=? ORDER BY b.id DESC',[$u,$u])->fetchAll();
            foreach($properties as &$p){$p['rooms']=rooms_for($d,(int)$p['id']);$p['energy']=property_energy_state($d,(int)$p['id']);$p['categories']=category_state($d,(int)$p['id']);$p['appliances']=appliance_state($d,(int)$p['id']);}unset($p);
            respond(['properties'=>$properties,'configs'=>$configs,'backups'=>$backups,'last_configuration_id'=>last_configuration($d,$u)]);
        case 'configuration_select':
            $id=int_id($x['id']??null);transaction($d,function()use($d,$u,$id){remember_configuration($d,$u,$id);});respond(['last_configuration_id'=>$id]);
        case 'property_create':
            $name=label_value($x['name']??null);$id=account_transaction($d,$u,function()use($d,$u,$name){query($d,'INSERT INTO properties(user_id,name) VALUES(?,?)',[$u,$name]);$pid=(int)$d->lastInsertId();write_energy($d,$pid,energy_settings(new_property_settings()),0);return $pid;});respond(['id'=>$id],201);
        case 'property_rename':
            $id=int_id($x['id']??null);$name=label_value($x['name']??null);property_owned($d,$u,$id);query($d,'UPDATE properties SET name=? WHERE id=? AND user_id=?',[$name,$id,$u]);respond(['ok'=>true]);
        case 'property_energy_save':
            $pid=int_id($x['property_id']??null);property_owned($d,$u,$pid);if(!obj($x['settings']??null))fail('Invalid property settings.');$settings=energy_settings($x['settings']);$revision=$x['property_revision']??null;
            $result=account_transaction($d,$u,fn()=>save_energy_snapshot($d,$pid,$settings,$revision));respond(['energy'=>$result]);
        case 'property_energy_resolve':
            $pid=int_id($x['property_id']??null);property_owned($d,$u,$pid);$cid=int_id($x['configuration_id']??null);
            $result=account_transaction($d,$u,function()use($d,$pid,$cid,$u){if(property_energy_state($d,$pid)['status']!=='conflict')fail('Conflict has already been resolved. Reload.',409);$r=config_owned($d,$u,$cid);if((int)$r['property_id']!==$pid)fail('Configuration not found.',404);return write_energy($d,$pid,energy_settings(json_decode($r['snapshot'],true,64,JSON_THROW_ON_ERROR)),0);});respond(['energy'=>$result]);
        case 'room_upsert':
            $pid=int_id($x['property_id']??null);property_owned($d,$u,$pid);$room=validate_room($x['room']??null);
            $rooms=account_transaction($d,$u,function()use($d,$pid,$room){
                $row=query($d,'SELECT deleted FROM rooms WHERE property_id=? AND room_key=?',[$pid,$room['id']])->fetch();
                if($row && (int)$row['deleted'])fail('This room was deleted. Create a new room instead.',409);
                if($row)query($d,'UPDATE rooms SET name=?,length=?,width=?,height=?,doors=?,windows=?,air_changes=?,thermal_meta=? WHERE property_id=? AND room_key=?',[$room['name'],$room['length'],$room['width'],$room['height'],$room['doors'],$room['windows'],$room['airChanges'],room_meta($room),$pid,$room['id']]);
                else insert_room($d,$pid,$room);
                $rooms=rooms_for($d,$pid);validate_room_links($rooms);if(count($rooms)>200)fail('A property can contain at most 200 rooms.');return $rooms;
            });respond(['rooms'=>$rooms]);
        case 'room_delete':
            $pid=int_id($x['property_id']??null);property_owned($d,$u,$pid);$key=room_key($x['room_id']??null);
            $rooms=account_transaction($d,$u,function()use($d,$pid,$key){
                foreach(rooms_for($d,$pid) as $r)if(in_array($key,$r['members'],true))fail('Remove this room from combined spaces before deleting or converting it.',409);$q=query($d,'UPDATE rooms SET deleted=1 WHERE property_id=? AND room_key=? AND deleted=0',[$pid,$key]);if(!$q->rowCount())fail('Room not found.',404);return rooms_for($d,$pid);
            });respond(['rooms'=>$rooms]);
        case 'appliances_resolve':
            $pid=int_id($x['property_id']??null);$cid=int_id($x['configuration_id']??null);property_owned($d,$u,$pid);
            $result=account_transaction($d,$u,function()use($d,$pid,$cid,$u,$x){
                $r=config_owned($d,$u,$cid);if((int)$r['property_id']!==$pid)fail('Configuration not found.',404);
                if(appliance_state($d,$pid)['status']!=='conflict'||($x['revision']??null)!==(int)$r['revision'])fail('Configuration changed. Reload before saving.',409);
                $snap=validate_snapshot(hydrate_rooms($d,$pid,json_decode($r['snapshot'],true,64,JSON_THROW_ON_ERROR)));
                return appliance_write($d,$u,$pid,$snap['data'],0,$cid,true);
            });respond(['appliances'=>$result]);
        case 'load':
            $r=config_owned($d,$u,int_id($x['id']??null));respond(['id'=>(int)$r['id'],'property_id'=>(int)$r['property_id'],'name'=>$r['name'],'revision'=>(int)$r['revision'],'energy'=>property_energy_state($d,(int)$r['property_id']),'categories'=>category_state($d,(int)$r['property_id']),'appliances'=>appliance_state($d,(int)$r['property_id']),'snapshot'=>hydrate_energy($d,(int)$r['property_id'],hydrate_rooms($d,(int)$r['property_id'],appliance_hydrate($d,(int)$r['property_id'],json_decode($r['snapshot'],true,64,JSON_THROW_ON_ERROR))))]);
        case 'create':
            $pid=int_id($x['property_id']??null);$name=label_value($x['name']??null);$snap=validate_snapshot($x['snapshot']??null);
            property_owned($d,$u,$pid);$result=account_transaction($d,$u,function()use($d,$u,$pid,$name,$snap,$x){$energy=save_energy_snapshot($d,$pid,$snap,$x['property_revision']??null);$snap=array_replace($snap,$energy['settings']);$snap=save_rooms_snapshot($d,$pid,$snap);$cat=category_commit_drafts($d,$pid,$snap);$snap=$cat['snapshot'];$apps=appliance_save($d,$u,$pid,$snap,$x['appliances_revision']??null);query($d,'INSERT INTO configurations(property_id,name,snapshot) VALUES(?,?,?)',[$pid,$name,appliance_encode($snap)]);$newId=(int)$d->lastInsertId();remember_configuration($d,$u,$newId);return ['id'=>$newId,'property_id'=>$pid,'name'=>$name,'revision'=>1,'snapshot'=>$snap,'energy'=>$energy,'categories'=>$cat['state'],'appliances'=>$apps];});respond($result,201);
        case 'save':case 'rename':case 'delete':
            $id=int_id($x['id']??null);$revision=int_id($x['revision']??null);
            $snap=$action==='save'?validate_snapshot($x['snapshot']??null):null;
            $name=$action==='rename'?label_value($x['name']??null):null;
            $result=account_transaction($d,$u,function()use($d,$u,$id,$revision,$action,$snap,$name,$x){
                $r=config_owned($d,$u,$id);if((int)$r['revision']!==$revision)fail('This configuration changed in another session. Reload it or save your changes as a new configuration.',409);
                backup_config($d,$u,$r,$action);
                if($action==='delete'){$pid=(int)$r['property_id'];$app=appliance_state($d,$pid);if($app['status']==='uniform')appliance_write($d,$u,$pid,$app['items'],0,$id);query($d,'DELETE FROM configurations WHERE id=?',[$id]);return ['ok'=>true];}
                if($action==='save'){$energy=save_energy_snapshot($d,(int)$r['property_id'],$snap,$x['property_revision']??null);$snap=array_replace($snap,$energy['settings']);$snap=save_rooms_snapshot($d,(int)$r['property_id'],$snap);$cat=category_commit_drafts($d,(int)$r['property_id'],$snap);$snap=$cat['snapshot'];$apps=appliance_save($d,$u,(int)$r['property_id'],$snap,$x['appliances_revision']??null,$id);query($d,'UPDATE configurations SET snapshot=?, revision=revision+1, modified_at=CURRENT_TIMESTAMP WHERE id=?',[appliance_encode($snap),$id]);}
                else query($d,'UPDATE configurations SET name=?, revision=revision+1, modified_at=CURRENT_TIMESTAMP WHERE id=?',[$name,$id]);
                if($action==='save')remember_configuration($d,$u,$id);
                return ['id'=>$id,'property_id'=>(int)$r['property_id'],'name'=>$name??$r['name'],'revision'=>$revision+1]+($action==='save'?['snapshot'=>$snap,'energy'=>$energy,'categories'=>$cat['state'],'appliances'=>$apps]:[]);
            });respond($result);
        case 'backup_delete':
            $id=int_id($x['id']??null);$pid=int_id($x['property_id']??null);property_owned($d,$u,$pid);
            $q=query($d,'DELETE FROM configuration_backups WHERE id=? AND property_id=? AND user_id=?',[$id,$pid,$u]);if(!$q->rowCount())fail('Backup not found.',404);respond(['ok'=>true]);
        case 'restore':
            $id=int_id($x['id']??null);$name=label_value($x['name']??null);
            $r=query($d,'SELECT b.* FROM configuration_backups b JOIN properties p ON p.id=b.property_id WHERE b.id=? AND b.user_id=? AND p.user_id=?',[$id,$u,$u])->fetch();if(!$r)fail('Backup not found.',404);
            $result=account_transaction($d,$u,function()use($d,$u,$r,$name){$snap=category_strip_drafts(validate_snapshot(hydrate_rooms($d,(int)$r['property_id'],json_decode($r['snapshot'],true,64,JSON_THROW_ON_ERROR))));$snap=appliance_restore($d,$u,(int)$r['property_id'],$snap);query($d,'INSERT INTO configurations(property_id,name,snapshot) VALUES(?,?,?)',[$r['property_id'],$name,appliance_encode($snap)]);return ['id'=>(int)$d->lastInsertId(),'property_id'=>(int)$r['property_id'],'name'=>$name,'revision'=>1];});respond($result,201);
        default: fail('Unknown action.');
    }
}catch(RequestError $e){respond(['error'=>$e->getMessage()],$e->status);}catch(PDOException $e){if($e->getCode()==='23000')respond(['error'=>'That name already exists. Choose a different name.'],409);error_log('Heating API: '.$e->getMessage());respond(['error'=>'Database operation failed. Existing data was not intentionally replaced.'],500);}catch(Throwable $e){error_log('Heating API: '.$e->getMessage());respond(['error'=>'Service unavailable. Contact the administrator.'],500);}
