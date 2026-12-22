#!/usr/bin/env python3
"""Energy Planner v1.1.1. Scoped upgrade from v0.1.30, v0.2.0, v0.2.1 v0.2.2 v0.4.0, v0.5.0, v0.5.1, v0.5.2, v0.5.3, v0.5.4, v0.5.5, v0.5.6, v0.5.7, v0.5.8, v0.5.9, v0.5.10, v0.5.11, v0.5.12, v0.5.13, v0.5.14, v0.5.15, or v0.5.16, v0.5.17, v0.5.18, v0.5.19, v0.5.20, v0.5.21, v0.5.22, v0.5.23, v0.5.24, v0.5.25, v0.5.26, v0.5.27, v0.5.28, v0.5.29, v0.5.30, v0.5.31, v0.5.32, v1.0.0, v1.1.0, v1.1.1, or fresh app on an existing Apache/PHP host."""
from __future__ import annotations
import argparse,contextlib,json,os,re,shutil,sqlite3,sys,tempfile,uuid,subprocess
from collections import Counter
from pathlib import Path
import deployment as D
from migrate_v10 import migrate_devices
from migrate_v11 import migrate_categories
from migrate_v14 import migrate_account_categories
from backup_energy_planner import backup
import recovery
SRC=Path(__file__).resolve().parents[1]
# Only overlay current v0.1.30 files/changed files on upgrade; never downgrade the unchanged installed files.
UPDATE=('profile.php','version.js','landing-preview.js','i18n.php','translations.php','index.php','dashboard.php','api.php','account.js','workspace.js','property-settings.js','report.js','daily-bridge.js','daily-dashboard.html','documentation.html','translations.json','i18n.js','homewizard.js','workspace.css','thermal-engine.js','analysis-engine.js','analysis-tools.js','weather-calibration.js','weather-calibration-worker.js','release-v5.css','remote-connector.py','ingest.php','categories.js','phase-autosave.js','release-v51.css','configuration-review-engine.js','configuration-review.js','section-folds.js','section-folds.css','context-help.js','context-help.css','landing-house.webp','landing-live-en.png','landing-live-sv.png','getting-started-en-2.png','getting-started-en-3.png','getting-started-en-4.png','getting-started-sv-2.png','getting-started-sv-3.png','getting-started-sv-4.png')
PRIVATE_UPDATE=('limits.php','limits.example.json','recovery.php','external-api.php','maintenance.php','account-profile.php','bootstrap.php','defaults.php','defaults.json','homewizard.php','homewizard-schema.sql','homewizard-history-schema.sql','homewizard-export.php','demo.php','schema-v10.sql','measurements.php','remote.php','categories.php','schema-v11.sql','appliances.php','schema-v12.sql','schema-v13.sql','schema-v14.sql','schema-v15.sql','hourly-history.php')
def verify_public_scripts(web):
    """Fail before accepting a release whose pages reference absent local scripts."""
    for name in ('dashboard.php','index.php','daily-dashboard.html','profile.php'):
        for asset in re.findall(r'<script\b[^>]*\bsrc="([^"]+)"', (web/name).read_text()) + re.findall(r'<link\b[^>]*\bhref="((?:section-folds|context-help)\.css[^"]*)"', (web/name).read_text()):
            path=asset.split('?',1)[0]
            if re.fullmatch(r'[A-Za-z0-9_.-]+',path) and not (web/path).is_file():
                raise RuntimeError(f'Missing public script {path} referenced by {name}.')
    for asset in re.findall(r'<img\b[^>]*\bsrc="([^"?]+)(?:\?[^"]*)?"', (web/'index.php').read_text()):
        if re.fullmatch(r'[A-Za-z0-9_.-]+',asset) and not (web/asset).is_file():
            raise RuntimeError(f'Missing landing page image {asset}.')
def overlay_public(src, staged_web):
    for n in UPDATE:shutil.copy2(src/'public'/n,staged_web/n)
    verify_public_scripts(staged_web)
