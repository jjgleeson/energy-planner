#!/usr/bin/env python3
"""HomeWizard P1 read-only collector. Python 3.9+, standard library only."""
import argparse
import csv
import datetime as dt
import fcntl
import gzip
import grp
import hashlib
import http.client
import json
import logging
import math
import os
from pathlib import Path
import shutil
import signal
import ssl
import time
import uuid
import zipfile
from contextlib import contextmanager
from zoneinfo import ZoneInfo

VERSION = '1.0.0'
CONFIG = Path('/etc/homewizard-logger/config.json')
DATA = Path('/var/lib/homewizard-logger')
TZ = ZoneInfo('Europe/Stockholm')
LOG = logging.getLogger('homewizard-logger')
STOP = False
PHASES = ('l1', 'l2', 'l3')
# Preserve source values separately; never substitute zero for missing data.
FIELDS = ['timestamp_utc','timestamp_local','session_id','monotonic_s','api_version','status','error','request_ms','meter_timestamp','protocol_version','meter_model','wifi_strength_pct','power_w','energy_import_kwh','energy_export_kwh','frequency_hz']
for phase in PHASES:
    FIELDS += [f'{kind}_{phase}_{unit}' for kind,unit in [('current','a'),('apparent_current','a'),('voltage','v'),('power','w'),('apparent_power','va'),('reactive_power','var')]] + [f'power_factor_{phase}']


def number(v):
    return v if isinstance(v,(int,float)) and not isinstance(v,bool) and math.isfinite(v) else ''


def normalize(data, version):
    row = {}
    mappings = {'power_w':'active_power_w','energy_import_kwh':'total_power_import_kwh','energy_export_kwh':'total_power_export_kwh','frequency_hz':'active_frequency_hz'}
    row['meter_timestamp'] = data.get('timestamp','') if version == 'v2' else ''
    row['protocol_version'] = data.get('protocol_version' if version=='v2' else 'smr_version','')
    row['meter_model'] = str(data.get('meter_model','') or '').replace('\r',' ').replace('\n',' ')
    row['wifi_strength_pct'] = number(data.get('wifi_strength'))
    for key in FIELDS[12:]:
        source = key if version == 'v2' else mappings.get(key, 'active_'+key)
        row[key] = number(data.get(source))
    if not any(row.get(k,'') != '' for k in ['power_w','energy_import_kwh']+[f'current_{p}_a' for p in PHASES]+[f'power_{p}_w' for p in PHASES]):
        raise ValueError('Response contains no recognized electrical measurements')
    return row


def request(cfg, method='GET', path=None, payload=None, enroll=False):
    version = cfg['version']; host = cfg['host']; timeout = cfg.get('timeout_seconds', 3)
    headers = {'Accept':'application/json','Connection':'close'}
    if version == 'v2':
        # HomeWizard uses a device certificate. Pin the certificate obtained during
        # physically confirmed setup; do not send a token before checking the pin.
        ctx = ssl._create_unverified_context()
        conn = http.client.HTTPSConnection(host, port=cfg.get('port',443),timeout=timeout,context=ctx)
        headers['X-Api-Version'] = '2'
        if cfg.get('token') and not enroll: headers['Authorization'] = 'Bearer '+cfg['token']
        path = path or '/api/measurement'
    else:
        conn = http.client.HTTPConnection(host,port=cfg.get('port',80),timeout=timeout)
        path = path or '/api/v1/data'
    try:
        conn.connect()
        if version == 'v2':
            fingerprint = hashlib.sha256(conn.sock.getpeercert(binary_form=True)).hexdigest()
            if fingerprint != cfg.get('certificate_sha256'):
                raise ssl.SSLError('Meter certificate changed; verify device and rerun setup')
        body = None
        if payload is not None:
            body = json.dumps(payload).encode(); headers['Content-Type']='application/json'
        conn.request(method,path,body=body,headers=headers)
        res = conn.getresponse(); raw = res.read(262145)
        if len(raw)>262144: raise ValueError('API response too large')
        if res.status != 200 and not (enroll and res.status in (201,403)):
            raise RuntimeError(f'HTTP {res.status}')
        data = json.loads(raw)
        if not isinstance(data,dict): raise ValueError('Unexpected API response')
        return res.status,data
    finally:
        conn.close()


