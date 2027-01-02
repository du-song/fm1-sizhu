# SPDX-License-Identifier: AGPL-3.0-only
"""SMK-37 Elite and Pro update packages. The FM-1 target uses its original map and loader."""
import hashlib
import json
import os
import shutil
from struct import unpack_from

import fm1_install

# A 20-marker package leaves seven decimal digits after the Elite model.
CODES = {'SiZhu': '8964053', 'LiuShang': '6489010'}


def verify_package(pack, raw, product, app, ota, loader, loader_image):
    """Read the final transport bytes back before publishing any manifest."""
    def require(ok, what):
        if not ok:
            raise SystemExit('Invalid SMK-37 package: ' + what)
    require(fm1_install.product_of(raw) == product and product.encode()+b'\0' in app, 'application ID')
    require(loader.encode()+b'\0' in loader_image, 'loader ID')
    image = fm1_install.logical_image(raw)
    header = bytearray(image[:64])
    pack.enc(header, 0, 64)
    hcrc, lcrc, total, count = unpack_from('<HHIH', header)
    require(total == len(image) and count == 2 and hcrc == pack.crc16(header[2:]), 'header')
    require(lcrc == pack.crc16(image[64:224]), 'directory')
    for i, name in enumerate((b'flash.bin', b'ota.bin')):
        entry = bytearray(image[64+i*80:144+i*80])
        pack.enc(entry, 0, 80)
        crc, _, off, size = unpack_from('<HHII', entry, 4)
        part = image[off:off+size]
        require(entry[64:].split(b'\0')[0] == name and len(part) == size and pack.crc16(part) == crc, 'payload')
        if i:
            require(part == ota, 'loader')
        else:
            require(size == 0x9D000, 'application boundary')
            data = bytearray(part[0x4000:])
            pack.sfc(data, 0, len(data), 0, pack.KEY)
            require(data[0x120:0x120+pack.APP_SLOT] == app.ljust(pack.APP_SLOT, b'\xff'), 'application')
            for j, region in enumerate(pack.REGIONS['smk37']):
                offset, length = unpack_from('<II', data, 0x64+j*32)
                require((offset, length) == (region[0], region[1] or size), 'partition map')


def build_elite(build, app, variant='Elite'):
    model = 'SMK-37 ' + variant
    suffix = 'smk37-' + variant.lower()
    code = CODES[app]
    loader = f'ota-{model}_{code[:3]}'
    build.OUT = build.SRC / 'build' / suffix
    build.OUT.mkdir(parents=True, exist_ok=True)
    build.LDR = build.OUT / 'loader'
    build.HAL_DIRS = (build.FW / 'hal/smk37', *build.HAL_DIRS)
    build.HAL_INC = [f"-I{d.relative_to(build.SRC)}" for d in build.HAL_DIRS]
    build.CPU2 = False
    for option in ('FLASH', 'CDC', 'UART', 'USB_HOST', 'USB_HOST_MSC', 'CPU2', 'OTA_DRYRUN', 'OTA_RAMONLY'):
        os.environ['FELUCCA_' + option] = '0'
    os.environ['FELUCCA_OTA'] = '1'
    if app == 'SiZhu':
        os.environ['FELUCCA_FLASH'] = '1'
    build.CFLAGS.extend([f'-DSMK_MODEL="{model}"', '-DBOARD_SMK37=1', '-DSIZHU_RELEASE', f'-DSMK_LOADER_ID="{loader}"',
                         f'-DFELUCCA_USB_PRODUCT="{app} {model}"'])
    build.PRODUCT = f'{model}_{code}'
    build.VERSION = f'{app} {variant} {code[-3:]}'
    pack = build.fm1pkg_make
    pack.set_board('smk37')
    for rel, expected in build.SDK_SHA256.items():
        if hashlib.sha256(pack.sdk_file(rel)).hexdigest() != expected:
            raise SystemExit(f'SMK-37 build requires the pinned SDK file {rel}')
    img, syms, dis, rt = build.build_app()
    errors, notes = build.check(img, syms, dis, rt)
    errors.extend(build.mmio_check())
    print('\n'.join(notes + errors))
    if errors:
        raise SystemExit(1)
    ota = build.build_loader()
    if len(ota) > 0x5000 - 0x200:
        raise SystemExit('SMK-37 loader exceeds the staging area')
    raw = pack.ufw(pack.flash_image(img, pack.KEY), ota, build.PRODUCT)
    verify_package(pack, raw, build.PRODUCT, img, ota, loader, (build.LDR/'loader.bin').read_bytes())
    path = build.OUT / (app.lower() + '-' + suffix + '.fwsc')
    release = dict(product=build.PRODUCT, loader=loader, blocks=20, size=len(raw),
                   sha256=hashlib.sha256(raw).hexdigest(), filename=path.name)
    (build.OUT / (app.lower() + '.bin')).write_bytes(img)
    path.write_bytes(raw)
    path.with_suffix('.json').write_text(json.dumps(release, sort_keys=True) + '\n')
    (build.OUT / 'SHA256SUMS').write_text(f'{release["sha256"]}  {path.name}\n')
    shutil.copyfile(build.SRC / 'LICENSES/Apache-2.0.txt', build.OUT / 'Apache-2.0.txt')
    print(f'{path}  {len(raw)} bytes. {build.PRODUCT} / {loader}')
