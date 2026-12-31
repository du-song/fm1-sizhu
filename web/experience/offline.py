# SPDX-License-Identifier: AGPL-3.0-only
"""Make the downloadable LiuShang player from a tested Pages build."""
import base64, mimetypes, re, sys
from pathlib import Path

pages = Path(__file__).resolve().parents[1] / 'build/pages'


def player(entry):
    html = (pages / entry).read_text()
    css, script = [re.search(r'/assets/' + prefix + r'-[0-9a-f]+\.\w+', html)[0]
                   for prefix in ('concert', 'experience')]
    styles = (pages / css[1:]).read_text()
    source = (pages / script[1:]).read_text()
    assert '</script' not in source.lower()
    html = html.replace(f'<link rel="stylesheet" href="{css}">', '<style>' + styles + '</style>')
    html = html.replace(f'<script src="{script}"></script>', '<script>' + source + '</script>')
    def image(match):
        name = match[0][1:]
        data = base64.b64encode((pages / name).read_bytes()).decode()
        mime = mimetypes.guess_type(name)[0] or 'image/webp'
        return f'data:{mime};base64,{data}'
    html = re.sub(r'(?<!sizhu\.org)/media/(?:scrolls/)?[\w.\-]+\.(?:png|jpg|svg|webp)', image, html)
    html = html.replace('href="/llms.txt"', 'href="https://sizhu.org/llms.txt"')
    html = html.replace('href="/zh-hans/firmware/"', 'href="https://sizhu.org/zh-hans/firmware/"')
    html = html.replace('()=>languagePaths[siteLocale]', "()=>'https://sizhu.org'+languagePaths[siteLocale]")
    html = html.replace('"/assets/fw-', '"https://sizhu.org/assets/fw-')
    html = html.replace('"/fm1-liushang/', '"./')
    html = html.replace('"./Liushang-Install.bin"', '"./Liushang-Install.html"')
    # This snapshot is part of the LiuShang commit, which cannot name itself.
    html = re.sub(r'github.com/du-song/liushang-fm1/tree/[0-9a-f]{40,64}', 'github.com/du-song/liushang-fm1/tree/main', html)
    return html.encode()


if __name__ == '__main__':
    dist = Path(sys.argv[1]).resolve() / 'dist'
    assert (dist / 'Liushang-Install.html').is_file()
    content = player('l.html')
    for filename in ('Liushang.html', 'l.html'):
        (dist / filename).write_bytes(content)
    print('LiuShang offline player', len(content), 'bytes')