def load_config():
    with CONFIG.open() as f: return json.load(f)


def setup(args):
    host = args.host.strip()
    if not host or any(c in host for c in '/\\ @?#\t\n'):
        raise SystemExit('Enter only the meter IP address or local hostname, without http://.')
    cfg = {'host':host,'version':args.api,'interval_seconds':args.interval,'timeout_seconds':3}
    if args.api == 'v2':
        ctx=ssl._create_unverified_context()
        conn=http.client.HTTPSConnection(host,timeout=3,context=ctx)
        try:
            conn.connect(); cfg['certificate_sha256']=hashlib.sha256(conn.sock.getpeercert(binary_form=True)).hexdigest()
        finally: conn.close()
        print('Verify the address is your own P1 meter on your trusted LAN.')
        print('Certificate SHA256:',cfg['certificate_sha256'])
        print('Press the P1 Meter button once when requested. Waiting up to 90 seconds.')
        deadline=time.monotonic()+90
        while time.monotonic()<deadline:
            status,data=request(cfg,'POST','/api/user',{'name':'local/homewizard-fuse-logger'},enroll=True)
            if status in (200,201) and isinstance(data.get('token'),str) and data['token']:
                cfg['token']=data['token']; break
            if status!=403: raise RuntimeError('Unexpected pairing response')
            time.sleep(2)
        else: raise SystemExit('Pairing timed out. Run setup again.')
    _,data=request(cfg); row=normalize(data,cfg['version'])
    print_measurement(row)
    if not all(row.get(f'current_{p}_a','')!='' or row.get(f'apparent_current_{p}_a','')!='' for p in PHASES):
        print('WARNING: One or more phase currents missing. Power alone cannot establish fuse suitability.')
    CONFIG.parent.mkdir(parents=True,exist_ok=True)
    tmp=CONFIG.with_suffix('.tmp')
    fd=os.open(tmp,os.O_WRONLY|os.O_CREAT|os.O_TRUNC,0o640)
    with os.fdopen(fd,'w') as f: json.dump(cfg,f,indent=2); f.write('\n'); f.flush(); os.fsync(f.fileno())
    os.chmod(tmp,0o640)
    if os.geteuid()==0:
        try: os.chown(tmp,0,grp.getgrnam('homewizard-logger').gr_gid)
        except KeyError: pass
    os.replace(tmp,CONFIG); fsync_dir(CONFIG.parent)
    print('Configuration saved (credentials are not included in exports).')


def print_measurement(row):
    print('Latest measurement (blank = not provided):')
    for p in PHASES:
        print(f"  {p.upper()}: {row.get(f'current_{p}_a','')} A; apparent {row.get(f'apparent_current_{p}_a','')} A; {row.get(f'voltage_{p}_v','')} V; {row.get(f'power_{p}_w','')} W")
    print('  Total:',row.get('power_w',''),'W; meter:',row.get('meter_model',''))


@contextmanager
def lock(data_dir):
    with (data_dir/'.lock').open('a+b') as f:
        fcntl.flock(f,fcntl.LOCK_EX)
        try: yield
        finally: fcntl.flock(f,fcntl.LOCK_UN)


def fsync_dir(directory):
    fd=os.open(directory,os.O_DIRECTORY)
    try: os.fsync(fd)
    finally: os.close(fd)


