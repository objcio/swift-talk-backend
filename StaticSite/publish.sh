#!/bin/bash
# Commit the generated site to the gh-pages branch and push it to GitHub Pages.
# Uses a temporary index, so the working tree and current branch are not touched.
# Usage: StaticSite/publish.sh [site directory] [domain]
set -euo pipefail

cd "$(dirname "$0")/.."
site="${1:-_site}"
domain="${2:-talk.objc.io}"
branch=gh-pages

[ -f "$site/.swift-talk-static-output" ] || { echo "$site is not a generated site. Build it first." >&2; exit 1; }
python3 StaticSite/verify.py "$site"

touch "$site/.nojekyll"
printf '%s\n' "$domain" > "$site/CNAME"

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
export GIT_INDEX_FILE="$tmp/index"
git --work-tree="$site" add --all --force .
tree="$(git write-tree)"

parent=()
if git fetch --quiet origin "refs/heads/$branch" 2>/dev/null; then
    parent=(-p "$(git rev-parse FETCH_HEAD)")
fi
commit="$(git commit-tree "$tree" ${parent[@]+"${parent[@]}"} -m "Publish Swift Talk archive from $(git rev-parse --short HEAD)")"
git push origin "$commit:refs/heads/$branch"
