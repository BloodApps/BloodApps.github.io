#!/usr/bin/env python3
"""Checks that the website is not broken. Every push to main publishes it, so this runs before a merge.

It fails when
  - a link or file reference in site/ points to nothing,
  - a script in site/ does not parse, or a tag around it is broken,
  - the page links a website of ours that site/sites.js does not list, so no blood would lead there,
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
from collections import Counter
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
JS_IMPORT = re.compile(r'(?<![.\w$])(?:from|import|import\s*\()\s*$')
# A string right after one of these is an address, whatever it ends with.
JS_ADDRESS = re.compile(r'(?:(?<![\w$])(?P<call>fetch|new\s+URL|new\s+Worker)\s*\(|\.(?:src|href)\s*=)\s*$')
# Where the browser looks for a module: a path that starts like this, or a whole address.
JS_SPECIFIER = re.compile(r'\.{0,2}/|[a-zA-Z][\w+.-]*:')
# Any other string counts as a file when it has a "/" and is a path with one of these endings. Without the "/" it
# is too often something else, such as 'Node.js' or the name of a download.
JS_FILE = re.compile(r'[\w./%-]*[\w%-]\.(?:avif|css|gif|html|ico|jpe?g|js|json|mjs|mp3|mp4|png|svg|wasm|webm|webp|woff2?)'
                     r'(?:[?#][^\s]*)?')

# What <script type="..."> may say. JSON types are also all that end in +json.
JS_TYPES = {'', 'text/javascript', 'application/javascript', 'text/ecmascript', 'application/ecmascript'}
DATA_TYPES = {'application/json', 'importmap'}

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
        if target is None:
            return
        found = target.is_file()
    except (OSError, ValueError):
        report(where, f'"{ref}" is not a valid address')
        return
    checked['references'] += 1
    if not found:
        report(where, f'"{ref}" points to nothing')


def check_css(text, base, where):
    text = CSS_TOKEN.sub(lambda m: m.group(1) or ' ', text)
    for match in CSS_REF.finditer(text):
        ref = next((group for group in match.groups() if group), '')
        # url(#id) points into an SVG, not to a file.
        if ref and not ref.startswith('#'):
            check_ref(ref, base, where)


def check_js_refs(source, script, page, where):
    """Imports and paths are meant from the script, what the browser loads for it from the page."""
    # The same text with blanks for comments, to see what stands before a string.
    code = JS_TOKEN.sub(lambda m: ' ' * len(m[0]) if m.lastgroup == 'comment' else m[0], source)
    for match in JS_TOKEN.finditer(source):
        if match.lastgroup != 'string':
            continue
        value = match.group()[1:-1]
        before = code[max(0, match.start() - 40):match.start()].rstrip()
        after = code[match.end():match.end() + 40].lstrip()
        if '${' in value or before.endswith('+') or after.startswith('+'):
            continue  # put together at run time
        address = JS_ADDRESS.search(before)
        if JS_IMPORT.search(before):
            if JS_SPECIFIER.match(value):
                check_ref(value, script, where)
            else:
                report(where, f'import "{value}" must start with "./", "../" or "/"')
        elif address:
            base = page
            if (address['call'] or '').endswith('URL') and after.startswith(','):
                second = after[1:].lstrip()
                if second.startswith('import.meta.url'):
                    base = script
                elif not second.startswith(('location', 'window.location', 'document.')):
                    continue  # against an address that is only known at run time
            check_ref(value, base, where)
        elif '/' in value and JS_FILE.fullmatch(value):
            check_ref(value, script, where)
        else:
            check_css(value, script, where)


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
        self.tags = Counter()  # opened and not yet closed
        self.open = None    # the <script> or <style> being read: (tag, line, how to read it)

    def report(self, message, line=None):
        report(f'{name_of(self.path)}:{line or self.getpos()[0]}', message)

    def handle_startendtag(self, tag, attrs):
        # The browser ignores the "/" and takes everything that follows as the script.
        if tag == 'script':
            self.report('<script /> does not close the script, write <script></script>')
        super().handle_startendtag(tag, attrs)

    def handle_starttag(self, tag, attrs):
        line = self.getpos()[0]
        attrs = {key: value or '' for key, value in attrs}
        self.tags[tag] += 1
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
            try:
                own = urlsplit(content).hostname in OWN_HOSTS
            except ValueError:
                own = True  # check_ref says what is wrong with it
            if key in ('og:image', 'og:url', 'twitter:image') or own:
                self.refs.append((line, content))
        if 'style' in attrs:
            self.styles.append((line, attrs['style']))
        if tag == 'style':
            self.open = (tag, line, 'style')
        if tag == 'script':
            kind = attrs.get('type', '').strip().lower()
            script = 'module' if kind == 'module' else 'classic' if kind in JS_TYPES else None
            if not script and kind not in DATA_TYPES and not kind.endswith('+json'):
                self.report(f'unknown <script type="{kind}">')
            if 'src' in attrs:
                try:
                    target = target_of(attrs['src'], self.path)
                except ValueError:
                    target = None  # reported with the other references
                if target and script:
                    self.loaded.append((target, script == 'module'))
                script = 'src'
            self.open = (tag, line, script)

    def handle_data(self, data):
        if not self.open:
            return
        tag, line, kind = self.open
        if kind == 'style':
            self.styles.append((line, data))
        elif kind in ('classic', 'module'):
            self.scripts.append((line, data, kind == 'module'))
        elif kind == 'src' and data.strip():
            self.report('the browser ignores what stands inside a <script src>', line)

    def handle_endtag(self, tag):
        if self.open and tag == self.open[0]:
            self.open = None
        if self.tags[tag]:
            self.tags[tag] -= 1
        else:
            self.report(f'</{tag}> closes nothing')

    def close(self):
        super().close()
        if self.open:
            self.report(f'<{self.open[0]}> is never closed', self.open[1])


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
            check_js_refs(source, path, path, where)
        for line, ref in page.anchors:
            try:
                target = target_of(ref, path)
            except ValueError:
                continue  # reported with the other references
            # What follows ":~:" marks words on the page, and is no id.
            anchor = unquote(ref.split('#', 1)[1].split(':~:')[0])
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
            check_js_refs(source, path, SITE / 'index.html', name_of(path))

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
    elif (ROOT / directory).resolve() != SITE or not SITE.is_dir():
        report(path.name, f'"assets.directory" is "{directory}", but the website is in the folder site/')
    elif assets.get('not_found_handling') == '404-page' and not (SITE / '404.html').is_file():
        report(path.name, '"not_found_handling" is "404-page", but site/404.html is missing')


def check_blood():
    """Every website of ours that the page links has to be known to blood.js, which reads site/sites.js."""
    known = {name.lower() for name in re.findall(r"site\('(\w+)'", (SITE / 'sites.js').read_text(encoding='utf-8'))}
    index = (SITE / 'index.html').read_text(encoding='utf-8')
    for host in sorted(set(re.findall(r'href="https://(\w+)\.bloodapps\.org/', index))):
        if host not in known:
            report('site/sites.js', f'"{host}" is linked from the page but missing here; copy web/sites.js of BloodTheme')


def main():
    if not shutil.which('node'):
        sys.exit('Node.js is missing, so the scripts cannot be checked.')
    pages = check_site()
    check_wrangler()
    check_blood()
    for problem in problems:
        print(problem)
    summary = f"{pages} pages, {checked['scripts']} scripts and {checked['references']} references checked"
    if problems:
        sys.exit(f'{summary}: {len(problems)} problem(s).')
    print(f'{summary}: all good.')


if __name__ == '__main__':
    main()
