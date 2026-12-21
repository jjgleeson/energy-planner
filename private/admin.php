<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli')exit(1);
require __DIR__.'/bootstrap.php';
if($argc!==3||$argv[1]!=='reset'){fwrite(STDERR,"Usage: admin.php reset EMAIL (password supplied on stdin)\n");exit(1);}
$email=strtolower(trim($argv[2]));$password=rtrim((string)fgets(STDIN),"\r\n");
if(!password_valid($password)){fwrite(STDERR,"Password must contain 12–72 bytes.\n");exit(1);}
$d=db();$q=query($d,'UPDATE users SET password_hash=?, auth_version=auth_version+1 WHERE email=?',[password_hash($password,PASSWORD_DEFAULT),$email]);
if($q->rowCount()!==1){fwrite(STDERR,"Account not found.\n");exit(1);}echo "Password reset. Existing authenticated sessions are revoked on their next request.\n";
