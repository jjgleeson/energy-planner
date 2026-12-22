#!/usr/bin/env python3
"""Full scoped Energy Planner + HomeWizard backups; verified, portable ZIPs."""
from __future__ import annotations
import argparse,contextlib,fcntl,grp,hashlib,json,os,pwd,re,shutil,sqlite3,stat,sys,tempfile,time,zipfile
from pathlib import Path,PurePosixPath
import deployment as D
import recovery
FORMAT=4
REQUIRED=['index.php','dashboard.php','api.php','homewizard.js']
LEGACY_REQUIRED=['index.php','dashboard.php','api.php']
PHASE_DATA=Path('/home/nonroot/phase-register/data/phase-register.json')
def sha_file(p):
    h=hashlib.sha256()
    with p.open('rb') as f:
        for b in iter(lambda:f.read(1024*1024),b''):h.update(b)
    return h.hexdigest()
def info(p):
    s=p.stat();return {'mode':stat.S_IMODE(s.st_mode),'user':pwd.getpwuid(s.st_uid).pw_name,'group':grp.getgrgid(s.st_gid).gr_name}
def safe_name(n):
    p=PurePosixPath(n)
    return bool(n and not p.is_absolute() and '\\' not in n and '..' not in p.parts and str(p)==n)
def roots(web,logger):
    return [web,D.PRIVATE,D.DATA,D.CONF,D.BRIDGE_UNIT,D.TMPFILES]+(D.logger_root_list() if logger else [])
def snapshot_entries(web,logger,stage):
    entries=[];payload=stage/'payload';payload.mkdir()
    def add(p,src=None):
        D.guard(p)
        if p.is_symlink() or not (p.is_dir() or p.is_file()):raise RuntimeError('Unsupported file: '+str(p))
        rel=str(p).lstrip('/');dest=payload/rel;metadata=info(p)
        if p.is_dir():
            dest.mkdir(parents=True,exist_ok=True);entries.append({'path':rel,'type':'dir',**metadata});return
        dest.parent.mkdir(parents=True,exist_ok=True)
        if p==D.DB:D.db_snapshot(p,dest)
        elif src:
            f,size=src
            with dest.open('wb') as out:
                while size:
                    chunk=f.read(min(1024*1024,size))
                    if not chunk:raise RuntimeError('Logger data changed unexpectedly during backup.')
                    out.write(chunk);size-=len(chunk)
                # The logger lock was held when size was captured. A torn last record
                # is preserved, rather than fabricated; logger recovers it on restart.
        else:
            before=p.stat();shutil.copyfile(p,dest);after=p.stat()
            if (before.st_size,before.st_mtime_ns)!=(after.st_size,after.st_mtime_ns):raise RuntimeError('File changed during backup: '+str(p))
        entries.append({'path':rel,'type':'file',**metadata,'size':dest.stat().st_size,'sha256':sha_file(dest)})
    for r in roots(web,logger):
        if r==D.LOGGER_DATA or not D.exists(r):continue
        for p in [r]+(sorted(r.rglob('*')) if r.is_dir() else []):
            if p.is_relative_to(D.DATA/'demo-sessions') or p.name in ('external-api.sqlite','external-api.sqlite-wal','external-api.sqlite-shm','external-api.sqlite-journal','nominatim.lock'):continue
            if '__pycache__' in p.parts or p.name.endswith('.pyc') or p in [Path(str(D.DB)+s) for s in ('-wal','-shm','-journal')]:continue
            add(p)
    if logger:
        # Keep each captured file descriptor valid even if the logger rotates/compresses a day.
        handles=[]
        try:
            with (D.LOGGER_DATA/'.lock').open('rb') as lock:
                fcntl.flock(lock,fcntl.LOCK_SH)
                add(D.LOGGER_DATA)
                for p in sorted(D.LOGGER_DATA.iterdir()):
                    if not re.fullmatch(r'p1_\d{4}-\d{2}-\d{2}\.csv(?:\.gz)?',p.name):continue
                    D.guard(p);f=p.open('rb');handles.append((p,f,os.fstat(f.fileno()).st_size,info(p)))
                fcntl.flock(lock,fcntl.LOCK_UN)
            for p,f,size,meta in handles:
                rel=str(p).lstrip('/');dest=payload/rel;dest.parent.mkdir(parents=True,exist_ok=True)
                with dest.open('wb') as out:
                    remaining=size
                    while remaining:
                        chunk=f.read(min(1024*1024,remaining))
                        if not chunk:raise RuntimeError('Captured logger file shortened.')
                        out.write(chunk);remaining-=len(chunk)
                entries.append({'path':rel,'type':'file',**meta,'size':dest.stat().st_size,'sha256':sha_file(dest)})
        finally:
            for _,f,_,_ in handles:f.close()
    return entries
