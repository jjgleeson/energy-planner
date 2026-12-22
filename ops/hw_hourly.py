"""Private hourly counter cache. UTC buckets, Stockholm calendar selection.
Completed-hour energy is a near-boundary meter-counter difference; gaps and
counter resets are unknown, never zero. No raw samples leave the bridge.
"""
import datetime as dt
import json
import os
from contextlib import closing
import sqlite3
import time
from pathlib import Path
from zoneinfo import ZoneInfo
TZ=ZoneInfo('Europe/Stockholm')
TOLERANCE=120
RETENTION=400
CACHE=Path('/var/lib/energy-planner-hw/hourly.sqlite')

def counter_series(rows,lo,hi,since):
    result=[];prev=None
    for h,t,v,mn,mx in sorted(rows):
        if (lo<=h and h+3600<=hi and h>=since and prev is not None
            and prev[0]==h-3600 and prev[1]>=max(since,h-TOLERANCE)
            and t>=h+3600-TOLERANCE and mn>=prev[2]-1e-8
            and mx<=v+1e-8 and v>=prev[2]):
            result.append({'t':h,'kwh':round(v-prev[2],6)})
        prev=(h,t,v,mn,mx)
    return result

def summarize(samples,cutoff):
    from hw_export import n
    bins={}
    for ts,r in samples:
        h=int(ts//3600)*3600
        if ts>=cutoff or r['status']!='ok':continue
        v=n(r['energy_import_kwh'])
        if v is None or v<0:continue
        b=bins.get(h)
        if b is None:bins[h]=[h,ts,v,v,v];continue
        if ts>=b[1]:b[1:3]=[ts,v]
        b[3]=min(b[3],v);b[4]=max(b[4],v)
    return sorted(bins.values())

def cached_rows(directory,meter,first,last,cutoff,cache=CACHE):
    """Reuse completed calendar-day summaries. Cache only the completed hours
    of today, so a new hour requires at most one today's-file scan.
    A temporarily missing historical file can use its retained summary."""
    from hw_export import open_snapshot,rows
    files=open_snapshot(directory,first,last)
    result=[]
    try:
        by_day={day:(name,f,size) for name,day,f,size in files}
        with closing(sqlite3.connect(cache,timeout=10)) as db:
            db.execute('CREATE TABLE IF NOT EXISTS hourly_days(meter TEXT,day TEXT,signature TEXT,cutoff INTEGER,records TEXT,PRIMARY KEY(meter,day))')
            db.execute('DELETE FROM hourly_days WHERE day<?',((dt.datetime.now(TZ).date()-dt.timedelta(days=RETENTION)).isoformat(),))
            db.commit()
            for offset in range((last-first).days+1):
                day=first+dt.timedelta(days=offset);key=day.isoformat()
                file=by_day.get(day)
                cached=db.execute('SELECT signature,cutoff,records FROM hourly_days WHERE meter=? AND day=?',(meter,key)).fetchone()
                day_end=int(dt.datetime.combine(day+dt.timedelta(days=1),dt.time.min,TZ).timestamp())
                bound=min(cutoff,day_end)
                if file is None:
                    if cached:result.extend(json.loads(cached[2]))
                    continue
                name,f,size=file
                st=os.fstat(f.fileno())
                signature=f'{name}:{st.st_ino}:{st.st_mtime_ns}:{size}'
                # Open file is growing today: within the same completed-hour
                # cutoff the stable historical portion need not be reread.
                if cached and cached[1]==bound and (cached[0]==signature or (bound<day_end and cached[0].split(':')[:2]==signature.split(':')[:2])):
                    result.extend(json.loads(cached[2]));continue
                records=summarize(rows(name,f,size),bound)
                db.execute('INSERT INTO hourly_days VALUES(?,?,?,?,?) ON CONFLICT(meter,day) DO UPDATE SET signature=excluded.signature,cutoff=excluded.cutoff,records=excluded.records',(meter,key,signature,bound,json.dumps(records,separators=(',',':'))))
                db.commit()
                result.extend(records)
        return result
    finally:
        for _,_,f,_ in files:f.close()

def read_hourly(directory,meter,start,end,since,cache=CACHE,now=None):
    from hw_export import ranges
    a,b,_,hi=ranges(start,end,3600,since)
    lo=int(dt.datetime.combine(a,dt.time.min,TZ).timestamp())
    hi=min(int(hi//3600)*3600,int((time.time() if now is None else now)//3600)*3600)
    hi=min(hi,int(dt.datetime.combine(b+dt.timedelta(days=1),dt.time.min,TZ).timestamp()))
    if hi<=lo:return {'state':'ready','hours':[]}
    records=cached_rows(directory,meter,a-dt.timedelta(days=1),b,hi,cache)
    return {'state':'ready','hours':counter_series(records,lo,hi,since)}
