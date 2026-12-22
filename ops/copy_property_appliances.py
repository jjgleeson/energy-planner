#!/usr/bin/env python3
"""Repair Energy Planner schema 11/12/13/14/15. Dry run by default; only the named property's appliance rows are replaced."""
import argparse, contextlib, datetime, json, os, re, sqlite3, sys
from pathlib import Path
DEFAULT_DB = Path('/var/lib/energy-planner/energy.sqlite')
SOURCE = 'Bas uppvärmning + Inga scheman – restored'
SCHEDULE_KEYS = ('status','months','fixedSchedule','cycleSchedule','scheduleBackground','periodsEnabled','periods','schedule','target','hours','days','begin','begin2','hours2','boost','t1','b1','h1','t2','b2','h2')
LIMIT = 2097152
def encode(value):
    raw=json.dumps(value,ensure_ascii=False,separators=(',',':'),allow_nan=False)
    if len(raw.encode('utf-8'))>LIMIT:raise ValueError('Snapshot exceeds 2 MB; no changes made.')
    return raw
def clean(rows):
    if not isinstance(rows,list) or len(rows)>200:raise ValueError('Invalid appliance list.')
    seen=set()
    for a in rows:
        key=a.get('monitorId')
        if not isinstance(key,str) or not re.fullmatch('[a-f0-9]{32}',key) or key in seen:raise ValueError('Missing or duplicate appliance ID; repair manually first.')
        seen.add(key)
    return [{k:v for k,v in a.items() if k!='categoryDraft'} for a in rows]
def no_schedule(a):
    a=dict(a)
    a.pop('fixedSchedule', None); a.pop('cycleSchedule', None)
    a.update(status='inactive',months=[False]*12,scheduleBackground={**a['scheduleBackground'],'enabled':False},periodsEnabled=False,periods=[],schedule='',boost='off')
    return a
def signature(a):return (a.get('name'),a.get('roomId',''))
def merge(source, target, match_names=False):
    by_id={a['monitorId']:a for a in target}
    used=set();result=[];remaps=[]
    # ID match always takes precedence. Optional exact, unique name + room fallback.
    source_counts={signature(a):sum(signature(b)==signature(a) for b in source) for a in source}
    target_counts={signature(a):sum(signature(b)==signature(a) for b in target) for a in target}
    reserved={a['monitorId'] for a in source}&set(by_id)
    for a in source:
        row=dict(a);old=by_id.get(a['monitorId'])
        if old is None and match_names and source_counts[signature(a)]==target_counts.get(signature(a),0)==1:
            candidate=next(b for b in target if signature(b)==signature(a))
            if candidate['monitorId'] not in reserved and candidate['monitorId'] not in used:
                old=candidate;remaps.append((a['name'],old['monitorId'],a['monitorId']))
        if old is None:row=no_schedule(row)
        else:
            used.add(old['monitorId'])
            for k in SCHEDULE_KEYS:
                if k in old:row[k]=old[k]
                else:row.pop(k,None)
        result.append(row)
    unmatched=[a for a in target if a['monitorId'] not in used]
    return result,unmatched,remaps
def plan(d,property_name,source_name,property_id=None,match_names=False):
    props=d.execute('SELECT id,user_id,name FROM properties WHERE name=?'+(' AND id=?' if property_id is not None else ''),(property_name,) if property_id is None else (property_name,property_id)).fetchall()
    if len(props)!=1:raise ValueError(f'Expected exactly one property named {property_name!r}; found {len(props)} (IDs: {[r[0] for r in props]}). Specify --property-id to disambiguate.')
    pid,uid,name=props[0]
    configs=d.execute('SELECT id,name,snapshot,revision FROM configurations WHERE property_id=? ORDER BY id',(pid,)).fetchall()
    src=[r for r in configs if r[1]==source_name]
    if len(src)!=1:raise ValueError(f'Expected exactly one source configuration {source_name!r}; found {len(src)}.')
    src=src[0];source=clean(json.loads(src[2])['data'])
    valid_rooms={r[0] for r in d.execute('SELECT room_key FROM rooms WHERE property_id=? AND deleted=0',(pid,))}
    for a in source:
        if a.get('roomId','') and a['roomId'] not in valid_rooms:raise ValueError(f'Source appliance {a.get("name")} is assigned to a missing/deleted room. Correct the source first.')
    register=d.execute('SELECT items FROM hw_register WHERE property_id=?',(pid,)).fetchone()
    phases={x['id']:x.get('phase','Unknown') for x in json.loads(register[0])} if register else {}
    cats=d.execute('SELECT assignments FROM appliance_category_state WHERE property_id=?',(pid,)).fetchone()
    assignments=json.loads(cats[0]) if cats else {}
    print(f'Property: {name} (ID {pid}); source: {src[1]} (ID {src[0]})')
    print(f'Source inventory: {len(source)} appliances, {sum(phases.get(a["monitorId"],"Unknown") not in ("Unknown","None") for a in source)} known HomeWizard phases, {sum(a["monitorId"] in assignments for a in source)} category assignments')
    changes=[];unmatched_total=0
    for cid,cname,raw,rev in configs:
        if cid==src[0]:continue
        snap=json.loads(raw);old=clean(snap['data']);rows,unmatched,remaps=merge(source,old,match_names)
        unmatched_total+=len(unmatched)
        print(f'  {cname}: {len(old)} → {len(rows)} appliances, {len(unmatched)} unmatched old IDs, {len(remaps)} exact-name/room remaps')
        for a in unmatched:print(f'    Unmatched old appliance: {a.get("name")} [{a["monitorId"]}]')
        for n,b,a in remaps:print(f'    Preserve schedule by exact name/room: {n} [{b} → {a}]')
        if rows!=snap['data']:
            snap['data']=rows;changes.append((cid,cname,raw,rev,encode(snap)))
    return pid,uid,source,changes,unmatched_total
