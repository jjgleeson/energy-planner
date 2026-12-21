<?php
declare(strict_types=1);
// A single private source of NEW-record defaults. Never merge these into saved settings.
function planner_defaults(): array {
    static $defaults=null;
    if($defaults===null){
        $defaults=json_decode(file_get_contents(__DIR__.'/defaults.json'),true,64,JSON_THROW_ON_ERROR);
        foreach(['property','space','appliance','categories'] as $key)if(!is_array($defaults[$key]??null))throw new RuntimeException('Invalid planner defaults.');
    }
    return $defaults;
}
function new_property_settings(): array {
    $settings=planner_defaults()['property'];
    $settings['tariff']['year']=(int)(new DateTimeImmutable('now',new DateTimeZone('Europe/Stockholm')))->format('Y');
    return $settings;
}
function planner_client_defaults_json(): string {
    $defaults=planner_defaults();$defaults['property']=new_property_settings();
    return json_encode($defaults,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE|JSON_HEX_TAG|JSON_HEX_AMP|JSON_HEX_APOS|JSON_HEX_QUOT);
}
