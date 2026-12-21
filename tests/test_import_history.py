import csv,datetime as dt,io,sys,tempfile,unittest,zipfile
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'ops'))
from hw_export import FIELDS
from import_homewizard_history import stage_input,plan
class Tests(unittest.TestCase):
    def test_import_only_missing_days(self):
        with tempfile.TemporaryDirectory() as td:
            p=Path(td);stage=p/'stage';stage.mkdir();data=p/'data';data.mkdir()
            buf=io.StringIO();w=csv.DictWriter(buf,fieldnames=FIELDS);w.writeheader()
            w.writerow({'timestamp_utc':'2026-01-01T10:00:00+00:00','timestamp_local':'2026-01-01T11:00:00+01:00','status':'ok','power_w':123})
            source=p/'backup.zip'
            with zipfile.ZipFile(source,'w') as z:z.writestr('p1_2026-01-01.csv',buf.getvalue())
            files=stage_input(source,stage);items=plan(data,files);self.assertEqual(len(items),1)
            src,dst=items[0];dst.write_bytes(src.read_bytes());self.assertEqual(plan(data,files),[])
            dst.write_text('different data')
            with self.assertRaises(ValueError):plan(data,files)
            self.assertEqual(dst.read_text(),'different data')
    def test_reject_aggregated_and_path_traversal(self):
        with tempfile.TemporaryDirectory() as td:
            p=Path(td)
            for name in ['homewizard.csv','../p1_2026-01-01.csv']:
                source=p/'bad.zip'
                with zipfile.ZipFile(source,'w') as z:z.writestr(name,'bad')
                with self.assertRaises(ValueError):stage_input(source,p)
if __name__=='__main__':unittest.main()
