"""Scope every operational change to the named Energy Planner application."""
import contextlib,fcntl,grp,os,pwd,re,shutil,sqlite3,stat,subprocess,tempfile,time
from pathlib import Path
WEB=Path('/var/www/html/priv/energyplanner')
OLD_WEB=Path('/var/www/html/energy-planner')
PRIVATE=Path('/usr/local/share/energy-planner')
DATA=Path('/var/lib/energy-planner')
DB=DATA/'energy.sqlite'
CONF=Path('/etc/apache2/conf-available/energy-planner.conf')
ENABLED=Path('/etc/apache2/conf-enabled/energy-planner.conf')
BRIDGE_UNIT=Path('/etc/systemd/system/energy-planner-homewizard.service')
TMPFILES=Path('/etc/tmpfiles.d/energy-planner.conf')
CACHE=Path('/var/lib/energy-planner-hw')
LOGGER_CODE=Path('/opt/homewizard-logger')
LOGGER_CONF=Path('/etc/homewizard-logger')
LOGGER_DATA=Path('/var/lib/homewizard-logger')
LOGGER_UNIT=Path('/etc/systemd/system/homewizard-logger.service')
LOGGER_BIN=Path('/usr/local/bin/homewizard-logger')
BACKUPS=Path('/var/backups/energy-planner')
MAINT=Path('/etc/apache2/conf-enabled/zz-energy-planner-maintenance.conf')
RUNTIME_LOCK=Path('/run/lock/energy-planner-runtime.lock')
OPS_LOCK=Path('/run/lock/energy-planner-ops.lock')
def run(*a,**kw):return subprocess.run([str(x) for x in a],check=True,**kw)
def active(s):return subprocess.run(['systemctl','is-active','--quiet',s]).returncode==0
def exists(p):return p.exists() or p.is_symlink()
def guard(p,leaf_symlink=False):
    for q in (p,*p.parents):
        if q.is_symlink() and (q!=p or not leaf_symlink):raise RuntimeError('Refusing symlink: '+str(q))
def mkdir(p,mode=0o755,owner='root',group='root'):
    guard(p);p.mkdir(parents=True,exist_ok=True)
    os.chmod(p,mode);os.chown(p,pwd.getpwnam(owner).pw_uid,grp.getgrnam(group).gr_gid)
def copy_file(src,dst,mode=None,owner=None,group=None):
    guard(dst);dst.parent.mkdir(parents=True,exist_ok=True);fd,tmp=tempfile.mkstemp(prefix='.energy-',dir=dst.parent);os.close(fd);tmp=Path(tmp)
    try:
        shutil.copyfile(src,tmp)
        st=src.stat();os.chmod(tmp,mode if mode is not None else stat.S_IMODE(st.st_mode))
        os.chown(tmp,pwd.getpwnam(owner).pw_uid if owner else st.st_uid,grp.getgrnam(group).gr_gid if group else st.st_gid)
        os.replace(tmp,dst)
    finally:tmp.unlink(missing_ok=True)
def write_file(dst,body,mode=0o644,owner='root',group='root'):
    with tempfile.TemporaryDirectory() as td:
        p=Path(td)/'file';p.write_text(body);copy_file(p,dst,mode,owner,group)
def lock_file(p,mode,group):
    guard(p);fd=os.open(p,os.O_CREAT|os.O_RDWR|os.O_NOFOLLOW,mode)
    os.fchmod(fd,mode);os.fchown(fd,0,grp.getgrnam(group).gr_gid);return os.fdopen(fd,'r+')
@contextlib.contextmanager
def operations():
    with lock_file(OPS_LOCK,0o600,'root') as f:
        fcntl.flock(f,fcntl.LOCK_EX|fcntl.LOCK_NB);yield
@contextlib.contextmanager
def maintenance():
    if exists(MAINT):raise RuntimeError('Existing Energy Planner maintenance config; review it before continuing.')
    # Directory sections only for the two exact Energy Planner roots, not other sites/URLs.
    body='\n'.join(f'<Directory "{p}">\n    Require all denied\n</Directory>' for p in (OLD_WEB,WEB))+'\n'
    write_file(MAINT,body)
    apache_running=active('apache2')
    try:
        run('apache2ctl','configtest')
        if apache_running:run('systemctl','reload','apache2')
        with lock_file(RUNTIME_LOCK,0o660,'www-data') as f:
            fcntl.flock(f,fcntl.LOCK_EX)
            yield
    finally:
        MAINT.unlink(missing_ok=True)
        run('apache2ctl','configtest')
        if apache_running:run('systemctl','reload','apache2')
def check_db(src,versions=(7,8,9,10,11,12,13,14,15)):
    with contextlib.closing(sqlite3.connect(src.resolve().as_uri()+'?mode=ro',uri=True,timeout=30)) as d:
        if d.execute('PRAGMA integrity_check').fetchall()!=[('ok',)]:raise RuntimeError('Database integrity check failed.')
        if d.execute('PRAGMA user_version').fetchone()[0] not in versions:raise RuntimeError('Unexpected database schema.')
        if d.execute('PRAGMA foreign_key_check').fetchone():raise RuntimeError('Database has orphaned foreign keys.')
def db_snapshot(src,dst):
    guard(src);dst.parent.mkdir(parents=True,exist_ok=True)
    with contextlib.closing(sqlite3.connect(src.resolve().as_uri()+'?mode=ro',uri=True,timeout=30)) as a,contextlib.closing(sqlite3.connect(dst,timeout=30)) as b:
        a.backup(b,pages=256,sleep=.1)
    with contextlib.closing(sqlite3.connect(dst)) as b:b.execute('PRAGMA journal_mode=DELETE').fetchone()
    check_db(dst)
    # DB backup may open newly created sidecars. Do not leave them root-owned.
    st=src.stat()
    for suffix in ('-wal','-shm'):
        p=Path(str(src)+suffix)
        if p.exists() and p.stat().st_uid==0:os.chown(p,st.st_uid,st.st_gid)
