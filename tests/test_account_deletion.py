"""SQL cascade and request guards, using the real production schema and delete SQL.
The separate PHP test exercises the actual password/confirmation helper on the target.
"""
from pathlib import Path
import re, sqlite3, unittest
ROOT=Path(__file__).resolve().parents[1]
PRIVATE=ROOT/'private'
HELPER=(PRIVATE/'account-profile.php').read_text()
PAGE=(ROOT/'public/profile.php').read_text()

class AccountDeletion(unittest.TestCase):
    def setUp(self):
        self.db=sqlite3.connect(':memory:')
        self.addCleanup(self.db.close)
        self.db.execute('PRAGMA foreign_keys=ON')
        self.db.executescript((PRIVATE/'schema.sql').read_text())
        # Extract the early schema DDL from the actual fresh database bootstrap.
        raw=(PRIVATE/'bootstrap.php').read_text()
        for start in ('CREATE TABLE IF NOT EXISTS rooms','CREATE TABLE IF NOT EXISTS property_energy (','ALTER TABLE users ADD COLUMN language','CREATE TABLE remember_tokens','ALTER TABLE rooms ADD COLUMN windows','ALTER TABLE rooms ADD COLUMN thermal_meta'):
            match=re.search(r"->exec\((['\"])("+re.escape(start)+r".*?)\1\);",raw,re.S)
            self.assertIsNotNone(match,start)
            self.db.executescript(match.group(2))
        for name in ['homewizard-schema.sql','homewizard-history-schema.sql']+['schema-v'+str(v)+'.sql' for v in range(10,16)]:
            self.db.executescript((PRIVATE/name).read_text())
        self.assertEqual(self.db.execute('PRAGMA user_version').fetchone()[0],15)
        # Seed every user/property-owned table. Use the same input fixture as
        # the PHP regression. Populate any new owned table explicitly.
        for u in (1,2):
            self.db.execute('INSERT INTO users(id,email,password_hash) VALUES(?,?,?)',(u,f'user{u}@example.test','fixture'))
            self.db.execute('INSERT INTO properties(id,user_id,name) VALUES(?,?,?)',(u,u,'Home'))
            self.db.execute('INSERT INTO configurations(id,property_id,name,snapshot) VALUES(?,?,?,?)',(u,u,'Config','{}'))
            self.db.execute('INSERT INTO configuration_backups(user_id,property_id,original_id,name,snapshot,revision,reason) VALUES(?,?,?,?,?,?,?)',(u,u,u,'Backup','{}',1,'test'))
            self.db.execute('INSERT INTO rooms(property_id,room_key,name,height) VALUES(?,?,?,?)',(u,'room','Room',2.4))
            self.db.execute('INSERT INTO property_energy(property_id,settings) VALUES(?,?)',(u,'{}'))
            self.db.execute('INSERT INTO property_energy_backups(property_id,settings,revision) VALUES(?,?,?)',(u,'{}',1))
            self.db.execute('INSERT INTO property_appliances(property_id,items) VALUES(?,?)',(u,'[]'))
            self.db.execute('INSERT INTO appliance_category_state(property_id,categories,assignments) VALUES(?,?,?)',(u,'[]','{}'))
            self.db.execute('INSERT INTO account_category_state(user_id,categories) VALUES(?,?)',(u,'[]'))
            self.db.execute('INSERT INTO account_last_configuration(user_id,configuration_id) VALUES(?,?)',(u,u))
            self.db.execute('INSERT INTO measurement_datasets(property_id,name,year,readings) VALUES(?,?,?,?)',(u,'Data',2026,'[]'))
            self.db.execute('INSERT INTO hw_register(property_id,items) VALUES(?,?)',(u,'[]'))
            self.db.execute('INSERT INTO hw_connections(property_id,meter_id,api_version) VALUES(?,?,?)',(u,f'meter{u}','v1'))
            self.db.execute('INSERT INTO hw_pairing(code_hash,meter_id,api_version,expires) VALUES(?,?,?,?)',(f'pair{u}',f'meter{u}','v1',1))
            self.db.execute('INSERT INTO hw_legacy_imports(property_id,sha256) VALUES(?,?)',(u,str(u)*64))
            self.db.execute('INSERT INTO remember_tokens(token_hash,user_id,auth_version,expires) VALUES(?,?,?,?)',(str(u)*64,u,1,1))
            self.db.execute('INSERT INTO remote_devices(id,property_id,name,token_hash,created_at,revoked_at) VALUES(?,?,?,?,?,?)',(f'remote{u}',u,'Meter',str(u)*63+'a',1,2))
            self.db.execute('INSERT INTO remote_samples(device_id,slot,t,power_w) VALUES(?,?,?,?)',(f'remote{u}',1,10,123))
            self.db.execute('INSERT INTO remote_hourly VALUES(?,?,?,?,?,?)',(f'remote{u}',0,10,123,123,123))
        self.db.execute("INSERT INTO properties(id,user_id,name) VALUES(3,1,'Another home')")
        self.db.execute("INSERT INTO remote_devices(id,property_id,name,token_hash,created_at) VALUES('remote3',3,'Active meter','active_hash',1)")
        self.db.execute("INSERT INTO remote_samples(device_id,slot,t,power_w) VALUES('remote3',1,10,123)")
        self.db.execute("INSERT INTO remote_hourly VALUES('remote3',0,10,123,123,123)")
        self.db.commit()

    def test_rollback_on_error(self):
        queries=re.findall(r"query\(\$d,'(DELETE FROM [^']+)',\[\$user\]\)",HELPER)
        self.db.execute("CREATE TRIGGER reject_delete BEFORE DELETE ON users WHEN old.id=1 BEGIN SELECT RAISE(ABORT,'fixture error'); END")
        self.db.commit()
        before=list(self.db.iterdump())
        with self.assertRaises(sqlite3.IntegrityError):
            with self.db:
                for stmt in queries:self.db.execute(stmt,(1,))
        self.assertEqual(list(self.db.iterdump()),before)
        self.assertEqual(self.db.execute("SELECT count(*) FROM hw_pairing WHERE meter_id='meter1'").fetchone()[0],1)

    def test_actual_deletion_sql_and_isolation(self):
        queries=re.findall(r"query\(\$d,'(DELETE FROM [^']+)',\[\$user\]\)",HELPER)
        self.assertEqual(len(queries),2)
        tables=[r[0] for r in self.db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT IN ('rate_limits','remote_maintenance')")]
        # Record all other-account rows, including their exact values.
        other={}
        for table in tables:
            rows=self.db.execute(f'SELECT * FROM {table} ORDER BY 1').fetchall()
            self.assertGreaterEqual(len(rows),2,table)
            other[table]=rows[1]
        with self.db:
            for stmt in queries:self.db.execute(stmt,(1,))
        for table,row in other.items():
            self.assertEqual(self.db.execute(f'SELECT * FROM {table}').fetchall(),[row],table)
        self.assertEqual(self.db.execute('PRAGMA foreign_key_check').fetchall(),[])
        self.assertEqual(self.db.execute("SELECT 1 FROM remember_tokens WHERE user_id=1").fetchone(),None)
        self.assertEqual(self.db.execute("SELECT 1 FROM remote_devices WHERE property_id=1").fetchone(),None)
        # A re-created email gets a new identity, not access to the former data.
        self.db.execute("INSERT INTO users(email,password_hash) VALUES('user1@example.test','new')")
        self.assertGreater(self.db.execute("SELECT id FROM users WHERE email='user1@example.test'").fetchone()[0],2)

    def test_request_guard_contract(self):
        self.assertIn("if(!uid())redirect('index.php')",PAGE)
        self.assertIn("if(demo_active())redirect('dashboard.php')",PAGE)
        self.assertIn("if($_SERVER['REQUEST_METHOD']==='POST')",PAGE)
        self.assertIn("csrf_ok($_POST['csrf'])",PAGE)
        self.assertIn("profile_delete_account($d,$user,(int)($_SESSION['auth_version']",PAGE)
        self.assertNotRegex(PAGE,r"\$_POST\[['\"](?:id|user|user_id|email)['\"]\]")
        self.assertIn("if($confirmation!=='1')",HELPER)
        self.assertIn("password_verify($password,$row['password_hash'])",HELPER)
        self.assertIn("transaction($d,function()",HELPER)
        self.assertIn("profile-delete-user",HELPER)
        self.assertIn("logout_user();$deleted=true",PAGE)
        self.assertIn('name="confirm_delete" value="1" required',PAGE)
        self.assertIn('autocomplete="current-password"',PAGE)

if __name__=='__main__':unittest.main()
