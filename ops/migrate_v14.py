"""Merge property category definitions into account-owned definitions without losing assignments."""
import hashlib,json
from migrate_v11 import DEFAULTS,encode
BUILTIN=dict(zip((v[0] for v in DEFAULTS),['🔥','🌬️','🚿','🍳','🧺','💡','💻','📦']))
PALETTE=set('🔥 🌬️ 🚿 🍳 🧺 💡 💻 📦 🏷️ 🔌 🌡️ ❄️ ☀️ 💧 🌀 🛁 🧹 🧽 🧊 🥘 ☕ 📺 🔊 🖨️ 📱 🔋 ⚡ ⚙️ 🏠 🚗 🌱 🛠️'.split())
def defaults():
    return [{'id':k,'sv':sv,'en':en,'emoji':BUILTIN[k]} for k,sv,en in DEFAULTS]
def normalize(c):
    return {**c,'emoji':c.get('emoji') if c.get('emoji') in PALETTE else BUILTIN.get(c['id'],'🏷️')}
def migrate_account_categories(db):
    for (uid,) in db.execute('SELECT id FROM users ORDER BY id').fetchall():
        props=db.execute('SELECT p.id,s.revision,s.categories,s.assignments FROM properties p LEFT JOIN appliance_category_state s ON s.property_id=p.id WHERE p.user_id=? ORDER BY p.id',(uid,)).fetchall()
        if not props:continue
        merged=[];by_definition={};used=set();revision=0
        for pid,rev,raw,assignraw in props:
            revision=max(revision,rev or 0)
            definitions=[normalize(c) for c in json.loads(raw)] if raw is not None else defaults()
            assignments=json.loads(assignraw) if assignraw is not None else {}
            if assignments==[]:assignments={}
            if not isinstance(assignments,dict):raise RuntimeError('Invalid category assignment data; migration refused.')
            mapping={}
            for c in definitions:
                old=c['id'];signature=(c['sv'],c['en'],c['emoji'])
                if old in mapping:raise RuntimeError('Duplicate category ID in a property; migration refused.')
                new=by_definition.get(signature)
                if new is None:
                    new=old
                    i=0
                    while new in used:
                        new=hashlib.sha256(f'{uid}:{pid}:{old}:{i}'.encode()).hexdigest()[:32];i+=1
                    merged.append({**c,'id':new});used.add(new);by_definition[signature]=new
                mapping[old]=new
            if any(k not in mapping for k in assignments.values()):
                raise RuntimeError(f'Property {pid} has an assignment referencing a missing definition; migration refused.')
            remapped={a:mapping[k] for a,k in assignments.items()}
            if remapped!=assignments:db.execute('UPDATE appliance_category_state SET assignments=? WHERE property_id=?',(encode(remapped),pid))
        db.execute('INSERT INTO account_category_state(user_id,revision,categories) VALUES(?,?,?)',(uid,revision+1,encode(merged)))
