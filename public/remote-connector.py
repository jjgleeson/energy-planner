#!/usr/bin/env python3
'''Energy Planner remote P1 connector (Python 3.9+; no third-party packages).
Use only on a trusted LAN and on a computer that can remain running.
'''
import argparse, getpass, hashlib, http.client, json, math, os, re, sqlite3, ssl, sys, time
from pathlib import Path
from urllib.parse import urlsplit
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



FIELDS_REMOTE=['power_w','energy_import_kwh','energy_export_kwh']+[f'{kind}_l{i}_{unit}' for i in (1,2,3) for kind,unit in [('power','w'),('current','a'),('voltage','v')]]
def endpoint(url):
    u=urlsplit(url)
    if u.scheme!='https' or not u.hostname or u.username or u.password or u.query or u.fragment or not u.path.endswith('/ingest.php'):
        raise ValueError('Enter the HTTPS ingest.php URL shown in Energy Planner.')
    return u

def send(cfg,samples):
    u=endpoint(cfg['endpoint'])
    conn=http.client.HTTPSConnection(u.hostname,u.port or 443,timeout=10,context=ssl.create_default_context())
    try:
        # http.client never follows redirects; token stays with the configured HTTPS server.
        conn.request('POST',u.path,json.dumps({'samples':samples},allow_nan=False),{'Content-Type':'application/json','X-Energy-Device-Token':cfg['remote_token']})
        res=conn.getresponse();raw=res.read(65536)
        if res.status==401:raise PermissionError('Connector token revoked or invalid; pair again.')
        if res.status!=200:raise RuntimeError('Server HTTP '+str(res.status))
        if json.loads(raw).get('accepted')!=len(samples):raise RuntimeError('Incomplete acknowledgement')
    finally:conn.close()

def setup(path):
    if path.exists():raise RuntimeError('Configuration already exists. Use a new --config path when pairing again.')
    url=input('HTTPS ingest URL: ').strip();endpoint(url)
    remote=getpass.getpass('One-time Energy Planner connector token: ').strip()
    if not re.fullmatch('[a-f0-9]{64}',remote):raise ValueError('Invalid connector token.')
    host=input('Local HomeWizard meter IP/hostname (no URL): ').strip()
    if not host or any(c in host for c in '/\\ @?#\t\n'):raise ValueError('Invalid local meter address.')
    api=input('Local API version [v2/v1]: ').strip().lower() or 'v2'
    if api not in ('v1','v2'):raise ValueError('Choose v1 or v2.')
    cfg={'endpoint':url,'remote_token':remote,'host':host,'version':api}
    if api=='v2':
        conn=http.client.HTTPSConnection(host,timeout=4,context=ssl._create_unverified_context())
        try:
            conn.connect();cfg['certificate_sha256']=hashlib.sha256(conn.sock.getpeercert(binary_form=True)).hexdigest()
        finally:conn.close()
        print('Verify the local IP and the physical meter on your trusted LAN. Certificate SHA256:',cfg['certificate_sha256'])
        if input('Confirm this is your own meter [yes/no]: ').lower()!='yes':raise RuntimeError('Setup cancelled.')
        print('Press the P1 Meter button now. Waiting up to 90 seconds.')
        deadline=time.monotonic()+90
        while time.monotonic()<deadline:
            status,data=request(cfg,'POST','/api/user',{'name':'local/energy-planner-connector'},enroll=True)
            if status in (200,201) and isinstance(data.get('token'),str) and data['token']:
                cfg['token']=data['token'];break
            time.sleep(2)
        else:raise RuntimeError('Meter pairing timed out.')
    normalize(request(cfg)[1],api)
    path.parent.mkdir(parents=True,exist_ok=True)
    fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
    with os.fdopen(fd,'w') as f:json.dump(cfg,f,indent=2)
    print('Configuration saved. Keep it private. Run the connector using run.')
def run(path):
    cfg=json.loads(path.read_text());endpoint(cfg['endpoint'])
    # Spool is private and tied to this pairing. Do not copy it to another connector.
    spool=path.with_suffix(path.suffix+'.sqlite')
    with sqlite3.connect(spool) as db:
        db.execute('CREATE TABLE IF NOT EXISTS queue(t INTEGER PRIMARY KEY,payload TEXT NOT NULL)')
        db.execute('CREATE TABLE IF NOT EXISTS identity(token_hash TEXT PRIMARY KEY)')
        digest=hashlib.sha256(cfg['remote_token'].encode()).hexdigest()
        old=db.execute('SELECT token_hash FROM identity').fetchone()
        if old and old[0]!=digest:raise RuntimeError('Spool belongs to a different connector; use a new config path.')
        db.execute('INSERT OR IGNORE INTO identity VALUES(?)',(digest,));db.commit()
        stamp=None;next_send=0;backoff=10
        print('Connector running. Ctrl+C to stop. Keep the computer awake.')
        while True:
            started=time.monotonic();now=int(time.time())
            try:
                _,raw=request(cfg);data=normalize(raw,cfg['version'])
                current=data.get('meter_timestamp')
                if not current or current!=stamp:
                    sample={'t':now,**{k:data[k] for k in FIELDS_REMOTE if data.get(k,'')!=''}}
                    if len(sample)>1:db.execute('INSERT OR IGNORE INTO queue VALUES(?,?)',(now,json.dumps(sample,allow_nan=False)));db.commit()
                    stamp=current
            except Exception as e:print('Meter unavailable:',type(e).__name__,flush=True)
            db.execute('DELETE FROM queue WHERE t<?',(now-86400,));db.commit() # bounded one-day offline buffer
            if started>=next_send:
                rows=db.execute('SELECT t,payload FROM queue ORDER BY t LIMIT 120').fetchall()
                if rows:
                    try:
                        send(cfg,[json.loads(r[1]) for r in rows]);db.executemany('DELETE FROM queue WHERE t=?',[(r[0],) for r in rows]);db.commit()
                        backoff=10;next_send=started+10
                    except PermissionError:raise
                    except Exception as e:
                        print('Upload delayed:',str(e),flush=True);next_send=started+backoff;backoff=min(120,backoff*2)
            time.sleep(max(0,10-(time.monotonic()-started)))
def main():
    os.umask(0o077)
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('action',choices=['setup','run']);p.add_argument('--config',type=Path,default=Path.home()/'.energy-planner-connector.json');a=p.parse_args()
    try:
        (setup if a.action=='setup' else run)(a.config)
    except KeyboardInterrupt:print('Stopped.')
    except Exception as e:print('Error:',str(e),file=sys.stderr);sys.exit(1)
if __name__=='__main__':main()
