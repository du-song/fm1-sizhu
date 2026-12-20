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
    'en': ('How a note becomes sound', 'Learn how a synthesizer works in this interactive SiZhu tutorial. Compare instruments, mix harmonics and shape a note from key to speaker.'),
    'zh-Hans': ('从琴键到声音', '丝竹合成器原理说明。对比古筝和二胡的音色，调节谐波、包络和滤波器，跟着一个音符从琴键走到扬声器。'),
    'zh-Hant': ('從琴鍵到聲音', '絲竹合成器原理說明。比較古箏和二胡的音色，調整諧波、包絡和濾波器，跟著一個音符從琴鍵走到揚聲器。'),
}
sound_alt = {
    'en': 'SiZhu · How a note becomes sound. A golden waveform flows from a guzheng across a moonlit lake.',
    'zh-Hans': '丝竹《从琴键到声音》。金色的波形从古筝的琴弦延伸到月光下的湖面。',
    'zh-Hant': '絲竹《從琴鍵到聲音》。金色的波形從古箏的琴弦延伸到月光下的湖面。',
}
paths = ['/catalog/', '/sound/', '/zh-hans/sound/', '/zh-hant/sound/']


def files(template, shared, table, target, asset, urls):
    # Use the same header, footer and modal as the main app without loading the editor.
    header = re.search(r'<header>.*?</header>', template, re.S)[0]
    footer = re.search(r'<footer>.*?</footer>', template, re.S)[0]
    dialog = re.search(r'<dialog id="dialog".*?</dialog>', template, re.S)[0]
    asset('frame', (src / 'frame.css').read_bytes(), 'css')
    asset('frameJS', b'\n'.join((src / name).read_bytes() for name in
                               ['browser-language.js', 'credits.js', 'standalone.js']), 'js')
    script = dialog + f'\n<script src="{urls["frameJS"]}"></script>'
    catalog = render_catalog(table)
    for key, value in {'head': pages.shared_head(), 'target': target, 'frame': urls['frame'], 'header': header,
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
        for key, value in dict(head=pages.shared_head('sound-social.jpg', sound_alt[lang]),
                               title=title + ' · SiZhu', description=description, url=shared['origin'] + path,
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
