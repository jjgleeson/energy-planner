<?php
declare(strict_types=1);
// Category definitions belong to the account; appliance assignments belong to the property.
function category_emoji_palette(): array {
    return ['🔥','🌬️','🚿','🍳','🧺','💡','💻','📦','🏷️','🔌','🌡️','❄️','☀️','💧','🌀','🛁','🧹','🧽','🧊','🥘','☕','📺','🔊','🖨️','📱','🔋','⚡','⚙️','🏠','🚗','🌱','🛠️'];
}
function category_default_emoji(string $id): string {
    return match($id){'heating'=>'🔥','climate'=>'🌬️','hot_water'=>'🚿','kitchen'=>'🍳','laundry'=>'🧺','lighting'=>'💡','electronics'=>'💻','other'=>'📦',''=>'🔌',default=>'🏷️'};
}
function category_emoji(mixed $v): string {
    if(!is_string($v)||!in_array($v,category_emoji_palette(),true))fail('Invalid category emoji.');
    return $v;
}
function category_with_emoji(array $c): array {
    if(!in_array($c['emoji']??null,category_emoji_palette(),true))$c['emoji']=category_default_emoji($c['id']);
    return $c;
}
function category_defaults(): array {return array_map('category_with_emoji',planner_defaults()['categories']);}
function category_legacy_key(mixed $v): string {
    $map=[''=>'','Heating'=>'heating','Climate'=>'climate','Kitchen'=>'kitchen','Tvätt & Städ'=>'laundry','Övrigt'=>'other'];
    if(!is_string($v)||!array_key_exists($v,$map))throw new RuntimeException('Unexpected legacy appliance category; migration refused.');
    return $map[$v];
}
function category_legacy_state(PDO $d,int $pid): array {
    $row=query($d,'SELECT revision,categories,assignments FROM appliance_category_state WHERE property_id=?',[$pid])->fetch();
    return $row?['revision'=>(int)$row['revision'],'categories'=>array_map('category_with_emoji',json_decode($row['categories'],true,64,JSON_THROW_ON_ERROR)),'assignments'=>json_decode($row['assignments'],true,64,JSON_THROW_ON_ERROR)]:['revision'=>0,'categories'=>category_defaults(),'assignments'=>[]];
}
function category_legacy_store(PDO $d,int $pid,array $s): array {
    if(count($s['categories'])>100||count($s['assignments'])>10000)fail('Category or assignment limit reached.',409);
    $cats=json_encode(array_values($s['categories']),JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE);$assign=json_encode((object)$s['assignments'],JSON_THROW_ON_ERROR);
    $rev=$s['revision']+1;
    query($d,'INSERT INTO appliance_category_state(property_id,revision,categories,assignments) VALUES(?,?,?,?) ON CONFLICT(property_id) DO UPDATE SET revision=excluded.revision,categories=excluded.categories,assignments=excluded.assignments',[$pid,$rev,$cats,$assign]);
    $s['revision']=$rev;return $s;
}
function category_owner(PDO $d,int $pid): int {
    $uid=query($d,'SELECT user_id FROM properties WHERE id=?',[$pid])->fetchColumn();
    if($uid===false)fail('Property not found.',404);
    return (int)$uid;
}
function category_account_usage(PDO $d,int $uid): array {
    $usage=[];
    foreach(query($d,'SELECT s.assignments FROM appliance_category_state s JOIN properties p ON p.id=s.property_id WHERE p.user_id=?',[$uid])->fetchAll() as $row){
        foreach(json_decode($row['assignments'],true,64,JSON_THROW_ON_ERROR) as $id)$usage[$id]=($usage[$id]??0)+1;
    }
    return $usage;
}
function category_state(PDO $d,int $pid): array {
    $uid=category_owner($d,$pid);
    $row=query($d,'SELECT revision,categories FROM account_category_state WHERE user_id=?',[$uid])->fetch();
    $assign=query($d,'SELECT assignments FROM appliance_category_state WHERE property_id=?',[$pid])->fetchColumn();
    return ['revision'=>$row?(int)$row['revision']:0,'categories'=>$row?array_map('category_with_emoji',json_decode($row['categories'],true,64,JSON_THROW_ON_ERROR)):category_defaults(),'assignments'=>$assign===false?[]:json_decode($assign,true,64,JSON_THROW_ON_ERROR),'usage'=>category_account_usage($d,$uid)];
}
function category_store(PDO $d,int $pid,array $s): array {
    if(count($s['assignments'])>10000)fail('Category or assignment limit reached.',409);
    $uid=category_owner($d,$pid);$rev=$s['revision']+1;
    $cats=json_encode(array_values($s['categories']),JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE);
    $assign=json_encode((object)$s['assignments'],JSON_THROW_ON_ERROR);
    query($d,'INSERT INTO account_category_state(user_id,revision,categories) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET revision=excluded.revision,categories=excluded.categories',[$uid,$rev,$cats]);
    // Retain original property category definition JSON as migration history. Only assignments are live here.
    query($d,"INSERT INTO appliance_category_state(property_id,revision,categories,assignments) VALUES(?,1,'[]',?) ON CONFLICT(property_id) DO UPDATE SET assignments=excluded.assignments,revision=appliance_category_state.revision+1",[$pid,$assign]);
    return category_state($d,$pid);
}
function category_migrate_account_php(PDO $d): void {
    foreach($d->query('SELECT id FROM users ORDER BY id')->fetchAll() as $user){
        $uid=(int)$user['id'];
        $props=query($d,'SELECT p.id,s.revision,s.categories,s.assignments FROM properties p LEFT JOIN appliance_category_state s ON s.property_id=p.id WHERE p.user_id=? ORDER BY p.id',[$uid])->fetchAll();
        if(!$props)continue;
        $merged=[];$byDefinition=[];$used=[];$revision=0;
        foreach($props as $p){
            $pid=(int)$p['id'];$revision=max($revision,(int)($p['revision']??0));
            $defs=$p['categories']===null?category_defaults():array_map('category_with_emoji',json_decode($p['categories'],true,64,JSON_THROW_ON_ERROR));
            $assign=$p['assignments']===null?[]:json_decode($p['assignments'],true,64,JSON_THROW_ON_ERROR);
            $mapping=[];
            foreach($defs as $c){
                $old=$c['id'];$signature=json_encode([$c['sv'],$c['en'],$c['emoji']],JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE);
                if(isset($mapping[$old]))throw new RuntimeException('Duplicate category ID in a property; migration refused.');
                if(isset($byDefinition[$signature]))$new=$byDefinition[$signature];
                else{
                    $new=$old;$i=0;
                    while(isset($used[$new]))$new=substr(hash('sha256',implode(':',[$uid,$pid,$old,$i++])),0,32);
                    $c['id']=$new;$merged[]=$c;$used[$new]=true;$byDefinition[$signature]=$new;
                }
                $mapping[$old]=$new;
            }
            $remapped=[];
            foreach($assign as $appliance=>$cat){
                if(!isset($mapping[$cat]))throw new RuntimeException('Category assignment references a missing definition; migration refused.');
                $remapped[$appliance]=$mapping[$cat];
            }
            if($assign!==$remapped)query($d,'UPDATE appliance_category_state SET assignments=? WHERE property_id=?',[json_encode((object)$remapped,JSON_THROW_ON_ERROR),$pid]);
        }
        query($d,'INSERT INTO account_category_state(user_id,revision,categories) VALUES(?,?,?)',[$uid,$revision+1,json_encode($merged,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE)]);
    }
}
function category_key(mixed $v,bool $empty=false): string {
    if($empty&&$v==='')return '';
    if(!is_string($v)||!preg_match('/^[a-z0-9_]{1,40}$/D',$v))fail('Invalid category.');
    return $v;
}
function category_case(string $s): string {return function_exists('mb_strtolower')?mb_strtolower($s,'UTF-8'):strtolower(strtr($s,['Å'=>'å','Ä'=>'ä','Ö'=>'ö']));}
function category_name(mixed $v): string {
    $name=label_value($v);if(strlen($name)>100)fail('Category name must be at most 100 bytes.');return $name;
}
function category_dispatch(PDO $d,int $u,array $x,string $action): array {
    $pid=int_id($x['property_id']??null);property_owned($d,$u,$pid);
    if($action==='category_list')return ['state'=>category_state($d,$pid)];
    return account_transaction($d,$u,function()use($d,$pid,$u,$x,$action){
        $s=category_state($d,$pid);
        if(($x['revision']??null)!==$s['revision'])fail('Categories changed. Reload and retry.',409);
        $id=category_key($x['id']??'',true);$cats=$s['categories'];$map=array_column($cats,null,'id');
        if($action==='category_save'){
            if($id!==''&&!isset($map[$id]))fail('Category not found.',404);
            $sv=category_name($x['sv']??null);$en=category_name($x['en']??null);
            $svChanged=$id===''||category_case($map[$id]['sv'])!==category_case($sv);
            $enChanged=$id===''||category_case($map[$id]['en'])!==category_case($en);
            foreach($cats as $c){
                if($c['id']===$id)continue;
                if(($svChanged&&category_case($c['sv'])===category_case($sv))||($enChanged&&category_case($c['en'])===category_case($en)))fail('A category with this name already exists.',409);
            }
            $emoji=array_key_exists('emoji',$x)?category_emoji($x['emoji']):($map[$id]['emoji']??category_default_emoji($id===''?'custom':$id));
            if($id===''){if(count($cats)>=1000)fail('Category or assignment limit reached.',409);$id=bin2hex(random_bytes(16));$cats[]=['id'=>$id,'sv'=>$sv,'en'=>$en,'emoji'=>$emoji];}
            else foreach($cats as &$c){if($c['id']===$id){$c['sv']=$sv;$c['en']=$en;$c['emoji']=$emoji;break;}}unset($c);
        }elseif($action==='category_move'){
            if(!isset($map[$id]))fail('Category not found.',404);
            $delta=$x['delta']??null;if(!in_array($delta,[-1,1],true))fail('Invalid category order.');
            $i=array_search($id,array_column($cats,'id'),true);$j=$i+$delta;
            if($j<0||$j>=count($cats))return ['state'=>$s];
            [$cats[$i],$cats[$j]]=[$cats[$j],$cats[$i]];
        }elseif($action==='category_delete'){
            if(!isset($map[$id]))fail('Category not found.',404);
            if(($x['confirm_scope']??null)!=='account'||(($s['usage'][$id]??0)>0&&($x['confirm_unassign']??false)!==true))fail('Confirm removing this category from all assigned appliances.',409);
            foreach(query($d,'SELECT s.property_id,s.assignments FROM appliance_category_state s JOIN properties p ON p.id=s.property_id WHERE p.user_id=?',[$u])->fetchAll() as $row){
                $before=json_decode($row['assignments'],true,64,JSON_THROW_ON_ERROR);
                $next=array_filter($before,fn($cat)=>$cat!==$id);
                if($next!==$before)query($d,'UPDATE appliance_category_state SET assignments=?,revision=revision+1 WHERE property_id=?',[json_encode((object)$next,JSON_THROW_ON_ERROR),(int)$row['property_id']]);
                if((int)$row['property_id']===$pid)$s['assignments']=$next;
            }
            $cats=array_values(array_filter($cats,fn($c)=>$c['id']!==$id));
        }else fail('Unknown category action.');
        $s['categories']=$cats;return ['state'=>category_store($d,$pid,$s)];
    });
}
// Apply only explicit draft changes during the ordinary Save / Save as new transaction.
// Old scenario snapshots or configuration restores cannot overwrite property metadata.
function category_commit_drafts(PDO $d,int $pid,array $snapshot): array {
    $state=category_state($d,$pid);$valid=array_column($state['categories'],null,'id');$changed=false;
    foreach($snapshot['data'] as &$a){
        if(!array_key_exists('categoryDraft',$a))continue;
        $draft=$a['categoryDraft'];$id=hw_id($a['monitorId']??null);
        if(!obj($draft))fail('Invalid category change.');
        $target=category_key($draft['value']??null,true);$expected=category_key($draft['expected']??null,true);
        $current=$state['assignments'][$id]??'';
        if($target!==''&&!isset($valid[$target]))fail('Selected category no longer exists. Reload categories.',409);
        if($current!==$expected&&$current!==$target)fail('Appliance category changed in another session. Reload and retry.',409);
        if($current!==$target){if($target==='')unset($state['assignments'][$id]);else $state['assignments'][$id]=$target;$changed=true;}
        unset($a['categoryDraft']);
    }unset($a);
    if($changed)$state=category_store($d,$pid,$state);
    return ['snapshot'=>$snapshot,'state'=>$state];
}
function category_strip_drafts(array $s): array {foreach($s['data'] as &$a)unset($a['categoryDraft']);unset($a);return $s;}
function category_migrate_php(PDO $d): void {
    // Shared migration for fresh/demo DBs or a schema-10 DB opened manually.
    foreach($d->query('SELECT property_id,revision,items FROM hw_register')->fetchAll() as $row){
        $pid=(int)$row['property_id'];$items=json_decode($row['items'],true,64,JSON_THROW_ON_ERROR);$s=category_legacy_state($d,$pid);$has=false;
        foreach($items as &$a){
            if(($a['source']??null)!=='planner')throw new RuntimeException('Run the installer to migrate legacy appliances.');
            $key=category_legacy_key($a['category']??'');if($key!==''){$s['assignments'][hw_id($a['id'])]=$key;$has=true;}
            unset($a['category']);
        }unset($a);
        if($has)category_legacy_store($d,$pid,$s);hw_store($d,$pid,$items,(int)$row['revision']);
    }
}
