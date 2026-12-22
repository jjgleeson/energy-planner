"""Real SQLite migration/connector fixtures; no production files or network."""
import importlib.util,json,sqlite3,sys,unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'ops'))
from install_update import migrate
class Tests(unittest.TestCase):
 def db(self):
    d=sqlite3.connect(':memory:');d.execute('PRAGMA foreign_keys=ON')
    d.executescript((ROOT/'private/schema.sql').read_text())
    d.executescript('''CREATE TABLE rooms(property_id INTEGER,room_key TEXT,name TEXT,length REAL,width REAL,height REAL,doors INTEGER,air_changes REAL,windows INTEGER,thermal_meta TEXT,deleted INTEGER DEFAULT 0); CREATE TABLE property_energy(property_id INTEGER,settings TEXT); PRAGMA user_version=7;''')
    d.executescript((ROOT/'private/homewizard-schema.sql').read_text())
    d.executescript((ROOT/'private/homewizard-history-schema.sql').read_text())
    d.executescript("INSERT INTO users(id,email,password_hash) VALUES(1,'one@test','x'),(2,'two@test','x'); INSERT INTO properties(id,user_id,name) VALUES(1,1,'One'),(2,2,'Two');")
    return d
 def test_migration(self):
    with self.db() as d:
     a={'id':'a'*32,'source':'extra','name':'Dishwasher','roomId':'room','phase':'L3','category':'Kitchen'}
     b={'id':'b'*32,'source':'planner','phase':'L1','category':'Heating'}
     s={'data':[{'monitorId':b['id'],'name':'Heater','loss':35}],'rooms':[{'id':'room'}]}
     for name in ['A','B']:d.execute('INSERT INTO configurations(property_id,name,snapshot) VALUES(1,?,?)',(name,json.dumps(s)))
     d.execute('INSERT INTO hw_register(property_id,items) VALUES(1,?)',(json.dumps([a,b]),))
     d.execute('INSERT INTO hw_register(property_id,items) VALUES(2,?)',(json.dumps([{**a,'id':'c'*32,'roomId':''}]),))
     d.commit();d.execute('BEGIN');migrate(d,ROOT/'private/homewizard-schema.sql');d.commit()
     configs=[json.loads(r[0]) for r in d.execute('SELECT snapshot FROM configurations ORDER BY id')]
     for snap in configs[:2]:
      self.assertEqual(snap['data'][0]['loss'],35)
      extra=snap['data'][1];self.assertEqual(extra['name'],'Dishwasher');self.assertEqual(extra['monitorId'],a['id']);self.assertEqual(extra['status'],'inactive');self.assertEqual(extra['roomId'],'room')
     self.assertEqual(configs[2]['data'][0]['monitorId'],'c'*32)
     result=json.loads(d.execute('SELECT items FROM hw_register WHERE property_id=1').fetchone()[0]);self.assertEqual(result[0]['source'],'planner');self.assertEqual(result[0]['phase'],'L3');self.assertNotIn('category',result[0]);self.assertEqual(json.loads(d.execute('SELECT assignments FROM appliance_category_state WHERE property_id=1').fetchone()[0]),{a['id']:'kitchen',b['id']:'heating'})
     self.assertEqual(d.execute('PRAGMA foreign_key_check').fetchall(),[])
     self.assertEqual(d.execute('PRAGMA user_version').fetchone()[0],15)
 def test_migration_refuses_overflow(self):
    with self.db() as d:
     a={'id':'a'*32,'source':'extra','name':'Dishwasher','roomId':'','phase':'L3','category':'Kitchen'}
     d.execute('INSERT INTO configurations(property_id,name,snapshot) VALUES(1,?,?)',('A',json.dumps({'data':[{'monitorId':str(i)} for i in range(200)]})))
     d.execute('INSERT INTO hw_register(property_id,items) VALUES(1,?)',(json.dumps([a]),));d.commit()
     d.execute('BEGIN')
     with self.assertRaises(RuntimeError):migrate(d,ROOT/'private/homewizard-schema.sql')
     d.rollback();self.assertEqual(d.execute('PRAGMA user_version').fetchone()[0],9)
 def test_connector_contract(self):
    spec=importlib.util.spec_from_file_location('remote_connector',ROOT/'public/remote-connector.py');mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
    self.assertEqual(mod.endpoint('https://example.test/priv/energyplanner/ingest.php').hostname,'example.test')
    for bad in ['http://example.test/ingest.php','https://user:pass@example.test/ingest.php','https://example.test/ingest.php?token=abc']:
     with self.assertRaises(ValueError):mod.endpoint(bad)
    self.assertEqual(mod.normalize({'active_power_w':123,'active_current_l2_a':0},'v1')['current_l2_a'],0)
    self.assertEqual(mod.normalize({'power_w':123,'current_l2_a':0},'v2')['current_l2_a'],0)
if __name__=='__main__':unittest.main(verbosity=2)
