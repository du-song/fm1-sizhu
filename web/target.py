"""Source engine and FM-1 project protocol capabilities."""
import json
import os
from pathlib import Path
import sys

root = Path(__file__).resolve().parents[1]
source = root / 'src'
sys.path.insert(0, str(source / 'tools'))
from sizhu_identity import RELEASE_TAG, release_for_tag

repository = 'du-song/fm1-sizhu'


def release_key(value):
    match = RELEASE_TAG.fullmatch(value)
    if not match:
        raise ValueError('Expected a GitHub tag in the format sizhu-NNNN or szNNNN')
    tag = f'sz{int(match[1])}'
    release_for_tag(tag)
    return tag


def source_target():
    # A new source build can set its identity before regenerating the library.
    override = os.environ.get('SIZHU_RELEASE')
    if override:
        return release_key(override)
    manifest = root / 'web/music/library/manifest.json'
    return json.loads(manifest.read_text())[0]['engine']


target = source_target()


def image(tag):
    release = release_for_tag(tag)
    return source / 'build' / release.directory / f'{release.stem}.fwsc'


if __name__ == '__main__':
    release = release_for_tag(target)
    options = {'--sim': release.version, '--define': release.engine_define,
               '--build': release.github_tag.removeprefix('v')}
    print(options[sys.argv[1]] if sys.argv[1:] else target)
