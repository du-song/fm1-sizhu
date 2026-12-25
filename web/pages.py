#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
"""Write one HTML file for each address of the site, and check the files.

The site is one application. Each address has its own file, so that the address shows
its text, title and language before the script runs. pages.cjs gives the text of each
page from the same scripts as the browser. This module puts it into the page template.
"""
import html
import json
import re
import subprocess
from html.parser import HTMLParser
from pathlib import Path

src = Path(__file__).resolve().parent
VOID = {'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'}
# The parts that a page can hide as a whole. The workspace holds the Studio and firmware sections and the device panel.
SECTIONS = ('home', 'instruments', 'projects', 'guide', 'firmware', 'workspace')
LOCALES = {'en': 'en_US', 'zh-Hans': 'zh_CN', 'zh-Hant': 'zh_TW'}
HAN = re.compile('[㐀-鿿]+')
# The instructions for AI assistants. llm.py makes the file.
ASSISTANTS = '/llms.txt'


def shared_head(image='sizhu-social.jpg?v=2',
                alt='丝竹 SiZhu · Chinese instruments for FM-1. A golden pipa beside a moonlit lake and bamboo.'):
    """Use one 1280 × 640 JPEG and description for both social card formats."""
    template = (src / 'shared-head.html').read_text().strip()
    return template.replace('@@social-image@@', html.escape(image)).replace('@@social-alt@@', html.escape(alt))


def start_tag(tag, attrs):
    return '<' + tag + ''.join(' ' + k if v is None else f' {k}="{html.escape(v, quote=True)}"' for k, v in attrs.items()) + '>'


class Page(HTMLParser):
    """Copy the template and change the parts that depend on the page."""

    def __init__(self, page, shared, hant):
        super().__init__(convert_charrefs=False)
        self.page, self.icons, self.hant = page, shared['icons'], hant
        self.prefix = shared['languages'][page['lang']]
        self.english = {p['path'] for p in shared['pages'] if p['lang'] == 'en'}
        self.out = []     # The pieces of the result.
        self.open = []    # One entry for each open element: its tag, and text to put after its end tag.
        self.skip = None  # While new content replaces the content of an element: open tags, source text, the last step.

    def translated(self, attrs):
        """The Chinese content of an element, as language.js gives it."""
        if self.page['lang'] == 'zh-Hant':
            return attrs.get('data-zh-hant') or HAN.sub(lambda run: self.hant.get(run[0], run[0]), attrs['data-zh'])
        return attrs['data-zh']

    def handle_starttag(self, tag, attrs):
        raw = self.get_starttag_text()
        if self.skip:
            self.skip[1].append(raw)
            if tag not in VOID:
                self.skip[0].append(tag)
            return
        page, before, d = self.page, dict(attrs), dict(attrs)
        ident, wrap = d.get('id'), ''
        if tag == 'html':
            d['lang'] = page['lang']
        if ident in page['hidden']:
            d.pop('hidden', None)
            if page['hidden'][ident]:
                d['hidden'] = None
        if ident == 'banner':
            d['class'] = ' '.join([c for c in d['class'].split() if c != 'front'] + ['front'] * page['front'])
        if tag == 'a' and 'data-sound' in d:
            d['href'] = self.prefix + '/sound/'
        if tag == 'a' and 'data-lang' in d:
            d['href'] = page['alternates'][d['data-lang']]
            if d['data-lang'] == page['lang']:
                d['aria-current'] = 'true'
        elif tag == 'a' and d.get('target') != '_blank' and (d.get('href') or '').split('#')[0] in self.english:
            d['href'] = self.prefix + d['href']
        if tag == 'a' and d.get('data-view') == page['view']:
            d['aria-current'] = 'page'
        # A section that this page does not show waits in a <template>: its text is not part of this page.
        # language.js puts each one in place. It does not look for a template in a template.
        if ident in SECTIONS and page['hidden'][ident] and not any(after for _, after in self.open):
            self.out.append(f'<template data-view="{ident}">')
            wrap = '</template>'
        inner = None
        if ident in page['inner']:
            inner = page['inner'][ident]
        elif ident in ('kicker', 'heading', 'subtitle'):
            inner = html.escape(page[ident], quote=False)
        elif 'data-icon' in d:
            inner = self.icons[d['data-icon']]
        translate = page['lang'] != 'en' and 'data-zh' in d
        if translate:
            inner = self.translated(d)
        if tag in VOID:
            assert inner is None, tag
            self.out.append(raw if d == before else start_tag(tag, d))
            return
        self.open.append((tag, wrap))
        if inner is None:
            self.out.append(raw if d == before else start_tag(tag, d))
            return
        at = len(self.out)
        self.out.append('')

        def finish(english):
            # language.js reads the English text from data-en when the file holds the Chinese text.
            if translate:
                d['data-en'] = english
            self.out[at] = start_tag(tag, d)
            self.out.append(inner)
        self.skip = [[tag], [], finish]

    def handle_startendtag(self, tag, attrs):
        (self.skip[1] if self.skip else self.out).append(self.get_starttag_text())

    def handle_endtag(self, tag):
        if self.skip:
            assert self.skip[0].pop() == tag, f'{tag} closes a different element'
            if self.skip[0]:
                self.skip[1].append(f'</{tag}>')
                return
            source, finish = ''.join(self.skip[1]), self.skip[2]
            self.skip = None
            finish(source)
        name, after = self.open.pop()
        assert name == tag, f'</{tag}> closes <{name}>: write each end tag in the template'
        self.out.append(f'</{tag}>' + after)

    def text(self, value):
        (self.skip[1] if self.skip else self.out).append(value)

    def handle_data(self, data):
        self.text(data)

    def handle_entityref(self, name):
        self.text(f'&{name};')

    def handle_charref(self, name):
        self.text(f'&#{name};')

    def handle_comment(self, data):
        self.text(f'<!--{data}-->')

    def handle_decl(self, decl):
        self.text(f'<!{decl}>')


