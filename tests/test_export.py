import csv,datetime as dt,gzip,io,json,sys,tempfile,unittest,zipfile,threading,socket,time
from pathlib import Path
from unittest import mock
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'ops'))
from hw_export import FIELDS,make_export,Server,ranges,TZ,phase_summary
def connect_test_socket(path,timeout=5.0):
    # bind() publishes the filesystem path before listen() makes it connectable.
    # Retry only transient startup connection errors; never replay a request
    # after sending it and never bypass authorization or protocol assertions.
    deadline=time.monotonic()+timeout
    while True:
        client=socket.socket(socket.AF_UNIX,socket.SOCK_STREAM)
        try:
            client.settimeout(max(.001,min(1,deadline-time.monotonic())))
            client.connect(str(path))
            client.settimeout(10)
            return client
        except (FileNotFoundError,ConnectionRefusedError):
            client.close()
            remaining=deadline-time.monotonic()
            if remaining<=0:raise
            time.sleep(min(.02,remaining))
        except BaseException:
            client.close()
            raise

class ExportTests(unittest.TestCase):
    def write(self,p,date,gz=False):
        f=gzip.open(p,'wt',newline='') if gz else p.open('w',newline='')
        with f:
            w=csv.DictWriter(f,fieldnames=FIELDS);w.writeheader()
            for sec,power,current,status,counter in [(1,100,2,'ok',4),(6,300,6,'ok',4.01),(7,'','','error',''),(12,500,'','ok',4.02)]:
                t=dt.datetime.fromisoformat(date+'T12:00:00+01:00')+dt.timedelta(seconds=sec)
                w.writerow({'timestamp_utc':t.astimezone(dt.timezone.utc).isoformat(),'timestamp_local':t.isoformat(),'status':status,'power_w':power,'current_l1_a':current,'energy_import_kwh':counter})
    def fixture(self,p):
        (p/'.lock').touch();self.write(p/'p1_2026-01-01.csv.gz','2026-01-01',True);self.write(p/'p1_2026-01-02.csv','2026-01-02')
    def export(self,p,res,since=0):
        out=io.BytesIO();make_export(p,out,'2026-01-01','2026-01-02',res,since)
        with zipfile.ZipFile(out) as z:
            self.assertIsNone(z.testzip())
            return list(csv.DictReader(io.StringIO(z.read('homewizard.csv').decode()))),json.loads(z.read('metadata.json'))
    def test_raw_and_aggregation(self):
        with tempfile.TemporaryDirectory() as td:
            p=Path(td);self.fixture(p)
            rows,m=self.export(p,1);self.assertEqual(len(rows),8);self.assertEqual(rows[2]['status'],'error');self.assertEqual(rows[0]['power_w'],'100')
            rows,m=self.export(p,10);self.assertEqual(len(rows),4);self.assertEqual(rows[0]['power_w'],'200');self.assertEqual(rows[0]['power_w_max'],'300');self.assertEqual(rows[0]['current_l1_a'],'4');self.assertEqual(rows[0]['current_l1_a_max'],'6');self.assertEqual(rows[0]['energy_import_kwh'],'4.01');self.assertEqual(rows[0]['sample_count'],'3');self.assertEqual(rows[0]['error_count'],'1');self.assertEqual(rows[1]['current_l1_a'],'');self.assertEqual(rows[1]['current_l1_a_count'],'0');self.assertEqual(m['original_rows'],8)
            rows,m=self.export(p,86400);self.assertEqual(len(rows),2);self.assertEqual(rows[0]['power_w'],'300')
            cutoff=int(dt.datetime.fromisoformat('2026-01-02T12:00:06+01:00').timestamp())
            rows,m=self.export(p,1,cutoff);self.assertEqual(len(rows),3);self.assertEqual(rows[0]['power_w'],'300')
            self.assertEqual(len(list(p.glob('p1_*'))),2)
    def test_phase_summary_authorized_and_missing(self):
        with tempfile.TemporaryDirectory() as td:
            p=Path(td);self.fixture(p)
            cutoff=dt.datetime.fromisoformat('2026-01-02T12:00:06+01:00').timestamp()
            now=cutoff+20
            result=phase_summary(p,int(cutoff),now)
            self.assertEqual(result['stats'][0],{'count':1,'avg':6.0,'max':6.0})
            self.assertEqual(result['stats'][1],{'count':0,'avg':None,'max':None})
            self.assertEqual(result['first'],cutoff)
            all_data=phase_summary(p,0,now)
            self.assertEqual(all_data['stats'][0],{'count':4,'avg':4.0,'max':6.0})
            no_data=phase_summary(p,0,now+604801)
            self.assertEqual(no_data['stats'][0]['count'],0)
    def test_duplicate_and_limits(self):
        with tempfile.TemporaryDirectory() as td:
            p=Path(td);self.fixture(p);self.write(p/'p1_2026-01-01.csv','2026-01-01')
            with self.assertRaises(ValueError):self.export(p,10)
            with self.assertRaises(ValueError):ranges('2026-01-01','2026-01-08',1,0)
    def test_worker_authorization_protocol(self):
        class Fake:
            def __init__(self,x):self.input=io.BytesIO((json.dumps(x)+'\n').encode());self.result=io.BytesIO()
            def settimeout(self,t):pass
            def makefile(self,mode):return self.input
            def sendall(self,b):self.result.write(b)
            def close(self):pass
        with tempfile.TemporaryDirectory() as td:
            p=Path(td);self.fixture(p);server=Server(p/'unused',p,lambda:'meter')
            def req(x,scope='a'*64,meter='meter'):
                c=Fake({'scope':scope,'meter':meter,**x});server.handle(c);c.result.seek(0)
                return json.loads(c.result.readline()),c.result.read()
            r,_=req({'action':'start','start':'2026-01-01','end':'2026-01-02','seconds':10,'since':0});job=r['job']
            for _ in range(100):
                r,_=req({'action':'status','job':job})
                if r['state']=='ready':break
                time.sleep(.03)
            self.assertEqual(r['state'],'ready')
            self.assertIn('error',req({'action':'status','job':job},'b'*64)[0])
            self.assertIn('error',req({'action':'download','job':job},meter='wrong')[0])
            r,data=req({'action':'download','job':job});self.assertEqual(r['size'],len(data));self.assertIsNone(zipfile.ZipFile(io.BytesIO(data)).testzip())
            self.assertIn('error',req({'action':'status','job':job})[0])
    def test_socket_startup_retry(self):
        missing,refused,ready=mock.Mock(),mock.Mock(),mock.Mock()
        missing.connect.side_effect=FileNotFoundError(2,'not bound yet')
        refused.connect.side_effect=ConnectionRefusedError(111,'bound but not listening')
        with mock.patch.object(socket,'socket',side_effect=[missing,refused,ready]) as create, mock.patch.object(time,'sleep'):
            self.assertIs(connect_test_socket('/tmp/fixture.sock'),ready)
        self.assertEqual(create.call_count,3)
        missing.close.assert_called_once();refused.close.assert_called_once();ready.close.assert_not_called()
        ready.connect.assert_called_once_with('/tmp/fixture.sock')
    def test_socket_startup_failure_is_not_ignored(self):
        refused=mock.Mock();refused.connect.side_effect=ConnectionRefusedError(111,'server failed')
        with mock.patch.object(socket,'socket',return_value=refused):
            with self.assertRaises(ConnectionRefusedError):connect_test_socket('/tmp/fixture.sock',timeout=0)
        refused.close.assert_called_once()
        forbidden=mock.Mock();forbidden.connect.side_effect=PermissionError(13,'permission denied')
        with mock.patch.object(socket,'socket',return_value=forbidden) as create:
            with self.assertRaises(PermissionError):connect_test_socket('/tmp/fixture.sock')
        self.assertEqual(create.call_count,1);forbidden.close.assert_called_once()
    def test_private_socket_protocol(self):
        try:
            with socket.socket(socket.AF_UNIX):pass
        except PermissionError:self.skipTest('Sandbox does not permit Unix sockets; test on the Ubuntu target.')
        with tempfile.TemporaryDirectory() as td:
            p=Path(td);self.fixture(p);sock=p/'export.sock';server=Server(sock,p,lambda:'meter')
            threading.Thread(target=server.serve,daemon=True).start()
            def req(x,scope='a'*64,meter='meter'):
                with connect_test_socket(sock) as s:
                    s.sendall((json.dumps({'scope':scope,'meter':meter,**x})+'\n').encode())
                    with s.makefile('rb') as f:
                        r=json.loads(f.readline());return r,f.read()
            r,_=req({'action':'start','start':'2026-01-01','end':'2026-01-02','seconds':10,'since':0});job=r['job']
            for _ in range(100):
                r,_=req({'action':'status','job':job})
                if r['state']=='ready':break
                time.sleep(.03)
            self.assertEqual(r['state'],'ready')
            self.assertIn('error',req({'action':'status','job':job},'b'*64)[0])
            self.assertIn('error',req({'action':'download','job':job},meter='wrong')[0])
            r,data=req({'action':'download','job':job});self.assertEqual(r['size'],len(data));self.assertIsNone(zipfile.ZipFile(io.BytesIO(data)).testzip())
            self.assertIn('error',req({'action':'status','job':job})[0])
if __name__=='__main__':unittest.main()
