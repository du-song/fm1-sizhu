# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 Song Du
"""Offline, no MIDI backend. Compare decoded package to both link products."""
from pathlib import Path
from struct import unpack_from
import re
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tools'))
import fm1_install as install
import fm1pkg_make as pkg
from sizhu_identity import release_for_tag

root=Path('build')
app=(root/'felucca.bin').read_bytes()
version=re.search(rb'(?:FELUCCA v1\.8\.5-sz|SiZhu SZ)([0-9]+)\0',app)
assert version, 'Build a SiZhu release first'
release=release_for_tag('sz'+version[1].decode())
assert release.editor.encode()+b'\0' in app and release.display.encode()+b'\0' in app
product,image=install.load_package(root/release.directory/f'{release.stem}.fwsc',False)
assert product==release.product
assert product.encode()+b'\0' in app
header=bytearray(image[:64])
pkg.enc(header,0,64)
hcrc,lcrc,total,entries=unpack_from('<HHIH',header)
assert total==len(image) and entries==2 and pkg.crc16(header[2:])==hcrc
assert pkg.crc16(image[64:224])==lcrc
for i,name in enumerate([b'flash.bin',b'ota.bin']):
    e=bytearray(image[64+i*80:144+i*80])
    pkg.enc(e,0,80)
    crc,_,off,size=unpack_from('<HHII',e,4)
    part=image[off:off+size]
    assert e[64:].split(b'\0')[0]==name and len(part)==size and pkg.crc16(part)==crc
    if i:
        assert part==(root/'loader/ota.bin').read_bytes()
    else:
        data=bytearray(part[0x4000:])
        pkg.sfc(data,0,len(data),0,pkg.KEY)
        assert data[0x120:0x120+pkg.APP_SLOT]==app.ljust(pkg.APP_SLOT,b'\xff')
print(product,'header, directory, payload CRCs, decrypted app and loader verified')
