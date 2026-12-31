# SPDX-License-Identifier: AGPL-3.0-only
"""SMK-37 Elite engineering builds. Never run the FM-1 package or loader tools."""
import os
import re


def build_elite(build, app):
    if app not in ('SiZhu', 'LiuShang'):
        raise ValueError(app)
    build.OUT = build.SRC / 'build/smk37-elite'
    build.OUT.mkdir(parents=True, exist_ok=True)
    build.HAL_DIRS = (build.FW / 'hal/smk37', *build.HAL_DIRS)
    build.HAL_INC = [f"-I{d.relative_to(build.SRC)}" for d in build.HAL_DIRS]
    build.CPU2 = False
    for option in ('FLASH', 'OTA', 'CDC', 'UART', 'USB_HOST', 'USB_HOST_MSC', 'CPU2'):
        os.environ['FELUCCA_' + option] = '0'
    build.CFLAGS.extend(['-DBOARD_SMK37=1', '-DSIZHU_RELEASE',
                         f'-DFELUCCA_USB_PRODUCT="{app} SMK-37 Elite"'])
    build.PRODUCT = f'SMK-37 Elite {app} DEV'
    build.VERSION = app + ' Elite RAM'
    img, syms, dis, rt = build.build_app()
    errors, notes = build.check(img, syms, dis, rt)
    errors.extend(build.mmio_check())
    # fl_buf is the flanger's delay line in BSS. Check executable symbols only.
    if re.search(r'^[^\n]*\sF\s+[^\n]*\s(?:fl_\w+|ota_session|uart_midi_init|ls_erase_resume)$', syms, re.M):
        errors.append('Unexpected flash, updater or UART code in the Elite image')
    print('\n'.join(notes + errors))
    if errors:
        raise SystemExit(1)
    path = build.OUT / (app.lower() + '.bin')
    path.write_bytes(img)
    print(f'{path}  {len(img)} bytes. Lab image only, no loader or update package.')
