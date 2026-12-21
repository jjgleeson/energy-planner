<?php
declare(strict_types=1);
require (getenv('ENERGY_CODE_DIR') ?: getenv('HEATING_CODE_DIR') ?: '/usr/local/share/energy-planner').'/bootstrap.php';
header('Content-Type: application/json; charset=utf-8');header('Cache-Control: no-store');
try{
    if($_SERVER['REQUEST_METHOD']!=='POST')fail('POST required.',405);
    // Do not trust a caller-supplied forwarding header.
    if(($_SERVER['HTTPS']??'')!=='on'&&($_SERVER['HTTPS']??'')!=='1')fail('HTTPS required.',403);
    if(!str_starts_with($_SERVER['CONTENT_TYPE']??'','application/json'))fail('JSON required.',415);
    $token=$_SERVER['HTTP_X_ENERGY_DEVICE_TOKEN']??'';
    if(!is_string($token)||!preg_match('/^[a-f0-9]{64}$/D',$token))fail('Invalid connector token.',401);
    $raw=file_get_contents('php://input',false,null,0,131073);if(strlen($raw)>131072)fail('Payload too large.',413);
    try{$x=json_decode($raw,true,32,JSON_THROW_ON_ERROR);}catch(JsonException){fail('Invalid JSON.');}
    if(!obj($x))fail('Invalid payload.');
    // No browser session, cookie or client-provided property ID is involved.
    echo json_encode(remote_ingest(open_database(data_dir().'/energy.sqlite'),$token,$x),JSON_THROW_ON_ERROR);
}catch(RequestError $e){http_response_code($e->status);echo json_encode(['error'=>$e->getMessage()]);}
catch(Throwable $e){http_response_code(503);echo '{"error":"Service unavailable."}';}
