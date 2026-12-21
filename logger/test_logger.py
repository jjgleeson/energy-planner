"""Offline regression tests; run python3 test_logger.py."""
import argparse
import csv
import gzip
import http.server
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import zipfile
import logger as l

V1={'active_power_w':1234,'active_current_l1_a':3.5,'active_current_l2_a':0,'active_current_l3_a':2.1,'active_voltage_l1_v':231,'active_power_l1_w':705,'total_power_import_kwh':4321.123,'smr_version':50}
class Handler(http.server.BaseHTTPRequestHandler):
    failing=False
    def do_GET(self):
        if self.path!='/api/v1/data' or type(self).failing:
            self.send_error(503); return
        raw=json.dumps(V1).encode(); self.send_response(200); self.send_header('Content-Length',str(len(raw))); self.end_headers(); self.wfile.write(raw)
    def log_message(self,*a): pass

class Tests(unittest.TestCase):
    def test_normalize(self):
        a=l.normalize(V1,'v1'); self.assertEqual(a['current_l2_a'],0); self.assertEqual(a['current_l1_a'],3.5); self.assertEqual(a['voltage_l1_v'],231); self.assertEqual(a['apparent_current_l1_a'],''); self.assertEqual(a['energy_import_kwh'],4321.123)
        b=l.normalize({'power_w':100,'current_l1_a':-3.2,'apparent_current_l1_a':4.1,'timestamp':'2026-12-15T12:00:00Z','power_factor_l1':.78},'v2'); self.assertEqual(b['current_l1_a'],-3.2); self.assertEqual(b['apparent_current_l1_a'],4.1); self.assertEqual(b['power_factor_l1'],.78); self.assertTrue(b['meter_timestamp'])
        with self.assertRaises(ValueError): l.normalize({'error':'no data'},'v1')
    def test_rotation_and_export(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d); old=l.DATA; l.DATA=p
            try:
                w=l.DailyWriter(p); w.write({'status':'ok','power_w':11},'2026-12-14'); w.write({'status':'ok','power_w':22},'2026-12-15'); w.close()
                self.assertTrue((p/'p1_2026-12-14.csv.gz').exists()); self.assertFalse((p/'p1_2026-12-14.csv').exists())
                f=p/'p1_2026-12-15.csv'; f.open('ab').write(b'torn-record')
                w=l.DailyWriter(p); w.write({'status':'ok','power_w':33},'2026-12-15'); w.close()
                with f.open() as stream: self.assertEqual([x['power_w'] for x in csv.DictReader(stream)],['22','33'])
                out=p/'export.zip'; l.export(argparse.Namespace(start=None,end=None,output=str(out)))
                with zipfile.ZipFile(out) as z:
                    self.assertIsNone(z.testzip()); self.assertEqual(set(z.namelist()),{'metadata.json','p1_2026-12-14.csv','p1_2026-12-15.csv'}); self.assertEqual([x['power_w'] for x in csv.DictReader(io.StringIO(z.read('p1_2026-12-15.csv').decode()))],['22','33'])
                # Backward clock restoration and append.
                w=l.DailyWriter(p); w.write({'status':'ok','power_w':44},'2026-12-14'); w.close()
                with (p/'p1_2026-12-14.csv').open() as stream: self.assertEqual([x['power_w'] for x in csv.DictReader(stream)],['11','44'])
            finally: l.DATA=old
    def test_process_restart_and_outage(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d); server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler); t=threading.Thread(target=server.serve_forever,daemon=True); t.start()
            cfg=p/'config.json'; cfg.write_text(json.dumps({'version':'v1','host':'127.0.0.1','port':server.server_port,'interval_seconds':.5,'timeout_seconds':1}))
            code=f'import logger; from pathlib import Path; logger.DATA=Path({str(p)!r}); logger.CONFIG=Path({str(cfg)!r}); logger.run()'
            def launch(): return subprocess.Popen([sys.executable,'-c',code],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
            def rows():
                files=list(p.glob('p1_*.csv'))
                if not files: return []
                with files[0].open() as f: return list(csv.DictReader(f))
            def wait_for(pred):
                end=time.monotonic()+12
                while time.monotonic()<end:
                    if pred(): return
                    time.sleep(.1)
                self.fail('timed out waiting for expected rows')
            proc=launch()
            try:
                wait_for(lambda: len(rows())>=2); first=rows()[0]['session_id']; Handler.failing=True
                wait_for(lambda: any(r['status']=='error' for r in rows())); Handler.failing=False
                wait_for(lambda: rows()[-1]['status']=='ok'); proc.kill(); proc.wait(timeout=3)
                proc=launch(); wait_for(lambda: any(r['session_id']!=first and r['status']=='ok' for r in rows()))
                self.assertEqual(rows()[0]['session_id'],first); self.assertTrue(any(r['status']=='error' for r in rows()))
            finally:
                Handler.failing=False
                if proc.poll() is None: proc.terminate(); proc.wait(timeout=5)
                server.shutdown(); server.server_close()

if __name__=='__main__': unittest.main(verbosity=2)
