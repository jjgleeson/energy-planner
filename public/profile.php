<?php
declare(strict_types=1);
$private=getenv('ENERGY_CODE_DIR') ?: getenv('HEATING_CODE_DIR') ?: '/usr/local/share/energy-planner';
require $private.'/bootstrap.php';
require $private.'/account-profile.php';
require __DIR__.'/i18n.php';
start_session();
if(!uid())redirect('index.php');
if(demo_active())redirect('dashboard.php');
$d=db();$user=uid();$language=hp_user_language($d,$user);
$tr=fn(string $en,string $sv): string=>$language==='sv'?$sv:$en;
$email=(string)query($d,'SELECT email FROM users WHERE id=?',[$user])->fetchColumn();
$error='';$deleted=false;
if($_SERVER['REQUEST_METHOD']==='POST'){
    try{
        if(!is_string($_POST['csrf']??null)||!csrf_ok($_POST['csrf']))fail('Session expired. Reload and sign in again.',403);
        if(($_POST['action']??null)!=='delete_account')fail('Invalid request.',400);
        profile_delete_account($d,$user,(int)($_SESSION['auth_version']??0),$_POST['password']??null,$_POST['confirm_delete']??null);
        // The database transaction has committed. Every old authentication
        // token is gone; expire the local cookies and destroy this session.
        remember_cookie('',time()-3600);unset($_COOKIE['heating_remember']);
        logout_user();$deleted=true;
    }catch(RequestError $x){
        http_response_code($x->status);
        $error=match($x->getMessage()){
            'Confirm permanent account deletion first.'=>$tr('Confirm permanent account deletion first.','Bekräfta först att kontot ska raderas permanent.'),
            'Incorrect current password.'=>$tr('Incorrect current password.','Felaktigt nuvarande lösenord.'),
            'Too many attempts. Try again in 15 minutes.'=>$tr('Too many attempts. Try again in 15 minutes.','För många försök. Försök igen om 15 minuter.'),
            'Session expired. Reload and sign in again.'=>$tr('Session expired. Reload and sign in again.','Sessionen har upphört. Ladda om och logga in igen.'),
            default=>$tr('Account could not be deleted.','Kontot kunde inte raderas.')
        };
    }catch(Throwable $x){
        // Do not put password, identity, raw request or SQL error in the UI.
        error_log('Energy Planner: account deletion failed ('.get_class($x).')');
        http_response_code(500);$error=$tr('Account deletion failed. Contact the administrator if the problem persists.','Kontot kunde inte raderas. Kontakta administratören om problemet kvarstår.');
    }
}elseif($_SERVER['REQUEST_METHOD']!=='GET'){
    http_response_code(405);header('Allow: GET, POST');exit;
}
?>
<!doctype html>
<html lang="<?=e($language==='sv'?'sv':'en-GB')?>"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title><?=e($tr('My profile','Min profil'))?> — Energy Planner v<?=e(hp_release_version())?></title>
<style>
*{box-sizing:border-box} :root{color-scheme:light dark;--bg:#f4f6f9;--panel:#fff;--ink:#172b36;--muted:#586b76;--line:#c8d2da;--accent:#176678;--danger:#a12c32}
@media(prefers-color-scheme:dark){:root{--bg:#111923;--panel:#1c2936;--ink:#edf3f8;--muted:#afc0cc;--line:#394959;--accent:#6dd2e4;--danger:#ffb4b4}}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.55 system-ui,sans-serif}
main{width:min(720px,calc(100% - 32px));margin:28px auto 44px}header{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:16px}
h1{font-size:24px;margin:0}h2{font-size:17px;margin:0 0 12px}a{color:var(--accent);text-decoration:none}a:hover{text-decoration:underline}
section,details{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:18px;margin:0 0 12px}
p{margin:8px 0}.muted{color:var(--muted)}.danger{color:var(--danger)}summary{cursor:pointer;font-weight:650}summary:focus-visible,a:focus-visible,button:focus-visible,input:focus-visible{outline:2px solid var(--accent);outline-offset:3px}
label:not(.check){display:grid;gap:5px;margin:16px 0 10px}input[type=password]{width:100%;font:inherit;color:var(--ink);background:var(--bg);border:1px solid var(--line);padding:10px;border-radius:6px}
.check{display:flex;align-items:flex-start;gap:9px;margin:16px 0}.check input{margin-top:5px;flex:none}button{font:inherit;font-weight:650;padding:10px 14px;border:1px solid #9a252b;border-radius:6px;background:#a12c32;color:#fff;cursor:pointer}
.error{border-left:3px solid var(--danger);padding:8px 12px;color:var(--danger);margin:12px 0;overflow-wrap:anywhere}
</style></head><body><main>
<header><h1><?=e($tr('My profile','Min profil'))?></h1>
<a href="<?=$deleted?'index.php':'dashboard.php'?>"><?=e($deleted?$tr('Sign-in page','Till inloggningen'):$tr('Back to planner','Tillbaka till planeraren'))?></a></header>
<?php if($deleted):?>
<section role="status"><h2><?=e($tr('Account deleted','Kontot har raderats'))?></h2><p><?=e($tr('Your account and its records in the active application database have been deleted. You are signed out.','Ditt konto och dess uppgifter i appens aktiva databas har raderats. Du är utloggad.'))?></p><p class="muted"><?=e($tr('Separate local meter logs, server backups and downloaded files are not deleted by the app.','Separata lokala mätarloggar, serversäkerhetskopior och nedladdade filer raderas inte av appen.'))?></p><p><a href="index.php?lang=<?=e($language)?>#login"><?=e($tr('Return to sign-in','Gå till inloggningen'))?></a></p></section>
<?php else:?>
<section><h2><?=e($tr('Account','Konto'))?></h2><p class="muted"><?=e($tr('Signed in as','Inloggad som'))?></p><p><strong><?=e($email)?></strong></p><p><a target="_blank" rel="noopener" href="documentation.html?lang=<?=e($language)?>#<?=e($language)?>-accounts-privacy"><?=e($tr('Privacy and account data','Integritet och kontouppgifter'))?></a></p></section>
<details <?=$error!==''?'open':''?>><summary class="danger"><?=e($tr('Delete account permanently','Radera kontot permanent'))?></summary>
<p><?=e($tr('This deletes all your properties, spaces, appliances, configurations and their saved revisions, measurement datasets, meter connections, and remote meter history stored by the application. It also revokes remembered logins and remote connector access. This cannot be undone.','Detta raderar alla dina fastigheter, utrymmen, apparater, konfigurationer och sparade versioner, mätdata, mätaranslutningar samt fjärrmätarhistorik som appen lagrar. Sparade inloggningar och fjärranslutningars åtkomst återkallas. Åtgärden kan inte ångras.'))?></p>
<p class="muted"><?=e($tr('Export anything you wish to keep first. Separate local meter logs, server backups and files you downloaded are not removed. Local logging may continue; contact the administrator if you want it stopped or its history removed.','Exportera det du vill behålla först. Separata lokala mätarloggar, serversäkerhetskopior och nedladdade filer tas inte bort. Lokal loggning kan fortsätta; kontakta administratören om du vill stoppa den eller ta bort dess historik.'))?></p>
<?php if($error!==''):?><p class="error" role="alert"><?=e($error)?></p><?php endif;?>
<form method="post" action="profile.php" autocomplete="off">
<input type="hidden" name="action" value="delete_account"><input type="hidden" name="csrf" value="<?=e(csrf())?>">
<label><?=e($tr('Current password','Nuvarande lösenord'))?><input type="password" name="password" autocomplete="current-password" maxlength="72" required></label>
<label class="check"><input type="checkbox" name="confirm_delete" value="1" required><span><?=e($tr('I understand that my account and all its saved application data will be permanently deleted.','Jag förstår att mitt konto och alla dess sparade uppgifter i appen raderas permanent.'))?></span></label>
<button type="submit"><?=e($tr('Permanently delete my account','Radera mitt konto permanent'))?></button>
</form></details>
<?php endif;?>
</main></body></html>
