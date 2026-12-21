#!/usr/bin/env python3
"""Import the official SMHI 1991–2020 monthly normals workbook into private app data.
Requires openpyxl on the server (Ubuntu: python3-openpyxl). No app database access.
"""
import argparse, json, math, os, re, tempfile, unicodedata, urllib.request
from pathlib import Path
URL='https://www.smhi.se/download/18.18f5a56618fc9f08e8313e96/1741337300232/Normal-temp-1991-2020.xlsx'
MONTHS=('jan','feb','mar','apr','maj','jun','jul','aug','sep','okt','nov','dec')
def norm(x):return ''.join(c for c in unicodedata.normalize('NFKD',str(x or '').lower()) if not unicodedata.combining(c))
def detect(row):
 def find(pattern):
  hits=[i for i,v in enumerate(row) if re.search(pattern,norm(v))];return hits[0] if len(hits)==1 else None
 cols=[find(r'^(?:stationsnamn|station(?:s)?\s*namn|namn|station name|name)(?:\s*\(.*\))?$'),find(r'\b(?:latitud|latitude|lat)\b'),find(r'\b(?:longitud|longitude|lon|long)\b')]
 cols += [find(r'^'+m+r'(?:uari|ruari|s|il|i|usti|tember|ober|ember)?(?:[ ._-].*)?$') for m in MONTHS]
 if all(x is not None for x in cols) and len(set(cols))==15:return cols
 return None
def num(x):
 if isinstance(x,bool):raise ValueError()
 v=float(str(x).replace(',','.')); 
 if not math.isfinite(v):raise ValueError()
 return v
def rows_to_stations(rows,cols):
 out=[]
 for row in rows:
  try:
   name=str(row[cols[0]] or '').strip();lat=num(row[cols[1]]);lon=num(row[cols[2]]);temps=[num(row[c]) for c in cols[3:]]
   if not name or not 54<=lat<=70 or not 10<=lon<=25 or not all(-50<=x<=50 for x in temps):continue
   out.append({'name':name,'lat':lat,'lon':lon,'temps':temps})
  except (ValueError,TypeError,IndexError):continue
 return out
def main():
 ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('workbook',nargs='?');ap.add_argument('--download',action='store_true');ap.add_argument('--sheet');ap.add_argument('--header-row',type=int);ap.add_argument('--columns',help='15 comma-separated 1-based column numbers in order: name,latitude,longitude,Jan–Dec; requires --header-row and --sheet');ap.add_argument('--output',type=Path,default=Path('/usr/local/share/energy-planner/smhi-stations.json'));a=ap.parse_args()
 if bool(a.workbook)==a.download:ap.error('Specify a local workbook or --download.')
 if a.columns and not(a.header_row and a.sheet):ap.error('--columns requires --header-row and --sheet.')
 try:import openpyxl
 except ImportError:ap.error('Install python3-openpyxl or run on a workstation with openpyxl.')
 with tempfile.TemporaryDirectory() as td:
  path=Path(a.workbook) if a.workbook else Path(td)/'normals.xlsx'
  if a.download:
   with urllib.request.urlopen(URL,timeout=20) as r:payload=r.read(3_000_001)
   if len(payload)>3_000_000:raise SystemExit('Workbook exceeds expected size.')
   path.write_bytes(payload)
  book=openpyxl.load_workbook(path,read_only=True,data_only=True);out=[]
  for sheet in book:
   if a.sheet and sheet.title!=a.sheet:continue
   rows=list(sheet.values)
   if a.columns:
    cols=[int(x)-1 for x in a.columns.split(',')];assert len(cols)==15 and len(set(cols))==15 and min(cols)>=0;start=a.header_row
   else:
    choices=[(i+1,detect(row)) for i,row in enumerate(rows[:40]) if detect(row)]
    if len(choices)!=1:continue
    start,cols=choices[0]
   candidate=rows_to_stations(rows[start:],cols)
   if len(candidate)>len(out):out=candidate
  if len(out)<400:raise SystemExit(f'Only {len(out)} valid rows. Import refused; inspect the workbook and specify --sheet, --header-row and --columns if necessary. Existing station data unchanged.')
  if min(x['lat'] for x in out)>56 or max(x['lat'] for x in out)<67:raise SystemExit('Insufficient geographical coverage; import refused.')
  fd,tmp=tempfile.mkstemp(prefix='.smhi-',dir=a.output.parent)
  try:
   with os.fdopen(fd,'w',encoding='utf-8') as f:json.dump(out,f,ensure_ascii=False,separators=(',',':'));f.write('\n')
   os.chmod(tmp,0o644);os.replace(tmp,a.output)
  finally:
   if os.path.exists(tmp):os.unlink(tmp)
  print(f'Imported {len(out)} complete SMHI stations, 1991–2020. Source: {URL} (CC BY 4.0).')
if __name__=='__main__':main()
