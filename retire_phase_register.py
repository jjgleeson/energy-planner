#!/usr/bin/env python3
"""Deregister the obsolete standalone Phase Register only, after verified migration/backup.
Dry run by default. Active installation files are removed from service paths
and retained in a root-only recovery folder; no other sites or logger are touched.
"""
import argparse,fcntl,hashlib,json,os,re,shutil,sqlite3,subprocess,sys,tempfile,zipfile
from pathlib import Path
APP=Path('/var/www/html/priv/energyplanner')
DB=Path('/var/lib/energy-planner/energy.sqlite')
CONF=Path('/etc/apache2/conf-available/energy-planner.conf')
OPS=Path('/usr/local/share/energy-planner/ops/backup_energy_planner.py')
PHASE=Path('/home/nonroot/phase-register')
DATA=PHASE/'data/phase-register.json'
UNIT=Path('/etc/systemd/system/phase-register.service')
DROP_DIR=Path('/etc/systemd/system/phase-register.service.d')
DROP=DROP_DIR/'20-homewizard-live.conf'
BACKUPS=Path('/var/backups/energy-planner')
SERVICE='phase-register.service'
def safe(p):return not any(q.is_symlink() for q in (p,*p.parents))
def exists(p):return p.exists() or p.is_symlink()
def digest(p):
    if not safe(p) or not p.is_file():raise RuntimeError('Expected original regular file: '+str(p))
    return hashlib.sha256(p.read_bytes()).hexdigest()
def run(*a,**kw):return subprocess.run([str(x) for x in a],check=True,**kw)
def active_app():
    for p in (APP,DB,CONF,OPS):
        if not safe(p):raise RuntimeError('Unexpected symlink: '+str(p))
    dash=(APP/'dashboard.php').read_text()
    expected=14 if 'Energy Planner v0.5.25' in dash else 13 if any(v in dash for v in ('Energy Planner v0.5.23','Energy Planner v0.5.24')) else 12 if any(v in dash for v in ('Energy Planner v0.5.2','Energy Planner v0.5.3','Energy Planner v0.5.4','Energy Planner v0.5.5','Energy Planner v0.5.6','Energy Planner v0.5.7','Energy Planner v0.5.8','Energy Planner v0.5.9','Energy Planner v0.5.10','Energy Planner v0.5.11','Energy Planner v0.5.12','Energy Planner v0.5.13','Energy Planner v0.5.14','Energy Planner v0.5.15','Energy Planner v0.5.16','Energy Planner v0.5.17','Energy Planner v0.5.18','Energy Planner v0.5.19','Energy Planner v0.5.20','Energy Planner v0.5.21','Energy Planner v0.5.22')) else 11 if 'Energy Planner v0.5.1' in dash else 10 if 'Energy Planner v0.5.0' in dash else 8 if 'Energy Planner v0.2.0' in dash else 9 if any(v in dash for v in ('Energy Planner v0.2.1','Energy Planner v0.2.2','Energy Planner v0.4.0')) else None
    if expected is None or str(APP) not in CONF.read_text():raise RuntimeError('Merged planner not verified.')
    with sqlite3.connect(DB.resolve().as_uri()+'?mode=ro',uri=True) as db:
        if db.execute('PRAGMA user_version').fetchone()[0]!=expected or db.execute('PRAGMA integrity_check').fetchall()!=[('ok',)]:raise RuntimeError('Unexpected application DB.')
    return expected
def imported(sha):
    with sqlite3.connect(DB.resolve().as_uri()+'?mode=ro',uri=True) as db:
        return bool(db.execute('SELECT 1 FROM hw_legacy_imports WHERE sha256=?',(sha,)).fetchone())
def apache_check():
    for directory in (Path('/etc/apache2/sites-enabled'),Path('/etc/apache2/conf-enabled')):
        for p in directory.glob('*.conf'):
            text=p.read_text(errors='replace')
            if str(PHASE) in text or re.search(r'(?:ProxyPass|RewriteRule)[^\n]*:8091(?:[/\s"]|$)',text):
                raise RuntimeError('Apache config references the old instance; manual review required: '+str(p))
def service_info():
    r=subprocess.run(['systemctl','show',SERVICE,'-p','FragmentPath','-p','WorkingDirectory','-p','ExecStart','-p','LoadState'],capture_output=True,text=True)
    info=dict(line.split('=',1) for line in r.stdout.splitlines() if '=' in line)
    if r.returncode and info.get('LoadState')!='not-found':
        if SERVICE in r.stderr and 'could not be found' in r.stderr:return {'LoadState':'not-found'}
        raise RuntimeError('Cannot inspect service state: '+r.stderr.strip())
    if not info.get('LoadState'):raise RuntimeError('Unknown systemd service state.')
    return info
