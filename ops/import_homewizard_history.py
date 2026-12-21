#!/usr/bin/env python3
"""Optional: restore missing, complete original logger days from trusted raw ZIP/CSV backups.
Never overwrites, appends, downsamples, or deletes the existing logger's history.
"""
import argparse,contextlib,csv,datetime as dt,fcntl,gzip,hashlib,io,os,pwd,grp,re,shutil,sys,tempfile,zipfile
from pathlib import Path
from hw_export import FIELDS,TZ,DATA,DAY_RE
def sha(f):
    h=hashlib.sha256()
    for chunk in iter(lambda:f.read(1024*1024),b''):h.update(chunk)
    return h.hexdigest()
def validate(path,day):
    count=0
    with path.open(encoding='utf-8',newline='') as f:
        reader=csv.DictReader(f)
        if reader.fieldnames!=FIELDS:raise ValueError('Not an original logger CSV: '+path.name)
        for row in reader:
            if None in row or any(v is None for v in row.values()):raise ValueError('Incomplete original record')
            t=dt.datetime.fromisoformat(row['timestamp_utc'])
            if t.tzinfo is None or t.astimezone(TZ).date()!=day:raise ValueError('Unexpected date in original logger CSV')
            count+=1
    if not count:raise ValueError('Empty original file')
    with path.open('rb') as f:return count,sha(f)
def stage_input(source,stage):
    files={}
    def add(name,src):
        m=DAY_RE.fullmatch(name)
        if not m or name.endswith('.gz'):raise ValueError('Expected original named daily CSV, not a resampled export: '+name)
        day=dt.date.fromisoformat(m[1])
        if day>=dt.datetime.now(TZ).date():raise ValueError('Import only completed historical days, never today.')
        if day in files:raise ValueError('Duplicate date in input archive.')
        p=stage/name
        with p.open('xb') as f:shutil.copyfileobj(src,f)
        count,digest=validate(p,day);files[day]=(p,count,digest)
    if zipfile.is_zipfile(source):
        with zipfile.ZipFile(source) as z:
            seen=set()
            for item in z.infolist():
                name=item.filename
                if name in seen:raise ValueError('Duplicate ZIP entry.')
                seen.add(name)
                if name=='metadata.json':continue
                if not DAY_RE.fullmatch(name) or name.endswith('.gz') or item.file_size>200_000_000:raise ValueError('Unsupported ZIP member: '+name)
                with z.open(item) as f:add(name,f)
    else:
        with source.open('rb') as f:add(source.name,f)
    if not files:raise ValueError('No original daily files found.')
    return files
def plan(directory,files):
    missing=[]
    for day,(p,count,digest) in sorted(files.items()):
        raw=directory/p.name;compressed=raw.with_suffix('.csv.gz')
        if raw.is_symlink() or compressed.is_symlink():raise ValueError('Unexpected symbolic link for '+str(day))
        existing=[x for x in (raw,compressed) if x.exists()]
        if len(existing)>1:raise ValueError('Conflicting logger files for '+str(day))
        if existing:
            with (gzip.open(existing[0],'rb') if existing[0]==compressed else raw.open('rb')) as f:current=sha(f)
            if current!=digest:raise ValueError('Different existing data for '+str(day)+'; nothing imported. Review manually.')
            print('KEEP identical',day,count)
        else:
            print('IMPORT missing day',day,count);missing.append((p,raw))
    return missing
def main():
    if os.geteuid()!=0:sys.exit('Run with sudo.')
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('source',type=Path);p.add_argument('--apply',action='store_true');p.add_argument('--confirm-original-complete-days',action='store_true');a=p.parse_args()
    if a.apply and not a.confirm_original_complete_days:p.error('Confirm these are original complete days from the same meter (not 10s exports).')
    if not DATA.is_dir() or not (DATA/'.lock').is_file():sys.exit('Expected existing HomeWizard logger directory and lock.')
    os.umask(0o077)
    with tempfile.TemporaryDirectory(prefix='hw-import-') as td:
        files=stage_input(a.source,Path(td))
        with (DATA/'.lock').open('rb') as lock:
            fcntl.flock(lock,fcntl.LOCK_SH);missing=plan(DATA,files)
        if not a.apply:print('Dry-run only; no files changed.');return
        uid=pwd.getpwnam('homewizard-logger').pw_uid;gid=grp.getgrnam('homewizard-logger').gr_gid
        # Prepare new compressed files outside the collector's filename pattern.
        # Hold the collector lock only for final conflict check and publication.
        temp=[];added=[]
        try:
            for src,dst in missing:
                fd,name=tempfile.mkstemp(prefix='.history-import-',dir=DATA);os.close(fd);tmp=Path(name);temp.append((tmp,dst.with_suffix('.csv.gz')))
                with src.open('rb') as f,gzip.open(tmp,'wb') as out:shutil.copyfileobj(f,out)
                os.chown(tmp,uid,gid);os.chmod(tmp,0o640)
            with (DATA/'.lock').open('rb') as lock:
                fcntl.flock(lock,fcntl.LOCK_EX)
                current=plan(DATA,files)
                if current!=missing:raise ValueError('Logger data changed during import; rerun dry run.')
                try:
                    for tmp,dst in temp:os.link(tmp,dst);added.append(dst)
                except BaseException:
                    for dst in added:dst.unlink(missing_ok=True)
                    raise
            print('Imported missing days:',len(added),'Original history preserved.')
        finally:
            for tmp,_ in temp:tmp.unlink(missing_ok=True)
if __name__=='__main__':main()