def migrate(conn,schema_file):
    version=conn.execute('PRAGMA user_version').fetchone()[0]
    if version not in (7,8,9,10,11,12,13,14,15):raise RuntimeError('Expected schema 7–15.')
    if version==7:
        rows=conn.execute('SELECT id,property_id,snapshot FROM configurations ORDER BY property_id,id').fetchall()
        # Existing matching names and room keys may represent the same appliance in
        # alternate scenarios. Match only exact, unique keys; duplicates stay distinct.
        mapping={}
        for cid,pid,raw in rows:
            s=json.loads(raw);items=s['data'];keys=[(pid,r.get('name',''),r.get('roomId','')) for r in items];counts=Counter(keys);seen=set()
            for r,k in zip(items,keys):
                v=r.get('monitorId')
                if not isinstance(v,str) or len(v)!=32 or any(c not in '0123456789abcdef' for c in v) or v in seen:
                    v=mapping.setdefault(k,uuid.uuid4().hex) if counts[k]==1 else uuid.uuid4().hex
                if v in seen:v=uuid.uuid4().hex
                seen.add(v);r['monitorId']=v
            conn.execute('UPDATE configurations SET snapshot=? WHERE id=?',(json.dumps(s,ensure_ascii=False,separators=(',',':')),cid))
        for stmt in schema_file.read_text().split(';'):
            if stmt.strip():conn.execute(stmt)
    if version<9:
        for stmt in schema_file.with_name('homewizard-history-schema.sql').read_text().split(';'):
            if stmt.strip():conn.execute(stmt)
    if version<10:
        migrate_devices(conn)
        for stmt in schema_file.with_name('schema-v10.sql').read_text().split(';'):
            if stmt.strip():conn.execute(stmt)
    if version<11:
        for stmt in schema_file.with_name('schema-v11.sql').read_text().split(';'):
            if stmt.strip():conn.execute(stmt)
        migrate_categories(conn)
    if version<12:
        for stmt in schema_file.with_name('schema-v12.sql').read_text().split(';'):
            if stmt.strip():conn.execute(stmt)
    if version<13:
        for stmt in schema_file.with_name('schema-v13.sql').read_text().split(';'):
            if stmt.strip():conn.execute(stmt)
    if version<14:
        for stmt in schema_file.with_name('schema-v14.sql').read_text().split(';'):
            if stmt.strip():conn.execute(stmt)
        migrate_account_categories(conn)
    if version<15:
        for stmt in schema_file.with_name('schema-v15.sql').read_text().split(';'):
            if stmt.strip():conn.execute(stmt)
    if conn.execute('PRAGMA integrity_check').fetchall()!=[('ok',)] or conn.execute('PRAGMA foreign_key_check').fetchone():raise RuntimeError('Migration integrity failed.')
