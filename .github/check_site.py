#!/usr/bin/env python3
"""Checks that the website is not broken. Every push to main publishes it, so this runs before a merge.

It fails when
  - a link or file reference in site/ points to nothing,
  - a script in site/ does not parse,
  - wrangler.jsonc is not valid.

Run it with: python3 .github/check_site.py
It needs Python and Node.js, and no packages. Links to other hosts are not looked at.
"""
import datetime
import json
import re
import shutil
import subprocess
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / 'site'

# Addresses on these hosts are files in site/. Every other host is somebody else's.
OWN_HOSTS = {'bloodapps.org', 'www.bloodapps.org'}

# url(...) and @import "..." in style sheets.
CSS_REF = re.compile(
    r'''url\(\s*(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'|([^)'"\s]*))\s*\)'''
    r'''|@import\s+(?:"([^"]*)"|'([^']*)')''', re.I)
# A CSS comment, or a string, which may contain what looks like one.
CSS_TOKEN = re.compile(r'''("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|/\*.*?\*/''', re.S)

# The parts of JavaScript in which quotes and slashes can mislead. A slash starts a regular expression only
# where no value can stand before it.
JS_TOKEN = re.compile(
    r'''(?P<comment>//[^\n]*|/\*.*?\*/)'''
    r'''|(?P<string>"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)'''
    r'''|(?P<regex>(?:(?<=[(=:,;!&|?{}\[+*<>~^%-])|(?<=[(=:,;!&|?{}\[+*<>~^%-] )|(?<=return )|(?<![^\n]))'''
    r'''/(?![/*])(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\[\n])+/)''', re.S)
# A string right after one of these names a module, whatever it ends with.
JS_IMPORT = re.compile(r'(?:\bfrom|\bimport|\bimport\s*\()\s*$')
# Any other string counts as a file when all of it is a path with one of these endings.
JS_FILE = re.compile(r'[\w./%-]*[\w%-]\.(?:avif|css|gif|html|ico|jpe?g|js|json|mjs|mp3|mp4|png|svg|wasm|webm|webp|woff2?)'
                     r'(?:[?#][^\s]*)?')

problems = []
checked = {'references': 0, 'scripts': 0}


def report(where, message):
    problems.append(f'{where}: {message}')


def name_of(path):
    return path.relative_to(ROOT).as_posix()


def target_of(ref, base):
    """The file in site/ that ref means when it stands in the file base, or None for another host."""
    url = urlsplit(urljoin(f'https://bloodapps.org/{base.relative_to(SITE).as_posix()}', ref.strip()))
    if url.scheme not in ('http', 'https') or url.hostname not in OWN_HOSTS:
        return None
    path = SITE / unquote(url.path).lstrip('/')
    if path.is_dir():
        return path / 'index.html'
    # The hosts also serve /name for name.html.
    if not path.exists() and not path.suffix and path.with_name(path.name + '.html').is_file():
        return path.with_name(path.name + '.html')
    return path


def check_ref(ref, base, where):
    try:
        target = target_of(ref, base)
    except ValueError:
        report(where, f'"{ref}" is not a valid address')
        return
    if target is None:
        return
    checked['references'] += 1
    if not target.is_file():
        report(where, f'"{ref}" points to nothing')


def check_css(text, base, where):
    text = CSS_TOKEN.sub(lambda m: m.group(1) or ' ', text)
    for match in CSS_REF.finditer(text):
        ref = next((group for group in match.groups() if group), '')
        # url(#id) points into an SVG, not to a file.
        if ref and not ref.startswith('#'):
            check_ref(ref, base, where)


def check_js_refs(source, base, where):
    for match in JS_TOKEN.finditer(source):
        if match.lastgroup != 'string':
            continue
        value = match.group()[1:-1]
        before = source[max(0, match.start() - 20):match.start()]
        if '${' in value:
            continue  # put together at run time
        if JS_IMPORT.search(before) and value.startswith(('.', '/', 'https:')):
            check_ref(value, base, where)
        elif JS_FILE.fullmatch(value):
            check_ref(value, base, where)
        else:
            check_css(value, base, where)


def check_syntax(source, module, where):
    """Lets Node.js parse a script without running it.

    `node --check file.js` cannot be used: without a package.json it accepts some broken modules.
    """
    if module:
        command = ['node', '--input-type=module', '--check']
    else:
        command = ['node', '-e', 'new (require("vm").Script)(require("fs").readFileSync(0, "utf8"))']
    result = subprocess.run(command, input=source, capture_output=True, encoding='utf-8')
    checked['scripts'] += 1
    if result.returncode:
        lines = result.stderr.splitlines()
        error = next((line for line in lines if re.match(r'\w*Error\b', line)), result.stderr.strip())
        line = re.search(r'^(?:\[stdin\]|evalmachine\.<anonymous>):(\d+)', result.stderr, re.M)
        report(where, f'does not parse{f" (line {line[1]} of the script)" if line else ""}: {error}')


