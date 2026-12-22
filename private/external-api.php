<?php
declare(strict_types=1);
// Only the fixed public data sources and exact request shapes used by Energy
// Planner are permitted. No forwarding of arbitrary URLs, headers or credentials.
function external_request(mixed $url): array {
    if(!is_string($url)||strlen($url)>2000||preg_match('/[\x00-\x20\x7f]/',$url))fail('Invalid external data request.');
    $p=parse_url($url);
    if(!$p||($p['scheme']??null)!=='https'||isset($p['port'])||isset($p['user'])||isset($p['pass'])||isset($p['fragment']))fail('Invalid external data request.');
    $host=$p['host']??'';$path=$p['path']??'';$q=[];parse_str($p['query']??'',$q);
    foreach($q as $k=>$v)if(!is_string($v))fail('Invalid external data request.');
    $require=function(array $expected)use($q){if(array_diff_key($q,array_flip($expected))||array_diff_key(array_flip($expected),$q))fail('Invalid external data parameters.');};
    $date=function(string $v): DateTimeImmutable {$d=DateTimeImmutable::createFromFormat('!Y-m-d',$v,new DateTimeZone('UTC'));if(!$d||$d->format('Y-m-d')!==$v)fail('Invalid external data date.');return $d;};
    $coordinate=function(string $v,float $max): string {if(!is_numeric($v)||!is_finite((float)$v)||abs((float)$v)>$max)fail('Invalid external coordinates.');return (string)(float)$v;};
    $ttl=900;$cost=1;$max=1500000;$priceDay=null;
    if($host==='api.zippopotam.us'&&preg_match('~^/se/[0-9]{5}$~D',$path)){
        $require([]);$provider='postcode';$ttl=2592000;$max=65536;
    }elseif($host==='nominatim.openstreetmap.org'){
        $provider='nominatim';$ttl=2592000;$max=131072;
        if(getenv('ENERGY_NOMINATIM_MODE')==='disabled')fail('OpenStreetMap lookup is disabled.',503);
        if($path==='/search'){
            $require(['postalcode','country','format','limit','addressdetails']);
            if(!preg_match('/^[0-9]{5}$/D',$q['postalcode'])||$q['country']!=='Sweden'||$q['format']!=='json'||$q['limit']!=='1'||$q['addressdetails']!=='1')fail('Invalid postcode lookup.');
        }elseif($path==='/reverse'){
            $require(['lat','lon','format','zoom','addressdetails']);
            // Municipality resolution does not need a residential address.
            // Avoid sending house-level coordinates to this public service.
            $q['lat']=(string)round((float)$coordinate($q['lat'],90),2);
            $q['lon']=(string)round((float)$coordinate($q['lon'],180),2);
            if($q['format']!=='json'||$q['zoom']!=='10'||$q['addressdetails']!=='1')fail('Invalid municipality lookup.');
        }else fail('Invalid OpenStreetMap lookup.');
    }elseif($host==='geocoding-api.open-meteo.com'&&$path==='/v1/search'){
        $require(['name','count','countryCode','language']);
        if(!preg_match('/^[0-9]{5}$/D',$q['name'])||$q['count']!=='1'||$q['countryCode']!=='SE'||$q['language']!=='sv')fail('Invalid postcode lookup.');
        $provider='open-meteo';$ttl=2592000;$max=65536;
    }elseif(in_array($host,['archive-api.open-meteo.com','api.open-meteo.com','historical-forecast-api.open-meteo.com'],true)){
        if($path!==($host==='archive-api.open-meteo.com'?'/v1/archive':'/v1/forecast'))fail('Invalid weather endpoint.');
        if(getenv('ENERGY_WEATHER_MODE')==='disabled')fail('Online weather is disabled. Import an hourly weather CSV.',503);
        $required=['latitude','longitude','start_date','end_date','hourly','timezone'];if(isset($q['timeformat']))$required[]='timeformat';$require($required);
        $q['latitude']=$coordinate($q['latitude'],90);$q['longitude']=$coordinate($q['longitude'],180);
        $a=$date($q['start_date']);$b=$date($q['end_date']);$span=$a->diff($b)->days;
        if($a>$b||$span>($host==='archive-api.open-meteo.com'?400:31)||$q['hourly']!=='temperature_2m'||!in_array($q['timezone'],['Europe/Stockholm','GMT'],true)||isset($q['timeformat'])&&$q['timeformat']!=='unixtime')fail('Invalid weather range or parameters.');
        $provider='open-meteo';$cost=max(1,(int)ceil(($span+1)/14));$ttl=$host==='api.open-meteo.com'?900:21600;
    }elseif($host==='elprisersverige.nu'&&preg_match('~^/api/v1/prices/SE[1-4]/(\d{4}-\d{2}-\d{2})$~D',$path,$m)){
        $date($m[1]);$priceDay=$m[1];$require(['resolution']);if($q['resolution']!=='hour')fail('Invalid price resolution.');$provider='prices-se';$ttl=300;$max=262144;
    }elseif(in_array($host,['zstmbmllvvrgwngsjnrr.supabase.co','www.elprisetjustnu.se'],true)){
        $prefix=$host==='www.elprisetjustnu.se'?'/api/v1/prices/':'/functions/v1/elpris-api/v1/prices/';
        if(!str_starts_with($path,$prefix)||!preg_match('~^(\d{4})/(\d{2}-\d{2})_SE[1-4]\.json$~D',substr($path,strlen($prefix)),$m))fail('Invalid price request.');
        $date($m[1].'-'.$m[2]);$priceDay=$m[1].'-'.$m[2];$require([]);$provider=$host==='www.elprisetjustnu.se'?'prices-justnu':'prices-elmarknad';$ttl=300;$max=262144;
    }else fail('External data source not allowed.');
    ksort($q);return ['url'=>'https://'.$host.$path.($q?'?'.http_build_query($q,'','&',PHP_QUERY_RFC3986):''),'provider'=>$provider,'ttl'=>$ttl,'max'=>$max,'cost'=>$cost,'price_day'=>$priceDay];
}
function external_db(): PDO {
    static $db=null;if($db!==null)return $db;
    umask(0077);$p=data_dir().'/external-api.sqlite';
    if(is_link($p))throw new RuntimeException('Invalid external cache file.');
    $db=new PDO('sqlite:'.$p,null,null,[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
    $db->exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS cache (key TEXT PRIMARY KEY, body TEXT NOT NULL, expires INTEGER NOT NULL, stored INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS calls (provider TEXT NOT NULL, actor TEXT NOT NULL, at REAL NOT NULL, cost INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS calls_at ON calls(at);
      CREATE INDEX IF NOT EXISTS calls_provider ON calls(provider,at);
      CREATE INDEX IF NOT EXISTS calls_actor ON calls(actor,at);');
    return $db;
}
function external_actor(): string {
    return hash('sha256',demo_active()||!uid()?'ip:'.($_SERVER['REMOTE_ADDR']??'local'):'account:'.uid());
}
function external_reserve(PDO $d,array $r,string $key,string $actor,?float $now=null): ?string {
    $now??=microtime(true);
    return transaction($d,function()use($d,$r,$key,$actor,$now){
        $cached=query($d,'SELECT body FROM cache WHERE key=? AND expires>?',[$key,(int)$now])->fetchColumn();
        if($cached!==false)return (string)$cached;
        query($d,'DELETE FROM calls WHERE at<=CAST(? AS REAL)',[$now-86400]);
        $cost=$r['cost'];$provider=$r['provider'];
        [$minute,$day]=match($provider){'nominatim'=>[30,500],'open-meteo'=>[200,3000],default=>[60,1500]};
        $used=function(string $column,string $value,float $from)use($d){return (int)query($d,"SELECT COALESCE(SUM(cost),0) FROM calls WHERE $column=? AND at>CAST(? AS REAL)",[$value,$from])->fetchColumn();};
        if($used('provider',$provider,$now-60)+$cost>$minute||$used('provider',$provider,$now-86400)+$cost>$day||
           $used('actor',$actor,$now-60)+$cost>120||$used('actor',$actor,$now-86400)+$cost>600)fail('External data request limit reached. Try again later.',429);
        if($provider==='nominatim'&&query($d,'SELECT 1 FROM calls WHERE provider=? AND at>CAST(? AS REAL) LIMIT 1',[$provider,$now-1.1])->fetchColumn())fail('Location service is busy. Try again later.',429);
        query($d,'INSERT INTO calls(provider,actor,at,cost) VALUES(?,?,CAST(? AS REAL),?)',[$provider,$actor,$now,$cost]);
        return null;
    });
}
function external_store(PDO $d,string $key,string $body,int $ttl): void {
    transaction($d,function()use($d,$key,$body,$ttl){
        $now=time();query($d,'DELETE FROM cache WHERE expires<=?',[$now]);
        query($d,'INSERT INTO cache(key,body,expires,stored) VALUES(?,?,?,?) ON CONFLICT(key) DO UPDATE SET body=excluded.body,expires=excluded.expires,stored=excluded.stored',[$key,$body,$now+$ttl,$now]);
        $d->exec('DELETE FROM cache WHERE key IN (SELECT key FROM (SELECT key,ROW_NUMBER() OVER(ORDER BY stored DESC,key) AS rn,SUM(length(CAST(body AS BLOB))) OVER(ORDER BY stored DESC,key) AS bytes FROM cache) WHERE rn>2048 OR bytes>33554432)');
    });
}
function historical_price_ttl(array $r,array $result): int {
    $day=$r['price_day']??null;$tz=new DateTimeZone('Europe/Stockholm');
    if($day===null||$day>=(new DateTimeImmutable('today',$tz))->format('Y-m-d'))return $r['ttl'];
    $start=new DateTimeImmutable($day,$tz);$lo=$start->getTimestamp();$hi=$start->modify('+1 day')->getTimestamp();
    $items=$result['prices']??$result;
    if($r['provider']==='prices-se'){
        $items=[];foreach($result['days']??[] as $d)if(($d['date']??null)===$day&&!in_array($d['status']??null,['not_published','unavailable'],true)){$items=$d['intervals']??[];break;}
    }
    if(!is_array($items))return $r['ttl'];
    $bins=[];
    foreach($items as $item){
        if(!is_array($item))continue;
        $v=$item['SEK_per_kWh']??$item['sekPerKwh']??$item['ore_per_kWh']??null;
        $date=$item['time_start']??$item['timeStart']??$item['start']??null;
        if(!is_numeric($v)||!is_string($date)||!preg_match('/(?:Z|[+-]\d{2}:?\d{2})$/D',$date))continue;
        $t=strtotime($date);if($t!==false&&$t>=$lo&&$t<$hi)$bins[intdiv($t,3600)]=true;
    }
    return count($bins)===intdiv($hi-$lo,3600)?2592000:$r['ttl'];
}
function external_fetch(mixed $url): array {
    $r=external_request($url);$d=external_db();$key=hash('sha256',$r['url']);$lock=null;
    // Serialize Nominatim calls (other providers use the shared rolling quotas).
    // Cache hits still work when another caller is fetching.
    $cached=query($d,'SELECT body FROM cache WHERE key=? AND expires>?',[$key,time()])->fetchColumn();
    if($cached!==false)return json_decode($cached,true,64,JSON_THROW_ON_ERROR);
    if($r['provider']==='nominatim'){
        $p=data_dir().'/nominatim.lock';if(is_link($p))throw new RuntimeException('Invalid location-service lock.');
        $lock=fopen($p,'c+');if(!$lock||!flock($lock,LOCK_EX|LOCK_NB)){if($lock)fclose($lock);fail('Location service is busy. Try again later.',429);}
    }
    try{
        $cached=external_reserve($d,$r,$key,external_actor());
        if($cached!==null)return json_decode($cached,true,64,JSON_THROW_ON_ERROR);
        $agent=getenv('ENERGY_EXTERNAL_USER_AGENT')?:'EnergyPlanner/1.1.0 (+https://github.com/jjgleeson/energy-planner)';
        if(preg_match('/[\r\n]/',$agent))throw new RuntimeException('Invalid external service user-agent.');
        $ctx=stream_context_create(['http'=>['timeout'=>12,'follow_location'=>0,'max_redirects'=>0,'header'=>"Accept: application/json\r\nUser-Agent: ".$agent."\r\n"],'ssl'=>['verify_peer'=>true,'verify_peer_name'=>true]]);
        $raw=@file_get_contents($r['url'],false,$ctx,0,$r['max']+1);
        if($raw===false||strlen($raw)>$r['max'])fail('External data is temporarily unavailable. Try again later.',502);
        try{$result=json_decode($raw,true,64,JSON_THROW_ON_ERROR);}catch(JsonException){fail('Invalid external data response.',502);}
        if(!is_array($result))fail('Invalid external data response.',502);
        external_store($d,$key,$raw,historical_price_ttl($r,$result));return $result;
    }finally{if($lock)fclose($lock);}
}