def candidates():
    if not any(exists(p) for p in (PHASE,UNIT,DROP_DIR)):
        info=service_info()
        if info.get('LoadState') not in ('not-found',''):raise RuntimeError('Another service with that name exists; no changes made.')
        return []
    if not PHASE.is_dir() or not safe(PHASE):raise RuntimeError('Unexpected old instance directory.')
    if not safe(PHASE/'server.py') or 'appliance register service' not in (PHASE/'server.py').read_text(errors='replace').lower():raise RuntimeError('Old register server signature not verified.')
    sha=digest(DATA)
    if not imported(sha):raise RuntimeError('The exact current phase-register.json was not imported into the merged register. Import it before retirement.')
    apache_check();info=service_info()
    paths=[PHASE]
    if exists(UNIT):
        if not safe(UNIT) or not UNIT.is_file() or str(PHASE/'server.py') not in UNIT.read_text():raise RuntimeError('Unexpected service unit.')
        if info.get('FragmentPath')!=str(UNIT) or info.get('WorkingDirectory')!=str(PHASE) or str(PHASE/'server.py') not in info.get('ExecStart',''):
            raise RuntimeError('Registered service is not the expected old Phase Register.')
        paths.append(UNIT)
    elif info.get('LoadState') not in ('not-found',''):raise RuntimeError('Unexpected registered unit; no changes made.')
    if exists(DROP_DIR):
        if not DROP_DIR.is_dir() or not safe(DROP_DIR) or any(p!=DROP or not safe(p) or not p.is_file() for p in DROP_DIR.iterdir()):raise RuntimeError('Unexpected Phase Register drop-in config; review manually.')
        paths.append(DROP_DIR)
    return paths
def verify_backup(path,expected):
    if not safe(path) or not path.is_file():raise RuntimeError('Backup path must be a regular file.')
    st=path.stat()
    if st.st_uid!=0 or st.st_mode&0o022:raise RuntimeError('Use a root-owned backup not writable by other users.')
    run('python3',OPS,'verify','--archive',path)
    with zipfile.ZipFile(path) as z:
        m=json.loads(z.read('manifest.json'))
        if m.get('schema')!=expected:raise RuntimeError('Backup schema does not match the currently installed planner.')
        if Path('/etc/homewizard-logger/config.json').is_file() and not m.get('logger'):raise RuntimeError('Full logger backup required.')
        if m.get('extra',{}).get('legacy-phase-register.json')!=digest(DATA):raise RuntimeError('Backup lacks the latest original phase-register.json.')
        return m['extra']['legacy-phase-register.json']
def main():
    if os.geteuid()!=0:sys.exit('Run with sudo.')
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--apply',action='store_true');p.add_argument('--backup',type=Path);a=p.parse_args()
    os.umask(0o077);schema=active_app();paths=candidates()
    if not paths:print('The standalone Phase Register is already absent.');return
    print('Would stop/disable ONLY '+SERVICE+' and remove these active paths:')
    for x in paths:print(' ',x)
    print('KEEP: all websites, merged planner, SQLite DB, HomeWizard logger, its history and all backups.')
    if not a.apply:print('Dry run. Nothing changed.');return
    if not a.backup:sys.exit('Apply requires --backup PATH from the full backup utility.')
    sha=verify_backup(a.backup,schema)
    fd=os.open('/run/lock/energy-planner-ops.lock',os.O_CREAT|os.O_RDWR|os.O_NOFOLLOW,0o600)
    with os.fdopen(fd,'r+') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        active_app();paths=candidates()
        if not paths:print('The standalone instance is already absent.');return
        if digest(DATA)!=sha or not imported(sha):raise RuntimeError('Register changed. Import it and back up again.')
        registered=UNIT in paths
        was_active=registered and subprocess.run(['systemctl','is-active','--quiet',SERVICE]).returncode==0
        was_enabled=registered and subprocess.run(['systemctl','is-enabled','--quiet',SERVICE]).returncode==0
        BACKUPS.mkdir(mode=0o700,parents=True,exist_ok=True)
        recovery=Path(tempfile.mkdtemp(prefix='retired-phase-register-',dir=BACKUPS));moved=[]
        try:
            if registered:
                run('systemctl','disable','--now',SERVICE)
                if subprocess.run(['systemctl','is-active','--quiet',SERVICE]).returncode==0:raise RuntimeError('Old service still active.')
            if digest(DATA)!=sha or not imported(sha):raise RuntimeError('Old register changed while stopping; nothing removed.')
            for src in paths:
                if not safe(src):raise RuntimeError('Unexpected path: '+str(src))
                dst=recovery/str(src).lstrip('/');dst.parent.mkdir(parents=True,exist_ok=True)
                shutil.move(str(src),str(dst));moved.append((src,dst))
            run('systemctl','daemon-reload')
            if service_info().get('LoadState') not in ('not-found',''):raise RuntimeError('Old unit still registered.')
            (recovery/'manifest.json').write_text(json.dumps({'service':SERVICE,'was_active':was_active,'was_enabled':was_enabled,'originals':[{'from':str(s),'to':str(t)} for s,t in moved]},indent=2)+'\n')
        except BaseException:
            for src,dst in reversed(moved):shutil.move(str(dst),str(src))
            subprocess.run(['systemctl','daemon-reload'],check=False)
            if was_enabled:subprocess.run(['systemctl','enable',SERVICE],check=False)
            if was_active:subprocess.run(['systemctl','start',SERVICE],check=False)
            raise
        print('Standalone Phase Register deregistered and removed from active paths.')
        print('Root-only recovery archive directory:',recovery)
if __name__=='__main__':main()
