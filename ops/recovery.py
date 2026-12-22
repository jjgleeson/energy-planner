"""Independent account deletion journal and fail-closed restore reconciliation."""
import contextlib
import fcntl
import json
import os
import re
import secrets
import sqlite3
import time
from pathlib import Path
import deployment as D

JOURNAL = Path('/var/lib/energy-planner-recovery/deletions.jsonl')
TOKEN = re.compile(r'[a-f0-9]{32}\Z')


def initialize(require_existing=False):
    """Only call at first hardening installation, never during restore."""
    D.guard(JOURNAL)
    if JOURNAL.is_file():
        read_journal()
        return
    if require_existing:
        raise RuntimeError('Recovery journal missing; recover the latest independent copy.')
    D.mkdir(JOURNAL.parent, 0o750, 'root', 'www-data')
    D.write_file(JOURNAL, json.dumps({'format': 1, 'lineage': secrets.token_hex(16)})+'\n',
                 0o660, 'root', 'www-data')
    fd=os.open(JOURNAL,os.O_RDONLY)
    try:os.fsync(fd)
    finally:os.close(fd)
    fd=os.open(JOURNAL.parent,os.O_RDONLY)
    try:os.fsync(fd)
    finally:os.close(fd)


def parse_journal(f):
    header_line=f.readline()
    if not header_line.endswith('\n'):raise RuntimeError('Incomplete recovery journal header.')
    header=json.loads(header_line)
    if not isinstance(header,dict) or header.get('format') != 1 or not TOKEN.fullmatch(header.get('lineage','')):
        raise RuntimeError('Invalid recovery journal header.')
    operations, deleted = {}, set()
    for line in f:
        if not line.endswith('\n'):
            raise RuntimeError('Incomplete recovery journal record; reconcile before restoring.')
        row=json.loads(line)
        if not isinstance(row,dict):raise RuntimeError('Invalid recovery journal record.')
        event,uid,op=row.get('event'),row.get('id'),row.get('operation')
        if type(uid) is not int or uid<1 or not isinstance(op,str) or not TOKEN.fullmatch(op):
            raise RuntimeError('Invalid recovery journal record.')
        if event=='pending' and op not in operations:
            operations[op]=uid
        elif event in ('committed','cancelled') and operations.get(op)==uid:
            del operations[op]
            if event=='committed':deleted.add(uid)
        else:
            raise RuntimeError('Invalid recovery journal sequence.')
    return header['lineage'],deleted,operations


def read_journal(path=None, allow_pending=False):
    path=path or JOURNAL
    D.guard(path)
    if not path.is_file():
        raise RuntimeError('Latest independent recovery journal required; do not restore without it.')
    with path.open('r') as f:
        fcntl.flock(f,fcntl.LOCK_SH)
        lineage,deleted,pending=parse_journal(f)
    if pending and not allow_pending:
        raise RuntimeError('Recovery journal has unresolved account deletions. Reconcile against the current authoritative database before restoring.')
    return lineage,deleted,pending


def reconcile_pending():
    """Operator-only, under maintenance lock, BEFORE replacing the live DB."""
    if not D.DB.is_file():
        raise RuntimeError('Authoritative live database is missing; cannot resolve intent.')
    D.check_db(D.DB,(14,15))
    D.guard(JOURNAL)
    with JOURNAL.open('r+') as f:
        fcntl.flock(f,fcntl.LOCK_EX)
        _,_,pending=parse_journal(f)
        with contextlib.closing(sqlite3.connect(D.DB.resolve().as_uri()+'?mode=ro',uri=True)) as db:
            f.seek(0,os.SEEK_END)
            for op,uid in pending.items():
                exists=db.execute('SELECT 1 FROM users WHERE id=?',(uid,)).fetchone()
                f.write(json.dumps({'event':'cancelled' if exists else 'committed','id':uid,'operation':op})+'\n')
            f.flush();os.fsync(f.fileno())
    print('Reconciled pending deletion intents:',len(pending))