class DailyWriter:
    def __init__(self,directory):
        self.directory=directory; self.day=None; self.file=None; self.last_sync=0
    def close(self):
        if self.file:
            self.file.flush(); os.fsync(self.file.fileno()); self.file.close(); self.file=None
    def rotate(self,day):
        self.close()
        path=self.directory/f'p1_{day}.csv'
        # If the system clock moved backwards, restore that day's archive before appending.
        gz=path.with_suffix('.csv.gz')
        if gz.exists() and not path.exists():
            tmp=path.with_suffix('.restore.tmp')
            with gzip.open(gz,'rb') as src, tmp.open('wb') as dst:
                shutil.copyfileobj(src,dst); dst.flush(); os.fsync(dst.fileno())
            os.replace(tmp,path); fsync_dir(self.directory); gz.unlink(); fsync_dir(self.directory)
        if gz.exists() and path.exists():
            with path.open('rb') as a, gzip.open(gz,'rb') as b:
                while True:
                    x=a.read(65536); y=b.read(65536)
                    if x!=y: raise IOError('Conflicting current-day archive; manual recovery required')
                    if not x: break
            gz.unlink(); fsync_dir(self.directory)
        if path.exists():
            # Recover a torn last record after abrupt loss of power.
            with path.open('r+b') as f:
                f.seek(0,2); size=f.tell()
                if size:
                    f.seek(-1,2)
                    if f.read(1)!=b'\n':
                        end=size
                        while end:
                            start=max(0,end-8192); f.seek(start); chunk=f.read(end-start)
                            pos=chunk.rfind(b'\n')
                            if pos>=0: f.truncate(start+pos+1); break
                            end=start
                        else: f.truncate(0)
        self.file=path.open('a',encoding='utf-8',newline='')
        self.writer=csv.DictWriter(self.file,fieldnames=FIELDS,lineterminator='\n')
        if path.stat().st_size==0: self.writer.writeheader(); self.file.flush(); fsync_dir(self.directory)
        self.day=day
        # Completed days are immutable and compressed atomically. No automatic deletion.
        for old in self.directory.glob('p1_????-??-??.csv'):
            if old==path: continue
            gz=old.with_suffix('.csv.gz'); tmp=gz.with_suffix('.tmp')
            # Never replace an existing archive with different contents silently.
            if gz.exists():
                with old.open('rb') as a,gzip.open(gz,'rb') as b:
                    identical=True
                    while True:
                        x=a.read(65536); y=b.read(65536)
                        if x!=y: identical=False; break
                        if not x: break
                if identical: old.unlink(); fsync_dir(self.directory)
                else: LOG.error('Archive conflict: preserving both %s and %s',old.name,gz.name)
                continue
            with old.open('rb') as src,tmp.open('wb') as raw:
                with gzip.GzipFile(fileobj=raw,mode='wb',compresslevel=5,mtime=0) as dst: shutil.copyfileobj(src,dst)
                raw.flush(); os.fsync(raw.fileno())
            os.replace(tmp,gz); fsync_dir(self.directory); old.unlink(); fsync_dir(self.directory)
    def write(self,row,day):
        with lock(self.directory):
            if day!=self.day: self.rotate(day)
            self.writer.writerow(row); self.file.flush()
            now=time.monotonic()
            if now-self.last_sync>=5:
                os.fsync(self.file.fileno()); self.last_sync=now


def stop(signum,frame):
    global STOP
    STOP=True