def apply(d,pid,uid,source,changes,version):
    for cid,name,raw,rev,new in changes:
        d.execute('INSERT INTO configuration_backups(user_id,property_id,original_id,name,snapshot,revision,reason) VALUES(?,?,?,?,?,?,?)',(uid,pid,cid,name,raw,rev,'shared_appliances_migration'))
        d.execute('UPDATE configurations SET snapshot=?,revision=revision+1,modified_at=CURRENT_TIMESTAMP WHERE id=? AND property_id=?',(new,cid,pid))
    if version>=12:
        row=d.execute('SELECT items,revision FROM property_appliances WHERE property_id=?',(pid,)).fetchone()
        if row is None:
            d.execute('INSERT INTO property_appliances(property_id,items) VALUES(?,?)',(pid,encode(source)))
        elif json.loads(row[0])!=source:
            d.execute('UPDATE property_appliances SET items=?,revision=revision+1 WHERE property_id=?',(encode(source),pid))
    if d.execute('PRAGMA foreign_key_check').fetchone():raise ValueError('Foreign key check failed; rolling back.')
def secure_backup(db,directory):
    directory.mkdir(parents=True,exist_ok=True)
    name='energy-before-appliance-copy-'+datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')+'.sqlite'
    path=directory/name
    fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600);os.close(fd)
    try:
        with contextlib.closing(sqlite3.connect(db.resolve().as_uri()+'?mode=ro',uri=True,timeout=30)) as src,contextlib.closing(sqlite3.connect(path)) as dst:
            src.backup(dst)
            if dst.execute('PRAGMA integrity_check').fetchall()!=[('ok',)]:raise ValueError('Backup integrity check failed.')
            dst.execute('PRAGMA journal_mode=DELETE').fetchone()
    except BaseException:path.unlink(missing_ok=True);raise
    return path
def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--db',type=Path,default=DEFAULT_DB);p.add_argument('--property',default='My Home');p.add_argument('--property-id',type=int)
    p.add_argument('--source',default=SOURCE);p.add_argument('--match-exact-name-room',action='store_true',help='Opt in to retaining schedules of uniquely matching exact name + room despite changed IDs.')
    p.add_argument('--allow-unmatched',action='store_true',help='Authorize removal of unmatched destination appliances and their schedules (backups retained).')
    mode=p.add_mutually_exclusive_group();mode.add_argument('--apply',action='store_true',help='Commit changes after creating a verified database backup. Without this flag dry run only.');mode.add_argument('--dry-run',action='store_true',help='Preview only (default).')
    p.add_argument('--backup-dir',type=Path,default=Path('/var/backups/energy-planner'))
    a=p.parse_args()
    os.umask(0o077)
    if not a.db.is_file() or a.db.is_symlink():p.error('Database file not found or symlink refused.')
    db=a.db.resolve();st=db.stat()
    mode='rw' if a.apply else 'ro'
    try:
        with contextlib.closing(sqlite3.connect(db.as_uri()+'?mode='+mode,uri=True,timeout=30)) as d:
            d.execute('PRAGMA foreign_keys=ON');version=d.execute('PRAGMA user_version').fetchone()[0]
            if version not in (11,12,13,14,15):raise ValueError(f'Expected database schema 11, 12, 13, 14 or 15, got {version}.')
            d.execute('BEGIN IMMEDIATE' if a.apply else 'BEGIN')
            try:
                pid,uid,source,changes,unmatched=plan(d,a.property,a.source,a.property_id,a.match_exact_name_room)
                print(f'{len(changes)} configuration(s) would change, preserving status and schedules by matching ID. HomeWizard phase/category metadata, meter bindings, room catalogue and measurements are not modified.')
                if not a.apply:
                    if unmatched:print('Review unmatched rows. Optionally rerun dry run with --match-exact-name-room. --allow-unmatched required to apply if any remain.')
                    print('DRY RUN — no changes made.');return
                if unmatched and not a.allow_unmatched:raise ValueError('Unmatched destination appliances remain. Review the dry run and explicitly pass --allow-unmatched if their removal is intended.')
                if d.execute('PRAGMA integrity_check').fetchall()!=[('ok',)]:raise ValueError('Database integrity check failed.')
                backup=secure_backup(db,a.backup_dir);print('Verified pre-change database backup:',backup)
                apply(d,pid,uid,source,changes,version);d.commit()
                print('COMMITTED. Reload Energy Planner in every open browser tab.')
            except BaseException:d.rollback();raise
    finally:
        # Running as root must not leave new SQLite sidecars inaccessible to the web application.
        if a.apply and os.geteuid()==0:
            for suffix in ('-wal','-shm'):
                side=Path(str(db)+suffix)
                if side.exists() and not side.is_symlink() and side.stat().st_uid==0:os.chown(side,st.st_uid,st.st_gid)
if __name__=='__main__':
    try:main()
    except (ValueError,RuntimeError,sqlite3.Error,OSError) as exc:sys.exit('ERROR: '+str(exc))
