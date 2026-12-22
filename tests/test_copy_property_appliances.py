"""Test exact source repair against isolated SQLite data; never touch production."""
import contextlib,json,sqlite3,sys,tempfile,unittest,subprocess
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'ops'))
from copy_property_appliances import SOURCE,plan,apply,merge
import test_v5
from install_update import migrate
def appliance(i,name,temp=16):
    return {'monitorId':i*32,'name':name,'roomId':'','status':'active','power':1000,'scale':100,'months':[True]*12,'scheduleBackground':{'enabled':True,'temp':temp},'periodsEnabled':True,'periods':[{'start':1,'end':2,'temp':temp,'days':[0]}],'schedule':''}
class Tests(unittest.TestCase):
    def fixture(self):
        d=test_v5.Tests().db();d.execute('BEGIN');migrate(d,ROOT/'private/homewizard-schema.sql');d.commit()
        d.execute("UPDATE properties SET name=CASE id WHEN 1 THEN 'My Home' ELSE 'Other' END")
        a=appliance('a','Samsung',17);b=appliance('b','Oven',20);old=appliance('a','Old Samsung',22);old['power']=700;old['status']='inactive'
        for pid,name,rows in [(1,SOURCE,[a,b]),(1,'Alternate',[old]),(2,'Untouched',[old])]:
            d.execute('INSERT INTO configurations(property_id,name,snapshot) VALUES(?,?,?)',(pid,name,json.dumps({'data':rows,'ui':{'dark':True},'weather':{'sentinel':1}})))
        d.execute('INSERT INTO hw_register(property_id,items) VALUES(1,?)',(json.dumps([{'id':'a'*32,'source':'planner','phase':'L2'}]),))
        d.execute('INSERT INTO appliance_category_state(property_id,categories,assignments) VALUES(1,?,?)',(json.dumps([{'id':'heating','sv':'Värme','en':'Heating'}]),json.dumps({'a'*32:'heating'})))
        d.commit();return d
    def test_scoped_copy_and_idempotence(self):
        with self.fixture() as d:
            before=list(d.iterdump());pid,uid,source,changes,n=plan(d,'My Home',SOURCE);self.assertEqual(list(d.iterdump()),before)
            self.assertEqual(len(changes),1);self.assertEqual(n,0);d.execute('BEGIN');apply(d,pid,uid,source,changes,12);d.commit()
            rows=[json.loads(r[0]) for r in d.execute('SELECT snapshot FROM configurations ORDER BY id')]
            self.assertEqual(rows[1]['data'][0]['name'],'Samsung');self.assertEqual(rows[1]['data'][0]['power'],1000)
            self.assertEqual(rows[1]['data'][0]['status'],'inactive');self.assertEqual(rows[1]['data'][1]['status'],'inactive');self.assertEqual(rows[1]['data'][0]['scheduleBackground']['temp'],22);self.assertFalse(rows[1]['data'][1]['scheduleBackground']['enabled'])
            self.assertEqual(rows[1]['weather'],{'sentinel':1});self.assertEqual(rows[2]['data'][0]['name'],'Old Samsung')
            self.assertEqual(d.execute('SELECT count(*) FROM configuration_backups').fetchone()[0],1)
            self.assertEqual(json.loads(d.execute('SELECT items FROM hw_register').fetchone()[0])[0]['phase'],'L2')
            self.assertEqual(json.loads(d.execute('SELECT assignments FROM appliance_category_state').fetchone()[0]),{'a'*32:'heating'})
            pid,uid,source,changes,n=plan(d,'My Home',SOURCE);self.assertEqual(len(changes),0)
            before=list(d.iterdump());d.execute('BEGIN');apply(d,pid,uid,source,changes,12);d.commit();self.assertEqual(list(d.iterdump()),before)
    def test_id_mismatch_requires_explicit_match(self):
        s=[appliance('a','Samsung')];t=[appliance('b','Samsung',22)]
        rows,unmatched,remap=merge(s,t);self.assertEqual(len(unmatched),1);self.assertFalse(rows[0]['scheduleBackground']['enabled'])
        rows,unmatched,remap=merge(s,t,True);self.assertEqual(rows[0]['monitorId'],'a'*32);self.assertEqual(rows[0]['scheduleBackground']['temp'],22);self.assertFalse(unmatched);self.assertEqual(len(remap),1)
    def test_schema11_and_unmatched_guard(self):
        with tempfile.TemporaryDirectory() as td, contextlib.closing(self.fixture()) as src:
            src.execute('DROP TABLE account_category_state');src.execute('DROP TABLE account_last_configuration');src.execute('DROP TABLE property_appliances');src.execute('PRAGMA user_version=11')
            row=src.execute("SELECT id,snapshot FROM configurations WHERE name='Alternate'").fetchone()
            snap=json.loads(row[1]);snap['data'][0]['monitorId']='d'*32;snap['data'][0]['name']='Samsung'
            src.execute('UPDATE configurations SET snapshot=? WHERE id=?',(json.dumps(snap),row[0]));src.commit()
            path=Path(td)/'energy.sqlite';backup=Path(td)/'backup'
            with sqlite3.connect(path) as dst:src.backup(dst)
            args=[sys.executable,str(ROOT/'ops/copy_property_appliances.py'),'--db',str(path),'--backup-dir',str(backup)]
            before=path.read_bytes();result=subprocess.run(args+['--apply'],capture_output=True)
            self.assertNotEqual(result.returncode,0);self.assertEqual(path.read_bytes(),before);self.assertFalse(backup.exists())
            subprocess.run(args+['--match-exact-name-room','--apply'],check=True)
            with sqlite3.connect(path) as d:
                self.assertEqual(d.execute('PRAGMA user_version').fetchone()[0],11)
                snap=json.loads(d.execute("SELECT snapshot FROM configurations WHERE name='Alternate'").fetchone()[0])
                self.assertEqual(snap['data'][0]['monitorId'],'a'*32);self.assertEqual(snap['data'][0]['scheduleBackground']['temp'],22)
                d.execute('BEGIN');migrate(d,ROOT/'private/homewizard-schema.sql');d.commit()
                self.assertEqual(d.execute('PRAGMA user_version').fetchone()[0],15)
    def test_cli_backup_and_dry_run(self):
        with tempfile.TemporaryDirectory() as td, contextlib.closing(self.fixture()) as src:
            path=Path(td)/'energy.sqlite';backup=Path(td)/'backup'
            with sqlite3.connect(path) as dst:src.backup(dst)
            args=[sys.executable,str(ROOT/'ops/copy_property_appliances.py'),'--db',str(path),'--backup-dir',str(backup)]
            before=path.read_bytes();subprocess.run(args,check=True);self.assertEqual(path.read_bytes(),before)
            subprocess.run(args+['--apply'],check=True);files=list(backup.glob('*.sqlite'));self.assertEqual(len(files),1)
            with sqlite3.connect(files[0]) as old,sqlite3.connect(path) as current:
                self.assertEqual(old.execute('SELECT count(*) FROM configuration_backups').fetchone()[0],0)
                self.assertEqual(current.execute('SELECT count(*) FROM configuration_backups').fetchone()[0],1)
if __name__=='__main__':unittest.main(verbosity=2)
