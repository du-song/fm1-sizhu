"""Installer targets, newest first. Both variants share the same SZP1 codec."""
from pathlib import Path

root = Path(__file__).resolve().parents[1]
source = root / 'src'
release_sha = {
    'sz41': '76ac83bdc643ec277ac7aaa967167ead3bed160c057b8ac19e4d9b70a38862aa',
    'sz40': '585b3bd67dde8538a1e84eed3d5023a5c77f78752618327576281ec68476cc16',
}
builds = list(release_sha)
target = builds[0]
repository = 'du-song/fm1-sizhu'

def release_tag(tag):
    return f'v1.8.5-{tag}'

def image(tag):
    version = release_tag(tag)[1:]
    return source / 'build' / f'release-{version}' / f'felucca-{version}.fwsc'

if __name__ == '__main__':
    print(target)
