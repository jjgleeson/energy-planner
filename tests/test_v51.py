"""Property category migration of a schema-10 DB, preserving saved scenarios and telemetry."""
import json,sqlite3,sys,unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'ops'))
from install_update import migrate
import test_v5
class CategoryMigration(unittest.TestCase):
 def fixture(self):
    d=test_v5.Tests().db()
    d.execute('BEGIN');migrate(d,ROOT/'private/homewizard-schema.sql');d.commit()
    d.execute('DROP TABLE account_category_state');d.execute('DROP TABLE account_last_configuration');d.execute('DROP TABLE property_appliances');d.execute('DROP TABLE appliance_category_state');d.execute('PRAGMA user_version=10')
    a='a'*32;b='b'*32
    s=json.dumps({'data':[{'monitorId':a,'name':'Oven','status':'inactive','loss':35},{'monitorId':b,'name':'Ventilation','status':'active'}]})
    for pid,name in [(1,'A'),(1,'B'),(2,'C')]:d.execute('INSERT INTO configurations(property_id,name,snapshot) VALUES(?,?,?)',(pid,name,s))
    d.execute('INSERT INTO hw_register(property_id,revision,items) VALUES(1,7,?)',(json.dumps([{'id':a,'source':'planner','phase':'L1','category':'Kitchen'},{'id':b,'source':'planner','phase':'L2','category':'Climate'}]),))
    d.execute('INSERT INTO hw_register(property_id,revision,items) VALUES(2,4,?)',(json.dumps([{'id':a,'source':'planner','phase':'L3','category':'Heating'}]),))
    d.execute("INSERT INTO measurement_datasets(property_id,name,year,readings) VALUES(1,'fixture',2025,'[1,null,null,null,null,null,null,null,null,null,null,null]')")
    d.execute("INSERT INTO remote_devices(id,property_id,name,token_hash,created_at) VALUES('device',1,'P1','hash',1)")
    d.execute("INSERT INTO remote_samples(device_id,slot,t,power_w) VALUES('device',1,10,123)")
    d.commit();return d
 def test_migrate(self):
    with self.fixture() as d:
      before=d.execute('SELECT * FROM configurations').fetchall()
      d.execute('BEGIN');migrate(d,ROOT/'private/homewizard-schema.sql');d.commit()
      self.assertEqual(d.execute('SELECT * FROM configurations').fetchall(),before)
      assignments={pid:json.loads(raw) for pid,raw in d.execute('SELECT property_id,assignments FROM appliance_category_state')}
      self.assertEqual(assignments,{1:{'a'*32:'kitchen','b'*32:'climate'},2:{'a'*32:'heating'}})
      for pid,raw in d.execute('SELECT property_id,items FROM hw_register'):
        rows=json.loads(raw);self.assertEqual(rows[0]['phase'],'L1' if pid==1 else 'L3');self.assertTrue(all('category' not in x for x in rows))
      self.assertEqual(d.execute('SELECT power_w FROM remote_samples').fetchone()[0],123)
      self.assertEqual(d.execute('SELECT name FROM measurement_datasets').fetchone()[0],'fixture')
      self.assertEqual(d.execute('PRAGMA user_version').fetchone()[0],14)
      dump=list(d.iterdump());d.execute('BEGIN');migrate(d,ROOT/'private/homewizard-schema.sql');d.commit();self.assertEqual(list(d.iterdump()),dump)
 def test_unknown_refuses_and_rolls_back(self):
    with self.fixture() as d:
      d.execute("UPDATE hw_register SET items=? WHERE property_id=2",(json.dumps([{'id':'a'*32,'source':'planner','phase':'L3','category':'unknown'}]),));d.commit()
      before=list(d.iterdump());d.execute('BEGIN')
      with self.assertRaises(RuntimeError):migrate(d,ROOT/'private/homewizard-schema.sql')
      d.rollback();self.assertEqual(list(d.iterdump()),before)
if __name__=='__main__':unittest.main(verbosity=2)
