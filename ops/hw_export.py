"""Private, read-only HomeWizard ZIP export. Standard library only."""
import csv,datetime as dt,fcntl,gzip,io,json,math,os,re,secrets,socket,tempfile,threading,time,zipfile
from pathlib import Path
from zoneinfo import ZoneInfo
from meter_identity import identity
TZ=ZoneInfo('Europe/Stockholm')
UTC=dt.timezone.utc
DATA=Path('/var/lib/homewizard-logger')
SOCKET=Path('/var/lib/energy-planner-hw/export.sock')
RESOLUTIONS={1,10,30,60,300,900,3600,86400}
FIELDS=['timestamp_utc','timestamp_local','session_id','monotonic_s','api_version','status','error','request_ms','meter_timestamp','protocol_version','meter_model','wifi_strength_pct','power_w','energy_import_kwh','energy_export_kwh','frequency_hz']
for phase in ('l1','l2','l3'):
    FIELDS += [f'{kind}_{phase}_{unit}' for kind,unit in [('current','a'),('apparent_current','a'),('voltage','v'),('power','w'),('apparent_power','va'),('reactive_power','var')]]+[f'power_factor_{phase}']
COUNTERS={'energy_import_kwh','energy_export_kwh'}
MEANS=[f for f in FIELDS[11:] if f not in COUNTERS]
PEAKS=['power_w']+[f'{kind}_{p}_{unit}' for p in ('l1','l2','l3') for kind,unit in [('current','a'),('apparent_current','a'),('power','w')]]
AGG_FIELDS=['timestamp_utc','timestamp_local','sample_count','ok_count','error_count']+FIELDS[11:]+[f+'_max' for f in PEAKS]+[f+'_count' for f in MEANS]
DAY_RE=re.compile(r'p1_(\d{4}-\d{2}-\d{2})\.csv(?:\.gz)?\Z')
class Limited(io.RawIOBase):
    def __init__(self,f,remaining):self.f=f;self.remaining=remaining
    def readable(self):return True
    def readinto(self,b):
        if not self.remaining:return 0
        data=self.f.read(min(len(b),self.remaining))
        if not data:raise IOError('Snapshot unexpectedly shortened')
        n=len(data);b[:n]=data;self.remaining-=n;return n
def ranges(start,end,seconds,since):
    a=dt.date.fromisoformat(start);b=dt.date.fromisoformat(end)
    if a.isoformat()!=start or b.isoformat()!=end or type(seconds) is not int or seconds not in RESOLUTIONS or b<a or b>dt.datetime.now(TZ).date() or type(since) is not int or since<0:raise ValueError('Invalid export range or resolution.')
    if (b-a).days+1>(7 if seconds==1 else 31):raise ValueError('Choose up to 7 days at 1s or 31 days at other resolutions.')
    x=dt.datetime.combine(a,dt.time.min,TZ).timestamp();y=dt.datetime.combine(b+dt.timedelta(days=1),dt.time.min,TZ).timestamp()
    hi=min(y,time.time());return a,b,min(max(x,since),hi),hi
def open_snapshot(directory,a,b):
    found=[]
    # Only open exact logger daily files. Do not copy, rename or rewrite them.
    try:
        with (directory/'.lock').open('rb') as lock:
            fcntl.flock(lock,fcntl.LOCK_SH)
            try:
                seen=set()
                for p in sorted(directory.iterdir()):
                    m=DAY_RE.fullmatch(p.name)
                    if not m:continue
                    day=dt.date.fromisoformat(m[1])
                    if not a<=day<=b:continue
                    if p.is_symlink() or not p.is_file():raise ValueError('Unexpected measurement path.')
                    if day in seen:raise ValueError('Duplicate daily measurement file; inspect logger.')
                    seen.add(day)
                    f=p.open('rb');found.append((p.name,day,f,os.fstat(f.fileno()).st_size))
            finally:fcntl.flock(lock,fcntl.LOCK_UN)
        return found
    except BaseException:
        for _,_,f,_ in found:f.close()
        raise