def backup(output,include_logger=True,web=None):
    web=web or D.installed_layout()
    output=Path(output).absolute();D.guard(output)
    if output.is_relative_to(Path('/var/www')) or output.is_relative_to(recovery.JOURNAL.parent) or any(output.is_relative_to(r) for r in roots(web,True)):raise RuntimeError('Backup destination must be outside application roots.')
    if D.exists(output):raise RuntimeError('Backup output already exists.')
    output.parent.mkdir(parents=True,exist_ok=True)
    for p in (web,D.PRIVATE,D.DATA,D.CONF,D.DB):D.guard(p)
    if not all(p.is_dir() for p in (web,D.PRIVATE,D.DATA)) or not D.CONF.is_file() or not D.DB.is_file():raise RuntimeError('Incomplete installation.')
    with contextlib.closing(sqlite3.connect(D.DB.resolve().as_uri()+'?mode=ro',uri=True)) as db:
        schema=db.execute('PRAGMA user_version').fetchone()[0]
    D.check_db(D.DB,(8,9,10,11,12,13,14,15) if web==D.WEB else (7,))
    if schema>=8 and not (D.BRIDGE_UNIT.is_file() and D.TMPFILES.is_file()):raise RuntimeError('Missing bridge deployment files.')
    logger=False; present=[D.exists(p) for p in D.logger_root_list()]
    if include_logger and any(present):
        if not all(present) or not (D.LOGGER_CONF/'config.json').is_file():raise RuntimeError('Partial logger installation; repair it or explicitly use --application-only.')
        logger=True
    with tempfile.TemporaryDirectory(prefix='energy-backup-') as td:
        stage=Path(td);entries=snapshot_entries(web,logger,stage)
        extra={}
        # Preserve the not-yet-imported old register as evidence, never restore it as a website.
        if PHASE_DATA.is_file() and not PHASE_DATA.is_symlink():
            legacy=stage/'legacy-phase-register.json';shutil.copyfile(PHASE_DATA,legacy);extra['legacy-phase-register.json']=sha_file(legacy)
        tools=stage/'tools';tools.mkdir()
        for name in ('backup_energy_planner.py','deployment.py','recovery.py'):
            p=Path(__file__).parent/name;shutil.copyfile(p,tools/name);extra['tools/'+name]=sha_file(tools/name)
        recovery_note=stage/'RECOVERY.txt';recovery_note.write_text('Private full recovery archive. ZIP is NOT encrypted; includes account hashes and, if selected, logger credentials/history. Use tools/backup_energy_planner.py verify/restore --archive PATH. Hardened archives require the latest independent deletion journal alongside this ZIP; it is deliberately not included. Install system dependencies and configure HTTPS/vhost separately. Do not execute code from an untrusted archive.\n');extra['RECOVERY.txt']=sha_file(recovery_note)
        manifest={'format':FORMAT,'web_root':str(web),'schema':schema,'created_utc':time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime()),'logger':logger,'logger_running':logger and D.active('homewizard-logger.service'),'entries':entries,'extra':extra}
        if (D.PRIVATE/'recovery.php').is_file():
            manifest['recovery']=recovery.checkpoint()
        (stage/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
        fd,tmp=tempfile.mkstemp(prefix='.energy-backup-',suffix='.zip',dir=output.parent);os.close(fd);tmp=Path(tmp)
        try:
            with zipfile.ZipFile(tmp,'w',zipfile.ZIP_DEFLATED,compresslevel=5,allowZip64=True) as z:
                for p in sorted(stage.rglob('*')):
                    if p.is_file():z.write(p,p.relative_to(stage))
            with tempfile.TemporaryDirectory(prefix='energy-verify-') as verify_dir:verify(tmp,Path(verify_dir))
            os.chmod(tmp,0o600);os.link(tmp,output);tmp.unlink()
        finally:tmp.unlink(missing_ok=True)
    print('Verified backup:',output,flush=True);return output
def verify(archive,stage):
    """Checked extraction into a private workspace; no extractall, symlinks or unknown roots."""
    archive=Path(archive);stage=Path(stage)
    with zipfile.ZipFile(archive) as z:
        names=z.namelist()
        if len(set(names))!=len(names) or any(not safe_name(n) for n in names):raise RuntimeError('Invalid or duplicate ZIP paths.')
        if z.getinfo('manifest.json').file_size>20_000_000:raise RuntimeError('Manifest too large.')
        m=json.loads(z.read('manifest.json'))
        if m.get('format')!=FORMAT or m.get('web_root') not in (str(D.WEB),str(D.OLD_WEB)) or type(m.get('logger')) is not bool:raise RuntimeError('Unsupported backup format/layout.')
        web=Path(m['web_root']);schema=m.get('schema')
        if schema not in ((8,9,10,11,12,13,14,15) if web==D.WEB else (7,)):raise RuntimeError('Schema/layout mismatch.')
        permitted=roots(web,m['logger']); entries={}
        for e in m['entries']:
            n=e['path']
            if not safe_name(n) or n in entries or not any((Path('/')/n).is_relative_to(r) for r in permitted):raise RuntimeError('Invalid manifest entry.')
            if e['type'] not in ('dir','file') or type(e['mode']) is not int or not 0<=e['mode']<=0o3777 or e['mode']&0o4000:raise RuntimeError('Invalid permission entry.')
            if not re.fullmatch(r'[a-zA-Z0-9_.-]+',e['user']) or not re.fullmatch(r'[a-zA-Z0-9_.-]+',e['group']):raise RuntimeError('Invalid owner/group.')
            entries[n]=e
        required=[web,D.PRIVATE,D.DATA,D.CONF,D.DB,*(web/n for n in (REQUIRED if schema>=8 else LEGACY_REQUIRED)),D.PRIVATE/'bootstrap.php']
        if schema>=8:required +=[D.BRIDGE_UNIT,D.TMPFILES,D.PRIVATE/'homewizard.php',D.PRIVATE/'ops'/'hw_bridge.py']
        if schema>=15:required +=[D.PRIVATE/'schema-v15.sql',D.PRIVATE/'hourly-history.php',D.PRIVATE/'ops'/'hw_hourly.py']
        if schema>=14:required +=[D.PRIVATE/'schema-v14.sql',D.PRIVATE/'ops'/'migrate_v14.py']
        if schema>=13:required +=[D.PRIVATE/'schema-v13.sql']
        if schema>=12:required +=[D.PRIVATE/'schema-v12.sql',D.PRIVATE/'appliances.php',D.PRIVATE/'ops'/'copy_property_appliances.py']
        if schema>=11:required +=[D.PRIVATE/'schema-v11.sql',D.PRIVATE/'categories.php',web/'categories.js',web/'phase-autosave.js',web/'release-v51.css']
        if schema>=10:required +=[D.PRIVATE/'schema-v10.sql',D.PRIVATE/'measurements.php',D.PRIVATE/'remote.php',*(web/n for n in ('ingest.php','remote-connector.py','weather-calibration.js','weather-calibration-worker.js','release-v5.css'))]
        if schema>=9:required +=[D.PRIVATE/'homewizard-export.php',D.PRIVATE/'homewizard-history-schema.sql',D.PRIVATE/'ops'/'hw_export.py']
        if 'recovery' in m:
            required += [D.PRIVATE/n for n in ('recovery.php','limits.php','external-api.php','maintenance.php')]
            required += [D.PRIVATE/'ops'/n for n in ('recovery.py','energy-planner-maintenance.service','energy-planner-maintenance.timer')]
        if m['logger']:required+=D.logger_root_list()+[D.LOGGER_CONF/'config.json',D.LOGGER_CODE/'logger.py']
        if any(str(p).lstrip('/') not in entries for p in required):raise RuntimeError('Incomplete archive.')
        extra=m.get('extra',{})
        if not set(extra)<= {'RECOVERY.txt','legacy-phase-register.json','tools/backup_energy_planner.py','tools/deployment.py','tools/recovery.py'}:raise RuntimeError('Unexpected archive extras.')
        expected={'manifest.json',*extra,*('payload/'+n for n,e in entries.items() if e['type']=='file')}
        if set(names)!=expected:raise RuntimeError('Unexpected or missing ZIP members.')
        for n,e in sorted(entries.items(),key=lambda item:(item[0].count('/'),item[0])):
            p=stage/'payload'/n
            if e['type']=='dir':p.mkdir(parents=True,exist_ok=True);continue
            p.parent.mkdir(parents=True,exist_ok=True)
            zi=z.getinfo('payload/'+n)
            if zi.file_size!=e['size']:raise RuntimeError('Backup file size mismatch: '+n)
            with z.open(zi) as f,p.open('xb') as out:shutil.copyfileobj(f,out)
            if sha_file(p)!=e['sha256']:raise RuntimeError('Backup checksum mismatch: '+n)
        for n,h in extra.items():
            p=stage/n;p.parent.mkdir(parents=True,exist_ok=True)
            with z.open(n) as f,p.open('xb') as out:shutil.copyfileobj(f,out)
            if sha_file(p)!=h:raise RuntimeError('Backup extra checksum mismatch.')
        D.check_db(stage/'payload'/str(D.DB).lstrip('/'),(schema,))
        dash=stage/'payload'/str(web/'dashboard.php').lstrip('/')
        version_text=dash.read_text(errors='replace')
        if any(v in version_text for v in ('Energy Planner v0.5.32','Energy Planner v1.0.0','Energy Planner v1.1.0','Energy Planner v1.1.1')):
            for path in (web/'profile.php', web/'context-help.js', web/'context-help.css', D.PRIVATE/'account-profile.php'):
                if str(path).lstrip('/') not in entries:raise RuntimeError('Incomplete profile or contextual help archive.')

        if any(v in version_text for v in ('Energy Planner v0.5.24','Energy Planner v0.5.25','Energy Planner v0.5.26','Energy Planner v0.5.27','Energy Planner v0.5.28','Energy Planner v0.5.29','Energy Planner v0.5.30','Energy Planner v0.5.31','Energy Planner v0.5.32','Energy Planner v1.0.0','Energy Planner v1.1.0','Energy Planner v1.1.1')):
            for name in ('section-folds.js','section-folds.css'):
                if str(web/name).lstrip('/') not in entries:raise RuntimeError('Incomplete section disclosure archive.')
        if any(v in version_text for v in ('Energy Planner v0.5.26','Energy Planner v0.5.27','Energy Planner v0.5.28','Energy Planner v0.5.29','Energy Planner v0.5.30','Energy Planner v0.5.31','Energy Planner v0.5.32','Energy Planner v1.0.0','Energy Planner v1.1.0','Energy Planner v1.1.1')):
            for name in ('landing-house.webp', 'landing-live-en.png', 'landing-live-sv.png', 'getting-started-en-2.png', 'getting-started-en-3.png', 'getting-started-en-4.png', 'getting-started-sv-2.png', 'getting-started-sv-3.png', 'getting-started-sv-4.png'):
                if str(web/name).lstrip('/') not in entries:raise RuntimeError('Incomplete landing page image archive.')
        if any(v in version_text for v in ('Energy Planner v0.5.27','Energy Planner v0.5.28','Energy Planner v0.5.29','Energy Planner v0.5.30','Energy Planner v0.5.31','Energy Planner v0.5.32','Energy Planner v1.0.0','Energy Planner v1.1.0','Energy Planner v1.1.1')):
            for path in (web/'landing-preview.js', D.PRIVATE/'defaults.php', D.PRIVATE/'defaults.json'):
                if str(path).lstrip('/') not in entries:raise RuntimeError('Incomplete defaults or landing image preview archive.')
        # Older v0.5.19 upgrades may have omitted these files; permit recovery
        # of those installations so they can be repaired by v0.5.20.
        if any(v in version_text for v in ('Energy Planner v0.5.20','Energy Planner v0.5.21','Energy Planner v0.5.22','Energy Planner v0.5.23','Energy Planner v0.5.24','Energy Planner v0.5.25','Energy Planner v0.5.26','Energy Planner v0.5.27','Energy Planner v0.5.28','Energy Planner v0.5.29','Energy Planner v0.5.30','Energy Planner v0.5.31','Energy Planner v0.5.32','Energy Planner v1.0.0','Energy Planner v1.1.0','Energy Planner v1.1.1')):
            for name in ('configuration-review-engine.js','configuration-review.js'):
                if str(web/name).lstrip('/') not in entries:raise RuntimeError('Incomplete Configuration review archive.')
        if any(v in version_text for v in ('Energy Planner v0.5.5','Energy Planner v0.5.6','Energy Planner v0.5.7','Energy Planner v0.5.8','Energy Planner v0.5.9','Energy Planner v0.5.10','Energy Planner v0.5.11','Energy Planner v0.5.12','Energy Planner v0.5.13','Energy Planner v0.5.14','Energy Planner v0.5.15','Energy Planner v0.5.16','Energy Planner v0.5.17','Energy Planner v0.5.18','Energy Planner v0.5.19','Energy Planner v0.5.20','Energy Planner v0.5.21','Energy Planner v0.5.22','Energy Planner v0.5.23','Energy Planner v0.5.24','Energy Planner v0.5.25','Energy Planner v0.5.26','Energy Planner v0.5.27','Energy Planner v0.5.28','Energy Planner v0.5.29','Energy Planner v0.5.30','Energy Planner v0.5.31','Energy Planner v0.5.32','Energy Planner v1.0.0','Energy Planner v1.1.0','Energy Planner v1.1.1')):
            for name in ('version.js','i18n.php','translations.php','translations.json'):
                if str(web/name).lstrip('/') not in entries:raise RuntimeError('Incomplete release version/localization archive.')
        if any(v in version_text for v in ('Energy Planner v0.2.2','Energy Planner v0.4.0','Energy Planner v0.5.0','Energy Planner v0.5.1','Energy Planner v0.5.2','Energy Planner v0.5.3','Energy Planner v0.5.4','Energy Planner v0.5.5','Energy Planner v0.5.6','Energy Planner v0.5.7','Energy Planner v0.5.8','Energy Planner v0.5.9','Energy Planner v0.5.10','Energy Planner v0.5.11','Energy Planner v0.5.12','Energy Planner v0.5.13','Energy Planner v0.5.14','Energy Planner v0.5.15','Energy Planner v0.5.16','Energy Planner v0.5.17','Energy Planner v0.5.18','Energy Planner v0.5.19','Energy Planner v0.5.20','Energy Planner v0.5.21','Energy Planner v0.5.22','Energy Planner v0.5.23','Energy Planner v0.5.24','Energy Planner v0.5.25','Energy Planner v0.5.26','Energy Planner v0.5.27','Energy Planner v0.5.28','Energy Planner v0.5.29','Energy Planner v0.5.30','Energy Planner v0.5.31','Energy Planner v0.5.32','Energy Planner v1.0.0','Energy Planner v1.1.0','Energy Planner v1.1.1')):
            if str(D.PRIVATE/'demo.php').lstrip('/') not in entries:raise RuntimeError('Incomplete demo-capable application archive.')
            if any((Path('/')/n).is_relative_to(D.DATA/'demo-sessions') for n in entries):raise RuntimeError('Temporary demo storage must not be archived.')
        if any(v in version_text for v in ('Energy Planner v0.4.0','Energy Planner v0.5.0','Energy Planner v0.5.1','Energy Planner v0.5.2','Energy Planner v0.5.3','Energy Planner v0.5.4','Energy Planner v0.5.5','Energy Planner v0.5.6','Energy Planner v0.5.7','Energy Planner v0.5.8','Energy Planner v0.5.9','Energy Planner v0.5.10','Energy Planner v0.5.11','Energy Planner v0.5.12','Energy Planner v0.5.13','Energy Planner v0.5.14','Energy Planner v0.5.15','Energy Planner v0.5.16','Energy Planner v0.5.17','Energy Planner v0.5.18','Energy Planner v0.5.19','Energy Planner v0.5.20','Energy Planner v0.5.21','Energy Planner v0.5.22','Energy Planner v0.5.23','Energy Planner v0.5.24','Energy Planner v0.5.25','Energy Planner v0.5.26','Energy Planner v0.5.27','Energy Planner v0.5.28','Energy Planner v0.5.29','Energy Planner v0.5.30','Energy Planner v0.5.31','Energy Planner v0.5.32','Energy Planner v1.0.0','Energy Planner v1.1.0','Energy Planner v1.1.1')):
            for name in ('thermal-engine.js','analysis-engine.js','analysis-tools.js'):
                if str(web/name).lstrip('/') not in entries:raise RuntimeError('Incomplete v0.4.0 analysis/thermal engine archive.')
    return m,entries
def apply_payload(stage,entries,destinations,rollback):
    """Restore only the enumerated roots; rollback each root if placement fails."""
    changed=[];rollback.mkdir(parents=True,exist_ok=True,mode=0o700)
    try:
        for dest in destinations:
            D.guard(dest);rel=str(dest).lstrip('/');src=stage/'payload'/rel
            if not src.exists():continue
            if dest==D.WEB and not dest.parent.exists():dest.parent.mkdir(parents=True,exist_ok=True,mode=0o755);os.chmod(dest.parent,0o755)
            else:dest.parent.mkdir(parents=True,exist_ok=True)
            old=rollback/rel;old.parent.mkdir(parents=True,exist_ok=True)
            # prepare complete sibling before touching destination; no hidden web copy
            # remains once installation finishes.
            if D.exists(dest):
                shutil.move(str(dest),str(old));changed.append((dest,old))
            else:changed.append((dest,None))
            if src.is_dir():shutil.copytree(src,dest)
            else:shutil.copy2(src,dest)
            for n,e in entries.items():
                target=Path('/')/n
                if target.is_relative_to(dest):
                    D.guard(target);os.chmod(target,e['mode']);os.chown(target,pwd.getpwnam(e['user']).pw_uid,grp.getgrnam(e['group']).gr_gid)
        return changed
    except BaseException:
        rollback_payload(changed);raise
def rollback_payload(changed):
    for dest,old in reversed(changed):
        if D.exists(dest):
            if dest.is_dir() and not dest.is_symlink():shutil.rmtree(dest)
            else:dest.unlink()
        if old is not None:shutil.move(str(old),str(dest))
def restore(archive,replace=False,skip_logger=False,dry_run=False,confirm_current_journal=False):
    with tempfile.TemporaryDirectory(prefix='energy-restore-') as td:
        stage=Path(td);m,entries=verify(archive,stage);web=Path(m['web_root'])
        other=D.OLD_WEB if web==D.WEB else D.WEB
        if D.exists(other):raise RuntimeError('Other Energy Planner layout exists. Do not overwrite or mix releases.')
        include=m['logger'] and not skip_logger
        destinations=[p for p in roots(web,include) if str(p).lstrip('/') in entries]
        for p in destinations:D.guard(p)
        D.guard(D.ENABLED,True)
        if D.exists(D.ENABLED) and (not D.ENABLED.is_symlink() or D.ENABLED.resolve()!=D.CONF.resolve()):raise RuntimeError('Unexpected enabled configuration.')
        if include and D.exists(D.LOGGER_BIN) and (not D.LOGGER_BIN.is_symlink() or D.LOGGER_BIN.resolve()!=D.LOGGER_CODE/'logger.py'):raise RuntimeError('Unexpected logger executable; no changes made.')
        collisions=[p for p in destinations if D.exists(p)]
        if collisions and not replace:raise RuntimeError('Destinations exist; use --replace only after review: '+', '.join(map(str,collisions)))
        for p in destinations:print(('Replace' if p in collisions else 'Create')+': '+str(p))
        # Refuse legacy full restores: they would roll back the protection code
        # and have no installation lineage. Verify/extract remains available.
        if not m.get('recovery') or not (stage/'payload'/str(D.PRIVATE/'recovery.php').lstrip('/')).is_file():
            raise RuntimeError('Archive predates restore protection. Use current verified backup or recover legacy data offline with administrator assistance.')
        recovery.validate_checkpoint(m['recovery'])
        if not D.DB.is_file() and not confirm_current_journal:
            raise RuntimeError('No current live database. Supply the latest independent journal and explicitly use --confirm-current-journal on the new host.')
        if dry_run:print('Verified archive, recovery journal and destination plan. No files changed.');return
        for cmd in ('apache2ctl','systemctl','php8.3'):
            if not shutil.which(cmd):raise RuntimeError('Install runtime dependency: '+cmd)
        if 'pdo_sqlite' not in D.run('php8.3','-m',capture_output=True,text=True).stdout.lower():raise RuntimeError('PHP PDO SQLite extension missing.')
        # Only the application and logger identities are created; never modify another website.
        try:pwd.getpwnam('homewizard-logger')
        except KeyError:
            if m['schema']>=8 or include:D.run('useradd','--system','--user-group','--no-create-home','--shell','/usr/sbin/nologin','homewizard-logger')
        for e in entries.values():
            if any((Path('/')/e['path']).is_relative_to(p) for p in destinations):
                pwd.getpwnam(e['user']);grp.getgrnam(e['group'])
        pub=stage/'payload'/str(web).lstrip('/')
        for p in pub.glob('*.php'):D.run('php8.3','-l',p)
        oldbridge=D.active('energy-planner-homewizard.service');oldlogger=D.active('homewizard-logger.service')
        D.BACKUPS.mkdir(parents=True,exist_ok=True,mode=0o700)
        rollback=Path(tempfile.mkdtemp(prefix='restore-pre-',dir=D.BACKUPS))
        oldenabled=D.exists(D.ENABLED);oldbin=D.exists(D.LOGGER_BIN)
        changed=[]
        with D.maintenance():
            try:
                if oldbridge:D.run('systemctl','stop','energy-planner-homewizard.service')
                if include and oldlogger:D.run('systemctl','stop','homewizard-logger.service')
                if collisions and D.DB.is_file():backup(rollback/'pre-restore.zip',include_logger=include,web=web)
                # Check again under the exclusive application runtime lock.
                recovery.validate_checkpoint(m['recovery'])
                recovery.prepare_restore(stage/'payload'/str(D.DB).lstrip('/'),m['recovery']['lineage'],live_db=D.DB if D.DB.is_file() else None)
                D.check_db(stage/'payload'/str(D.DB).lstrip('/'),(m['schema'],))
                changed=apply_payload(stage,entries,destinations,rollback/'originals')
                D.enable_conf();D.run('apache2ctl','configtest')
                if m['schema']>=8:D.bridge_setup(D.PRIVATE/'ops')
                if include:
                    if not oldbin:D.LOGGER_BIN.symlink_to(D.LOGGER_CODE/'logger.py')
                    D.run('systemctl','daemon-reload')
                    # .lock and .collector.lock are runtime files, recreated with exact access.
                    with (D.LOGGER_DATA/'.lock').open('ab') as f:
                        os.fchown(f.fileno(),pwd.getpwnam('homewizard-logger').pw_uid,grp.getgrnam('homewizard-logger').gr_gid)
                        os.fchmod(f.fileno(),0o640)
                    if m.get('logger_running'):D.run('systemctl','enable','--now','homewizard-logger.service')
                    D.run('systemctl','restart','energy-planner-homewizard.service') if m['schema']>=8 else None
                D.check_db(D.DB,(m['schema'],))
                D.maintenance_setup(D.PRIVATE/'ops')
            except BaseException:
                if changed:
                    subprocess.run(['systemctl','stop','energy-planner-homewizard.service'],check=False)
                    if include:subprocess.run(['systemctl','stop','homewizard-logger.service'],check=False)
                    rollback_payload(changed)
                if not oldenabled:D.ENABLED.unlink(missing_ok=True)
                if include and not oldbin:D.LOGGER_BIN.unlink(missing_ok=True)
                subprocess.run(['systemctl','daemon-reload'],check=False)
                if oldlogger:subprocess.run(['systemctl','start','homewizard-logger.service'],check=False)
                if oldbridge:subprocess.run(['systemctl','start','energy-planner-homewizard.service'],check=False)
                raise
        print('Restored verified archive. Original files retained in:',rollback)
        print('All restored sessions, remembered logins and remote/local meter authorizations were revoked; sign in and pair meters again.')
        if skip_logger:print('Existing logger retained; pair again if meter identity differs.')
def main():
    if os.geteuid()!=0:sys.exit('Run with sudo.')
    os.umask(0o077)
    p=argparse.ArgumentParser(description=__doc__);sub=p.add_subparsers(dest='cmd',required=True)
    b=sub.add_parser('backup');b.add_argument('--output',type=Path);b.add_argument('--application-only',action='store_true')
    v=sub.add_parser('verify');v.add_argument('--archive',required=True,type=Path)
    r=sub.add_parser('restore');r.add_argument('--archive',required=True,type=Path);r.add_argument('--replace',action='store_true');r.add_argument('--skip-logger',action='store_true');r.add_argument('--dry-run',action='store_true')
    r.add_argument('--confirm-current-journal',action='store_true',help='On a new host, confirm the independently retained journal is the latest copy from the original installation.')
    j=sub.add_parser('export-journal',help='Export the latest recovery journal independently of any ZIP.');j.add_argument('--output',type=Path,required=True)
    sub.add_parser('reconcile-deletions',help='Resolve interrupted deletion intents using the current authoritative database.')
    a=p.parse_args()
    with D.operations():
        if a.cmd=='backup':
            D.BACKUPS.mkdir(parents=True,exist_ok=True,mode=0o700)
            backup(a.output or D.BACKUPS/('energy-planner-full-'+time.strftime('%Y%m%d-%H%M%S')+'.zip'),not a.application_only)
        elif a.cmd=='verify':
            with tempfile.TemporaryDirectory(prefix='energy-verify-') as td:
                m,_=verify(a.archive,Path(td));print('Verified: schema',m['schema'],'logger included:',m['logger'],'created:',m['created_utc'])
        elif a.cmd=='export-journal':recovery.export_journal(a.output)
        elif a.cmd=='reconcile-deletions':
            with D.maintenance():recovery.reconcile_pending()
        else:restore(a.archive,a.replace,a.skip_logger,a.dry_run,a.confirm_current_journal)
if __name__=='__main__':main()