def jsonld(data):
    text = json.dumps(data, ensure_ascii=False, separators=(',', ':')).replace('<', r'\u003c')
    return f'<script type="application/ld+json">{text}</script>'


def structured(page, shared, version):
    """schema.org data: the site and the software on the first page, the place in the site on the others."""
    origin = shared['origin']
    find = lambda view, slug='': next(p for p in shared['pages'] if (p['lang'], p['view'], p['slug']) == (page['lang'], view, slug))
    if page['view'] == 'home':
        return jsonld({'@context': 'https://schema.org', '@graph': [
            {'@type': 'WebSite', '@id': origin + '/#website', 'url': origin + '/', 'name': 'SiZhu', 'alternateName': ['丝竹', '絲竹'],
             'inLanguage': list(shared['languages'])},
            {'@type': 'SoftwareApplication', 'name': 'SiZhu', 'alternateName': '丝竹', 'url': origin + page['path'],
             'description': page['description'], 'inLanguage': page['lang'], 'applicationCategory': 'MultimediaApplication',
             'operatingSystem': 'M-VAVE FM-1', 'softwareVersion': version, 'isAccessibleForFree': True,
             'offers': {'@type': 'Offer', 'price': '0', 'priceCurrency': 'USD'},
             'license': origin + '/licensing.txt', 'sameAs': 'https://github.com/du-song/fm1-sizhu'}]})
    trail = [find('home'), find(page['view'])] + ([page] if page['slug'] else [])
    return jsonld({'@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [
        {'@type': 'ListItem', 'position': i + 1, 'name': p['heading'], 'item': origin + p['path']} for i, p in enumerate(trail)]})


def head_links(page, shared):
    origin = shared['origin']
    links = [f'<link rel="canonical" href="{origin}{page["path"]}">']
    links += [f'<link rel="alternate" hreflang="{lang}" href="{origin}{path}">' for lang, path in page['alternates'].items()]
    links += [f'<link rel="alternate" hreflang="x-default" href="{origin}{page["alternates"]["en"]}">']
    links += [f'<meta property="og:locale:alternate" content="{LOCALES[lang]}">' for lang in page['alternates'] if lang != page['lang']]
    return '\n'.join(links)


def prerender(data):
    """The text of each page, from the scripts that the browser runs."""
    out = subprocess.run(['node', src / 'pages.cjs'], input=json.dumps(data, ensure_ascii=False).encode(), stdout=subprocess.PIPE, check=True)
    return json.loads(out.stdout)


def files(template, data, hant, version, extra=()):
    """The page files, sitemap.xml, robots.txt and 404.html. extra: other addresses for the sitemap."""
    template = template.replace('@@head@@', shared_head())
    shared = prerender(data)
    origin, site = shared['origin'], {}
    for page in shared['pages']:
        text = template
        for name, value in dict(title=html.escape(page['title'], quote=True), description=html.escape(page['description'], quote=True),
                                url=origin + page['path'], locale=LOCALES[page['lang']], links=head_links(page, shared),
                                structured=structured(page, shared, version)).items():
            text = text.replace('@@' + name + '@@', value)
        assert '@@' not in text
        parser = Page(page, shared, hant)
        parser.feed(text)
        parser.close()
        assert not parser.open and not parser.skip, page['path']
        site[page['path'][1:] + 'index.html'] = ''.join(parser.out).encode()
    urls = []
    for page in shared['pages']:
        alternates = ''.join(f'<xhtml:link rel="alternate" hreflang="{lang}" href="{origin}{path}"/>' for lang, path in
                             list(page['alternates'].items()) + [('x-default', page['alternates']['en'])])
        urls.append(f'<url><loc>{origin}{page["path"]}</loc>{alternates}</url>')
    urls += [f'<url><loc>{origin}{path}</loc></url>' for path in extra]
    site['sitemap.xml'] = ('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" '
                           'xmlns:xhtml="http://www.w3.org/1999/xhtml">\n' + '\n'.join(urls) + '\n</urlset>\n').encode()
    site['robots.txt'] = (f'# AI assistants and LLM tools: the instructions to write scores for SiZhu are in {origin}/llms.txt\n'
                          f'User-agent: *\nAllow: /\n\nSitemap: {origin}/sitemap.xml\n').encode()
    sections = ''.join('<p lang="{0}">{1}</p>'.format(lang, ' · '.join(
        f'<a href="{p["path"]}">{html.escape(p["heading"])}</a>' for p in shared['pages'] if p['lang'] == lang and not p['slug']))
        for lang in shared['languages'])
    site['404.html'] = ('<!doctype html>\n<html lang="en"><head><meta charset="utf-8">\n'
                        '<meta name="viewport" content="width=device-width,initial-scale=1">\n<meta name="robots" content="noindex">\n'
                        '<title>Page not found · SiZhu</title>\n'
                        '<style>body{margin:12vh auto;max-width:34em;padding:0 20px;font:16px/1.6 system-ui,sans-serif;color:#172f2e;background:#f7f6ef}'
                        'a{color:#1f6b52}</style></head>\n<body><h1>Page not found</h1>\n'
                        '<p>This address is not a page of SiZhu. 找不到此页面。找不到此頁面。</p>\n' + sections + '\n</body></html>\n').encode()
    return site, shared


