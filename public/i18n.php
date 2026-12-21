<?php
declare(strict_types=1);
function hp_release_version(): string {
    static $version=null;
    if($version===null){$src=file_get_contents(__DIR__.'/version.js');if(!preg_match("/ENERGY_PLANNER_VERSION = '([0-9]+\.[0-9]+\.[0-9]+)'/",$src,$m))throw new RuntimeException('Invalid application version.');$version=$m[1];}
    return $version;
}
function hp_language(mixed $v): ?string {return is_string($v)&&in_array($v,['sv','en'],true)?$v:null;}
function hp_marker(string $text): string {
    static $index=null;
    if($index===null){$index=[];$dict=json_decode(file_get_contents(__DIR__.'/translations.json'),true,512,JSON_THROW_ON_ERROR);foreach($dict as $key=>$entry)$index[$entry['en']]=$key;}
    return isset($index[$text])?"\u{E100}".$index[$text]."\u{E101}":$text;
}
function hp_user_language(PDO $d,int $user): string {return hp_language(query($d,'SELECT language FROM users WHERE id=?',[$user])->fetchColumn())??'sv';}
