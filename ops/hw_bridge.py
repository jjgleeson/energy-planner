#!/usr/bin/env python3
"""Read-only, local bridge. Only sanitized measurements are accessible to PHP."""
import json,os,signal,tempfile,time,threading
from hw_export import Server
from pathlib import Path
from meter_identity import identity
from live_reader import read_live
DATA=Path('/var/lib/homewizard-logger')
CACHE=Path('/var/lib/energy-planner-hw/live.json')
def publish():
    meter=identity()
    try: result=read_live(DATA) if meter else {'status':'no_data','history':[],'latest':None}
    except (OSError,ValueError,EOFError):result={'status':'no_data','history':[],'latest':None}
    fd,tmp=tempfile.mkstemp(prefix='.live-',dir=CACHE.parent)
    try:
        with os.fdopen(fd,'w') as f:
            os.fchmod(f.fileno(),0o640)
            json.dump({'meter_id':meter,'generated':int(time.time()),'data':result},f,allow_nan=False,separators=(',',':'))
            f.flush()
        os.replace(tmp,CACHE)
    finally:
        if os.path.exists(tmp):os.unlink(tmp)
def main():
    service=Server();server=threading.Thread(target=service.serve,daemon=True);server.start()
    last_warm=-1
    while True:
        if not server.is_alive():raise RuntimeError('Export service stopped')
        try:publish()
        except (OSError,ValueError) as e:print('Bridge cache unavailable:',type(e).__name__,flush=True)
        hour=int(time.time()//3600)
        if hour!=last_warm:
            backfill=last_warm<0;last_warm=hour
            threading.Thread(target=service.warm_hourly,args=(backfill,),daemon=True).start()
        time.sleep(5)
if __name__=='__main__':main()