def php_check(src):
    php=shutil.which('php8.3') or shutil.which('php')
    if not php:raise RuntimeError('PHP 8.3 CLI not installed.')
    mods=D.run(php,'-m',capture_output=True,text=True).stdout.lower()
    if 'pdo_sqlite' not in mods:raise RuntimeError('PHP PDO SQLite extension not installed.')
    for folder in ('public','private'):
        for p in (src/folder).glob('*.php'):D.run(php,'-l',p)
    D.run(php,src/'tests/test_backend.php')
    D.run(php,src/'tests/test_account_profile.php')
    D.run(php,src/'tests/test_hardening.php')
    D.run(php,src/'tests/test_hourly_history.php')
    D.run(sys.executable,src/'tests/test_hw_hourly.py')
    D.run(sys.executable,src/'tests/test_recovery.py')
    D.run(sys.executable,src/'tests/test_account_deletion.py')
    D.run(php,src/'tests/test_defaults.php')
    D.run(php,src/'tests/test_demo.php')
    D.run(php,src/'tests/test_shared_appliances.php')
    D.run(sys.executable,src/'tests/test_copy_property_appliances.py')
    D.run(sys.executable,src/'tests/test_export.py')
    D.run(sys.executable,src/'tests/test_import_history.py')
    D.run(sys.executable,src/'tests/test_migration_backup.py')
    D.run(sys.executable,src/'tests/test_v5.py')
    D.run(sys.executable,src/'tests/test_v51.py')
    if shutil.which('node'):
        D.run(shutil.which('node'),src/'tests/test_release_version.js')
        D.run(shutil.which('node'),src/'tests/test_landing_page.js')
        D.run(shutil.which('node'),src/'tests/test_documentation.js')
        D.run(shutil.which('node'),src/'tests/test_landing_preview.js')
        D.run(shutil.which('node'),src/'tests/test_new_defaults.js')
        D.run(shutil.which('node'),src/'tests/test_monthly_overview.js')
        D.run(shutil.which('node'),src/'tests/test_report.js')
        D.run(shutil.which('node'),src/'tests/test_thermal_engine.js')
        D.run(shutil.which('node'),src/'tests/test_electrical_models.js')
        D.run(shutil.which('node'),src/'tests/test_daily_warmup.js')
        D.run(shutil.which('node'),src/'tests/test_daily_months.js')
        D.run(shutil.which('node'),src/'tests/test_daily_auto_retrieval.js')
        D.run(shutil.which('node'),src/'tests/test_daily_selected_totals.js')
        D.run(shutil.which('node'),src/'tests/test_daily_schedule_view.js')
        D.run(shutil.which('node'),src/'tests/test_analysis_engine.js')
        D.run(shutil.which('node'),src/'tests/test_analysis_ui.js')
        D.run(shutil.which('node'),src/'tests/test_weather_calibration.js')
        D.run(shutil.which('node'),src/'tests/test_phase_autosave.js')
        D.run(shutil.which('node'),src/'tests/test_configuration_review.js')
        D.run(shutil.which('node'),src/'tests/test_configuration_review_ui.js')
        D.run(shutil.which('node'),src/'tests/test_categories_ui.js')
        D.run(shutil.which('node'),src/'tests/test_pending_ui.js')
        D.run(shutil.which('node'),src/'tests/test_temperature_matrix.js')
        D.run(shutil.which('node'),src/'tests/test_property_page.js')
        D.run(shutil.which('node'),src/'tests/test_last_configuration.js')
        D.run(shutil.which('node'),src/'tests/test_section_folds.js')
    else:print('Optional Node.js thermal regression tests skipped on target (Node.js not installed).')
    return php
