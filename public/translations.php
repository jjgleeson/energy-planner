<?php
declare(strict_types=1);
header('Content-Type: application/javascript; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-cache');
$dict=json_decode(file_get_contents(__DIR__.'/translations.json'),true,512,JSON_THROW_ON_ERROR);
echo 'window.HP_TRANSLATIONS='.json_encode($dict,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE|JSON_HEX_TAG|JSON_HEX_AMP|JSON_HEX_APOS|JSON_HEX_QUOT).';';
