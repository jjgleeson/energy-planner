#!/usr/bin/env python3
"""Pair a local logger, or explicitly authorize its existing history for the same property."""
import argparse,datetime as dt,hashlib,json,os,secrets,sqlite3,subprocess,sys,tempfile,time,grp,pwd
from pathlib import Path
from zoneinfo import ZoneInfo
from meter_identity import CONFIG,IDENTITY,fingerprint,identity
DB=Path('/var/lib/energy-planner/energy.sqlite')
def main():
    if os.geteuid()!=0:sys.exit('Run with sudo.')
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--include-existing-history',action='store_true',help='Authorize existing on-disk samples (only if all are from this property/meter).')
    p.add_argument('--history-from',type=dt.date.fromisoformat,help='Authorize history from this Stockholm date, if older files contain another meter.')
    p.add_argument('--property-id',type=int,help='Explicitly confirm the already paired property, for historical authorization only.')
    a=p.parse_args()
    if a.include_existing_history and a.history_from:p.error('Choose an entire history or a starting date, not both.')
    since=0 if a.include_existing_history else int(dt.datetime.combine(a.history_from,dt.time.min,ZoneInfo('Europe/Stockholm')).timestamp()) if a.history_from else None
    if a.property_id is not None and since is None:p.error('--property-id is for granting historical access.')
    if since is not None and (since<0 or since>time.time()):p.error('Invalid historical start date.')
    if not CONFIG.is_file():sys.exit('First configure the existing HomeWizard logger; see README / logger/install.sh.')
    if not DB.is_file():sys.exit('Energy Planner database not installed; sign in or register first.')
    c=json.loads(CONFIG.read_text())
    if c.get('version') not in ('v1','v2'):sys.exit('Unexpected logger configuration.')
    if subprocess.run(['systemctl','is-active','--quiet','homewizard-logger.service']).returncode:sys.exit('Start and verify homewizard-logger.service first.')
    meter=identity()
    if not meter:
        if a.property_id is not None:sys.exit('Meter identity changed; disconnect its old assignment and pair explicitly.')
        meter=secrets.token_hex(16);fd,tmp=tempfile.mkstemp(dir=CONFIG.parent,prefix='.ep-id-')
        try:
            with os.fdopen(fd,'w') as f:
                json.dump({'id':meter,'fingerprint':fingerprint(c)},f);f.flush();os.fsync(f.fileno())
                os.fchmod(f.fileno(),0o640);os.fchown(f.fileno(),0,grp.getgrnam('homewizard-logger').gr_gid)
            os.replace(tmp,IDENTITY)
        finally:
            if os.path.exists(tmp):os.unlink(tmp)
    subprocess.run(['systemctl','enable','--now','energy-planner-homewizard.service'],check=True)
    code=secrets.token_hex(16);hashcode=hashlib.sha256(code.encode()).hexdigest()
    www=pwd.getpwnam('www-data');os.setgroups([www.pw_gid]);os.setgid(www.pw_gid);os.setuid(www.pw_uid)
    with sqlite3.connect(DB,timeout=10) as db:
        db.execute('BEGIN IMMEDIATE')
        if db.execute('PRAGMA user_version').fetchone()[0]not in (9,10,11,12,13,14,15):sys.exit('Expected Energy Planner schema 9, 10, 11, 12, 13, 14 or 15.')
        row=db.execute('SELECT c.property_id,p.name FROM hw_connections c JOIN properties p ON p.id=c.property_id WHERE c.meter_id=?',(meter,)).fetchone()
        if row:
            if a.property_id!=row[0] or since is None:
                sys.exit(f'Meter assigned to property ID {row[0]} ({row[1]}). To adopt its verified historical measurements rerun with --property-id {row[0]} and --include-existing-history or --history-from YYYY-MM-DD.')
            db.execute('UPDATE hw_connections SET history_from=? WHERE meter_id=? AND property_id=?',(since,meter,row[0]))
            print(f'Historical access enabled for property ID {row[0]} ({row[1]}). Original CSV files unchanged.');return
        if a.property_id is not None:sys.exit('No existing meter assignment. Pair via the UI first.')
        db.execute('DELETE FROM hw_pairing WHERE expires <= ? OR meter_id=?',(int(time.time()),meter))
        db.execute('INSERT INTO hw_pairing(code_hash,meter_id,api_version,expires,history_from) VALUES(?,?,?,?,?)',(hashcode,meter,c['version'],int(time.time())+600,since))
    print('Pairing code (valid for ten minutes; single use):',code)
    if since is not None:print('Historical access authorized. Only pair this code to the property that owns the existing measurements.')
    print('Open Energy Planner > HomeWizard Live Monitor > Connect to HomeWizard. Select the intended property.')
if __name__=='__main__':main()
