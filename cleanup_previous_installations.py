#!/usr/bin/env python3
"""Dry-run first. Quarantine exact obsolete Energy Planner/Phase Register artefacts only."""
import argparse,fcntl,hashlib,json,os,re,shutil,sqlite3,subprocess,sys,tempfile,zipfile
from pathlib import Path
APP=Path('/var/www/html/priv/energyplanner')
DB=Path('/var/lib/energy-planner/energy.sqlite')
CONF=Path('/etc/apache2/conf-available/energy-planner.conf')
OPS=Path('/usr/local/share/energy-planner/ops/backup_energy_planner.py')
SHARE=Path('/home/nonroot/SHARE')
PHASE=Path('/home/nonroot/phase-register')
PHASE_JSON=PHASE/'data/phase-register.json'
UNIT=Path('/etc/systemd/system/phase-register.service')
DROP=Path('/etc/systemd/system/phase-register.service.d/20-homewizard-live.conf')
BACKUPS=Path('/var/backups/energy-planner')
PACKAGES=('appliance-phase-register-v1.2-update.zip','appliance-phase-register-v1.1-update.zip','appliance-phase-register-server.zip')
FILES={'README.md':'Phase Register','appliance-phase-register.html':'SERVER_MODE','phase-register.service':'phase-register','server.py':'appliance register service'}
def safe(p):
    for q in (p,*p.parents):
        if q.is_symlink():return False
    return True
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def apache_ref(p):
    for root in (Path('/etc/apache2/sites-enabled'),Path('/etc/apache2/conf-enabled')):
        for f in root.glob('*.conf'):
            try:t=f.read_text(errors='replace')
            except OSError:return True
            if str(p) in t or (p==PHASE and re.search(r'ProxyPass[^\n]*:8091(?:/|\s|$)',t)):return True
    return False
def active_app():
    if not safe(APP) or not safe(DB) or not safe(CONF) or not (APP/'dashboard.php').is_file() or not any(v in (APP/'dashboard.php').read_text() for v in ('Energy Planner v0.2.2','Energy Planner v0.4.0','Energy Planner v0.5.0','Energy Planner v0.5.1')) or str(APP) not in CONF.read_text():raise RuntimeError('New Energy Planner not verified; cleanup refused.')
    with sqlite3.connect(DB.resolve().as_uri()+'?mode=ro',uri=True) as db:
        expected=11 if 'Energy Planner v0.5.1' in (APP/'dashboard.php').read_text() else 10 if 'Energy Planner v0.5.0' in (APP/'dashboard.php').read_text() else 9
        if db.execute('PRAGMA user_version').fetchone()[0]!=expected or db.execute('PRAGMA integrity_check').fetchall()!=[('ok',)]:raise RuntimeError('Unexpected database; cleanup refused.')
    return expected
def zip_is_phase(p):
    try:
        with zipfile.ZipFile(p) as z:
            names={Path(x).name for x in z.namelist()}
            return {'server.py','appliance-phase-register.html'}<=names
    except (OSError,zipfile.BadZipFile):return False
def imported():
    if not PHASE_JSON.is_file() or not safe(PHASE_JSON):return False
    with sqlite3.connect(DB.resolve().as_uri()+'?mode=ro',uri=True) as db:
        return bool(db.execute('SELECT 1 FROM hw_legacy_imports WHERE sha256=?',(sha(PHASE_JSON),)).fetchone())
