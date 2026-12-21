"""Synthetic restore security regressions; no deployment paths are touched."""
from pathlib import Path
import json
import re
import sqlite3
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'ops'))
import recovery as R

def seed(path):
    p=ROOT/'private'
    with sqlite3.connect(path) as d:
        d.execute('PRAGMA foreign_keys=ON')
        d.executescript((p/'schema.sql').read_text())
        raw=(p/'bootstrap.php').read_text()
        for start in ('CREATE TABLE IF NOT EXISTS rooms','CREATE TABLE IF NOT EXISTS property_energy (','ALTER TABLE users ADD COLUMN language','CREATE TABLE remember_tokens','ALTER TABLE rooms ADD COLUMN windows','ALTER TABLE rooms ADD COLUMN thermal_meta'):
            match=re.search(r"->exec\((['\"])("+re.escape(start)+r".*?)\1\);",raw,re.S)
            d.executescript(match.group(2))
        for name in ['homewizard-schema.sql','homewizard-history-schema.sql']+['schema-v'+str(v)+'.sql' for v in range(10,15)]:
            d.executescript((p/name).read_text())
        for uid in (1,2):
            d.execute('INSERT INTO users(id,email,password_hash) VALUES(?,?,?)',(uid,f'user{uid}@example.test','old'))
            d.execute('INSERT INTO properties(id,user_id,name) VALUES(?,?,?)',(uid,uid,'Home'))
            d.execute('INSERT INTO configurations(property_id,name,snapshot) VALUES(?,?,?)',(uid,'Config','{}'))
            d.execute('INSERT INTO remember_tokens(token_hash,user_id,auth_version,expires) VALUES(?,?,1,9999999999)',(str(uid),uid))
            d.execute('INSERT INTO remote_devices(id,property_id,name,token_hash,created_at) VALUES(?,?,?,?,1)',(str(uid),uid,'Meter',str(uid)))
            d.execute('INSERT INTO remote_samples(device_id,slot,t,power_w) VALUES(?,1,10,123)',(str(uid),))
        d.execute("INSERT INTO hw_connections(property_id,meter_id,api_version) VALUES(2,'meter','v1')")
        d.execute("INSERT INTO hw_pairing(code_hash,meter_id,api_version,expires) VALUES('code','meter','v1',9999999999)")

class RestoreProtection(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root=Path(self.temp.name)
        self.journal=self.root/'journal'
        self.lineage='a'*32
        self.journal.write_text(json.dumps({'format':1,'lineage':self.lineage})+'\n')
        p=patch.object(R,'JOURNAL',self.journal);p.start();self.addCleanup(p.stop)
        self.staged=self.root/'staged.sqlite';seed(self.staged)

    def event(self,event,uid,op='b'*32):
        with self.journal.open('a') as f:f.write(json.dumps({'event':event,'id':uid,'operation':op})+'\n')

    def test_old_snapshot_does_not_restore_deleted_accounts_or_credentials(self):
        checkpoint=R.checkpoint()
        self.event('pending',1);self.event('committed',1)
        # Also a deleted account that was created after the archive was taken.
        self.event('pending',20,'c'*32);self.event('committed',20,'c'*32)
        R.validate_checkpoint(checkpoint)
        R.prepare_restore(self.staged,self.lineage)
        with sqlite3.connect(self.staged) as d:
            self.assertEqual(d.execute('SELECT id FROM users').fetchall(),[(2,)])
            self.assertEqual(d.execute('SELECT user_id FROM properties').fetchall(),[(2,)])
            self.assertEqual(d.execute('SELECT device_id FROM remote_samples').fetchall(),[('2',)])
            self.assertNotEqual(d.execute('SELECT auth_version FROM users').fetchone()[0],1)
            for table in ('remember_tokens','hw_pairing','hw_connections'):
                self.assertEqual(d.execute(f'SELECT count(*) FROM {table}').fetchone()[0],0)
            self.assertIsNotNone(d.execute('SELECT revoked_at FROM remote_devices').fetchone()[0])
            self.assertEqual(d.execute('PRAGMA foreign_key_check').fetchall(),[])
            d.execute("INSERT INTO users(email,password_hash) VALUES('user1@example.test','new')")
            self.assertGreater(d.execute("SELECT id FROM users WHERE email='user1@example.test'").fetchone()[0],20)

    def test_interrupted_deletion_and_missing_journal_fail_closed(self):
        checkpoint=R.checkpoint()
        self.event('pending',1)
        with self.assertRaises(RuntimeError):R.validate_checkpoint(checkpoint)
        with self.assertRaises(RuntimeError):R.prepare_restore(self.staged,self.lineage)
        self.event('cancelled',1)
        R.validate_checkpoint(checkpoint)
        self.journal.unlink()
        with self.assertRaises(RuntimeError):R.validate_checkpoint(checkpoint)
        with sqlite3.connect(self.staged) as d:self.assertEqual(d.execute('SELECT count(*) FROM users').fetchone()[0],2)

    def test_older_or_unrelated_journal_is_refused(self):
        original=self.journal.read_bytes();self.event('pending',1);self.event('committed',1)
        checkpoint=R.checkpoint()
        self.journal.write_bytes(original)
        with self.assertRaises(RuntimeError):R.validate_checkpoint(checkpoint)
        with self.assertRaises(RuntimeError):R.prepare_restore(self.staged,'c'*32)
        with self.assertRaises(RuntimeError):R.prepare_restore(self.staged,None)

    def test_same_host_current_password_and_missing_accounts_preserved(self):
        live=self.root/'live.sqlite';seed(live)
        with sqlite3.connect(live) as d:
            d.execute('PRAGMA foreign_keys=ON')
            d.execute('DELETE FROM users WHERE id=1')
            d.execute("UPDATE users SET password_hash='current' WHERE id=2")
        R.prepare_restore(self.staged,self.lineage,live_db=live)
        with sqlite3.connect(self.staged) as d:
            self.assertEqual(d.execute('SELECT id,password_hash FROM users').fetchall(),[(2,'current')])

if __name__=='__main__':unittest.main()