def rows(name,f,size):
    raw=io.BufferedReader(Limited(f,size))
    source=gzip.GzipFile(fileobj=raw) if name.endswith('.gz') else raw
    with io.TextIOWrapper(source,encoding='utf-8',newline='') as t:
        reader=csv.DictReader(t)
        if reader.fieldnames!=FIELDS:raise ValueError('Unrecognized original logger CSV columns.')
        for row in reader:
            if None in row or any(v is None for v in row.values()):raise ValueError('Incomplete logger record.')
            try:
                timestamp=dt.datetime.fromisoformat(row['timestamp_utc'])
                if timestamp.tzinfo is None:raise ValueError()
                ts=timestamp.timestamp()
            except (ValueError,TypeError,OverflowError):raise ValueError('Invalid timestamp in logger history.')
            yield ts,row
def n(v):
    try:
        x=float(v);return x if math.isfinite(x) else None
    except (ValueError,TypeError):return None
def phase_summary(directory,since,now=None):
    """Sample-weighted observed current statistics, exact rolling 7-day authorized range."""
    hi=float(time.time() if now is None else now);lo=min(hi,max(hi-604800,since))
    a=dt.datetime.fromtimestamp(lo,TZ).date();b=dt.datetime.fromtimestamp(hi,TZ).date()
    files=open_snapshot(directory,a,b)
    count=[0]*3;totals=[0.0]*3;peaks=[None]*3;first=last=None
    try:
        for name,_,f,size in files:
            for t,row in rows(name,f,size):
                if not lo<=t<=hi or row['status']!='ok':continue
                good=False
                for i in range(3):
                    v=n(row['current_l%d_a'%(i+1)])
                    if v is None:continue
                    good=True;count[i]+=1;totals[i]+=v
                    peaks[i]=v if peaks[i] is None else max(peaks[i],v)
                if good:
                    first=t if first is None else min(first,t)
                    last=t if last is None else max(last,t)
        return {'state':'ready','from':lo,'to':hi,'first':first,'last':last,'stats':[
            {'count':count[i],'avg':totals[i]/count[i] if count[i] else None,'max':peaks[i]} for i in range(3)]}
    finally:
        for _,_,f,_ in files:f.close()

class Bin:
    def __init__(self):
        self.total=self.ok=0;self.acc={};self.count={};self.peak={};self.last={}
    def add(self,t,row):
        self.total+=1
        if row['status']!='ok':return
        self.ok+=1
        for field in MEANS:
            v=n(row[field])
            if v is None:continue
            self.acc[field]=self.acc.get(field,0)+v;self.count[field]=self.count.get(field,0)+1
            if field in PEAKS:self.peak[field]=max(self.peak.get(field,v),v)
        for field in COUNTERS:
            v=n(row[field])
            if v is not None and (field not in self.last or t>=self.last[field][0]):self.last[field]=(t,v)
    def row(self,t):
        utc=dt.datetime.fromtimestamp(t,UTC)
        out={'timestamp_utc':utc.isoformat(),'timestamp_local':utc.astimezone(TZ).isoformat(),'sample_count':self.total,'ok_count':self.ok,'error_count':self.total-self.ok}
        def fmt(x):return format(x,'.12g')
        for field in MEANS:
            count=self.count.get(field,0);out[field+'_count']=count
            if count:out[field]=fmt(self.acc[field]/count)
        for field,(_,v) in self.last.items():out[field]=fmt(v)
        for field,v in self.peak.items():out[field+'_max']=fmt(v)
        return out
