"""Discover published SiZhu firmware for the static installer."""
import json
import os
import re
from urllib.request import Request, urlopen

from target import release_for_tag, release_key, repository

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
    hashes = {}
    for release in github_releases():
        if release['draft'] or release['prerelease']:
            continue
        try:
            tag = release_key(release['tag_name'])
        except ValueError:
            continue
        if not supports_installer(tag):
            continue
        filename = release_for_tag(tag).stem + '.fwsc'
        for asset in release['assets']:
            if asset['name'] != filename or asset['state'] != 'uploaded':
                continue
            digest = re.fullmatch(r'sha256:([0-9a-f]{64})', asset.get('digest') or '')
            if not digest or asset['size'] != PACKAGE_SIZE:
                raise ValueError(f'Invalid GitHub release size or SHA-256 for {filename}')
            hashes[tag] = digest[1]
    if not hashes:
        raise ValueError('No stable SiZhu firmware packages found on GitHub')
    return dict(sorted(hashes.items(), key=lambda item: int(item[0][2:]), reverse=True))
