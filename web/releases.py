"""Discover and verify SiZhu firmware for the static installer."""
import hashlib
import json
import os
import re
from urllib.request import Request, urlopen

from target import image, release_for_tag, release_key, repository, target
from fm1_install import product_of

PACKAGE_SIZE = 612216
# First firmware implementing BACKUP_PUT 4 (CRC-checked protected slot replacement).
FIRST_PROTECTED_REPLACE = 45


def supports_installer(tag):
    return int(tag[2:]) >= FIRST_PROTECTED_REPLACE


def github_releases():
    page = 1
    while True:
        url = f'https://api.github.com/repos/{repository}/releases?per_page=100&page={page}'
        request = Request(url)
        # Use the workflow's read-only quota for this API request only.
        if token := os.environ.get('SIZHU_RELEASES_TOKEN'):
            request.add_unredirected_header('Authorization', f'Bearer {token}')
        with urlopen(request, timeout=30) as response:
            releases = json.load(response)
        yield from releases
        if len(releases) < 100:
            return
        page += 1


def published_firmware():
    packages = {}
    for release in github_releases():
        if release['draft'] or release['prerelease']:
            continue
        try:
            tag = release_key(release['tag_name'])
        except ValueError:
            continue
        if not supports_installer(tag):
            continue
        identity = release_for_tag(tag)
        filename = identity.stem + '.fwsc'
        for asset in release['assets']:
            if asset['name'] != filename or asset['state'] != 'uploaded':
                continue
            digest = re.fullmatch(r'sha256:([0-9a-f]{64})', asset.get('digest') or '')
            if not digest or asset['size'] != PACKAGE_SIZE:
                raise ValueError(f'Invalid GitHub release size or SHA-256 for {filename}')
            # Keep the actual download tag even when only the old release exists.
            # During the SZ52 transition, prefer the canonical tag regardless of API order.
            if tag in packages and packages[tag][1] != digest[1]:
                raise ValueError(f'Conflicting GitHub releases for {filename}')
            if tag not in packages or release['tag_name'] == identity.github_tag:
                packages[tag] = (release['tag_name'], digest[1])
    if not packages:
        raise ValueError('No stable SiZhu firmware packages found on GitHub')
    return dict(sorted(packages.items(), key=lambda item: int(item[0][2:]), reverse=True))


def firmware_package(tag, expected=None, *, github_tag=None, commit=None):
    """Read a published package by digest or verify a local build against SHA256SUMS."""
    if not supports_installer(tag):
        raise ValueError(f'{tag} does not support protected project replacement')
    release = release_for_tag(tag)
    path = image(tag)
    url = f'https://github.com/{repository}/releases/download/{github_tag or release.github_tag}/{path.name}'
    if expected is None:
        raw = path.read_bytes()
    else:
        with urlopen(url, timeout=30) as response:
            raw = response.read(PACKAGE_SIZE + 1)
    sha = hashlib.sha256(raw).hexdigest()
    if expected is None:
        sums = (path.parent / 'SHA256SUMS').read_text().replace('  ./', '  ').splitlines()
        if f'{sha}  {path.name}' not in sums:
            raise ValueError('Local checksum mismatch for ' + path.name)
    elif sha != expected:
        raise ValueError('GitHub release checksum mismatch for ' + path.name)
    if len(raw) != PACKAGE_SIZE or product_of(raw) != release.product:
        raise ValueError(f'Expected a {PACKAGE_SIZE}-byte {release.product} package for {tag}')
    info = dict(tag=tag, product=release.product, editor=release.editor, url=url,
                sha=sha, filename=path.name, size=len(raw))
    if commit:
        # The source engine often has the same device identity as a published release.
        info.update(tag='main', commit=commit, filename=f'sizhu-main-{commit[:8]}.fwsc',
                    url=f'https://github.com/{repository}/tree/{commit}')
    return info, raw


def firmware_packages(local_tag=None, main_commit=None):
    if main_commit is not None and not re.fullmatch('[0-9a-f]{40}(?:[0-9a-f]{24})?', main_commit):
        raise ValueError('Expected the full main commit SHA')
    builds = {local_tag: (None, None)} if local_tag else published_firmware()
    for index, (tag, (github_tag, expected)) in enumerate(builds.items()):
        yield firmware_package(tag, expected, github_tag=github_tag)
        # Keep the newest stable release first and the development option next to it.
        if index == 0 and main_commit:
            yield firmware_package(target, commit=main_commit)