def prepare_restore(db_path, expected_lineage, journal_path=None, live_db=None):
    """Mutate ONLY the verified staged copy; never use archive-supplied journal."""
    lineage, deleted, _ = read_journal(journal_path)
    if not expected_lineage or expected_lineage!=lineage:
        raise RuntimeError('Archive predates recovery protection or belongs to a different installation. Restore refused.')
    # On a same-installation restore, current account states also catch any
    # deleted IDs missed by an operator who supplied an outdated journal.
    current={}
    if live_db is not None and live_db.is_file():
        with contextlib.closing(sqlite3.connect(live_db.resolve().as_uri()+'?mode=ro',uri=True)) as d:
            current=dict(d.execute('SELECT id,password_hash FROM users'))
    with contextlib.closing(sqlite3.connect(db_path)) as db:
        db.execute('PRAGMA foreign_keys=ON')
        db.execute('PRAGMA secure_delete=ON')
        with db:
            if live_db is not None and live_db.is_file():
                deleted |= {r[0] for r in db.execute('SELECT id FROM users')} - current.keys()
            db.executemany('DELETE FROM users WHERE id=?',[(uid,) for uid in deleted])
            # Never reactivate prior bearer credentials or authenticated sessions.
            db.execute('DELETE FROM remember_tokens')
            db.execute('DELETE FROM hw_pairing')
            db.execute('UPDATE remote_devices SET revoked_at=? WHERE revoked_at IS NULL',(int(time.time()),))
            # Existing local pairings must also be explicitly re-authorized.
            db.execute('DELETE FROM hw_connections')
            for (uid,) in db.execute('SELECT id FROM users').fetchall():
                version=secrets.randbelow(2**52)+2**52
                if uid in current:
                    db.execute('UPDATE users SET auth_version=?,password_hash=? WHERE id=?',(version,current[uid],uid))
                else:
                    db.execute('UPDATE users SET auth_version=? WHERE id=?',(version,uid))
            high=max([0,*deleted,*current.keys()])
            db.execute("UPDATE sqlite_sequence SET seq=max(seq,?) WHERE name='users'",(high,))
            if not db.execute("SELECT 1 FROM sqlite_sequence WHERE name='users'").fetchone():
                db.execute("INSERT INTO sqlite_sequence(name,seq) VALUES('users',?)",(high,))
            if db.execute('PRAGMA foreign_key_check').fetchone():
                raise RuntimeError('Restore reconciliation left orphaned records.')
        db.execute('PRAGMA journal_mode=DELETE')
    return len(deleted)


def checkpoint():
    """Fingerprint the entire journal prefix present when a backup is made."""
    import hashlib
    D.guard(JOURNAL)
    with JOURNAL.open('r',encoding='utf-8') as f:
        fcntl.flock(f,fcntl.LOCK_SH)
        lineage,_,pending=parse_journal(f)
        if pending:raise RuntimeError('Resolve interrupted account deletions before making a full backup.')
        f.seek(0)
        raw=f.read().encode('utf-8')
    return {'lineage':lineage,'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest()}


def validate_checkpoint(expected):
    import hashlib
    if not isinstance(expected,dict) or not TOKEN.fullmatch(expected.get('lineage','')) or type(expected.get('bytes')) is not int or expected['bytes']<1 or not re.fullmatch(r'[a-f0-9]{64}',expected.get('sha256','')):
        raise RuntimeError('Invalid recovery checkpoint.')
    lineage,_,_=read_journal()
    D.guard(JOURNAL)
    with JOURNAL.open('rb') as f:
        fcntl.flock(f,fcntl.LOCK_SH)
        remainder=expected['bytes'];h=hashlib.sha256()
        while remainder:
            part=f.read(min(remainder,65536))
            if not part:raise RuntimeError('Recovery journal is older than the archive.')
            h.update(part);remainder-=len(part)
    if lineage!=expected['lineage'] or h.hexdigest()!=expected['sha256']:
        raise RuntimeError('Recovery journal is older than the archive or from a different installation.')


def export_journal(output):
    """Export a coherent independent copy; never overwrite an old checkpoint."""
    import shutil
    import tempfile
    output=output.absolute()
    D.guard(output)
    if output.is_relative_to(Path('/var/www')) or output.is_relative_to(D.DATA) or output.is_relative_to(JOURNAL.parent):
        raise RuntimeError('Export the journal outside the web, data and live recovery directories.')
    if D.exists(output):raise RuntimeError('Choose a new journal export filename.')
    output.parent.mkdir(parents=True,exist_ok=True)
    D.guard(JOURNAL)
    with JOURNAL.open('r') as f:
        fcntl.flock(f,fcntl.LOCK_SH)
        _,_,pending=parse_journal(f)
        if pending:raise RuntimeError('Resolve interrupted deletions before exporting.')
        f.seek(0)
        fd,tmp=tempfile.mkstemp(prefix='.energy-journal-',dir=output.parent)
        tmp=Path(tmp)
        try:
            with os.fdopen(fd,'w') as out:
                shutil.copyfileobj(f,out);out.flush();os.fsync(out.fileno())
            os.link(tmp,output)
            parent=os.open(output.parent,os.O_RDONLY)
            try:os.fsync(parent)
            finally:os.close(parent)
        finally:tmp.unlink(missing_ok=True)
    print('Independent recovery journal exported:',output)