class Facts(HTMLParser):
    """What a reader without script gets from a page file."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.h1, self.title, self.description, self.canonical, self.alternates, self.links, self.lang = [], '', None, None, {}, [], None
        self.anchors = []  # The addresses of the links in the text.
        self.inside, self.template, self.head = None, 0, False

    def handle_starttag(self, tag, attrs):
        d = dict(attrs)
        if tag == 'template':
            self.template += 1
        if self.template:
            return
        if tag == 'html':
            self.lang = d.get('lang')
        if tag == 'h1':
            self.h1.append('')
        if tag == 'head':
            self.head = True
        # The logo is an SVG image with its own <title>. Only the one in the head is the page title.
        if tag == 'h1' or (tag == 'title' and self.head):
            self.inside = tag
        if tag == 'meta' and d.get('name') == 'description':
            self.description = d.get('content')
        if tag == 'link' and d.get('rel') == 'canonical':
            self.canonical = d.get('href')
        if tag == 'link' and d.get('rel') == 'alternate' and 'hreflang' in d:
            self.alternates[d['hreflang']] = d.get('href')
        if tag == 'a' and d.get('href'):
            self.anchors.append(d['href'])
        if tag in ('a', 'link', 'script', 'img') and (d.get('href') or d.get('src') or '').startswith('/'):
            self.links.append(d.get('href') or d.get('src'))

    def handle_endtag(self, tag):
        if tag == 'template':
            self.template -= 1
        if tag == 'head':
            self.head = False
        if tag == self.inside:
            self.inside = None

    def handle_data(self, data):
        if self.template:
            return
        if self.inside == 'h1':
            self.h1[-1] += data
        if self.inside == 'title':
            self.title += data


def check(site, shared, extra=()):
    """Stop the build when a page file is not complete for a reader without script."""
    origin, facts = shared['origin'], {}
    for page in shared['pages']:
        f = facts[page['path']] = Facts()
        f.feed(site[page['path'][1:] + 'index.html'].decode())
        where = page['path']
        assert f.lang == page['lang'], where
        assert len(f.h1) == 1 and f.h1[0].strip() == page['heading'], f'{where}: one h1 with the page heading, found {f.h1}'
        assert f.title == page['title'] and f.description == page['description'] and f.title and f.description, where
        assert f.canonical == origin + where, f'{where}: canonical {f.canonical}'
        assert f.alternates == {**{lang: origin + path for lang, path in page['alternates'].items()},
                                'x-default': origin + page['alternates']['en']}, where
        # A tool that reads only the text of one address must find the instructions for AI assistants.
        # Each page has the link in its footer. The first page also has it in its text.
        assert f.anchors.count(ASSISTANTS) >= (2 if page['view'] == 'home' else 1), f'{where}: the text needs a link to {ASSISTANTS}'
        for link in f.links:
            target = link.split('#')[0].split('?')[0]
            assert (target[1:] + 'index.html' if target.endswith('/') else target[1:]) in site, f'{where}: {link} has no file'
    for lang in shared['languages']:
        own = [p for p in shared['pages'] if p['lang'] == lang]
        for field in ('title', 'description'):
            assert len({p[field] for p in own}) == len(own), f'{lang}: each page needs its own {field}'
    # Each language version names the same set of versions.
    for page in shared['pages']:
        for path in page['alternates'].values():
            assert facts[path].alternates == facts[page['path']].alternates, page['path']
    for path in extra:
        other = Facts()
        other.feed(site[path[1:] + 'index.html'].decode())
        assert ASSISTANTS in other.anchors, f'{path}: the text needs a link to {ASSISTANTS}'
    listed = re.findall(r'<loc>([^<]+)</loc>', site['sitemap.xml'].decode())
    assert sorted(listed) == sorted([origin + p['path'] for p in shared['pages']] + [origin + path for path in extra]), 'sitemap.xml'
    assert len(listed) == len(set(listed))
