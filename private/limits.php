<?php
declare(strict_types=1);
// Root/operator-owned configuration; no mutable user input can change limits.
function planner_limits(): array {
    static $limits=null;if($limits!==null)return $limits;
    $defaults=['properties'=>20,'configurations'=>100,'backup_revisions'=>2000,'storage_bytes'=>134217728,
        'room_records'=>4000,'active_remote_connectors'=>10,'retain_revisions'=>0,'accounts'=>1000];
    $path=getenv('ENERGY_LIMITS_FILE')?:'/etc/energy-planner-limits.json';
    if(!file_exists($path))return $limits=$defaults;
    $v=json_decode(file_get_contents($path),true,8,JSON_THROW_ON_ERROR);
    if(!is_array($v)||array_diff_key($v,$defaults))throw new RuntimeException('Invalid Energy Planner limits file.');
    foreach($v as $k=>$n)if(!is_int($n)||$n<($k==='retain_revisions'?0:1)||$n>PHP_INT_MAX)throw new RuntimeException('Invalid Energy Planner limit: '.$k);
    return $limits=array_replace($defaults,$v);
}
function account_usage(PDO $d,int $u): array {
    $out=[];
    foreach(['properties'=>'SELECT count(*) FROM properties WHERE user_id=?',
        'configurations'=>'SELECT count(*) FROM configurations JOIN properties p ON p.id=property_id WHERE p.user_id=?',
        'backup_revisions'=>'SELECT (SELECT count(*) FROM configuration_backups WHERE user_id=?)+(SELECT count(*) FROM property_energy_backups b JOIN properties p ON p.id=b.property_id WHERE p.user_id=?)',
        'room_records'=>'SELECT count(*) FROM rooms JOIN properties p ON p.id=property_id WHERE p.user_id=?',
        'active_remote_connectors'=>'SELECT count(*) FROM remote_devices JOIN properties p ON p.id=property_id WHERE p.user_id=? AND revoked_at IS NULL'] as $label=>$sql){
        $out[$label]=(int)query($d,$sql,$label==='backup_revisions'?[$u,$u]:[$u])->fetchColumn();
    }
    // Logical payload bytes; SQLite indexes, free pages, WAL and logger files
    // are not included. Other records are bounded by counts and input validation.
    $bytes=0;
    foreach(['configurations'=>['snapshot'],'configuration_backups'=>['snapshot'],'property_energy'=>['settings'],
        'property_energy_backups'=>['settings'],'property_appliances'=>['items'],'appliance_category_state'=>['categories','assignments'],
        'account_category_state'=>['categories'],'rooms'=>['thermal_meta','name','room_key'],'hw_register'=>['items'],
        'measurement_datasets'=>['readings','name']] as $table=>$cols){
        $expr=implode('+',array_map(fn($c)=>"COALESCE(length(CAST(t.$c AS BLOB)),0)",$cols));
        $owner=in_array($table,['configuration_backups','account_category_state'],true);
        $sql="SELECT COALESCE(SUM($expr),0) FROM $table t".($owner?' WHERE t.user_id=?':' JOIN properties p ON p.id=t.property_id WHERE p.user_id=?');
        $bytes+=(int)query($d,$sql,[$u])->fetchColumn();
    }
    $out['storage_bytes']=$bytes;return $out;
}
// Keep the newest N revisions per original configuration, including deleted
// configurations, and N per property's energy settings. Zero is unlimited.
// Called only when the operator explicitly opts in.
function prune_revisions(PDO $d,int $u,int $keep): int {
    if($keep<=0)return 0;
    $n=query($d,'DELETE FROM configuration_backups WHERE id IN (SELECT id FROM (SELECT id,ROW_NUMBER() OVER(PARTITION BY property_id,original_id ORDER BY id DESC) AS rn FROM configuration_backups WHERE user_id=?) WHERE rn>CAST(? AS INTEGER))',[$u,$keep])->rowCount();
    return $n+query($d,'DELETE FROM property_energy_backups WHERE id IN (SELECT id FROM (SELECT b.id,ROW_NUMBER() OVER(PARTITION BY b.property_id ORDER BY b.id DESC) AS rn FROM property_energy_backups b JOIN properties p ON p.id=b.property_id WHERE p.user_id=?) WHERE rn>CAST(? AS INTEGER))',[$u,$keep])->rowCount();
}
function account_transaction(PDO $d,int $u,callable $fn): mixed {
    return transaction($d,function()use($d,$u,$fn){
        $limits=planner_limits();$before=account_usage($d,$u);$result=$fn();
        if($limits['retain_revisions']>0)prune_revisions($d,$u,$limits['retain_revisions']);
        $after=account_usage($d,$u);
        foreach($after as $key=>$value){
            // Grandfather existing data: reject only growth above a limit.
            if($value>$limits[$key]&&$value>$before[$key]){
                $message=match($key){
                    'properties'=>'Property limit reached. Contact the administrator.',
                    'configurations'=>'Configuration limit reached. Delete an unneeded configuration or contact the administrator.',
                    'backup_revisions'=>'Revision limit reached. Delete unneeded backups or contact the administrator.',
                    'room_records'=>'Room record limit reached. Contact the administrator.',
                    'active_remote_connectors'=>'Active remote meter limit reached. Disconnect a meter or contact the administrator.',
                    default=>'Storage quota reached. Delete unneeded backups or contact the administrator.'
                };
                fail($message,409);
            }
        }
        return $result;
    });
}
