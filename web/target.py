"""Installer targets, newest first. Both variants share the same SZP1 codec."""
from pathlib import Path
import sys

root = Path(__file__).resolve().parents[1]
source = root / 'src'
sys.path.insert(0, str(source / 'tools'))
from sizhu_identity import release_for_tag

release_sha = {
    'sz41': '76ac83bdc643ec277ac7aaa967167ead3bed160c057b8ac19e4d9b70a38862aa',
    'sz40': '585b3bd67dde8538a1e84eed3d5023a5c77f78752618327576281ec68476cc16',
}
builds = list(release_sha)
target = builds[0]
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