def run():
    cfg=load_config(); interval=float(cfg['interval_seconds']); session=uuid.uuid4().hex; origin=time.monotonic()
    DATA.mkdir(parents=True,exist_ok=True)
    # Separate lifetime lock prevents two collectors from writing the same series.
    with (DATA/'.collector.lock').open('a+b') as owner:
        try: fcntl.flock(owner,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError: raise SystemExit('Another collector is running')
        writer=DailyWriter(DATA); failures=0; last_notice=0
        signal.signal(signal.SIGTERM,stop); signal.signal(signal.SIGINT,stop)
        LOG.info('Collector started: %s, interval %.1fs, session %s',cfg['version'],interval,session)
        try:
            while not STOP:
                start=time.monotonic(); row={'api_version':cfg['version'],'session_id':session}
                try:
                    _,data=request(cfg); row.update(normalize(data,cfg['version'])); row['status']='ok'
                    if failures: LOG.info('Meter connection recovered after %d failed attempts',failures)
                    failures=0
                except (OSError,ValueError,RuntimeError,http.client.HTTPException) as e:
                    failures+=1; row.update(status='error',error=f'{type(e).__name__}: {e}'[:200].replace('\n',' ').replace('\r',' '))
                    if failures==1 or start-last_notice>=60:
                        LOG.warning('Meter unavailable: %s',row['error']); last_notice=start
                utc=dt.datetime.now(dt.timezone.utc); local=utc.astimezone(TZ)
                row.update(timestamp_utc=utc.isoformat(timespec='milliseconds'),timestamp_local=local.isoformat(timespec='milliseconds'),monotonic_s=round(time.monotonic()-origin,3),request_ms=round((time.monotonic()-start)*1000))
                writer.write(row,local.date().isoformat())
                delay=max(interval, min(30,2**min(failures,5))) if failures else interval
                until=start+delay
                while not STOP and time.monotonic()<until: time.sleep(min(.2,max(0,until-time.monotonic())))
        finally:
            writer.close(); LOG.info('Collector stopped')


def export(args):
    start=dt.date.fromisoformat(args.start) if args.start else dt.date.min
    end=dt.date.fromisoformat(args.end) if args.end else dt.date.max
    if end<start: raise SystemExit('End date must be on or after start date')
    output=Path(args.output).expanduser().resolve()
    if output.exists(): raise SystemExit('Output already exists; choose a different filename')
    handles=[]
    # Open a consistent snapshot; release the lock before writing the ZIP.
    # An open file descriptor remains valid if a completed CSV is compressed/unlinked.
    try:
        with lock(DATA):
            for path in sorted(DATA.glob('p1_*.csv*')):
                if not (path.name.endswith('.csv') or path.name.endswith('.csv.gz')): continue
                try: date=dt.date.fromisoformat(path.name[3:13])
                except ValueError: continue
                if start<=date<=end:
                    f=path.open('rb'); handles.append((path.name,f,os.fstat(f.fileno()).st_size))
        if not handles: raise SystemExit('No measurement files found for requested dates')
        # Avoid creating an archive with a misleading duplicate date after a disk/clock conflict.
        names=[n.removesuffix('.gz') for n,_,_ in handles]
        if len(set(names))!=len(names): raise SystemExit('Archive conflict detected; inspect collector journal before export')
        tmp=output.with_name(output.name+'.partial')
        with os.fdopen(os.open(tmp,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600),'wb') as raw:
            try:
                with zipfile.ZipFile(raw,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=5,allowZip64=True) as z:
                    z.writestr('metadata.json',json.dumps({'logger_version':VERSION,'exported_utc':dt.datetime.now(dt.timezone.utc).isoformat(),'timezone':'Europe/Stockholm','requested_start':args.start,'requested_end':args.end,'columns':FIELDS,'notes':'Blank means unavailable. status=error is a failed poll. Actual meter refresh can be slower than polling. Timestamp is observation time; meter_timestamp is optional. No interpolation or W/V estimates.'},indent=2))
                    for name,f,size in handles:
                        with z.open(name.removesuffix('.gz'),'w',force_zip64=True) as dst:
                            if name.endswith('.gz'):
                                with gzip.GzipFile(fileobj=f,mode='rb') as src: shutil.copyfileobj(src,dst)
                            else:
                                remaining=size
                                while remaining:
                                    chunk=f.read(min(remaining,65536))
                                    if not chunk: raise IOError('Snapshot unexpectedly shortened')
                                    dst.write(chunk); remaining-=len(chunk)
                raw.flush(); os.fsync(raw.fileno())
            except BaseException:
                tmp.unlink(missing_ok=True); raise
        os.link(tmp,output); tmp.unlink(); fsync_dir(output.parent)
        if os.geteuid()==0 and os.environ.get('SUDO_UID') and os.environ.get('SUDO_GID'):
            os.chown(output,int(os.environ['SUDO_UID']),int(os.environ['SUDO_GID']))
        os.chmod(output,0o600)
        print(f'Created {output} ({len(handles)} daily files)')
    finally:
        for _,f,_ in handles: f.close()


def main():
    logging.basicConfig(level=logging.INFO,format='%(levelname)s %(message)s')
    parser=argparse.ArgumentParser(description=__doc__); subs=parser.add_subparsers(dest='cmd',required=True)
    p=subs.add_parser('setup'); p.add_argument('--host',required=True); p.add_argument('--api',choices=['v1','v2'],default='v1'); p.add_argument('--interval',type=float,default=1)
    subs.add_parser('run'); subs.add_parser('probe')
    p=subs.add_parser('export'); p.add_argument('--start'); p.add_argument('--end'); p.add_argument('--output',required=True)
    args=parser.parse_args()
    if args.cmd=='setup':
        if not math.isfinite(args.interval) or args.interval<.5: parser.error('Interval must be at least 0.5 seconds')
        setup(args)
    elif args.cmd=='run': run()
    elif args.cmd=='probe':
        cfg=load_config(); _,data=request(cfg); print_measurement(normalize(data,cfg['version']))
    elif args.cmd=='export': export(args)

if __name__=='__main__':
    main()
