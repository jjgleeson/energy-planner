"""Transactional v9→v10 migration; explicit, stable appliance identities."""
import json, uuid, datetime
def encode(x):return json.dumps(x,ensure_ascii=False,separators=(',',':'))
def placeholder(a,rooms):
    room=a.get('roomId','')
    return dict(monitorId=a['id'],name=a['name'],roomId=room if room in rooms else '',status='inactive',method='resistance',thermalMode='manual',power='',duty=100,loss='',mass='',gain=0,scale=100,ambient=18,exposure=1,backgroundTemp=18,backgroundMode='outdoor',notes='Migrated phase-register appliance; inactive until configured. / Migrerad fasregisterapparat; inaktiv tills den konfigurerats.',schedule='',months=[True]*12,cop=[1]*7,scheduleBackground={'enabled':False,'temp':18},periodsEnabled=False,periods=[],boost='off',rated='',hours=0,days=7,begin=0,begin2=0,hours2=0,quality='Estimated',annual=0,monthly=[0]*12,target=18,t1=22,b1=5,h1=1,t2=19.5,b2=18,h2=3.5)
def migrate_devices(db):
    for pid,raw,rev in db.execute('SELECT property_id,items,revision FROM hw_register').fetchall():
        items=json.loads(raw);extras=[a for a in items if a['source']=='extra']
        if not extras:continue
        configs=db.execute('SELECT id,snapshot FROM configurations WHERE property_id=?',(pid,)).fetchall()
        # Existing IDs are never matched by name; preserve even ambiguous duplicates.
        used={a.get('monitorId') for _,r in configs for a in json.loads(r)['data']}
        for a in extras:
            if a['id'] in used:a['id']=uuid.uuid4().hex
            used.add(a['id'])
        if not configs:
            setting=db.execute('SELECT settings FROM property_energy WHERE property_id=?',(pid,)).fetchone()
            # A property without a previously saved model receives a blank, not a fictional, model.
            base={'format':'energy-consumption-planner','schemaVersion':1,'appVersion':46,'scheduleSchema':3,'rooms':[],'data':[], 'weather':{'temps':[0]*12,'diurnal':[0]*12,'daily':0},'tariff':{'year':datetime.date.today().year,'start':'06:00','end':'22:00','weekdays':[False,True,True,True,True,True,False],'months':[True]*12,'exclusions':''},'daily':{},'ui':{'dark':False,'viewDay':-1}}
            if setting:base.update(json.loads(setting[0]))
            for k,name,l,w,h,doors,air,windows,meta in db.execute('SELECT room_key,name,length,width,height,doors,air_changes,windows,thermal_meta FROM rooms WHERE property_id=? AND deleted=0',(pid,)):
                base['rooms'].append(dict(id=k,name=name,length=l,width=w,height=h,doors=doors,airChanges=air,windows=windows,**json.loads(meta)))
            cid=db.execute('INSERT INTO configurations(property_id,name,snapshot) VALUES(?,?,?)',(pid,'Fasregister / Phase register',encode(base))).lastrowid
            configs=[(cid,encode(base))]
        for cid,raw_config in configs:
            s=json.loads(raw_config);room_ids={r['id'] for r in s.get('rooms',[])}
            # Hydration restores property room assignments; include rooms present in the shared catalogue.
            room_ids.update(r[0] for r in db.execute('SELECT room_key FROM rooms WHERE property_id=? AND deleted=0',(pid,)))
            if len(s['data'])+len(extras)>200:raise RuntimeError('Appliance limit exceeded during migration; consolidate appliances first. No data changed.')
            s['data'].extend(placeholder(a,room_ids) for a in extras)
            value=encode(s)
            if len(value.encode())>2097152:raise RuntimeError('Migrated configuration exceeds 2 MB; no data changed.')
            db.execute('UPDATE configurations SET snapshot=?,revision=revision+1,modified_at=CURRENT_TIMESTAMP WHERE id=?',(value,cid))
        result=[{'id':a['id'],'source':'planner','phase':a['phase'],'category':a['category']} if a['source']=='extra' else a for a in items]
        db.execute('UPDATE hw_register SET items=?,revision=? WHERE property_id=?',(encode(result),rev+1,pid))