def preflight(src,dry,fresh):
    for p in (D.WEB,D.OLD_WEB,D.PRIVATE,D.DATA,D.CONF,D.BRIDGE_UNIT,D.TMPFILES):D.guard(p)
    verify_public_scripts(src/'public')
    php=php_check(src);D.run('apache2ctl','configtest')
    old_web=None
    if fresh:
        if D.exists(D.WEB):raise RuntimeError('Target already exists; no files changed.')
        if any(D.exists(p) for p in (D.OLD_WEB,D.PRIVATE,D.DATA,D.CONF,D.ENABLED,D.BRIDGE_UNIT,D.TMPFILES)):
            raise RuntimeError('Fresh install refuses to overwrite an existing application.')
        if not Path('/run/php/php8.3-fpm.sock').exists():raise RuntimeError('PHP 8.3 FPM socket not available.')
        config=f'''# Energy Planner only\nAlias /priv/energyplanner "{D.WEB}"\n<Directory "{D.WEB}">\n    Options -Indexes\n    DirectoryIndex index.php\n    Require all granted\n    <FilesMatch "\\.php$">\n        SetHandler "proxy:unix:/run/php/php8.3-fpm.sock|fcgi://localhost/"\n    </FilesMatch>\n</Directory>\n'''
    else:
        old_web=D.installed_layout()
        if old_web==D.OLD_WEB:
            if not (old_web/'dashboard.php').is_file() or 'Energy Planner v0.1.30' not in (old_web/'dashboard.php').read_text():raise RuntimeError('Requires installed Energy Planner v0.1.30.')
            D.check_db(D.DB,(7,));config=D.rewrite_config(D.check_config(old_web));D.inspect_apache_refs()
            if any(D.exists(p) for p in (D.BRIDGE_UNIT,D.TMPFILES)):raise RuntimeError('Existing bridge or tmpfiles config; review before migration.')
        else:
            if not (old_web/'dashboard.php').is_file():raise RuntimeError('Missing Energy Planner dashboard.')
            dash=(old_web/'dashboard.php').read_text()
            if 'Energy Planner v0.2.0' in dash:D.check_db(D.DB,(8,))
            elif any(v in dash for v in ('Energy Planner v0.2.1','Energy Planner v0.2.2','Energy Planner v0.4.0')):D.check_db(D.DB,(9,))
            elif 'Energy Planner v0.5.0' in dash:D.check_db(D.DB,(10,))
            elif re.search(r'Energy Planner v0\.5\.1(?![0-9.])',dash):D.check_db(D.DB,(11,))
            elif re.search(r'Energy Planner v1\.1\.[01](?![0-9.])',dash):D.check_db(D.DB,(15,))
            elif re.search(r'Energy Planner v(?:0\.5\.(?:25|26|27|28|29|30|31|32)|1\.0\.0)(?![0-9.])',dash):D.check_db(D.DB,(14,))
            elif re.search(r'Energy Planner v0\.5\.(?:23|24)(?![0-9.])',dash):D.check_db(D.DB,(13,))
            elif any(v in dash for v in ('Energy Planner v0.5.2','Energy Planner v0.5.3','Energy Planner v0.5.4','Energy Planner v0.5.5','Energy Planner v0.5.6','Energy Planner v0.5.7','Energy Planner v0.5.8','Energy Planner v0.5.9','Energy Planner v0.5.10','Energy Planner v0.5.11','Energy Planner v0.5.12','Energy Planner v0.5.13','Energy Planner v0.5.14','Energy Planner v0.5.15','Energy Planner v0.5.16','Energy Planner v0.5.17','Energy Planner v0.5.18','Energy Planner v0.5.19','Energy Planner v0.5.20','Energy Planner v0.5.21','Energy Planner v0.5.22')):D.check_db(D.DB,(12,))
            else:raise RuntimeError('Requires installed Energy Planner v0.2.0, v0.2.1, v0.2.2, v0.4.0, v0.5.0, v0.5.1, v0.5.2, v0.5.3, v0.5.4, v0.5.5, v0.5.6, v0.5.7, v0.5.8, v0.5.9, v0.5.10, v0.5.11, v0.5.12, v0.5.13, v0.5.14, v0.5.15, v0.5.16, v0.5.17, v0.5.18, v0.5.19, v0.5.20, v0.5.21, v0.5.22, v0.5.23, v0.5.24, v0.5.25, v0.5.26, v0.5.27, v0.5.28, v0.5.29, v0.5.30, v0.5.31, v0.5.32, v1.0.0 or v1.1.0/v1.1.1 at the new URL.')
            config=D.check_config(old_web)
            if not (D.BRIDGE_UNIT.is_file() and D.TMPFILES.is_file()):raise RuntimeError('Existing bridge files missing; review before upgrade.')
        with contextlib.closing(sqlite3.connect(D.DB.resolve().as_uri()+'?mode=ro',uri=True)) as a,contextlib.closing(sqlite3.connect(':memory:')) as b:
            a.backup(b);b.execute('BEGIN');migrate(b,src/'private/homewizard-schema.sql');b.rollback()
    # No modifications to parent site, virtual hosts or /var/www/html/.htaccess.
    if (D.WEB.parent/'.htaccess').exists():print('NOTICE: priv/.htaccess exists. It will be retained unchanged; verify application access after deployment.')
    if dry:print('Dry-run passed: PHP, Apache, schema/target checks and test migration. No app data changed.')
    return php,config,old_web
