#!/usr/bin/env sh
# Builds the website of one app with the template of BloodTheme (web/): sh apps/build.sh <app> [folder]
# <app> is a folder in apps/. Without [folder] the page goes to apps/<app>/_site. Needs git and Node.js.
set -eu
BLOODTHEME=6623204ed5a528a70fead9773c009ba4b25575d9
apps=$(cd "$(dirname "$0")" && pwd)
app=${1:?usage: sh apps/build.sh <app> [folder]}
out=${2:-$apps/$app/_site}
template=$(mktemp -d)
trap 'rm -rf "$template"' EXIT
git init -q "$template"
git -C "$template" fetch -q --depth 1 https://github.com/BloodApps/BloodTheme "$BLOODTHEME"
git -C "$template" checkout -q FETCH_HEAD
node "$template/web/build.mjs" "$apps/$app" "$out"
