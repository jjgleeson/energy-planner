import csv,datetime as dt,gzip,json,tempfile,unittest,subprocess,sys,time,urllib.request
from pathlib import Path
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"ops"))
from live_reader import read_live,UTC,TZ
FIELDS=['timestamp_utc','status','meter_timestamp','power_w','power_l1_w','power_l2_w','power_l3_w','current_l1_a','current_l2_a','current_l3_a','voltage_l1_v','voltage_l2_v','voltage_l3_v']
def row(t,stamp='sample',status='ok',p=100):
    return [t.isoformat(),status,stamp,300,p,100,100,.5,.5,.5,230,230,230]
def write(path,rows):
    with (gzip.open(path,'wt',newline='') if path.suffix=='.gz' else path.open('w',newline='')) as f:
        w=csv.writer(f);w.writerow(FIELDS);w.writerows(rows)
class Test(unittest.TestCase):
    def test_tail_live_dedup_and_partial(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);now=dt.datetime(2026,12,16,10,5,tzinfo=UTC);p=root/'p1_2026-12-16.csv'
            write(p,[row(now-dt.timedelta(seconds=6),'a'),row(now-dt.timedelta(seconds=5),'a'),row(now-dt.timedelta(seconds=1),'b',p=504)])
            with p.open('ab') as f:f.write(b'broken,partial')
            data=read_live(root,now);self.assertEqual(data['status'],'live');self.assertEqual(len(data['history']),2);self.assertEqual(data['latest']['power_l1_w'],504)
            self.assertEqual(read_live(root,now+dt.timedelta(seconds=25))['status'],'stale')
    def test_meter_error_and_blank(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);now=dt.datetime(2026,12,16,10,5,tzinfo=UTC);p=root/'p1_2026-12-16.csv'
            r=row(now-dt.timedelta(seconds=5));r[7]='';write(p,[r,row(now,'b','error')]);data=read_live(root,now)
            self.assertEqual(data['status'],'meter_error');self.assertIsNone(data['latest']['current_l1_a'])
    def test_midnight_and_gzip(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);now=dt.datetime(2026,12,16,0,1,tzinfo=TZ)
            write(root/'p1_2026-12-15.csv.gz',[row(now-dt.timedelta(seconds=90),'a')])
            write(root/'p1_2026-12-16.csv',[row(now-dt.timedelta(seconds=2),'b')])
            self.assertEqual(len(read_live(root,now)['history']),2)
    def test_missing_and_repeated_stale(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);now=dt.datetime(2026,12,16,9,0,tzinfo=UTC)
            self.assertEqual(read_live(root,now)['status'],'no_data')
            write(root/'p1_2026-12-16.csv',[row(now-dt.timedelta(seconds=i),'a') for i in range(40,-1,-1)])
            self.assertEqual(read_live(root,now)['status'],'stale')
if __name__=='__main__':unittest.main(verbosity=2)
