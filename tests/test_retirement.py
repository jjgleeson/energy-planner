import hashlib,sqlite3,sys,tempfile,unittest
from pathlib import Path
from unittest.mock import patch
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import retire_phase_register as R
class Tests(unittest.TestCase):
    def test_only_exact_old_service_and_verified_import(self):
        with tempfile.TemporaryDirectory() as td:
            p=Path(td);phase=p/'phase-register';phase.mkdir();(phase/'data').mkdir();data=phase/'data/phase-register.json';data.write_text('{"version":1,"appliances":[]}')
            (phase/'server.py').write_text('"""Appliance register service"""')
            unit=p/'phase-register.service';unit.write_text('ExecStart=/usr/bin/python3 '+str(phase/'server.py'))
            dropdir=p/'phase-register.service.d';dropdir.mkdir();drop=dropdir/'20-homewizard-live.conf';drop.write_text('fixture')
            unrelated=p/'other-website';unrelated.mkdir();(unrelated/'index.html').write_text('keep')
            db=p/'energy.sqlite'
            with sqlite3.connect(db) as d:d.execute('CREATE TABLE hw_legacy_imports(sha256 TEXT)');d.execute('INSERT INTO hw_legacy_imports VALUES(?)',(hashlib.sha256(data.read_bytes()).hexdigest(),))
            with patch.multiple(R,PHASE=phase,DATA=data,UNIT=unit,DROP_DIR=dropdir,DROP=drop,DB=db),patch.object(R,'apache_check'),patch.object(R,'service_info',return_value={'LoadState':'loaded','FragmentPath':str(unit),'WorkingDirectory':str(phase),'ExecStart':str(phase/'server.py')}):
                self.assertEqual(R.candidates(),[phase,unit,dropdir])
                # Changed JSON must not pass even if the old service is correctly recognized.
                data.write_text('changed')
                with self.assertRaises(RuntimeError):R.candidates()
                self.assertTrue(unit.exists());self.assertEqual((unrelated/'index.html').read_text(),'keep')
if __name__=='__main__':unittest.main()
