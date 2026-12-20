# SPDX-License-Identifier: AGPL-3.0-only
"""Build the standalone catalog and sound guide with the site's navigation and credits."""
from pathlib import Path
import re

import hant
import pages
from catalog.render import render_catalog

src = Path(__file__).resolve().parent
sound = src / 'sound'
sound_meta = {
    'en': ('How a note becomes sound', 'Play a note, shape its harmonics and follow it through the SiZhu sound engine to a moving speaker.'),
    'zh-Hans': ('从琴键到声音', '弹一个音，调整谐波，跟着信号走过丝竹的合成引擎，观察扬声器如何推动空气。'),
    'zh-Hant': ('從琴鍵到聲音', '彈一個音，調整諧波，跟著訊號走過絲竹的合成引擎，觀察揚聲器如何推動空氣。'),
}
paths = ['/catalog/', '/sound/', '/zh-hans/sound/', '/zh-hant/sound/']


def files(template, shared, table, target, head, asset, urls):
    # Use the same header, footer and modal as the main app without loading the editor.
    header = re.search(r'<header>.*?</header>', template, re.S)[0]
    footer = re.search(r'<footer>.*?</footer>', template, re.S)[0]
    dialog = re.search(r'<dialog id="dialog".*?</dialog>', template, re.S)[0]
    asset('frame', (src / 'frame.css').read_bytes(), 'css')
    asset('frameJS', b'\n'.join((src / name).read_bytes() for name in
                               ['browser-language.js', 'credits.js', 'standalone.js']), 'js')
    script = dialog + f'\n<script src="{urls["frameJS"]}"></script>'
    catalog = render_catalog(table)
    for key, value in {'head': head, 'target': target, 'frame': urls['frame'], 'header': header,
                       'footer': footer, 'frame-script': script}.items():
        catalog = catalog.replace('@@' + key + '@@', value)
    assert '@@' not in catalog
    site = {'catalog/index.html': catalog.encode()}

    asset('soundCSS', (sound / 'guide.css').read_bytes(), 'css')
    asset('soundEngine', (src / 'build/sound/lesson.wasm').read_bytes(), 'wasm')
    js = (sound / 'guide.js').read_text()
    asset('sound', js.encode(), 'js')
    # Keep this vocabulary out of the main site's data bundle.
    traditional = hant.load(sound / 'traditional.tsv')

    def convert(text):
        return hant.HAN.sub(lambda m: traditional.get(m[0], m[0]), text)

    asset('soundTC', convert(js).encode(), 'js')
    art = (sound / 'instruments.svg').read_text()
    traces = (sound / 'traces.json').read_text()
    assert '<' not in traces
    alternates = {lang: prefix + '/sound/' for lang, prefix in shared['languages'].items()}
    assert paths == ['/catalog/', *alternates.values()]
    for lang, path in alternates.items():
        page = dict(lang=lang, path=path, view='sound', alternates=alternates, hidden={}, inner={})
        title, description = sound_meta[lang]
        # Render navigation and metadata exactly as in pages.files, including language links.
        top = template.split('</head>')[0].replace(urls['site'], urls['frame'])
        for key, value in dict(title=title + ' · SiZhu', description=description, url=shared['origin'] + path,
                               locale=pages.LOCALES[lang], links=pages.head_links(page, shared),
                               structured='').items():
            top = top.replace('@@' + key + '@@', value)
        parser = pages.Page(page, shared, table)
        parser.feed(top + f'<link rel="stylesheet" href="{urls["soundCSS"]}"></head>\n<body>\n' +
                    header + '\n<div id="journey">@@article@@</div>\n<div class="wrap">' + footer + '</div>')
        parser.feed(script + '\n</body></html>')
        parser.close()
        assert not parser.open and not parser.skip
        article = (sound / ('en.html.in' if lang == 'en' else 'zh-Hans.html.in')).read_text()
        if lang == 'zh-Hant':
            article = convert(article)
        article = article.replace('@@art@@', art)
        script_url = urls['soundTC' if lang == 'zh-Hant' else 'sound']
        article += f'<script id="sounds" type="application/json">{traces}</script>\n'
        article += f'<script defer data-engine="{urls["soundEngine"]}" src="{script_url}"></script>'
        text = ''.join(parser.out).replace('@@article@@', article)
        assert '@@' not in text
        site[path[1:] + 'index.html'] = text.encode()
    return site