def installed_layout():
    if WEB.is_dir() and OLD_WEB.is_dir():raise RuntimeError('Both old/new web roots exist; review manually.')
    if WEB.is_dir():return WEB
    if OLD_WEB.is_dir():return OLD_WEB
    raise RuntimeError('Energy Planner web root not found.')
def check_config(web):
    guard(CONF);guard(ENABLED,True)
    if not CONF.is_file() or not ENABLED.is_symlink() or ENABLED.resolve()!=CONF.resolve():raise RuntimeError('Expected enabled Energy Planner Apache config.')
    content=CONF.read_text()
    if str(web) not in content:raise RuntimeError('Application config does not refer to expected web root.')
    return content
def rewrite_config(content):
    result=content.replace(str(OLD_WEB),str(WEB))
    old_alias=re.compile(r'(?m)^([ \t]*Alias[ \t]+)(?:"/heating"|/heating)(?=[ \t])')
    result,n=old_alias.subn(r'\g<1>/priv/energyplanner',result)
    if n!=1:raise RuntimeError('Expected exactly one explicit Alias /heating in energy-planner.conf; no configuration changed.')
    # Only the previous application's root URL; no blanket rewrite.
    result+='\n# Energy Planner legacy bookmark\nRedirectMatch 302 ^/heating/?$ /priv/energyplanner/\n'
    return result
def inspect_apache_refs():
    # Refuse to edit external vhosts or additional configs automatically.
    for folder in ('sites-enabled','conf-enabled'):
        for p in (Path('/etc/apache2')/folder).glob('*.conf'):
            if p.resolve()==CONF.resolve():continue
            if p==MAINT:continue
            t=p.read_text(errors='replace')
            if str(OLD_WEB) in t or re.search(r'(?m)^\s*(Alias|ProxyPass|RewriteRule)\s+"?/heating(?:[/ "\t]|$)',t):
                raise RuntimeError('External Apache config also refers to old Energy Planner: '+str(p)+'; review manually. Nothing changed.')
def bridge_setup(ops):
    if not shutil.which('systemctl'):raise RuntimeError('systemd required.')
    try:pwd.getpwnam('homewizard-logger')
    except KeyError:run('useradd','--system','--user-group','--no-create-home','--shell','/usr/sbin/nologin','homewizard-logger')
    mkdir(CACHE,0o2750,'homewizard-logger','www-data')
    copy_file(ops/'energy-planner-homewizard.service',BRIDGE_UNIT,0o644,'root','root')
    copy_file(ops/'energy-planner-tmpfiles.conf',TMPFILES,0o644,'root','root')
    run('systemd-tmpfiles','--create',TMPFILES);run('systemctl','daemon-reload')
    if LOGGER_CONF.joinpath('config.json').is_file():
        run('systemctl','enable','--now','energy-planner-homewizard.service')
        if (ops/'hw_export.py').is_file():
            # Check the real PHP-to-Unix-socket path with www-data permissions.
            # An invalid synthetic request must return a JSON error, without reading data.
            php=shutil.which('php8.3') or shutil.which('php')
            probe='''$s=@stream_socket_client("unix:///var/lib/energy-planner-hw/export.sock",$n,$e,1);if(!$s)exit(1);stream_set_timeout($s,2);fwrite($s,"{}\n");$x=json_decode(fgets($s),true);exit(isset($x["error"])?0:1);'''
            for _ in range(20):
                result=subprocess.run(['runuser','-u','www-data','--',php,'-r',probe],capture_output=True)
                if result.returncode==0 and active('energy-planner-homewizard.service'):break
                time.sleep(.5)
            else:raise RuntimeError('HomeWizard export socket did not pass the local PHP permission/response check.')
def enable_conf():
    guard(ENABLED,True)
    if exists(ENABLED):
        if not ENABLED.is_symlink() or ENABLED.resolve()!=CONF.resolve():raise RuntimeError('Unexpected Apache conf-enabled target.')
    else:ENABLED.symlink_to('../conf-available/energy-planner.conf')
def app_root_list(web):return [web,PRIVATE,DATA,CONF,BRIDGE_UNIT,TMPFILES]
def logger_root_list():return [LOGGER_CODE,LOGGER_CONF,LOGGER_DATA,LOGGER_UNIT]

def maintenance_setup(ops):
    """Install/reload only this application's timer; undo on setup failure."""
    unit_dir=Path('/etc/systemd/system')
    names=('energy-planner-maintenance.service','energy-planner-maintenance.timer')
    paths=[unit_dir/n for n in names]
    for p in paths:guard(p)
    enabled=subprocess.run(['systemctl','is-enabled','--quiet',names[1]]).returncode==0
    running=active(names[1])
    with tempfile.TemporaryDirectory(prefix='energy-timer-') as td:
        old=Path(td)
        for p in paths:
            if p.exists():shutil.copy2(p,old/p.name)
        try:
            for p in paths:copy_file(ops/p.name,p,0o644,'root','root')
            run('systemctl','daemon-reload')
            run('systemctl','enable','--now',names[1])
        except BaseException:
            subprocess.run(['systemctl','disable','--now',names[1]],check=False)
            for p in paths:
                if (old/p.name).exists():copy_file(old/p.name,p,0o644,'root','root')
                else:p.unlink(missing_ok=True)
            subprocess.run(['systemctl','daemon-reload'],check=False)
            if enabled:subprocess.run(['systemctl','enable',names[1]],check=False)
            if running:subprocess.run(['systemctl','start',names[1]],check=False)
            raise
