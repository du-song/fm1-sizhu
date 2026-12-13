"""SiZhu simulator, project codec and installer targets."""
from pathlib import Path
import sys

root = Path(__file__).resolve().parents[1]
source = root / 'src'
sys.path.insert(0, str(source / 'tools'))
from sizhu_identity import release_for_tag

target = 'sz44'
project_targets = {target}
release_sha = {
    'sz44': 'b2e110c57f13233cec0efb783da1a341969bcf6b0c45f318f9f5f5756c80101a',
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
