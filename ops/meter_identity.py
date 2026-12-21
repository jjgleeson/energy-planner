"""Non-secret identity of the locally provisioned meter; tokens never leave logger config."""
import hashlib,json
from pathlib import Path
CONFIG=Path('/etc/homewizard-logger/config.json')
IDENTITY=CONFIG.parent/'energy-planner-id.json'
def fingerprint(config):
    return hashlib.sha256(json.dumps({k:config.get(k) for k in ('host','port','version','certificate_sha256')},sort_keys=True).encode()).hexdigest()
def identity():
    try:
        c=json.loads(CONFIG.read_text()); i=json.loads(IDENTITY.read_text())
        if i.get('fingerprint')!=fingerprint(c):return None
        return i['id']
    except (OSError,ValueError,KeyError):return None
