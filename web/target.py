"""SiZhu simulator, project codec and installer targets."""
from pathlib import Path
import sys

root = Path(__file__).resolve().parents[1]
source = root / 'src'
sys.path.insert(0, str(source / 'tools'))
from sizhu_identity import release_for_tag

target = 'sz46'
project_targets = {'sz44', 'sz45', target}
replace_targets = {'sz45', target}
release_sha = {
    'sz46': '7cf57e1293cc102023a144cff2332167c2527f276e57a6bebb1ef7526c4daf49',
}
builds = list(release_sha)
repository = 'du-song/fm1-sizhu'

def release_tag(tag):
    return release_for_tag(tag).github_tag

def image(tag):
    release = release_for_tag(tag)
    return source / 'build' / release.directory / f'{release.stem}.fwsc'

if __name__ == '__main__':
    release = release_for_tag(target)
    options = {'--sim': release.version, '--define': release.engine_define,
               '--build': release.github_tag.removeprefix('v')}
    print(options[sys.argv[1]] if sys.argv[1:] else target)
