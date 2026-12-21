"""Read-only, bounded recent-history reader for HomeWizard Data Logger CSVs."""
import csv
import datetime as dt
import gzip
import io
import math
from pathlib import Path
from collections import deque
from functools import lru_cache
from zoneinfo import ZoneInfo

TZ=ZoneInfo('Europe/Stockholm')
UTC=dt.timezone.utc
WINDOW=900
TAIL=768*1024
FIELDS=['power_w']+[f'{kind}_l{i}_{unit}' for i in (1,2,3) for kind,unit in [('power','w'),('current','a'),('voltage','v')]]

@lru_cache(maxsize=3)
def archive_tail(path, size, mtime):
    # Completed days only; cache the last few thousand observations.
    with gzip.open(path,'rb') as f:
        header=f.readline(8192)
        return header,b''.join(deque(f,maxlen=5000))

def sample_rows(path):
    if path.suffix=='.gz':
        st=path.stat()
        header,tail=archive_tail(str(path),st.st_size,st.st_mtime_ns)
    else:
        with path.open('rb') as f:
            header=f.readline(8192)
            start=f.tell()
            end=f.seek(0,2)
            offset=max(start,end-TAIL)
            f.seek(offset)
            if offset>start:
                f.readline() # discard potentially incomplete first line
            tail=f.read(TAIL)
    # A collector can be in the middle of appending the last line.
    end=tail.rfind(b'\n')
    if end<0: return []
    return csv.DictReader(io.StringIO((header+tail[:end+1]).decode('utf-8',errors='replace')))

def number(v):
    try:
        x=float(v)
        return x if math.isfinite(x) else None
    except (ValueError,TypeError): return None

def read_live(directory, now=None):
    now=now or dt.datetime.now(UTC)
    now=now.astimezone(UTC)
    now_s=now.timestamp()
    local=now.astimezone(TZ)
    # Today and (only if needed) yesterday, including rotation after midnight.
    dates=[local.date()]
    if local.hour==0 and local.minute<16:
        dates.insert(0,local.date()-dt.timedelta(days=1))
    records=[]
    for date in dates:
        base=Path(directory)/f'p1_{date.isoformat()}.csv'
        try:
            rows=sample_rows(base)
        except FileNotFoundError:
            try: rows=sample_rows(base.with_suffix('.csv.gz'))
            except FileNotFoundError: continue
        for row in rows:
            try:
                obs=dt.datetime.fromisoformat(row.get('timestamp_utc',''))
                if obs.tzinfo is None: continue
                t=obs.timestamp()
            except (ValueError,TypeError,OverflowError): continue
            if t<now_s-WINDOW-60 or t>now_s+10: continue
            records.append((t,row))
    records.sort(key=lambda x:x[0])
    result={'server_now':now_s,'window_seconds':WINDOW,'history':[],'latest':None,'status':'no_data','last_poll':None}
    if not records: return result
    last_t,last=records[-1]
    result['last_poll']=last_t
    previous_key=None
    last_source_t=None
    history=[]
    for t,row in records:
        if row.get('status')!='ok': continue
        stamp=row.get('meter_timestamp') or ''
        # A v2 source stamp repeats between actual meter updates. Do not count
        # repeated polls as independent readings. v1 without stamp uses poll time.
        key=stamp or t
        values={f:number(row.get(f)) for f in FIELDS}
        if not any(v is not None for v in values.values()): continue
        if key!=previous_key:
            last_source_t=t
            previous_key=key
            if t>=now_s-WINDOW:
                history.append({'t':t,**values})
        result['latest']={'t':t,'source_first_seen':last_source_t,**values}
    result['history']=history
    latest=result['latest']
    if latest is None: result['status']='no_data'
    elif now_s-latest['t']>20 or now_s-latest['source_first_seen']>20: result['status']='stale'
    elif last.get('status')!='ok': result['status']='meter_error'
    else: result['status']='live'
    return result
