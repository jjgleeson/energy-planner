"""Move property-level category assignments out of the phase register. No name matching."""
import json
DEFAULTS=[
 ('heating','Värme','Heating'),('climate','Ventilation & klimat','Ventilation & climate'),
 ('hot_water','Varmvatten','Hot water'),('kitchen','Kök','Kitchen'),
 ('laundry','Tvätt & städ','Laundry & cleaning'),('lighting','Belysning','Lighting'),
 ('electronics','Elektronik & IT','Electronics & IT'),('other','Övrigt','Other')]
LEGACY={'':'','Heating':'heating','Climate':'climate','Kitchen':'kitchen','Tvätt & Städ':'laundry','Övrigt':'other'}
def encode(v):return json.dumps(v,ensure_ascii=False,separators=(',',':'))
def migrate_categories(db):
    cats=[{'id':k,'sv':sv,'en':en} for k,sv,en in DEFAULTS]
    for pid,revision,raw in db.execute('SELECT property_id,revision,items FROM hw_register').fetchall():
        items=json.loads(raw);assign={}
        for item in items:
            if item.get('source')!='planner':raise RuntimeError('Unexpected independent phase-register entry; migration refused.')
            value=item.pop('category','')
            if value not in LEGACY:raise RuntimeError('Unexpected legacy category; migration refused rather than reclassifying.')
            if LEGACY[value]:assign[item['id']]=LEGACY[value]
        if assign:db.execute('INSERT INTO appliance_category_state(property_id,revision,categories,assignments) VALUES(?,1,?,?)',(pid,encode(cats),encode(assign)))
        db.execute('UPDATE hw_register SET items=?,revision=? WHERE property_id=?',(encode(items),revision+1,pid))
