import datetime as dt,sqlite3,sys,tempfile,unittest,csv
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'ops'))
from hw_hourly import counter_series,summarize,cached_rows,TZ
from hw_export import FIELDS
class Hourly(unittest.TestCase):
    def test_counter_deltas_gaps_reset_scope(self):
        rows=[[0,3599,10,9,10],[3600,7199,12,10,12],[7200,10799,13,12,13],[10800,10900,14,13,14],[14400,17999,2,1,2]]
        self.assertEqual(counter_series(rows,3600,18000,0),[{'t':3600,'kwh':2},{'t':7200,'kwh':1}])
        self.assertEqual(counter_series(rows,3600,18000,3600),[{'t':7200,'kwh':1}])
        self.assertEqual(counter_series(rows[:2],3600,7100,0),[])
    def test_schema14_backfill_and_cascade(self):
        with sqlite3.connect(':memory:') as d:
            d.executescript('PRAGMA foreign_keys=ON;CREATE TABLE properties(id INTEGER PRIMARY KEY);INSERT INTO properties VALUES(1);')
            d.executescript((ROOT/'private/schema-v10.sql').read_text())
            d.executescript("INSERT INTO remote_devices(id,property_id,name,token_hash,created_at) VALUES('a',1,'P1','hash',0);")
            for t,v in [(3500,10),(3590,11),(7100,12),(7190,13)]:d.execute('INSERT INTO remote_samples(device_id,slot,t,energy_import_kwh) VALUES(?,?,?,?)',('a',t//10,t,v))
            d.executescript((ROOT/'private/schema-v15.sql').read_text())
            self.assertEqual(d.execute('PRAGMA user_version').fetchone()[0],15)
            self.assertEqual(d.execute('SELECT hour_start,last_t,last_kwh,min_kwh,max_kwh FROM remote_hourly ORDER BY hour_start').fetchall(),[(0,3590,11,10,11),(3600,7190,13,12,13)])
            d.execute('DELETE FROM properties');self.assertEqual(d.execute('SELECT count(*) FROM remote_hourly').fetchone()[0],0)
    def test_persistent_local_cache(self):
        with tempfile.TemporaryDirectory() as td:
            p=Path(td);(p/'.lock').touch();day=dt.datetime.now(TZ).date()-dt.timedelta(days=2)
            start=int(dt.datetime.combine(day,dt.time.min,TZ).timestamp());file=p/f'p1_{day}.csv'
            with file.open('w') as f:
                w=csv.DictWriter(f,fieldnames=FIELDS);w.writeheader()
                for seconds,v in [(3599,10),(7199,12)]:
                    ts=dt.datetime.fromtimestamp(start+seconds,dt.timezone.utc)
                    w.writerow({'timestamp_utc':ts.isoformat(),'status':'ok','energy_import_kwh':v})
            cache=p/'cache.sqlite';end=start+86400
            records=cached_rows(p,'meter',day,day,end,cache)
            self.assertEqual(counter_series(records,start,end,0),[{'t':start+3600,'kwh':2}])
            file.unlink()
            self.assertEqual(cached_rows(p,'meter',day,day,end,cache),records)
            self.assertEqual(cached_rows(p,'other',day,day,end,cache),[])
if __name__=='__main__':unittest.main()
