<?php
declare(strict_types=1);
// Energy Planner backend. This file must be outside the document root.
const CONFIG_LIMIT = 2097152;
require_once __DIR__.'/defaults.php';
require_once __DIR__.'/limits.php';
require_once __DIR__.'/recovery.php';
require_once __DIR__.'/external-api.php';
require_once __DIR__.'/homewizard.php';
require_once __DIR__.'/demo.php';
require_once __DIR__.'/measurements.php';
require_once __DIR__.'/remote.php';
require_once __DIR__.'/hourly-history.php';
require_once __DIR__.'/categories.php';
require_once __DIR__.'/appliances.php';
// Scoped deployment lock. No global Apache/PHP stop is required.
if(PHP_SAPI!=='cli'){
    $epLock=@fopen('/run/lock/energy-planner-runtime.lock','r');
    if(!$epLock||!flock($epLock,LOCK_SH|LOCK_NB)){http_response_code(503);exit('Energy Planner maintenance');}
    $GLOBALS['energy_runtime_lock']=$epLock;
}
function data_dir(): string { return getenv('ENERGY_DATA_DIR') ?: getenv('HEATING_DATA_DIR') ?: '/var/lib/energy-planner'; }
function db(): PDO {
    static $connections=[];
    // The path comes exclusively from the server-side authenticated session.
    $path=demo_active()?demo_database_path():data_dir().'/energy.sqlite';
    return $connections[$path]??=open_database($path);
}
function open_database(string $path): PDO {
    umask(0077);
    $db = new PDO('sqlite:'.$path, null, null, [PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
    $db->exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;');
    $version=(int)$db->query('PRAGMA user_version')->fetchColumn();
    if ($version===0) { $db->exec('BEGIN IMMEDIATE'); try { if ((int)$db->query('PRAGMA user_version')->fetchColumn()===0) $db->exec(file_get_contents(__DIR__.'/schema.sql')); $db->exec('COMMIT'); } catch(Throwable $e) { $db->exec('ROLLBACK'); throw $e; } }
    if ((int)$db->query('PRAGMA user_version')->fetchColumn() === 1) {
        $db->exec('BEGIN IMMEDIATE');
        try {
            if ((int)$db->query('PRAGMA user_version')->fetchColumn()===1) {
                $db->exec('CREATE TABLE IF NOT EXISTS rooms (property_id INTEGER NOT NULL REFERENCES properties(id) ON DELETE CASCADE, room_key TEXT NOT NULL, name TEXT NOT NULL, length REAL, width REAL, height REAL NOT NULL, doors INTEGER, air_changes REAL, deleted INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(property_id,room_key)); PRAGMA user_version=2;');
            }
            $db->exec('COMMIT');
        } catch(Throwable $e){$db->exec('ROLLBACK');throw $e;}
    }
    if ((int)$db->query('PRAGMA user_version')->fetchColumn() === 2) {
        transaction($db,function()use($db){
            if ((int)$db->query('PRAGMA user_version')->fetchColumn()!==2)return;
            $db->exec('CREATE TABLE IF NOT EXISTS property_energy (property_id INTEGER PRIMARY KEY REFERENCES properties(id) ON DELETE CASCADE, settings TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1, modified_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP); CREATE TABLE IF NOT EXISTS property_energy_backups (id INTEGER PRIMARY KEY AUTOINCREMENT, property_id INTEGER NOT NULL REFERENCES properties(id) ON DELETE CASCADE, settings TEXT NOT NULL, revision INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);');
            foreach($db->query('SELECT id FROM properties')->fetchAll() as $p){$pid=(int)$p['id'];$state=property_energy_state($db,$pid);if($state['status']==='uniform')write_energy($db,$pid,$state['settings'],0);}
            $db->exec('PRAGMA user_version=3');
        });
    }
    if ((int)$db->query('PRAGMA user_version')->fetchColumn() === 3) {
        transaction($db,function()use($db){
            if ((int)$db->query('PRAGMA user_version')->fetchColumn()!==3)return;
            $db->exec("ALTER TABLE users ADD COLUMN language TEXT NOT NULL DEFAULT 'sv' CHECK(language IN ('sv','en')); PRAGMA user_version=4;");
        });
    }
    if ((int)$db->query('PRAGMA user_version')->fetchColumn() === 4) {transaction($db,function()use($db){if((int)$db->query('PRAGMA user_version')->fetchColumn()!==4)return;$db->exec('CREATE TABLE remember_tokens (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, auth_version INTEGER NOT NULL, expires INTEGER NOT NULL); CREATE INDEX remember_expiry ON remember_tokens(expires); PRAGMA user_version=5;');});}
    if ($version < 5 && (int)$db->query('PRAGMA user_version')->fetchColumn() === 5) {
        transaction($db,function()use($db){if((int)$db->query('PRAGMA user_version')->fetchColumn()!==5)return;$db->exec("ALTER TABLE rooms ADD COLUMN windows INTEGER CHECK(windows IS NULL OR (typeof(windows)='integer' AND windows BETWEEN 0 AND 100)); PRAGMA user_version=6;");});
    }
    if ((int)$db->query('PRAGMA user_version')->fetchColumn() === 6) {transaction($db,function()use($db){if((int)$db->query('PRAGMA user_version')->fetchColumn()!==6)return;$db->exec("ALTER TABLE rooms ADD COLUMN thermal_meta TEXT NOT NULL DEFAULT '{}'; PRAGMA user_version=7;");});}
    if ((int)$db->query('PRAGMA user_version')->fetchColumn() === 7) {transaction($db,function()use($db){
        if((int)$db->query('PRAGMA user_version')->fetchColumn()!==7)return;
        $db->exec(file_get_contents(__DIR__.'/homewizard-schema.sql'));
        foreach(query($db,'SELECT id,snapshot FROM configurations')->fetchAll() as $c){
            $s=hw_snapshot_ids(json_decode($c['snapshot'],true,64,JSON_THROW_ON_ERROR));
            query($db,'UPDATE configurations SET snapshot=? WHERE id=?',[json_encode($s,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE),$c['id']]);
        }
    });}
    if ((int)$db->query('PRAGMA user_version')->fetchColumn() === 8) {transaction($db,function()use($db){
        if((int)$db->query('PRAGMA user_version')->fetchColumn()===8)$db->exec(file_get_contents(__DIR__.'/homewizard-history-schema.sql'));
    });}
    if ((int)$db->query('PRAGMA user_version')->fetchColumn() === 9) {transaction($db,function()use($db){
        if((int)$db->query('PRAGMA user_version')->fetchColumn()!==9)return;
        foreach($db->query('SELECT items FROM hw_register') as $row) foreach(json_decode($row['items'],true,64,JSON_THROW_ON_ERROR) as $item)if(($item['source']??null)==='extra')throw new RuntimeException('Run the v0.5.25 installer to migrate legacy appliances.');
        $db->exec(file_get_contents(__DIR__.'/schema-v10.sql'));
    });}
    if ((int)$db->query('PRAGMA user_version')->fetchColumn() === 10) {transaction($db,function()use($db){
        if((int)$db->query('PRAGMA user_version')->fetchColumn()!==10)return;
        $db->exec(file_get_contents(__DIR__.'/schema-v11.sql'));category_migrate_php($db);
    });}
    if ((int)$db->query('PRAGMA user_version')->fetchColumn() === 11) {transaction($db,function()use($db){
        if((int)$db->query('PRAGMA user_version')->fetchColumn()!==11)return;
        $db->exec(file_get_contents(__DIR__.'/schema-v12.sql'));
    });}
    if ((int)$db->query('PRAGMA user_version')->fetchColumn() === 12) {transaction($db,function()use($db){
        if((int)$db->query('PRAGMA user_version')->fetchColumn()!==12)return;
        $db->exec(file_get_contents(__DIR__.'/schema-v13.sql'));
    });}
    if ((int)$db->query('PRAGMA user_version')->fetchColumn() === 13) {transaction($db,function()use($db){
        if((int)$db->query('PRAGMA user_version')->fetchColumn()!==13)return;
        $db->exec(file_get_contents(__DIR__.'/schema-v14.sql'));category_migrate_account_php($db);
    });}
    if ((int)$db->query('PRAGMA user_version')->fetchColumn() === 14) {transaction($db,function()use($db){
        if((int)$db->query('PRAGMA user_version')->fetchColumn()===14)$db->exec(file_get_contents(__DIR__.'/schema-v15.sql'));
    });}
    if ((int)$db->query('PRAGMA user_version')->fetchColumn() !== 15) throw new RuntimeException('Unsupported database schema.');
    return $db;
}
function start_session(): void {
    $secure = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off');
    // The local PHP development server is permitted only on loopback.
    $local = PHP_SAPI === 'cli-server' && in_array($_SERVER['REMOTE_ADDR']??'', ['127.0.0.1','::1'],true);
    if (!$secure && !$local) { http_response_code(403); exit('HTTPS is required.'); }
    ini_set('session.use_strict_mode','1'); ini_set('session.use_only_cookies','1');
    session_name('heating_session');
    $path = rtrim(str_replace('\\','/',dirname($_SERVER['SCRIPT_NAME']??'/priv/energyplanner/index.php')), '/').'/';
    session_set_cookie_params(['lifetime'=>0,'path'=>$path,'secure'=>$secure,'httponly'=>true,'samesite'=>'Lax']);
    session_start();
    if(demo_active()){
        try{demo_database_path();}
        catch(Throwable $ex){demo_remove($_SESSION['demo_token']??null);$_SESSION=[];session_regenerate_id(true);}
    }
    if (isset($_SESSION['uid']) && time()-(int)($_SESSION['last']??0)>7200) { $_SESSION=[]; session_regenerate_id(true); }
    if (isset($_SESSION['uid'])) {
        try { $v=query(db(),'SELECT auth_version FROM users WHERE id=?',[(int)$_SESSION['uid']])->fetchColumn(); }
        catch(Throwable $ex){error_log('Heating session: '.$ex->getMessage());http_response_code(503);exit('Service unavailable.');}
        if($v===false||(int)$v!==(int)($_SESSION['auth_version']??0)){$_SESSION=[];session_regenerate_id(true);}
    }
    if (!isset($_SESSION['uid']) && isset($_COOKIE['heating_remember'])) {try {remember_restore(db());}catch(Throwable $ex){error_log('Heating remember: '.$ex->getMessage());remember_cookie('',time()-3600);}}
    $_SESSION['last']=time();
    $_SESSION['csrf'] ??= bin2hex(random_bytes(32));
    header('Cache-Control: no-store, private'); header('X-Content-Type-Options: nosniff'); header('X-Frame-Options: DENY'); header('Referrer-Policy: no-referrer');
    header("Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
}
function e(string $s): string {return htmlspecialchars($s,ENT_QUOTES|ENT_SUBSTITUTE,'UTF-8');}
function csrf(): string {return $_SESSION['csrf'];}
function csrf_ok(string $value): bool {return hash_equals(csrf(),$value);}
function uid(): int {return (int)($_SESSION['uid']??0);}
function redirect(string $to): never {header('Location: '.$to, true,303); exit;}
function login_user(int $id,string $email,int $version=1): void {session_regenerate_id(true); $_SESSION=['uid'=>$id,'email'=>$email,'auth_version'=>$version,'last'=>time(),'csrf'=>bin2hex(random_bytes(32))];}
function logout_user(): void {if(demo_active()){demo_remove($_SESSION['demo_token']);remember_cookie('',time()-3600);}elseif(isset($_COOKIE['heating_remember']))remember_revoke(db());$_SESSION=[];$p=session_get_cookie_params();setcookie(session_name(),'', ['expires'=>time()-3600,'path'=>$p['path'],'secure'=>$p['secure'],'httponly'=>true,'samesite'=>'Lax']);session_destroy();}
function query(PDO $d,string $sql,array $args=[]): PDOStatement {$q=$d->prepare($sql);$q->execute($args);return $q;}
function transaction(PDO $d, callable $fn): mixed {$d->exec('BEGIN IMMEDIATE');try{$r=$fn();$d->exec('COMMIT');return $r;}catch(Throwable $e){$d->exec('ROLLBACK');throw $e;}}
function rate_allow(PDO $d,string $scope,string $key,int $limit,int $window): bool {
    $key=hash('sha256',$scope.'|'.$key);$now=time();
    return transaction($d,function()use($d,$key,$now,$limit,$window){
        query($d,'DELETE FROM rate_limits WHERE expires <= ?',[$now]);
        $r=query($d,'SELECT attempts FROM rate_limits WHERE bucket=?',[$key])->fetch();
        if($r && (int)$r['attempts'] >= $limit)return false;
        query($d,'INSERT INTO rate_limits(bucket,attempts,expires) VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET attempts=attempts+1',[$key,$now+$window]);return true;
    });
}
function password_valid(string $p): bool {return strlen($p)>=12 && strlen($p)<=72 && !str_contains($p,"\0");}
function registration_enabled(): bool {return (getenv('ENERGY_REGISTRATION') ?: getenv('HEATING_REGISTRATION')) !== 'closed';}
class RequestError extends RuntimeException {public function __construct(string $message,public int $status=400){parent::__construct($message);}}
function fail(string $m,int $status=400): never {throw new RequestError($m,$status);}
function label_value(mixed $v): string {if(!is_string($v)||trim($v)===''||strlen($v)>160||preg_match('/[\x00-\x1f\x7f]/',$v))fail('Enter a name of 1–160 bytes.');return trim($v);}
function int_id(mixed $v): int {if(!is_int($v)||$v<1)fail('Invalid identifier.');return $v;}
function obj(mixed $v): bool {return is_array($v)&&!array_is_list($v);}
function finite(mixed $v): bool {return (is_int($v)||is_float($v))&&is_finite((float)$v);}
function between(mixed $v,float $a,float $b): bool {return finite($v)&&$v>=$a&&$v<=$b;}
function arr_of(mixed $v,int $n,callable $fn): bool {if(!is_array($v)||!array_is_list($v)||count($v)!==$n)return false;foreach($v as $x)if(!$fn($x))return false;return true;}
function bools(mixed $v,int $n): bool {return arr_of($v,$n,'is_bool');}
function blank_num(mixed $v): bool {return $v===''||between($v,-10000000,10000000);}
function validate_snapshot(mixed $c): array {
    if(!obj($c)||!in_array($c['format']??null,['energy-consumption-planner','heating-consumption-planner'],true)||($c['schemaVersion']??null)!==1||($c['scheduleSchema']??null)!==3)fail('Unsupported configuration schema.');
    $w=$c['weather']??null;$t=$c['tariff']??null;$rows=$c['data']??null;
    if(!is_array($rows)||!array_is_list($rows)||count($rows)>200)fail('Invalid appliance list.');
    if(!obj($w)||!arr_of($w['temps']??null,12,fn($x)=>between($x,-50,50))||!arr_of($w['diurnal']??null,12,fn($x)=>between($x,0,20))||!between($w['daily']??null,0,20))fail('Invalid weather parameters.');
    $time=fn($x)=>is_string($x)&&preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d$/D',$x);
    if(!obj($t)||!is_int($t['year']??null)||!between($t['year'],1900,2200)||!$time($t['start']??null)||!$time($t['end']??null)||!bools($t['weekdays']??null,7)||!bools($t['months']??null,12)||!is_string($t['exclusions']??null)||strlen($t['exclusions'])>4000)fail('Invalid tariff parameters.');
    $ui=$c['ui']??['dark'=>false,'viewDay'=>-1];if(!obj($ui)||!is_bool($ui['dark']??null)||!is_int($ui['viewDay']??null)||!between($ui['viewDay'],-1,6))fail('Invalid display settings.');
    foreach($rows as $i=>$r){
        $n='Appliance '.($i+1).': ';if(!obj($r))fail($n.'invalid device settings.');if(!in_array($r['modelKind']??'thermal',['thermal','fixed','cycle','none'],true))fail('Invalid energy model.');if(!in_array($r['thermalMode']??'manual',['manual','room'],true))fail('Invalid thermal room settings.');
        foreach(['standbyWatts'=>[0,10000000],'operatingWatts'=>[0,10000000],'cycleKwh'=>[0,10000],'cycleMinutes'=>[1,1440]] as $key=>$bounds)if(array_key_exists($key,$r)&&$r[$key]!==''&&(!between($r[$key],$bounds[0],$bounds[1])||($key==='cycleMinutes'&&floor($r[$key])!=$r[$key])))fail('Invalid electrical model inputs.');
        foreach(['fixedSchedule'=>true,'cycleSchedule'=>false] as $key=>$fixed)if(array_key_exists($key,$r)){
            $q=$r[$key];if(!obj($q)||!is_array($q['periods']??null)||!array_is_list($q['periods'])||count($q['periods'])>200||($fixed&&!is_bool($q['continuous']??null)))fail('Invalid electrical schedule.');
            foreach($q['periods'] as $p){
                if(!obj($p)||!between($p['start']??null,0,23.75)||fmod($p['start'],.25)!=0||!is_array($p['days']??null)||!array_is_list($p['days'])||count($p['days'])<1||count($p['days'])>7)fail('Invalid electrical schedule.');
                foreach($p['days'] as $day)if(!is_int($day)||$day<0||$day>6)fail('Invalid electrical schedule.');
                if(count(array_unique($p['days']))!==count($p['days'])||($fixed&&(!between($p['end']??null,0,24)||fmod($p['end'],.25)!=0||$p['end']==$p['start']||!between($p['watts']??null,0,10000000))))fail('Invalid electrical schedule.');
            }
        }
        if(!obj($r)||!is_string($r['name']??null)||strlen($r['name'])>500||!in_array($r['status']??null,['active','inactive','unknown','unused','non-electric'],true)||!in_array($r['method']??null,['pump','resistance','floor','wood'],true)||!bools($r['months']??null,12)||!arr_of($r['cop']??null,7,'blank_num'))fail($n.'invalid device settings.');
        $b=$r['scheduleBackground']??null;$ps=$r['periods']??null;
        if(!obj($b)||!is_bool($b['enabled']??null)||!between($b['temp']??null,-30,60)||!is_bool($r['periodsEnabled']??null)||!is_array($ps)||!array_is_list($ps)||count($ps)>200)fail($n.'invalid schedule.');
        foreach($ps as $p){
            if(is_array($p)&&array_key_exists('comment',$p)&&(!is_string($p['comment'])||preg_match('/[\r\n\x{2028}\x{2029}]/u',$p['comment'])!==0))fail($n.'invalid period comment.');
            // Disabled overrides retain their stored values. Keep structural checks to protect the configuration format.
            if(!obj($p)||!between($p['start']??null,-10000000,10000000)||!between($p['end']??null,-10000000,10000000)||!between($p['temp']??null,-10000000,10000000)||!is_array($p['days']??null)||!array_is_list($p['days'])||count($p['days'])>7)fail($n.'invalid period.');
            foreach($p['days'] as $day)if(!is_int($day)||$day<0||$day>6)fail($n.'invalid weekday.');
            if(($r['modelKind']??'thermal')==='thermal'&&$r['periodsEnabled']&&(!between($p['start'],0,23.75)||!between($p['end'],0,24)||$p['start']==$p['end']||fmod($p['start'],.25)!=0||fmod($p['end'],.25)!=0||!between($p['temp'],-30,60)||count($p['days'])<1))fail($n.'invalid period.');
        }
        if(!in_array($r['backgroundMode']??null,['outdoor','fixed'],true))fail($n.'invalid background mode.');
        foreach(['power','duty','loss','mass','gain','scale','ambient','exposure','backgroundTemp'] as $k)if(!blank_num($r[$k]??null))fail($n.'invalid '.$k.'.');
        if(array_key_exists('modelDetails',$r)&&(!is_string($r['modelDetails'])||strlen($r['modelDetails'])>20000||preg_match_all('/./us',$r['modelDetails'])>5000))fail($n.'invalid model details.');
        foreach(['notes','schedule'] as $k)if(!is_string($r[$k]??null)||strlen($r[$k])>20000)fail($n.'invalid notes.');
    }
    $rooms=$c['rooms']??[];if(!is_array($rooms)||!array_is_list($rooms)||count($rooms)>200)fail('Invalid room list.');
    $keys=[];$clean=[];foreach($rooms as $room){$room=validate_room($room);if(isset($keys[$room['id']]))fail('Duplicate room identifier.');$keys[$room['id']]=true;$clean[]=$room;}
    foreach($rows as $r){$key=$r['roomId']??'';if(!is_string($key)||($key!==''&&!isset($keys[$key])))fail('Invalid appliance room assignment.');}
    validate_room_links($clean);$c['thermalDefaults']=thermal_defaults($c['thermalDefaults']??null);$c['rooms']=$clean;$c['ui']=$ui;unset($c['daily']['elSupport']);return hw_snapshot_ids($c);
}
function property_owned(PDO $d,int $user,int $id): array {$r=query($d,'SELECT * FROM properties WHERE id=? AND user_id=?',[$id,$user])->fetch();if(!$r)fail('Property not found.',404);return $r;}
function config_owned(PDO $d,int $user,int $id): array {$r=query($d,'SELECT c.*,p.user_id FROM configurations c JOIN properties p ON p.id=c.property_id WHERE c.id=? AND p.user_id=?',[$id,$user])->fetch();if(!$r)fail('Configuration not found.',404);return $r;}
// Store only the ID of an explicitly opened or saved configuration; never the working draft.
function last_configuration(PDO $d,int $user): ?int {
    $id=query($d,'SELECT a.configuration_id FROM account_last_configuration a JOIN configurations c ON c.id=a.configuration_id JOIN properties p ON p.id=c.property_id WHERE a.user_id=? AND p.user_id=?',[$user,$user])->fetchColumn();
    return $id===false?null:(int)$id;
}
function remember_configuration(PDO $d,int $user,int $id): void {
    config_owned($d,$user,$id);
    query($d,'INSERT INTO account_last_configuration(user_id,configuration_id) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET configuration_id=excluded.configuration_id',[$user,$id]);
}

function backup_config(PDO $d,int $user,array $r,string $reason): void {query($d,'INSERT INTO configuration_backups(user_id,property_id,original_id,name,snapshot,revision,reason) VALUES(?,?,?,?,?,?,?)',[$user,$r['property_id'],$r['id'],$r['name'],$r['snapshot'],$r['revision'],$reason]);}

// Property-level room catalogue. Stable keys travel in configuration exports.
function room_key(mixed $v): string {if(!is_string($v)||!preg_match('/^[A-Za-z0-9_-]{1,80}$/D',$v))fail('Invalid room identifier.');return $v;}
function thermal_options(): array {return ['insulation'=>['poor','normal','good','verygood'],'construction'=>['light','medium','heavy'],'exposure'=>['low','normal','high'],'ventilation'=>['natural','f','ft','fx','ftx','hybrid','mixed','unknown','mechanical']];}
function thermal_defaults(mixed $v): array {$out=['insulation'=>'normal','construction'=>'medium','exposure'=>'normal','ventilation'=>'natural','airChanges'=>0.5,'heatRecovery'=>70];if($v===null)return $out;if(!obj($v))fail('Invalid thermal room settings.');foreach(thermal_options() as $k=>$values){if(!in_array($v[$k]??null,$values,true))fail('Invalid thermal room settings.');$out[$k]=$v[$k];}foreach(['airChanges'=>20,'heatRecovery'=>100] as $k=>$max){if(!array_key_exists($k,$v))continue;$n=$v[$k];if((!is_int($n)&&!is_float($n))||!is_finite($n)||$n<0||$n>$max)fail('Invalid thermal room settings.');$out[$k]=$n;}return $out;}
function room_meta(array $r): string {return json_encode(['members'=>$r['members'],'thermal'=>$r['thermal'],'notes'=>$r['notes']??'','locationGroup'=>$r['locationGroup']??''],JSON_THROW_ON_ERROR);}
function validate_room_links(array $rooms): void {$by=array_column($rooms,null,'id');foreach($rooms as $r)foreach($r['members']??[] as $id){if($id===$r['id']||!isset($by[$id])||!empty($by[$id]['members']))fail('Combined spaces must contain distinct existing individual rooms.');}}
function validate_room(mixed $r): array {
    if(!obj($r))fail('Invalid room.');
    $id=room_key($r['id']??null);$name=label_value($r['name']??null);
    $l=$r['length']??null;$w=$r['width']??null;$h=$r['height']??null;$doors=$r['doors']??null;$windows=$r['windows']??null;$ach=$r['airChanges']??null;
    if(($l!==null&&!between($l,.1,100))||($w!==null&&!between($w,.1,100))||!between($h,.1,30)||($doors!==null&&(!is_int($doors)||!between($doors,0,100)))||($windows!==null&&(!is_int($windows)||!between($windows,0,100)))||($ach!==null&&!between($ach,0,20)))fail('Invalid room dimensions, door or window count, or ventilation rate.');
    $members=$r['members']??[];if(!is_array($members)||!array_is_list($members)||count($members)>200||(count($members)>0&&count($members)<2))fail('Combined spaces must contain distinct existing individual rooms.');foreach($members as $key)room_key($key);if(count(array_unique($members))!==count($members)||in_array($id,$members,true))fail('Combined spaces must contain distinct existing individual rooms.');$thermal=$r['thermal']??[];if(!is_array($thermal)||($thermal!==[]&&!obj($thermal)))fail('Invalid thermal room settings.');$clean=[];foreach(thermal_options() as $k=>$values){$v=$thermal[$k]??'inherit';if($v!=='inherit'&&!in_array($v,$values,true))fail('Invalid thermal room settings.');$clean[$k]=$v;}$notes=$r['notes']??'';if(!is_string($notes)||strlen($notes)>20000)fail('Invalid room notes.');$location=$r['locationGroup']??'';if(!is_string($location)||strlen($location)>160||preg_match('/[\x00-\x1f\x7f]/',$location))fail('Invalid location group.');$location=trim($location);return ['notes'=>$notes,'locationGroup'=>$location,'id'=>$id,'name'=>$name,'length'=>$l,'width'=>$w,'height'=>$h,'doors'=>$doors,'windows'=>$windows,'airChanges'=>$ach,'members'=>$members,'thermal'=>$clean];
}
function rooms_for(PDO $d,int $pid): array {
    $rows=query($d,'SELECT room_key AS id,name,length,width,height,doors,windows,air_changes AS airChanges,thermal_meta FROM rooms WHERE property_id=? AND deleted=0 ORDER BY name COLLATE NOCASE,room_key',[$pid])->fetchAll();
    return array_map(fn($r)=>validate_room(array_replace($r,json_decode($r['thermal_meta'],true,64,JSON_THROW_ON_ERROR))),$rows);
}
function insert_room(PDO $d,int $pid,array $r): void {
    query($d,'INSERT INTO rooms(property_id,room_key,name,length,width,height,doors,windows,air_changes,thermal_meta) VALUES(?,?,?,?,?,?,?,?,?,?)',[$pid,$r['id'],$r['name'],$r['length'],$r['width'],$r['height'],$r['doors'],$r['windows'],$r['airChanges'],room_meta($r)]);
}
function merge_rooms(PDO $d,int $pid,array $rooms): void {
    foreach($rooms as $r){$exists=query($d,'SELECT 1 FROM rooms WHERE property_id=? AND room_key=?',[$pid,$r['id']])->fetchColumn();if($exists===false)insert_room($d,$pid,$r);}
    validate_room_links(rooms_for($d,$pid));if(count(rooms_for($d,$pid))>200)fail('A property can contain at most 200 rooms.');
}
function hydrate_rooms(PDO $d,int $pid,array $snap): array {
    $snap['rooms']=rooms_for($d,$pid);$keys=array_fill_keys(array_column($snap['rooms'],'id'),true);
    foreach($snap['data'] as &$r){if(!empty($r['roomId'])&&!isset($keys[$r['roomId']]))$r['roomId']='';}unset($r);
    return $snap;
}
function save_rooms_snapshot(PDO $d,int $pid,array $snap): array {merge_rooms($d,$pid,$snap['rooms']??[]);return hydrate_rooms($d,$pid,$snap);}

// Property energy settings: canonical values, optimistic concurrency, revision history.
function energy_settings(array $s): array {
    $w=$s['weather']??null;$t=$s['tariff']??null;$x=$s['daily']??[];
    if(!obj($w)||!arr_of($w['temps']??null,12,fn($v)=>between($v,-50,50))||!arr_of($w['diurnal']??null,12,fn($v)=>between($v,0,20))||!between($w['daily']??null,0,20))fail('Invalid property climate.');
    $time=fn($v)=>is_string($v)&&preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d$/D',$v);
    if(!obj($t)||!is_int($t['year']??null)||!between($t['year'],1900,2200)||!$time($t['start']??null)||!$time($t['end']??null)||!bools($t['weekdays']??null,7)||!bools($t['months']??null,12)||!is_string($t['exclusions']??null)||strlen($t['exclusions'])>4000)fail('Invalid property tariff.');
    if(!is_array($x))fail('Invalid property energy rates.');$daily=[];
    foreach(['postcode','coords','zone'] as $k)if(isset($x[$k])){if(!is_string($x[$k])||strlen($x[$k])>100)fail('Invalid location.');$daily[$k]=$x[$k];}
    if(isset($daily['zone'])&&!in_array($daily['zone'],['','SE1','SE2','SE3','SE4'],true))fail('Invalid electricity price area.');
    foreach(['high','low','markup','energyTax'] as $k)if(isset($x[$k])){if(!between($x[$k],$k==='markup'?-100000:0,100000))fail('Invalid rate: '.$k);$daily[$k]=$x[$k];}
    if(isset($x['tariffVat'])){if(!is_bool($x['tariffVat']))fail('Invalid energy setting.');$daily['tariffVat']=$x['tariffVat'];}
    // Legacy taxIsManual is accepted but ignored. Preserve actual rates, including zero; do not invent missing ones.
    return ['thermalDefaults'=>thermal_defaults($s['thermalDefaults']??null),'weather'=>['temps'=>$w['temps'],'daily'=>$w['daily'],'diurnal'=>$w['diurnal']],'tariff'=>array_intersect_key($t,array_flip(['year','start','end','weekdays','months','exclusions'])),'daily'=>$daily];
}
function property_energy_state(PDO $d,int $pid): array {
    $r=query($d,'SELECT settings,revision FROM property_energy WHERE property_id=?',[$pid])->fetch();
    if($r)return ['status'=>'saved','revision'=>(int)$r['revision'],'settings'=>energy_settings(json_decode($r['settings'],true,64,JSON_THROW_ON_ERROR))];
    $candidates=[];$first=null;$different=false;
    foreach(query($d,'SELECT id,name,snapshot FROM configurations WHERE property_id=? ORDER BY id',[$pid])->fetchAll() as $c){
        $s=energy_settings(json_decode($c['snapshot'],true,64,JSON_THROW_ON_ERROR));
        $candidates[]=['id'=>(int)$c['id'],'name'=>$c['name']];if($first===null)$first=$s;elseif($s!=$first)$different=true;
    }
    if($different)return ['status'=>'conflict','revision'=>0,'candidates'=>$candidates];
    return $first===null?['status'=>'empty','revision'=>0]:['status'=>'uniform','revision'=>0,'settings'=>$first];
}
function write_energy(PDO $d,int $pid,array $s,int $revision): array {
    $row=query($d,'SELECT settings,revision FROM property_energy WHERE property_id=?',[$pid])->fetch();
    $actual=$row?(int)$row['revision']:0;
    if($actual!==$revision)fail('Property settings changed in another session. Reload before saving.',409);
    if($row&&energy_settings(json_decode($row['settings'],true,64,JSON_THROW_ON_ERROR))==$s)return ['status'=>'saved','revision'=>$actual,'settings'=>$s];
    $raw=json_encode($s,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE);
    if($row){query($d,'INSERT INTO property_energy_backups(property_id,settings,revision) VALUES(?,?,?)',[$pid,$row['settings'],$actual]);query($d,'UPDATE property_energy SET settings=?,revision=revision+1,modified_at=CURRENT_TIMESTAMP WHERE property_id=?',[$raw,$pid]);}
    else query($d,'INSERT INTO property_energy(property_id,settings) VALUES(?,?)',[$pid,$raw]);
    return ['status'=>'saved','revision'=>$actual+1,'settings'=>$s];
}
function save_energy_snapshot(PDO $d,int $pid,array $snap,mixed $revision): array {
    $state=property_energy_state($d,$pid);if($state['status']==='conflict')fail('Resolve conflicting legacy property settings first.',409);
    if(!is_int($revision)||$revision<0)fail('Property revision required. Reload the dashboard.',409);
    return write_energy($d,$pid,energy_settings($snap),$revision);
}
function hydrate_energy(PDO $d,int $pid,array $snap): array {
    $state=property_energy_state($d,$pid);if(isset($state['settings']))$snap=array_replace($snap,$state['settings']);
    // Date range is a browser preference, not property or configuration data.
    unset($snap['daily']['range'],$snap['daily']['elSupport']);return $snap;
}

// Persistent login: independent random bearer token, only hash stored, fixed 30-day expiry.
function remember_cookie(string $value,int $expires): void { $p=session_get_cookie_params();setcookie('heating_remember',$value,['expires'=>$expires,'path'=>$p['path'],'secure'=>$p['secure'],'httponly'=>true,'samesite'=>'Lax']); }
function remember_revoke(PDO $d): void { $v=$_COOKIE['heating_remember']??'';if(is_string($v)&&preg_match('/^[a-f0-9]{64}$/D',$v))query($d,'DELETE FROM remember_tokens WHERE token_hash=?',[hash('sha256',$v)]);remember_cookie('',time()-3600);unset($_COOKIE['heating_remember']); }
function remember_issue(PDO $d,int $user,int $version): void { remember_revoke($d);$token=bin2hex(random_bytes(32));$expiry=time()+30*86400;query($d,'DELETE FROM remember_tokens WHERE expires<=?',[time()]);query($d,'INSERT INTO remember_tokens(token_hash,user_id,auth_version,expires) VALUES(?,?,?,?)',[hash('sha256',$token),$user,$version,$expiry]);remember_cookie($token,$expiry); }
function remember_restore(PDO $d): void { $v=$_COOKIE['heating_remember']??'';if(!is_string($v)||!preg_match('/^[a-f0-9]{64}$/D',$v)){remember_cookie('',time()-3600);return;}$u=query($d,'SELECT u.id,u.email,u.auth_version FROM remember_tokens t JOIN users u ON u.id=t.user_id WHERE t.token_hash=? AND t.expires>? AND t.auth_version=u.auth_version',[hash('sha256',$v),time()])->fetch();if(!$u){remember_revoke($d);return;}login_user((int)$u['id'],$u['email'],(int)$u['auth_version']); }

function climate_lookup(string $code): array {
    $path=__DIR__.'/smhi-stations.json';if(!is_file($path))fail('SMHI station data is not installed. Contact the administrator.',503);
    $stations=json_decode(file_get_contents($path),true,64,JSON_THROW_ON_ERROR);
    $place=external_fetch('https://api.zippopotam.us/se/'.$code);$p=$place['places'][0]??null;
    if(!$p||!is_numeric($p['latitude']??null)||!is_numeric($p['longitude']??null))fail('Postcode lookup failed.',502);
    $lat=(float)$p['latitude'];$lon=(float)$p['longitude'];if($lat<55||$lat>70||$lon<10||$lon>25)fail('Postcode lookup failed.',502);
    $best=null;$min=INF;foreach($stations as $s){if(!is_numeric($s['lat']??null)||!is_numeric($s['lon']??null)||!arr_of($s['temps']??null,12,fn($v)=>between($v,-50,50))||!is_string($s['name']??null))continue;$a=sin(deg2rad($s['lat']-$lat)/2)**2+cos(deg2rad($lat))*cos(deg2rad($s['lat']))*sin(deg2rad($s['lon']-$lon)/2)**2;$dist=6371*2*asin(sqrt(min(1,$a)));if($dist<$min){$min=$dist;$best=$s;}}
    if(!$best||$min>100)fail('No complete SMHI station within 100 km.',404);return ['station'=>$best['name'],'distance'=>round($min,1),'temps'=>$best['temps']];
}
