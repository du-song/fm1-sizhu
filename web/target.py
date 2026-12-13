"""SiZhu simulator, project codec and installer targets."""
from pathlib import Path
import sys

root = Path(__file__).resolve().parents[1]
source = root / 'src'
sys.path.insert(0, str(source / 'tools'))
from sizhu_identity import release_for_tag

target = 'sz45'
project_targets = {'sz44', target}
replace_targets = {target}
release_sha = {
    'sz45': 'e1cfaccea83de84fb78709e43529184e6134d923a86a8f4180f76546e20c5b6e',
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
