# SPDX-License-Identifier: AGPL-3.0-only
"""Import one tested LiuShang checkout. Run after make test and make dist."""
from pathlib import Path
from base64 import b64encode
from zipfile import ZipFile
import hashlib, json, subprocess, sys
src=Path(sys.argv[1]).resolve()
web=Path(__file__).resolve().parents[1]
target=web/'liushang'
panel=(src/'.build/panel.wasm').read_bytes()
if b64encode(panel) not in (src/'dist/Liushang-FM1.html').read_bytes():
    raise ValueError('Rebuild the simulator first')
with ZipFile(src/'dist/Liushang-source.zip') as sources:
    for entry in sources.namelist():
        if sources.read(entry)!=(src/entry).read_bytes():raise ValueError('Source mismatch: '+entry)
package='liushang-ls09.fwsc'
installer=(src/'dist/Liushang-Install.html').read_bytes()
firmware=(src/'dist'/package).read_bytes()
digest=hashlib.sha256(firmware).hexdigest()
if digest not in (src/'dist/SHA256SUMS').read_text() or digest.encode() not in installer or b64encode(firmware) not in installer:
    raise ValueError('Package or installer out of sync')
pin=subprocess.check_output(['git','-C',src,'rev-parse','HEAD'],text=True).strip()
files={'Liushang-source.zip':(src/'dist/Liushang-source.zip').read_bytes(),'Liushang-Install.html':installer,
       package:firmware,'score.h':(src/'.build/score.h').read_bytes(),'panel.wasm':panel,
       'lame.min.js':(src/'web/lamejs/lame.min.js').read_bytes()}
pins={}
for name,data in files.items():
    (target/name).write_bytes(data)
    pins[name]=hashlib.sha256(data).hexdigest()
(target/'manifest.json').write_text(json.dumps(dict(commit=pin,files=pins),indent=2)+'\n')
print('LiuShang',pin,'verified')