def make_export(directory,out,start,end,seconds,since,progress=lambda a,b:None):
    a,b,lo,hi=ranges(start,end,seconds,since)
    files=open_snapshot(directory,a,b);measurements=written=0
    try:
        with zipfile.ZipFile(out,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=5,allowZip64=True) as z:
            with z.open('homewizard.csv','w',force_zip64=True) as raw:
                with io.TextIOWrapper(raw,encoding='utf-8',newline='',write_through=False) as dest:
                    writer=csv.DictWriter(dest,fieldnames=FIELDS if seconds==1 else AGG_FIELDS,lineterminator='\n');writer.writeheader()
                    for i,(name,day,f,size) in enumerate(files):
                        bins={}
                        for ts,row in rows(name,f,size):
                            if not lo<=ts<hi:continue
                            measurements+=1
                            if seconds==1:writer.writerow(row);written+=1;continue
                            # Stockholm calendar day, otherwise fixed UTC bins. No interpolation.
                            bucket=int(dt.datetime.combine(day,dt.time.min,TZ).timestamp()) if seconds==86400 else int(ts//seconds)*seconds
                            if bucket not in bins:bins[bucket]=Bin()
                            bins[bucket].add(ts,row)
                        for bucket,entry in sorted(bins.items()):writer.writerow(entry.row(bucket));written+=1
                        progress(i+1,len(files))
            z.writestr('metadata.json',json.dumps({'requested_start':start,'requested_end_inclusive':end,'effective_start_utc':dt.datetime.fromtimestamp(lo,UTC).isoformat(),'effective_end_exclusive_utc':dt.datetime.fromtimestamp(hi,UTC).isoformat(),'timezone':'Europe/Stockholm','resolution_seconds':seconds,'original_rows':measurements,'export_rows':written,
                'method':'Original logger poll records without interpolation' if seconds==1 else 'Arithmetic mean of available successful poll values; cumulative energy counters use last valid observation; peak columns use maximum observed value; per-field counts show coverage. Error polls are counted, but not included in means. Empty buckets are omitted. Daily bins use Stockholm calendar days; all others are UTC-aligned. Partial bins can occur. No energy estimation from mean power. Repeated meter timestamps may occur.'},indent=2))
    finally:
        for _,_,f,_ in files:f.close()
    out.seek(0)
    return written
# Local service protocol: socket protected by www-data group; caller has already
# authenticated, checked CSRF/property/meter, and computed authorization scope.
class Server:
    def __init__(self,path=SOCKET,directory=DATA,meter_identity=identity):
        self.path=path;self.directory=directory;self.meter_identity=meter_identity;self.jobs={};self.lock=threading.Lock();self.summaries={};self.summary_running=False;self.hourly_running=False;self.hourly_results={}
    def expire(self):
        for k,j in list(self.jobs.items()):
            if j['state']!='running' and time.time()-j['updated']>1800 and not j.get('downloading'):
                if j.get('out'):j['out'].close()
                del self.jobs[k]
    def run_job(self,j,x):
        out=None
        try:
            out=tempfile.TemporaryFile(mode='w+b')
            def progress(i,total):
                with self.lock:j['progress']=[i,total]
            count=make_export(self.directory,out,x['start'],x['end'],x['seconds'],x['since'],progress)
            if self.meter_identity()!=x['meter']:raise ValueError('Meter identity changed during export.')
            with self.lock:j.update(state='ready',out=out,size=os.fstat(out.fileno()).st_size,count=count,updated=time.time())
            out=None
        except Exception as e:
            with self.lock:j.update(state='error',error=str(e) if isinstance(e,ValueError) else 'Unable to read or create historical export.',updated=time.time())
        finally:
            if out:out.close()
    def run_summary(self,k,meter,since):
        try:
            result=phase_summary(self.directory,since)
            if self.meter_identity()!=meter:raise ValueError('Meter identity changed.')
        except Exception:
            result={'state':'unavailable'}
        with self.lock:
            self.summaries[k]=(time.time(),result)
            self.summary_running=False
    def run_hourly(self,k,x):
        try:
            from hw_hourly import read_hourly
            result=read_hourly(self.directory,x['meter'],x['start'],x['end'],x['since'])
            if self.meter_identity()!=x['meter']:raise ValueError('Meter identity changed.')
        except Exception as e:
            print('Hourly history unavailable:',type(e).__name__,flush=True)
            result={'state':'unavailable','hours':[]}
        with self.lock:
            self.hourly_results[k]=(time.time(),result)
            self.hourly_running=False
    def warm_hourly(self,backfill=False):
        # Automatically retain today's and the preceding day's completed hours.
        # Older available days are backfilled once on demand.
        from hw_hourly import cached_rows
        meter=self.meter_identity()
        if not meter:return
        now=time.time();today=dt.datetime.now(TZ).date()
        with self.lock:
            if self.hourly_running:return
            self.hourly_running=True
        try:
            first=(today.replace(day=1)-dt.timedelta(days=1)).replace(day=1)-dt.timedelta(days=1) if backfill else today-dt.timedelta(days=1)
            cached_rows(self.directory,meter,first,today,int(now//3600)*3600)
        except Exception as e:print('Hourly cache warmup:',type(e).__name__,flush=True)
        finally:
            with self.lock:self.hourly_running=False
    def handle(self,conn):
        def send(x):conn.sendall((json.dumps(x,separators=(',',':'))+'\n').encode())
        try:
            conn.settimeout(30)
            x=json.loads(conn.makefile('rb').readline(4097))
            if not isinstance(x,dict) or not re.fullmatch('[a-f0-9]{64}',x.get('scope','')) or x.get('meter')!=self.meter_identity() or not x['meter']:raise ValueError('Meter not available.')
            with self.lock:
                self.expire();action=x.get('action')
                if action=='hourly':
                    ranges(x['start'],x['end'],3600,x['since'])
                    k=(x['scope'],x['meter'],x['since'],x['start'],x['end'],int(time.time()//3600))
                    hit=self.hourly_results.get(k)
                    if hit and time.time()-hit[0]<(300 if hit[1]['state']=='ready' else 15):
                        send(hit[1]);return
                    if not self.hourly_running:
                        self.hourly_running=True
                        if len(self.hourly_results)>=16:self.hourly_results.pop(min(self.hourly_results,key=lambda key:self.hourly_results[key][0]))
                        threading.Thread(target=self.run_hourly,args=(k,x),daemon=True).start()
                    send({'state':'pending','hours':[]});return
                if action=='summary':
                    since=x.get('since')
                    if type(since) is not int or since<0:raise ValueError('Invalid history authorization.')
                    k=(x['scope'],x['meter'],since);now=time.time()
                    cached=self.summaries.get(k)
                    if cached and now-cached[0]<300:
                        send(cached[1]);return
                    if not self.summary_running:
                        self.summary_running=True
                        if len(self.summaries)>=16:self.summaries.pop(min(self.summaries,key=lambda key:self.summaries[key][0]))
                        threading.Thread(target=self.run_summary,args=(k,x['meter'],since),daemon=True).start()
                    send({'state':'pending'});return
                if action=='start':
                    ranges(x['start'],x['end'],x['seconds'],x['since'])
                    if any(j['state']=='running' for j in self.jobs.values()):raise ValueError('Another export is running. Please retry.')
                    if len(self.jobs)>=4:raise ValueError('Export queue full. Retry after downloading an existing export.')
                    k=secrets.token_hex(16);j={'state':'running','scope':x['scope'],'progress':[0,0],'updated':time.time()};self.jobs[k]=j
                    threading.Thread(target=self.run_job,args=(j,x),daemon=True).start();send({'job':k,'state':'running'});return
                j=self.jobs.get(x.get('job'))
                if not j or j['scope']!=x['scope']:raise ValueError('Export expired or not found.')
                if action=='status':send({k:v for k,v in j.items() if k in ('state','progress','count','error')});return
                if action!='download' or j['state']!='ready' or j.get('downloading'):raise ValueError('Export is not ready.')
                j['downloading']=True;out=j['out'];out.seek(0);size=j['size']
            try:
                send({'state':'ready','size':size})
                while chunk:=out.read(1024*1024):conn.sendall(chunk)
            finally:
                with self.lock:
                    j['downloading']=False
                    j['updated']=time.time()
                    # one successful or attempted download; regenerate if interrupted
                    out.close();self.jobs.pop(x['job'],None)
        except (ValueError,KeyError,TypeError) as e:
            try:send({'error':str(e)})
            except OSError:pass
        except OSError:pass
        finally:conn.close()
    def serve(self):
        if self.path.is_symlink():raise RuntimeError('Unexpected export socket symlink.')
        self.path.unlink(missing_ok=True)
        with socket.socket(socket.AF_UNIX,socket.SOCK_STREAM) as s:
            s.bind(str(self.path));os.chmod(self.path,0o660);s.listen(4);s.settimeout(5)
            while True:
                try:conn,_=s.accept()
                except TimeoutError:
                    with self.lock:self.expire()
                    continue
                # One request at a time; export computation itself runs in a worker.
                self.handle(conn)
