"""Synthetic migration and complete backup/verify/restore without server or user files."""
from pathlib import Path
import contextlib,json,os,sqlite3,sys,tempfile,unittest,zipfile,hashlib
from unittest.mock import patch
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'ops'))
import deployment as D
import backup_energy_planner as B
from install_update import migrate,preflight
class Tests(unittest.TestCase):
    def fixture(self,db):
        db.executescript('''CREATE TABLE users(id INTEGER PRIMARY KEY,email TEXT);INSERT INTO users VALUES(1,'one@example.test'),(2,'two@example.test');CREATE TABLE properties(id INTEGER PRIMARY KEY,user_id INTEGER);INSERT INTO properties VALUES(1,1),(2,2);
        CREATE TABLE configurations(id INTEGER PRIMARY KEY,property_id INTEGER,snapshot TEXT);CREATE TABLE rooms(property_id INTEGER,room_key TEXT,thermal_meta TEXT);INSERT INTO rooms VALUES(1,'r1','{}');PRAGMA user_version=7;''')
        for i,pid,rows in [(1,1,[{'name':'Heater','roomId':'r1','loss':35}]),(2,1,[{'name':'Heater','roomId':'r1','loss':99}]),(3,2,[{'name':'Heater','roomId':'r1','loss':35}]),(4,1,[{'name':'Dup','roomId':'r1'},{'name':'Dup','roomId':'r1'}])]:
            db.execute('INSERT INTO configurations VALUES(?,?,?)',(i,pid,json.dumps({'data':rows})))
        db.commit()
    def test_migration(self):
        with sqlite3.connect(':memory:') as d:
            self.fixture(d);d.execute('BEGIN');migrate(d,ROOT/'private/homewizard-schema.sql');d.commit()
            self.assertEqual(d.execute('PRAGMA user_version').fetchone()[0],15)
            rows=[json.loads(r[0])['data'] for r in d.execute('SELECT snapshot FROM configurations ORDER BY id')]
            self.assertEqual(rows[0][0]['monitorId'],rows[1][0]['monitorId'])
            self.assertNotEqual(rows[0][0]['monitorId'],rows[2][0]['monitorId'])
            self.assertNotEqual(rows[3][0]['monitorId'],rows[3][1]['monitorId'])
            self.assertEqual(rows[1][0]['loss'],99)
            self.assertEqual(d.execute('SELECT thermal_meta FROM rooms').fetchone()[0],'{}')
            self.assertEqual(d.execute('SELECT count(*) FROM users').fetchone()[0],2)
    def test_migration_from_v020(self):
        with sqlite3.connect(':memory:') as d:
            self.fixture(d)
            d.executescript((ROOT/'private/homewizard-schema.sql').read_text())
            d.execute("INSERT INTO hw_connections(property_id,meter_id,api_version) VALUES(1,'id','v1')")
            d.commit();d.execute('BEGIN');migrate(d,ROOT/'private/homewizard-schema.sql');d.commit()
            self.assertEqual(d.execute('PRAGMA user_version').fetchone()[0],15)
            self.assertEqual(d.execute('SELECT meter_id,history_from FROM hw_connections').fetchone(),('id',None))
    def test_migration_from_v021_is_data_preserving(self):
        with sqlite3.connect(':memory:') as d:
            self.fixture(d);d.execute('BEGIN');migrate(d,ROOT/'private/homewizard-schema.sql');d.commit()
            before=list(d.iterdump());d.execute('BEGIN');migrate(d,ROOT/'private/homewizard-schema.sql');d.commit()
            self.assertEqual(list(d.iterdump()),before)
    def test_schema12_preference_migration(self):
        with sqlite3.connect(':memory:') as d:
            d.execute('PRAGMA foreign_keys=ON')
            self.fixture(d);d.execute('BEGIN');migrate(d,ROOT/'private/homewizard-schema.sql');d.commit()
            d.execute('DROP TABLE account_category_state');d.execute('DROP TABLE account_last_configuration');d.execute('PRAGMA user_version=12');d.commit()
            before=list(d.iterdump())
            d.execute('BEGIN');migrate(d,ROOT/'private/homewizard-schema.sql');d.commit()
            self.assertEqual(d.execute('PRAGMA user_version').fetchone()[0],15)
            self.assertEqual([line for line in d.iterdump() if 'account_last_configuration' not in line and 'account_category_state' not in line],before)
            self.assertEqual(d.execute('SELECT * FROM account_last_configuration').fetchall(),[])
            d.execute('INSERT INTO account_last_configuration VALUES(1,2),(2,3)');d.commit()
            d.execute('DELETE FROM configurations WHERE id=2');d.commit()
            self.assertEqual(d.execute('SELECT * FROM account_last_configuration').fetchall(),[(2,3)])
    def test_schema13_account_category_merge(self):
        with sqlite3.connect(':memory:') as d:
            self.fixture(d);d.execute('BEGIN');migrate(d,ROOT/'private/homewizard-schema.sql');d.commit()
            d.execute('DROP TABLE account_category_state');d.execute('PRAGMA user_version=13')
            d.execute('INSERT INTO properties VALUES(3,1),(4,1)')
            d.execute('INSERT INTO account_last_configuration VALUES(1,2)')
            # Same ID, different named definition/icon; exact duplicated definition with a different ID.
            first=[{'id':'heating','sv':'Värme','en':'Heating','emoji':'🔥'}, {'id':'custom','sv':'Test','en':'Test','emoji':'🌱'}]
            second=[{'id':'heating','sv':'Värme annan','en':'Other heat','emoji':'🌡️'}, {'id':'same','sv':'Test','en':'Test','emoji':'🌱'}]
            third=[{'id':'external','sv':'Test','en':'Test','emoji':'📦'}]
            for pid,cats,a in [(1,first,{'a'*32:'heating','b'*32:'custom'}),(3,second,{'a'*32:'heating','c'*32:'same'}),(4,third,{'d'*32:'external'}),(2,first,{'z'*32:'heating'})]:
                d.execute('INSERT INTO appliance_category_state(property_id,revision,categories,assignments) VALUES(?,?,?,?)',(pid,9,json.dumps(cats),json.dumps(a)))
            d.commit();configs=list(d.execute('SELECT * FROM configurations'))
            original=list(d.execute('SELECT property_id,categories FROM appliance_category_state ORDER BY property_id'))
            d.execute('BEGIN');migrate(d,ROOT/'private/homewizard-schema.sql');d.commit()
            self.assertEqual(d.execute('PRAGMA user_version').fetchone()[0],15)
            cats={c['id']:c for c in json.loads(d.execute('SELECT categories FROM account_category_state WHERE user_id=1').fetchone()[0])}
            self.assertEqual(len(cats),4)
            self.assertEqual(cats['heating']['sv'],'Värme')
            assignments={pid:json.loads(raw) for pid,raw in d.execute('SELECT property_id,assignments FROM appliance_category_state')}
            self.assertEqual(assignments[1],{'a'*32:'heating','b'*32:'custom'})
            self.assertEqual(cats[assignments[3]['a'*32]]['sv'],'Värme annan')
            self.assertEqual(cats[assignments[3]['a'*32]]['emoji'],'🌡️')
            self.assertEqual(assignments[3]['c'*32],'custom')
            self.assertEqual(cats[assignments[4]['d'*32]]['emoji'],'📦')
            self.assertEqual(assignments[2],{'z'*32:'heating'})
            self.assertEqual(json.loads(d.execute('SELECT categories FROM account_category_state WHERE user_id=2').fetchone()[0]),first)
            self.assertEqual(list(d.execute('SELECT * FROM configurations')),configs)
            self.assertEqual(list(d.execute('SELECT property_id,categories FROM appliance_category_state ORDER BY property_id')),original)
            self.assertEqual(d.execute('SELECT * FROM account_last_configuration').fetchall(),[(1,2)])
            before=list(d.iterdump());d.execute('BEGIN');migrate(d,ROOT/'private/homewizard-schema.sql');d.commit();self.assertEqual(list(d.iterdump()),before)
    def test_schema13_orphan_assignment_refuses_and_rolls_back(self):
        with sqlite3.connect(':memory:') as d:
            self.fixture(d);d.execute('BEGIN');migrate(d,ROOT/'private/homewizard-schema.sql');d.commit()
            d.execute('DROP TABLE account_category_state');d.execute('PRAGMA user_version=13')
            d.execute("INSERT INTO appliance_category_state(property_id,categories,assignments) VALUES(1,'[]',?)",(json.dumps({'a'*32:'missing'}),));d.commit()
            before=list(d.iterdump());d.execute('BEGIN')
            with self.assertRaisesRegex(RuntimeError,'missing definition'):
                migrate(d,ROOT/'private/homewizard-schema.sql')
            d.rollback();self.assertEqual(list(d.iterdump()),before)
    def test_preflight_from_v051(self):
        # Exercise the actual installed-version/schema branch and read-only dry-run.
        with tempfile.TemporaryDirectory() as td:
            t=Path(td);web=t/'app';web.mkdir();private=t/'private';private.mkdir()
            data=t/'data';data.mkdir();db=data/'energy.sqlite'
            conf=t/'apache.conf';enabled=t/'enabled.conf';unit=t/'bridge.service';tmpfiles=t/'tmpfiles.conf'
            (web/'dashboard.php').write_text('Energy Planner v0.5.1')
            conf.write_text(f'Alias /priv/energyplanner "{web}"')
            enabled.symlink_to(conf);unit.touch();tmpfiles.touch()
            with sqlite3.connect(db) as d:
                self.fixture(d);d.execute('BEGIN');migrate(d,ROOT/'private/homewizard-schema.sql');d.execute('DROP TABLE account_category_state');d.execute('DROP TABLE account_last_configuration');d.execute('PRAGMA user_version=12');d.commit()
                d.execute('DROP TABLE property_appliances');d.execute('PRAGMA user_version=11');d.commit()
                before=list(d.iterdump())
            args={'WEB':web,'OLD_WEB':t/'old','PRIVATE':private,'DATA':data,'DB':db,'CONF':conf,'ENABLED':enabled,'BRIDGE_UNIT':unit,'TMPFILES':tmpfiles}
            with patch.multiple(D,**args),patch('install_update.php_check',return_value='php'),patch.object(D,'run'):
                self.assertEqual(preflight(ROOT,True,False)[2],web)
                with sqlite3.connect(db) as d:
                    self.assertEqual(d.execute('PRAGMA user_version').fetchone()[0],11)
                    self.assertEqual(list(d.iterdump()),before)
                    d.execute('PRAGMA user_version=10');d.commit()
                with self.assertRaisesRegex(RuntimeError,'Unexpected database schema'):
                    preflight(ROOT,True,False)
    def test_preflight_from_v052(self):
        # Exercise the actual installed-version/schema branch and read-only dry-run.
        with tempfile.TemporaryDirectory() as td:
            t=Path(td);web=t/'app';web.mkdir();private=t/'private';private.mkdir()
            data=t/'data';data.mkdir();db=data/'energy.sqlite'
            conf=t/'apache.conf';enabled=t/'enabled.conf';unit=t/'bridge.service';tmpfiles=t/'tmpfiles.conf'
            (web/'dashboard.php').write_text('Energy Planner v0.5.2')
            conf.write_text(f'Alias /priv/energyplanner "{web}"')
            enabled.symlink_to(conf);unit.touch();tmpfiles.touch()
            with sqlite3.connect(db) as d:
                self.fixture(d);d.execute('BEGIN');migrate(d,ROOT/'private/homewizard-schema.sql');d.execute('DROP TABLE account_category_state');d.execute('DROP TABLE account_last_configuration');d.execute('PRAGMA user_version=12');d.commit()
                before=list(d.iterdump())
            args={'WEB':web,'OLD_WEB':t/'old','PRIVATE':private,'DATA':data,'DB':db,'CONF':conf,'ENABLED':enabled,'BRIDGE_UNIT':unit,'TMPFILES':tmpfiles}
            with patch.multiple(D,**args),patch('install_update.php_check',return_value='php'),patch.object(D,'run'):
                self.assertEqual(preflight(ROOT,True,False)[2],web)
                with sqlite3.connect(db) as d:
                    self.assertEqual(d.execute('PRAGMA user_version').fetchone()[0],12)
                    self.assertEqual(list(d.iterdump()),before)
                    (web/'dashboard.php').write_text('Energy Planner v0.5.22')
                    self.assertEqual(preflight(ROOT,True,False)[2],web)
                    self.assertEqual(list(d.iterdump()),before)
                    d.execute('PRAGMA user_version=11');d.commit()
                with self.assertRaisesRegex(RuntimeError,'Unexpected database schema'):
                    preflight(ROOT,True,False)
    def test_preflight_from_v053(self):
        # Exercise the actual installed-version/schema branch and read-only dry-run.
        with tempfile.TemporaryDirectory() as td:
            t=Path(td);web=t/'app';web.mkdir();private=t/'private';private.mkdir()
            data=t/'data';data.mkdir();db=data/'energy.sqlite'
            conf=t/'apache.conf';enabled=t/'enabled.conf';unit=t/'bridge.service';tmpfiles=t/'tmpfiles.conf'
            (web/'dashboard.php').write_text('Energy Planner v0.5.3')
            conf.write_text(f'Alias /priv/energyplanner "{web}"')
            enabled.symlink_to(conf);unit.touch();tmpfiles.touch()
            with sqlite3.connect(db) as d:
                self.fixture(d);d.execute('BEGIN');migrate(d,ROOT/'private/homewizard-schema.sql');d.execute('DROP TABLE account_category_state');d.execute('DROP TABLE account_last_configuration');d.execute('PRAGMA user_version=12');d.commit()
                before=list(d.iterdump())
            args={'WEB':web,'OLD_WEB':t/'old','PRIVATE':private,'DATA':data,'DB':db,'CONF':conf,'ENABLED':enabled,'BRIDGE_UNIT':unit,'TMPFILES':tmpfiles}
            with patch.multiple(D,**args),patch('install_update.php_check',return_value='php'),patch.object(D,'run'):
                self.assertEqual(preflight(ROOT,True,False)[2],web)
                with sqlite3.connect(db) as d:
                    self.assertEqual(d.execute('PRAGMA user_version').fetchone()[0],12)
                    self.assertEqual(list(d.iterdump()),before)
                    d.execute('PRAGMA user_version=11');d.commit()
                with self.assertRaisesRegex(RuntimeError,'Unexpected database schema'):
                    preflight(ROOT,True,False)
    def test_preflight_from_v054(self):
        # Exercise the actual installed-version/schema branch and read-only dry-run.
        with tempfile.TemporaryDirectory() as td:
            t=Path(td);web=t/'app';web.mkdir();private=t/'private';private.mkdir()
            data=t/'data';data.mkdir();db=data/'energy.sqlite'
            conf=t/'apache.conf';enabled=t/'enabled.conf';unit=t/'bridge.service';tmpfiles=t/'tmpfiles.conf'
            (web/'dashboard.php').write_text('Energy Planner v0.5.4')
            conf.write_text(f'Alias /priv/energyplanner "{web}"')
            enabled.symlink_to(conf);unit.touch();tmpfiles.touch()
            with sqlite3.connect(db) as d:
                self.fixture(d);d.execute('BEGIN');migrate(d,ROOT/'private/homewizard-schema.sql');d.execute('DROP TABLE account_category_state');d.execute('DROP TABLE account_last_configuration');d.execute('PRAGMA user_version=12');d.commit()
                before=list(d.iterdump())
            args={'WEB':web,'OLD_WEB':t/'old','PRIVATE':private,'DATA':data,'DB':db,'CONF':conf,'ENABLED':enabled,'BRIDGE_UNIT':unit,'TMPFILES':tmpfiles}
            with patch.multiple(D,**args),patch('install_update.php_check',return_value='php'),patch.object(D,'run'):
                self.assertEqual(preflight(ROOT,True,False)[2],web)
                with sqlite3.connect(db) as d:
                    self.assertEqual(d.execute('PRAGMA user_version').fetchone()[0],12)
                    self.assertEqual(list(d.iterdump()),before)
                    d.execute('PRAGMA user_version=11');d.commit()
                with self.assertRaisesRegex(RuntimeError,'Unexpected database schema'):
                    preflight(ROOT,True,False)
    def test_preflight_from_v055(self):
        # Exercise the actual installed-version/schema branch and read-only dry-run.
        with tempfile.TemporaryDirectory() as td:
            t=Path(td);web=t/'app';web.mkdir();private=t/'private';private.mkdir()
            data=t/'data';data.mkdir();db=data/'energy.sqlite'
            conf=t/'apache.conf';enabled=t/'enabled.conf';unit=t/'bridge.service';tmpfiles=t/'tmpfiles.conf'
            (web/'dashboard.php').write_text('Energy Planner v0.5.5')
            conf.write_text(f'Alias /priv/energyplanner "{web}"')
            enabled.symlink_to(conf);unit.touch();tmpfiles.touch()
            with sqlite3.connect(db) as d:
                self.fixture(d);d.execute('BEGIN');migrate(d,ROOT/'private/homewizard-schema.sql');d.execute('DROP TABLE account_category_state');d.execute('DROP TABLE account_last_configuration');d.execute('PRAGMA user_version=12');d.commit()
                before=list(d.iterdump())
            args={'WEB':web,'OLD_WEB':t/'old','PRIVATE':private,'DATA':data,'DB':db,'CONF':conf,'ENABLED':enabled,'BRIDGE_UNIT':unit,'TMPFILES':tmpfiles}
            with patch.multiple(D,**args),patch('install_update.php_check',return_value='php'),patch.object(D,'run'):
                self.assertEqual(preflight(ROOT,True,False)[2],web)
                with sqlite3.connect(db) as d:
                    self.assertEqual(d.execute('PRAGMA user_version').fetchone()[0],12)
                    self.assertEqual(list(d.iterdump()),before)
                    d.execute('PRAGMA user_version=11');d.commit()
                with self.assertRaisesRegex(RuntimeError,'Unexpected database schema'):
                    preflight(ROOT,True,False)
    def test_preflight_from_v0510(self):
        # Exercise the actual installed-version/schema branch and read-only dry-run.
        with tempfile.TemporaryDirectory() as td:
            t=Path(td);web=t/'app';web.mkdir();private=t/'private';private.mkdir()
            data=t/'data';data.mkdir();db=data/'energy.sqlite'
            conf=t/'apache.conf';enabled=t/'enabled.conf';unit=t/'bridge.service';tmpfiles=t/'tmpfiles.conf'
            (web/'dashboard.php').write_text('Energy Planner v0.5.10')
            conf.write_text(f'Alias /priv/energyplanner "{web}"')
            enabled.symlink_to(conf);unit.touch();tmpfiles.touch()
            with sqlite3.connect(db) as d:
                self.fixture(d);d.execute('BEGIN');migrate(d,ROOT/'private/homewizard-schema.sql');d.execute('DROP TABLE account_category_state');d.execute('DROP TABLE account_last_configuration');d.execute('PRAGMA user_version=12');d.commit()
                before=list(d.iterdump())
            args={'WEB':web,'OLD_WEB':t/'old','PRIVATE':private,'DATA':data,'DB':db,'CONF':conf,'ENABLED':enabled,'BRIDGE_UNIT':unit,'TMPFILES':tmpfiles}
            with patch.multiple(D,**args),patch('install_update.php_check',return_value='php'),patch.object(D,'run'):
                self.assertEqual(preflight(ROOT,True,False)[2],web)
                with sqlite3.connect(db) as d:
                    self.assertEqual(d.execute('PRAGMA user_version').fetchone()[0],12)
                    self.assertEqual(list(d.iterdump()),before)
                    d.execute('PRAGMA user_version=11');d.commit()
                with self.assertRaisesRegex(RuntimeError,'Unexpected database schema'):
                    preflight(ROOT,True,False)
    def test_preflight_from_v0511(self):
        # Exercise the actual installed-version/schema branch and read-only dry-run.
        with tempfile.TemporaryDirectory() as td:
            t=Path(td);web=t/'app';web.mkdir();private=t/'private';private.mkdir()
            data=t/'data';data.mkdir();db=data/'energy.sqlite'
            conf=t/'apache.conf';enabled=t/'enabled.conf';unit=t/'bridge.service';tmpfiles=t/'tmpfiles.conf'
            (web/'dashboard.php').write_text('Energy Planner v0.5.11')
            conf.write_text(f'Alias /priv/energyplanner "{web}"')
            enabled.symlink_to(conf);unit.touch();tmpfiles.touch()
            with sqlite3.connect(db) as d:
                self.fixture(d);d.execute('BEGIN');migrate(d,ROOT/'private/homewizard-schema.sql');d.execute('DROP TABLE account_category_state');d.execute('DROP TABLE account_last_configuration');d.execute('PRAGMA user_version=12');d.commit()
                before=list(d.iterdump())
            args={'WEB':web,'OLD_WEB':t/'old','PRIVATE':private,'DATA':data,'DB':db,'CONF':conf,'ENABLED':enabled,'BRIDGE_UNIT':unit,'TMPFILES':tmpfiles}
            with patch.multiple(D,**args),patch('install_update.php_check',return_value='php'),patch.object(D,'run'):
                self.assertEqual(preflight(ROOT,True,False)[2],web)
                with sqlite3.connect(db) as d:
                    self.assertEqual(d.execute('PRAGMA user_version').fetchone()[0],12)
                    self.assertEqual(list(d.iterdump()),before)
                    d.execute('PRAGMA user_version=11');d.commit()
                with self.assertRaisesRegex(RuntimeError,'Unexpected database schema'):
                    preflight(ROOT,True,False)
    def test_preflight_from_v0512(self):
        # Exercise the actual installed-version/schema branch and read-only dry-run.
        with tempfile.TemporaryDirectory() as td:
            t=Path(td);web=t/'app';web.mkdir();private=t/'private';private.mkdir()
            data=t/'data';data.mkdir();db=data/'energy.sqlite'
            conf=t/'apache.conf';enabled=t/'enabled.conf';unit=t/'bridge.service';tmpfiles=t/'tmpfiles.conf'
            (web/'dashboard.php').write_text('Energy Planner v0.5.12')
            conf.write_text(f'Alias /priv/energyplanner "{web}"')
            enabled.symlink_to(conf);unit.touch();tmpfiles.touch()
            with sqlite3.connect(db) as d:
                self.fixture(d);d.execute('BEGIN');migrate(d,ROOT/'private/homewizard-schema.sql');d.execute('DROP TABLE account_category_state');d.execute('DROP TABLE account_last_configuration');d.execute('PRAGMA user_version=12');d.commit()
                before=list(d.iterdump())
            args={'WEB':web,'OLD_WEB':t/'old','PRIVATE':private,'DATA':data,'DB':db,'CONF':conf,'ENABLED':enabled,'BRIDGE_UNIT':unit,'TMPFILES':tmpfiles}
            with patch.multiple(D,**args),patch('install_update.php_check',return_value='php'),patch.object(D,'run'):
                self.assertEqual(preflight(ROOT,True,False)[2],web)
                with sqlite3.connect(db) as d:
                    self.assertEqual(d.execute('PRAGMA user_version').fetchone()[0],12)
                    self.assertEqual(list(d.iterdump()),before)
                    d.execute('PRAGMA user_version=11');d.commit()
                with self.assertRaisesRegex(RuntimeError,'Unexpected database schema'):
                    preflight(ROOT,True,False)
    def test_preflight_from_v0515(self):
        # Exercise the actual installed-version/schema branch and read-only dry-run.
        with tempfile.TemporaryDirectory() as td:
            t=Path(td);web=t/'app';web.mkdir();private=t/'private';private.mkdir()
            data=t/'data';data.mkdir();db=data/'energy.sqlite'
            conf=t/'apache.conf';enabled=t/'enabled.conf';unit=t/'bridge.service';tmpfiles=t/'tmpfiles.conf'
            (web/'dashboard.php').write_text('Energy Planner v0.5.15')
            conf.write_text(f'Alias /priv/energyplanner "{web}"')
            enabled.symlink_to(conf);unit.touch();tmpfiles.touch()
            with sqlite3.connect(db) as d:
                self.fixture(d);d.execute('BEGIN');migrate(d,ROOT/'private/homewizard-schema.sql');d.execute('DROP TABLE account_category_state');d.execute('DROP TABLE account_last_configuration');d.execute('PRAGMA user_version=12');d.commit()
                before=list(d.iterdump())
            args={'WEB':web,'OLD_WEB':t/'old','PRIVATE':private,'DATA':data,'DB':db,'CONF':conf,'ENABLED':enabled,'BRIDGE_UNIT':unit,'TMPFILES':tmpfiles}
            with patch.multiple(D,**args),patch('install_update.php_check',return_value='php'),patch.object(D,'run'):
                self.assertEqual(preflight(ROOT,True,False)[2],web)
                with sqlite3.connect(db) as d:
                    self.assertEqual(d.execute('PRAGMA user_version').fetchone()[0],12)
                    self.assertEqual(list(d.iterdump()),before)
                    d.execute('PRAGMA user_version=11');d.commit()
                with self.assertRaisesRegex(RuntimeError,'Unexpected database schema'):
                    preflight(ROOT,True,False)
    def test_preflight_from_v0523(self):
        with tempfile.TemporaryDirectory() as td:
            t=Path(td);web=t/'app';web.mkdir();private=t/'private';private.mkdir()
            data=t/'data';data.mkdir();db=data/'energy.sqlite'
            conf=t/'apache.conf';enabled=t/'enabled.conf';unit=t/'bridge.service';tmpfiles=t/'tmpfiles.conf'
            conf.write_text(f'Alias /priv/energyplanner "{web}"')
            enabled.symlink_to(conf);unit.touch();tmpfiles.touch()
            with sqlite3.connect(db) as d:
                self.fixture(d);d.execute('BEGIN');migrate(d,ROOT/'private/homewizard-schema.sql');d.commit()
                d.execute('INSERT INTO account_last_configuration VALUES(1,2)');d.execute('DROP TABLE remote_hourly');d.execute('PRAGMA user_version=14');d.commit()
                before=list(d.iterdump())
            args={'WEB':web,'OLD_WEB':t/'old','PRIVATE':private,'DATA':data,'DB':db,'CONF':conf,'ENABLED':enabled,'BRIDGE_UNIT':unit,'TMPFILES':tmpfiles}
            with patch.multiple(D,**args),patch('install_update.php_check',return_value='php'),patch.object(D,'run'):
                for v in ('0.5.25','0.5.26','0.5.27','0.5.28','0.5.29','0.5.30','0.5.31','0.5.32','1.0.0'):
                    (web/'dashboard.php').write_text('Energy Planner v'+v)
                    self.assertEqual(preflight(ROOT,True,False)[2],web)
                with sqlite3.connect(db) as d:
                    self.assertEqual(list(d.iterdump()),before)
                    d.execute('DROP TABLE account_category_state');d.execute('PRAGMA user_version=13');d.commit()
                    before=list(d.iterdump())
                for v in ('0.5.23','0.5.24'):
                    (web/'dashboard.php').write_text('Energy Planner v'+v)
                    self.assertEqual(preflight(ROOT,True,False)[2],web)
                    with sqlite3.connect(db) as d:
                        self.assertEqual(d.execute('PRAGMA user_version').fetchone()[0],13)
                        self.assertEqual(list(d.iterdump()),before)
    def test_preflight_from_v110_and_v111(self):
        with tempfile.TemporaryDirectory() as td:
            t=Path(td);web=t/'app';web.mkdir();private=t/'private';private.mkdir()
            data=t/'data';data.mkdir();db=data/'energy.sqlite'
            conf=t/'apache.conf';enabled=t/'enabled.conf';unit=t/'bridge.service';tmpfiles=t/'tmpfiles.conf'
            conf.write_text(f'Alias /priv/energyplanner "{web}"')
            enabled.symlink_to(conf);unit.touch();tmpfiles.touch()
            with sqlite3.connect(db) as d:
                self.fixture(d);d.execute('BEGIN');migrate(d,ROOT/'private/homewizard-schema.sql');d.commit()
                before=list(d.iterdump())
            args={'WEB':web,'OLD_WEB':t/'old','PRIVATE':private,'DATA':data,'DB':db,'CONF':conf,'ENABLED':enabled,'BRIDGE_UNIT':unit,'TMPFILES':tmpfiles}
            with patch.multiple(D,**args),patch('install_update.php_check',return_value='php'),patch.object(D,'run'):
                for v in ('1.1.0','1.1.1'):
                    (web/'dashboard.php').write_text('Energy Planner v'+v)
                    self.assertEqual(preflight(ROOT,True,False)[2],web)
                    with sqlite3.connect(db) as d:
                        self.assertEqual(d.execute('PRAGMA user_version').fetchone()[0],15)
                        self.assertEqual(list(d.iterdump()),before)
    def test_backup_verify_restore_and_tamper(self):
        with tempfile.TemporaryDirectory() as td:
            t=Path(td);web=t/'app';private=t/'private';data=t/'data';conf=t/'apache.conf';unit=t/'bridge.service';tmpfiles=t/'tmpfiles.conf';lc=t/'logger-code';lconf=t/'logger-config';ld=t/'logger-data';lu=t/'logger.service';db=data/'energy.sqlite'
            for p in (web,private,private/'ops',data,lc,lconf,ld):p.mkdir(parents=True,exist_ok=True)
            for p in [*(web/n for n in B.REQUIRED),private/'bootstrap.php',private/'homewizard.php',private/'homewizard-export.php',private/'homewizard-history-schema.sql',private/'ops/hw_export.py',private/'ops/hw_bridge.py',private/'ops/copy_property_appliances.py',private/'ops/migrate_v14.py',private/'ops/hw_hourly.py',conf,unit,tmpfiles,lc/'logger.py',lu]:p.write_text('fixture')
            (web/'dashboard.php').write_text('Energy Planner v1.1.1')
            for name in ('profile.php','context-help.js','context-help.css'):(web/name).write_text('fixture '+name)
            (private/'account-profile.php').write_text('fixture profile helper')
            (web/'landing-preview.js').write_text('fixture preview')
            for name in ('defaults.php','defaults.json'):(private/name).write_bytes((ROOT/'private'/name).read_bytes())
            for name in ('landing-house.webp', 'landing-live-en.png', 'landing-live-sv.png', 'getting-started-en-2.png', 'getting-started-en-3.png', 'getting-started-en-4.png', 'getting-started-sv-2.png', 'getting-started-sv-3.png', 'getting-started-sv-4.png'): (web/name).write_text('fixture '+name)
            for name in ('ingest.php','remote-connector.py','weather-calibration.js','weather-calibration-worker.js','release-v5.css','categories.js','phase-autosave.js','release-v51.css','configuration-review-engine.js','configuration-review.js','section-folds.js','section-folds.css'):(web/name).write_text('fixture '+name)
            for name in ('schema-v10.sql','measurements.php','remote.php','schema-v11.sql','categories.php','schema-v12.sql','schema-v13.sql','schema-v14.sql','schema-v15.sql','hourly-history.php','appliances.php'):(private/name).write_text('fixture '+name)
            for name in ('thermal-engine.js','analysis-engine.js','analysis-tools.js','version.js','i18n.php','translations.php','translations.json'):(web/name).write_text('fixture '+name)
            (private/'demo.php').write_text('fixture demo')
            (data/'demo-sessions'/'sample').mkdir(parents=True);(data/'demo-sessions'/'sample'/'energy.sqlite').write_text('temporary demo only');(lconf/'config.json').write_text('{"token":"synthetic"}');(ld/'.lock').touch();csv=ld/'p1_2026-12-17.csv';csv.write_text('timestamp,power\n2026-12-17,123\n')
            with sqlite3.connect(db) as con:self.fixture(con);con.execute('BEGIN');migrate(con,ROOT/'private/homewizard-schema.sql');con.commit();con.execute('INSERT INTO account_last_configuration VALUES(1,2)');con.execute('INSERT INTO hw_connections(property_id,meter_id,api_version,history_from) VALUES(1,?,?,0)',('x','v2'));con.execute("INSERT INTO measurement_datasets(property_id,name,year,readings) VALUES(1,'fixture',2025,'[1,null,null,null,null,null,null,null,null,null,null,null]')");con.execute("INSERT INTO remote_devices(id,property_id,name,token_hash,created_at) VALUES('device',1,'P1','hash',1)");con.execute("INSERT INTO remote_samples(device_id,slot,t,power_w) VALUES('device',1,10,123)");con.execute("INSERT INTO appliance_category_state(property_id,revision,categories,assignments) VALUES(1,1,?,?)",(json.dumps([{'id':'custom','sv':'Test','en':'Test','emoji':'🌱'}]),json.dumps({'a'*32:'custom'})));con.execute('UPDATE account_category_state SET categories=? WHERE user_id=1',(json.dumps([{'id':'custom','sv':'Test','en':'Test','emoji':'🌱'}]),));con.commit()
            args={'WEB':web,'OLD_WEB':t/'old','PRIVATE':private,'DATA':data,'DB':db,'CONF':conf,'BRIDGE_UNIT':unit,'TMPFILES':tmpfiles,'LOGGER_CODE':lc,'LOGGER_CONF':lconf,'LOGGER_DATA':ld,'LOGGER_UNIT':lu}
            # Non-root fixture owners are accepted by archive metadata verification.
            with patch.multiple(D,**args),patch.object(D,'active',return_value=True),patch.object(B,'PHASE_DATA',t/'nonexistent'):
                out=t/'full.zip';B.backup(out,True,web)
                stage=t/'verify';stage.mkdir();m,entries=B.verify(out,stage)
                self.assertTrue(m['logger']);self.assertEqual(m['schema'],15);self.assertFalse(any('demo-sessions' in n for n in entries))
                self.assertEqual((stage/'payload'/str(csv).lstrip('/')).read_bytes(),csv.read_bytes())
                for name in ('thermal-engine.js','analysis-engine.js','analysis-tools.js'):self.assertEqual((stage/'payload'/str(web/name).lstrip('/')).read_bytes(),(web/name).read_bytes())
                restored=stage/'payload'/str(db).lstrip('/')
                with sqlite3.connect(restored) as c:
                    self.assertEqual(c.execute('SELECT meter_id FROM hw_connections').fetchone()[0],'x')
                    self.assertEqual(c.execute('SELECT * FROM account_last_configuration').fetchall(),[(1,2)])
                    self.assertEqual(c.execute('SELECT name FROM measurement_datasets').fetchone()[0],'fixture')
                    self.assertEqual(c.execute('SELECT power_w FROM remote_samples').fetchone()[0],123)
                    self.assertEqual(json.loads(c.execute('SELECT assignments FROM appliance_category_state').fetchone()[0]),{'a'*32:'custom'})
                    self.assertEqual(json.loads(c.execute('SELECT categories FROM account_category_state WHERE user_id=1').fetchone()[0])[0]['emoji'],'🌱')
                # Restore into these isolated roots, not OS directories; verify rollback preserves originals.
                csv.write_text('changed')
                changed=B.apply_payload(stage,entries,[ld],t/'rollback')
                self.assertIn('123',csv.read_text());B.rollback_payload(changed);self.assertEqual(csv.read_text(),'changed')
                with zipfile.ZipFile(out) as z,zipfile.ZipFile(t/'tampered.zip','w') as bad:
                    for n in z.namelist():bad.writestr(n,b'bad' if n=='payload/'+str(csv).lstrip('/') else z.read(n))
                badstage=t/'bad';badstage.mkdir()
                with self.assertRaises(RuntimeError):B.verify(t/'tampered.zip',badstage)
                with zipfile.ZipFile(out) as z,zipfile.ZipFile(t/'traversal.zip','w') as bad:
                    for n in z.namelist():bad.writestr(n,z.read(n))
                    bad.writestr('../outside','no')
                with self.assertRaises(RuntimeError):B.verify(t/'traversal.zip',t/'bad2')
                # Hardened backup has a verified independent journal checkpoint,
                # not the journal itself or operational response-cache files.
                for name in ('recovery.php','limits.php','external-api.php','maintenance.php'):
                    (private/name).write_bytes((ROOT/'private'/name).read_bytes())
                for name in ('recovery.py','energy-planner-maintenance.service','energy-planner-maintenance.timer'):
                    (private/'ops'/name).write_bytes((ROOT/'ops'/name).read_bytes())
                journal=t/'outside'/'deletions.jsonl';journal.parent.mkdir()
                journal.write_text(json.dumps({'format':1,'lineage':'a'*32})+'\n')
                (data/'external-api.sqlite').write_text('private response cache')
                (data/'nominatim.lock').touch()
                with patch.object(B.recovery,'JOURNAL',journal):
                    hardened=t/'hardened.zip';B.backup(hardened,True,web)
                    hm,he=B.verify(hardened,t/'hardened-stage')
                    B.recovery.validate_checkpoint(hm['recovery'])
                    self.assertEqual(hm['recovery']['lineage'],'a'*32)
                    self.assertFalse(any('deletions.jsonl' in n or 'external-api.sqlite' in n or 'nominatim.lock' in n for n in he))
    def test_config_rename_only(self):
        original='Alias /heating /var/www/html/energy-planner\n<Directory /var/www/html/energy-planner>\n Require all granted\n</Directory>\n'
        s=D.rewrite_config(original);self.assertIn('Alias /priv/energyplanner /var/www/html/priv/energyplanner',s)
        with self.assertRaises(RuntimeError):D.rewrite_config('Alias /some-other-site /var/www/html/other')
if __name__=='__main__':unittest.main(verbosity=2)