class Page(HTMLParser):
    """Collects what a page points to, its scripts and styles, and the ids that links can jump to."""

    def __init__(self, path):
        super().__init__()
        self.path = path
        self.refs = []      # (line, address)
        self.anchors = []   # (line, address) of links with a #
        self.scripts = []   # (line, source, is a module)
        self.styles = []    # (line, source)
        self.loaded = []    # (file, is a module) of <script src>
        self.ids = set()
        self.open = None    # the <script> or <style> being read

    def handle_starttag(self, tag, attrs):
        line = self.getpos()[0]
        attrs = {key: value or '' for key, value in attrs}
        self.ids.update(attrs[key] for key in (('id', 'name') if tag == 'a' else ('id',)) if key in attrs)
        for key in ('href', 'xlink:href', 'src', 'poster', 'data'):
            if key == 'data' and tag != 'object':
                continue
            if key in attrs:
                self.refs.append((line, attrs[key]))
                if tag in ('a', 'area') and '#' in attrs[key]:
                    self.anchors.append((line, attrs[key].strip()))
        for key in ('srcset', 'imagesrcset'):
            # An address ends at a space. After it comes its size, up to the next comma.
            for match in re.finditer(r'[\s,]*(\S*[^\s,])(?:,|[^,]*)', attrs.get(key, '')):
                self.refs.append((line, match[1]))
        if tag == 'meta':
            key = attrs.get('property') or attrs.get('name') or ''
            content = attrs.get('content', '')
            if key in ('og:image', 'og:url', 'twitter:image') or urlsplit(content).hostname in OWN_HOSTS:
                self.refs.append((line, content))
        if 'style' in attrs:
            self.styles.append((line, attrs['style']))
        if tag == 'style':
            self.open = (tag, line, False)
        if tag == 'script':
            kind = attrs.get('type', '').strip().lower()
            module = kind == 'module'
            if module or kind in ('', 'text/javascript', 'application/javascript'):
                if 'src' in attrs:
                    target = target_of(attrs['src'], self.path)
                    if target:
                        self.loaded.append((target, module))
                else:
                    self.open = (tag, line, module)

    def handle_data(self, data):
        if self.open:
            tag, line, module = self.open
            if tag == 'script':
                self.scripts.append((line, data, module))
            else:
                self.styles.append((line, data))

    def handle_endtag(self, tag):
        if self.open and tag == self.open[0]:
            self.open = None


def check_site():
    files = sorted(path for path in SITE.rglob('*') if path.is_file())
    pages = {}
    for path in files:
        if path.suffix == '.html':
            pages[path] = Page(path)
            pages[path].feed(path.read_text(encoding='utf-8'))
            pages[path].close()

    for path, page in pages.items():
        for line, ref in page.refs:
            check_ref(ref, path, f'{name_of(path)}:{line}')
        for line, source in page.styles:
            check_css(source, path, f'{name_of(path)}:{line}')
        for line, source, module in page.scripts:
            where = f'{name_of(path)}:{line} (inline script)'
            check_syntax(source, module, where)
            check_js_refs(source, path, where)
        for line, ref in page.anchors:
            target = target_of(ref, path)
            anchor = unquote(ref.split('#', 1)[1])
            # "#" and "#top" always mean the top of the page.
            if target in pages and anchor not in ('', 'top') and anchor not in pages[target].ids:
                report(f'{name_of(path)}:{line}', f'"{ref}": no element has the id "{anchor}"')

    classic = {target for page in pages.values() for target, module in page.loaded if not module}
    modules = {target for page in pages.values() for target, module in page.loaded if module}
    scripts = 0
    for path in files:
        if path.suffix == '.css':
            check_css(path.read_text(encoding='utf-8'), path, name_of(path))
        if path.suffix in ('.js', '.mjs'):
            scripts += 1
            source = path.read_text(encoding='utf-8')
            # A file is a module unless a page loads it as a classic script.
            if path in classic:
                check_syntax(source, False, name_of(path))
            if path not in classic or path in modules:
                check_syntax(source, True, name_of(path))
            check_js_refs(source, path, name_of(path))

    # A check that finds nothing to look at has not passed.
    for count, what in ((len(pages), 'HTML pages'), (scripts, 'script files'), (checked['references'], 'references')):
        if not count:
            report('site/', f'found no {what} to check')
    return len(pages)


def check_wrangler():
    path = ROOT / 'wrangler.jsonc'

    def without(pattern, text, replace):
        # Strings come first in every pattern, so that "https://..." stays as it is.
        return re.sub(r'("(?:\\.|[^"\\\n])*")|' + pattern, lambda m: m[1] or replace(m), text, flags=re.S)

    def not_json(constant):
        raise ValueError(f'{constant} is not JSON')

    try:
        text = path.read_text(encoding='utf-8')
        # Line breaks stay, so that errors name the right line.
        text = without(r'//[^\n]*|/\*.*?\*/', text, lambda m: ' ' + '\n' * m[0].count('\n'))
        # A comma before } or ] may only go when a value stands before it: "[,]" stays an error.
        text = without(r',(?=\s*[}\]])', text,
                       lambda m: ',' if m.string[:m.start()].rstrip().endswith(('[', '{', ',', ':')) else '')
        config = json.loads(text, parse_constant=not_json)
    except (OSError, ValueError) as error:
        report(path.name, f'is not valid: {error}')
        return
    if not isinstance(config, dict):
        report(path.name, 'is not an object')
        return

    name = config.get('name')
    if not isinstance(name, str) or not name:
        report(path.name, '"name" is missing')
    date = config.get('compatibility_date')
    try:
        datetime.datetime.strptime(date, '%Y-%m-%d')
    except (TypeError, ValueError):
        report(path.name, '"compatibility_date" is missing or not a date like 2026-01-31')
    assets = config.get('assets')
    directory = assets.get('directory') if isinstance(assets, dict) else None
    if not isinstance(directory, str) or not directory:
        report(path.name, '"assets.directory" is missing')
    elif not (ROOT / directory).is_dir():
        report(path.name, f'"assets.directory" is "{directory}", which is not a folder')


def main():
    if not shutil.which('node'):
        sys.exit('Node.js is missing, so the scripts cannot be checked.')
    pages = check_site()
    check_wrangler()
    for problem in problems:
        print(problem)
    summary = f"{pages} pages, {checked['scripts']} scripts and {checked['references']} references checked"
    if problems:
        sys.exit(f'{summary}: {len(problems)} problem(s).')
    print(f'{summary}: all good.')


if __name__ == '__main__':
    main()