def candidates(retire):
    out=[]
    for n in PACKAGES:
        p=SHARE/n
        if p.is_file() and safe(p) and zip_is_phase(p):out.append(p)
    for n,marker in FILES.items():
        p=SHARE/n
        if p.is_file() and safe(p) and p.stat().st_size<1_000_000 and marker.casefold() in p.read_text(errors='replace').casefold():out.append(p)
    for n in ('phase-register-update-v1.1','phase-register-update-v1.2'):
        p=Path('/home/nonroot')/n
        allowed=(p/'server.py').is_file() and (p/'upgrade.sh').is_file() and 'appliance register service' in (p/'server.py').read_text(errors='replace').lower()
        if p.is_dir() and safe(p) and allowed and not apache_ref(p):
            # Do not move an active service's WorkingDirectory/ExecStart.
            state=subprocess.run(['systemctl','show','phase-register.service','-p','WorkingDirectory','-p','ExecStart'],capture_output=True,text=True).stdout
            if str(p) not in state:out.append(p)
    # Obsolete copies of old web root (if any) must be identifiable and unreferenced.
    for p in (Path('/var/www/html/heating'),Path('/var/www/html/energy-planner')):
        dash=p/'dashboard.php'
        if not (p.is_dir() and safe(p) and dash.is_file()):continue
        if re.search(r'(?:Heating|Energy) Planner v0\.1\.\d+',dash.read_text(errors='replace')) and not apache_ref(p):
            out.append(p)
        else:print('KEEP (unverified or referenced):',p)
    if retire:
        if not imported():raise RuntimeError('Old register has not been imported (exact file checksum). Import current phase-register.json before retirement.')
        if apache_ref(PHASE):raise RuntimeError('Apache references the standalone register; review manually.')
        if not PHASE.is_dir() or not safe(PHASE):raise RuntimeError('Unexpected standalone register path.')
        if UNIT.exists():
            if not safe(UNIT) or str(PHASE) not in UNIT.read_text():raise RuntimeError('Unexpected phase-register.service.')
            state=subprocess.run(['systemctl','show','phase-register.service','-p','FragmentPath','-p','WorkingDirectory','-p','ExecStart'],capture_output=True,text=True,check=True).stdout
            if 'FragmentPath='+str(UNIT) not in state or str(PHASE) not in state:raise RuntimeError('Unexpected active phase-register unit.')
        out.append(PHASE)
        if UNIT.is_file():out.append(UNIT)
        if DROP.is_file() and safe(DROP):out.append(DROP)
    return out
def main():
    if os.geteuid()!=0:sys.exit('Run with sudo.')
    os.umask(0o077)
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--apply',action='store_true');p.add_argument('--retire-phase-register',action='store_true');p.add_argument('--backup',type=Path);a=p.parse_args()
    expected=active_app()
    if a.apply:
        if not a.backup or not a.backup.is_file():sys.exit('Apply requires --backup PATH to a verified new full backup.')
        subprocess.run(['python3',str(OPS),'verify','--archive',str(a.backup)],check=True)
        with zipfile.ZipFile(a.backup) as z:
            m=json.loads(z.read('manifest.json'))
            if m.get('schema')!=expected:sys.exit('Backup must match the installed schema.')
            if Path('/etc/homewizard-logger/config.json').is_file() and not m.get('logger'):sys.exit('Full logger backup required, not application-only.')
            if a.retire_phase_register and m.get('extra',{}).get('legacy-phase-register.json')!=sha(PHASE_JSON):sys.exit('Backup must contain the exact latest standalone register.')
    fd=os.open('/run/lock/energy-planner-ops.lock',os.O_CREAT|os.O_RDWR|os.O_NOFOLLOW,0o600)
    with os.fdopen(fd,'r+') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        expected=active_app();items=candidates(a.retire_phase_register)
        print('QUARANTINE candidates:' if a.apply else 'DRY RUN — would quarantine:')
        for x in items:print(' ',x)
        print('KEEP: all other sites, priv parent, active Energy Planner, SQLite database, HomeWizard logger, history, config and exports.')
        if not a.apply or not items:return
        if a.retire_phase_register:
            # Stop only the old standalone service. Recheck exact data after stop.
            was_active=subprocess.run(['systemctl','is-active','--quiet','phase-register.service']).returncode==0
            if was_active:subprocess.run(['systemctl','stop','phase-register.service'],check=True)
            if not imported():
                if was_active:subprocess.run(['systemctl','start','phase-register.service'],check=True)
                raise RuntimeError('Standalone register changed since import; nothing moved.')
            subprocess.run(['systemctl','disable','phase-register.service'],check=True) if UNIT.exists() else None
        else:was_active=False
        BACKUPS.mkdir(parents=True,exist_ok=True,mode=0o700)
        dest=Path(tempfile.mkdtemp(prefix='cleanup-quarantine-',dir=BACKUPS));moved=[]
        try:
            for src in items:
                if not safe(src):raise RuntimeError('Unexpected symlink: '+str(src))
                target=dest/str(src).lstrip('/');target.parent.mkdir(parents=True,exist_ok=True)
                shutil.move(str(src),str(target));moved.append((src,target))
            if a.retire_phase_register:subprocess.run(['systemctl','daemon-reload'],check=True)
            (dest/'manifest.json').write_text(json.dumps({'moved':[{'original':str(x),'quarantine':str(y)} for x,y in moved]},indent=2)+'\n')
        except BaseException:
            for x,y in reversed(moved):shutil.move(str(y),str(x))
            if a.retire_phase_register:
                subprocess.run(['systemctl','daemon-reload'],check=False)
                if UNIT.exists():subprocess.run(['systemctl','enable','phase-register.service'],check=False)
                if was_active:subprocess.run(['systemctl','start','phase-register.service'],check=False)
            raise
        print('Quarantined, not deleted:',dest)
if __name__=='__main__':main()