def install(src,fresh=False,dry=False):
    php,config,source_web=preflight(src,dry,fresh)
    if dry:return
    D.BACKUPS.mkdir(parents=True,exist_ok=True,mode=0o700)
    rollback=Path(tempfile.mkdtemp(prefix='v1.1.1-pre-',dir=D.BACKUPS));print('Recovery directory:',rollback,flush=True)
    old_web=rollback/'original-web';old_private=rollback/'original-private';old_conf=rollback/'original-apache.conf';old_db=rollback/'original-energy.sqlite'
    old_bridge=rollback/'original-bridge.service';old_tmpfiles=rollback/'original-tmpfiles.conf'
    upgraded_bridge=source_web==D.WEB
    bridge_active=upgraded_bridge and D.active('energy-planner-homewizard.service')
    bridge_enabled=upgraded_bridge and subprocess.run(['systemctl','is-enabled','--quiet','energy-planner-homewizard.service']).returncode==0
    added=[];moved_web=False;moved_private=False;db_changed=False;conf_changed=False;origdbstat=None
    was_hardened=(D.PRIVATE/'recovery.php').is_file()
    with D.maintenance():
        try:
            if was_hardened:recovery.initialize(require_existing=True)
            if not fresh:
                # The verified pre-migration archive includes full logger history and configuration.
                backup(rollback/'pre-upgrade-full.zip',True,source_web)
                if upgraded_bridge:
                    shutil.copy2(D.BRIDGE_UNIT,old_bridge);shutil.copy2(D.TMPFILES,old_tmpfiles)
                    if bridge_active:D.run('systemctl','stop','energy-planner-homewizard.service')
                D.db_snapshot(D.DB,old_db);origdbstat=D.DB.stat()
                shutil.copy2(D.CONF,old_conf)
                # Build a complete private staging copy before changing any live files.
                staged_web=rollback/'staged-web';staged_private=rollback/'staged-private'
                shutil.copytree(source_web,staged_web,symlinks=False);shutil.copytree(D.PRIVATE,staged_private,symlinks=False)
                overlay_public(src,staged_web)
                for n in PRIVATE_UPDATE:shutil.copy2(src/'private'/n,staged_private/n)
                shutil.copytree(src/'ops',staged_private/'ops',dirs_exist_ok=True,ignore=shutil.ignore_patterns('__pycache__','*.pyc'))
                # Preserve actual installed assets; retain the old trees outside the web root.
                with contextlib.closing(sqlite3.connect(D.DB,timeout=30)) as c:
                    c.execute('PRAGMA foreign_keys=ON');c.execute('BEGIN IMMEDIATE');migrate(c,src/'private/homewizard-schema.sql');c.commit();db_changed=True
                for s in ('-wal','-shm'):
                    p=Path(str(D.DB)+s)
                    if p.exists():os.chown(p,origdbstat.st_uid,origdbstat.st_gid)
                shutil.move(str(source_web),str(old_web));moved_web=True
                shutil.move(str(D.PRIVATE),str(old_private));moved_private=True
                if not D.WEB.parent.exists():D.WEB.parent.mkdir(parents=True,mode=0o755);os.chmod(D.WEB.parent,0o755)
                added.append(D.WEB);shutil.move(str(staged_web),str(D.WEB))
                added.append(D.PRIVATE);shutil.move(str(staged_private),str(D.PRIVATE))
                # Staged copies are created as root. Normalize permissions for this application only.
                for root in (D.WEB,D.PRIVATE):
                    for p in [root,*root.rglob('*')]:
                        if p.is_symlink():raise RuntimeError('Unexpected symlink in application.')
                        shutil.copystat(old_web if root==D.WEB else old_private,root) if p==root else None
                        basis=(old_web if root==D.WEB else old_private)/p.relative_to(root)
                        st=basis.stat() if basis.exists() else None
                        os.chown(p,st.st_uid if st else 0,st.st_gid if st else (0 if root==D.WEB else __import__('grp').getgrnam('www-data').gr_gid))
                        if st:os.chmod(p,st.st_mode&0o777)
                        else:os.chmod(p,0o755 if p.is_dir() else 0o644)
            else:
                if not D.WEB.parent.exists():D.WEB.parent.mkdir(parents=True,mode=0o755);os.chmod(D.WEB.parent,0o755)
                added.append(D.WEB);shutil.copytree(src/'public',D.WEB);verify_public_scripts(D.WEB)
                added.append(D.PRIVATE);shutil.copytree(src/'private',D.PRIVATE);shutil.copytree(src/'ops',D.PRIVATE/'ops',ignore=shutil.ignore_patterns('__pycache__','*.pyc'))
                D.mkdir(D.PRIVATE,0o750,'root','www-data')
                for p in D.PRIVATE.rglob('*'):
                    os.chown(p,0,__import__('grp').getgrnam('www-data').gr_gid);os.chmod(p,0o750 if p.is_dir() else 0o640)
                for p in [D.WEB,*D.WEB.rglob('*')]:os.chown(p,0,0);os.chmod(p,0o755 if p.is_dir() else 0o644)
                added.append(D.DATA);D.mkdir(D.DATA,0o750,'www-data','www-data')
                D.run('runuser','-u','www-data','--',php,'-r',f'require "{D.PRIVATE}/bootstrap.php"; db();')
            # Only the application's own Apache config is replaced.
            conf_changed=True;D.write_file(D.CONF,config);D.enable_conf()
            D.run('apache2ctl','configtest');D.check_db(D.DB,(15,))
            D.bridge_setup(D.PRIVATE/'ops')
            recovery.initialize(require_existing=was_hardened)
            D.maintenance_setup(D.PRIVATE/'ops')
            # No changes to the existing logger unit, data, config or standalone register.
        except BaseException:
            # The prior v0.2.0 bridge is restored too. Do not remove it if the
            # original backup failed before any modifications.
            if not upgraded_bridge or old_bridge.exists():
                subprocess.run(['systemctl','disable','--now','energy-planner-homewizard.service'],check=False)
                D.BRIDGE_UNIT.unlink(missing_ok=True);D.TMPFILES.unlink(missing_ok=True)
                if old_bridge.exists():D.copy_file(old_bridge,D.BRIDGE_UNIT)
                if old_tmpfiles.exists():D.copy_file(old_tmpfiles,D.TMPFILES)
            for p in reversed(added):
                if p.is_dir():shutil.rmtree(p)
            if moved_private:shutil.move(str(old_private),str(D.PRIVATE))
            if moved_web:shutil.move(str(old_web),str(source_web))
            if db_changed:
                for s in ('-wal','-shm','-journal'):Path(str(D.DB)+s).unlink(missing_ok=True)
                D.copy_file(old_db,D.DB,origdbstat.st_mode&0o777)
                os.chown(D.DB,origdbstat.st_uid,origdbstat.st_gid)
            if conf_changed:
                if fresh:D.ENABLED.unlink(missing_ok=True);D.CONF.unlink(missing_ok=True)
                elif old_conf.is_file():D.copy_file(old_conf,D.CONF)
            subprocess.run(['systemctl','daemon-reload'],check=False)
            if upgraded_bridge and old_bridge.exists():
                if bridge_enabled:subprocess.run(['systemctl','enable','energy-planner-homewizard.service'],check=False)
                if bridge_active:subprocess.run(['systemctl','start','energy-planner-homewizard.service'],check=False)
            raise
    print('Energy Planner v1.1.1 installed at /priv/energyplanner/. Sign in and verify your data and configuration.')
if __name__=='__main__':
    if os.geteuid()!=0:sys.exit('Run with sudo.')
    os.umask(0o077)
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--dry-run',action='store_true');p.add_argument('--fresh',action='store_true');a=p.parse_args()
    with D.operations():install(SRC,a.fresh,a.dry_run)
