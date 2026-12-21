<?php
declare(strict_types=1);
// Only called by the authenticated, CSRF-protected profile action. The caller
// supplies the server session identity, never an identity from submitted data.
function profile_delete_account(PDO $d,int $user,int $authVersion,mixed $password,mixed $confirmation): void {
    if($user<1||$authVersion<1||demo_active())fail('Account deletion is unavailable.',403);
    if($confirmation!=='1')fail('Confirm permanent account deletion first.',400);
    if(!is_string($password)||strlen($password)<1||strlen($password)>72||str_contains($password,"\0"))fail('Incorrect current password.',403);
    if(!rate_allow($d,'profile-delete-user',(string)$user,5,900)||
       !rate_allow($d,'profile-delete-ip',$_SERVER['REMOTE_ADDR']??'unknown',20,900))
        fail('Too many attempts. Try again in 15 minutes.',429);
    // Foreign keys are enabled by open_database(); refuse if ever misconfigured.
    if((int)$d->query('PRAGMA foreign_keys')->fetchColumn()!==1)throw new RuntimeException('Account deletion requires foreign keys.');
    // Clear deleted database cells where supported; this is not a promise of
    // secure erasure of old WAL pages, file backups or independent logger files.
    $d->exec('PRAGMA secure_delete=ON');
    $journal=recovery_open();$op=bin2hex(random_bytes(16));$pending=false;$committed=false;
    try {
    transaction($d,function()use($d,$user,$authVersion,$password,$journal,$op,&$pending){
        $row=query($d,'SELECT password_hash,auth_version FROM users WHERE id=?',[$user])->fetch();
        if(!$row||(int)$row['auth_version']!==$authVersion)fail('Session expired. Reload and sign in again.',403);
        if(!password_verify($password,$row['password_hash']))fail('Incorrect current password.',403);
        // Durable intent precedes the database commit. A crash with an
        // unresolved intent blocks restore rather than guessing account status.
        recovery_event($journal,'pending',$user,$op);$pending=true;
        // Discard any outstanding local pairing code for a meter currently
        // assigned to this account. Never alter another property's meter.
        query($d,'DELETE FROM hw_pairing WHERE meter_id IN (SELECT h.meter_id FROM hw_connections h JOIN properties p ON p.id=h.property_id WHERE p.user_id=?)',[$user]);
        // All property/configuration/catalogue/measurement/connector records,
        // remote samples and remembered-login tokens cascade from users.
        $q=query($d,'DELETE FROM users WHERE id=?',[$user]);
        if($q->rowCount()!==1)throw new RuntimeException('Account deletion did not remove exactly one account.');
    });$committed=true;
    } catch(Throwable $e){
        // Only cancel if rollback left the original account in the live DB.
        if($pending&&query($d,'SELECT 1 FROM users WHERE id=?',[$user])->fetchColumn())recovery_event($journal,'cancelled',$user,$op);
        throw $e;
    } finally {if(!$committed)fclose($journal);}
    // The database commit has succeeded. If finalizing the journal fails,
    // the pending intent remains fail-closed; an operator must reconcile it.
    try{recovery_event($journal,'committed',$user,$op);}catch(Throwable $e){error_log('Energy Planner: account deletion journal requires reconciliation.');}
    finally{fclose($journal);}
}
