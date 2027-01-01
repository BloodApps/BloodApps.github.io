#!/usr/bin/env python3
"""Checks the websites of the apps in apps/: each one builds, and its Cloudflare settings match its folder.

The template of BloodTheme checks the texts while it builds. Run it with: python3 .github/check_apps.py
It needs Python, git, Node.js and access to github.com.
"""
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

APPS = Path(__file__).resolve().parent.parent / 'apps'


def check(app):
    """The problems of the website in the folder apps/<app>."""
    name = app.name
    # The settings are JSON with whole lines of comments.
    settings = (app / 'wrangler.jsonc').read_text(encoding='utf-8')
    config = json.loads(re.sub(r'^\s*//.*$', '', settings, flags=re.M))
    problems = []
    if config.get('name') != name:
        problems.append(f'wrangler.jsonc: "name" must be "{name}"')
    if config.get('routes') != [{'pattern': f'{name}.bloodapps.org', 'custom_domain': True}]:
        problems.append(f'wrangler.jsonc: the only route must be {name}.bloodapps.org')
    if config.get('assets') != {'directory': './_site', 'not_found_handling': '404-page'}:
        problems.append('wrangler.jsonc: "assets" must serve ./_site with its 404 page')
    with tempfile.TemporaryDirectory() as out:
        build = subprocess.run(['sh', APPS / 'build.sh', name, out])
        if build.returncode:
            problems.append('does not build')
        else:
            problems += [f'{page} is missing' for page in ('index.html', 'de/index.html', '404.html')
                         if not (Path(out) / page).is_file()]
    return problems


def main():
    apps = sorted(path for path in APPS.iterdir() if path.is_dir())
    # A check that finds nothing to look at has not passed.
    if not apps:
        sys.exit('apps/: found no website to check')
    problems = [f'apps/{app.name}: {problem}' for app in apps for problem in check(app)]
    for problem in problems:
        print(problem)
    if problems:
        sys.exit(f'{len(apps)} websites checked: {len(problems)} problem(s).')
    print(f'{len(apps)} websites checked: all good.')


if __name__ == '__main__':
    main()
