#!/usr/bin/env bash
# Publish only the pages that replaced `lmctl plan` / `lmctl init` with `lmctl team`:
# three manual pages, the template library and the command library. Nothing else.
#
#   bash scripts/deploy-team-pages.sh --dry-run   # needs no AWS access; changes nothing
#   bash scripts/deploy-team-pages.sh --publish   # needs the aws CLI and the deploy profile
#
# Why not scripts/deploy.sh: that publishes the whole of main and syncs /lmctl/ with --delete.
# This script never deletes, uploads a fixed list of objects (below), saves every object it
# replaces first and compares the live bytes at the end.
#
# It does not invalidate CloudFront, so it runs with a role that may only write the bucket. That
# is sound because every page it replaces is served with "no-cache, max-age=0, must-revalidate":
# CloudFront asks S3 on each request. The script checks that header on the live object before
# it writes anything and stops if a page is cached for longer; uploads carry the same header.
#
# The manual pages are Docusaurus pages. They are built from the revision whose docs are live
# (DOCS_BASE_REV below) with only the listed sources taken from this checkout, so no other
# unpublished docs change enters the build. Before anything else the script proves that base:
# every other page of the build must read like its live page and load the same scripts. The built pages name new
# hashed files under /lmctl/assets/; those that are not live yet are added beside the old ones.
# A reader who is already on an older page and follows a link inside the site sees the new text
# of these three pages only after a reload.
set -euo pipefail

S3_BUCKET="${S3_BUCKET:-lmctl-website-prod}"
SITE_ORIGIN="${SITE_ORIGIN:-https://lmctl.com}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NO_CACHE='no-cache, max-age=0, must-revalidate'
IMMUTABLE='public, max-age=31536000, immutable'

# The docs that are live were published on 2026-12-04 from the tree of this commit (its docs side
# did not change again until 2026-12-19). /lmctl/sourceRevision.json still names an older commit
# and cannot be used. Override with DOCS_BASE_REV=...; the check below refuses a wrong base.
DOCS_BASE_REV="${DOCS_BASE_REV:-3943c172cf9a382b8e7c8c62cf0e35ef81df7193}"
# Manual pages: source file and the page path under /lmctl/ (S3 key lmctl/PATH.html).
DOC_SOURCES=(docs/manuals/cli-reference.md docs/manuals/teamfile-format.md docs/tutorials/install-first-run.md)
DOC_PAGES=(docs/manuals/cli-reference docs/manuals/teamfile-format docs/tutorials/install-first-run)
# Text files, key = path, served as text/plain.
TEXT_FILES=(templates/solo.lmctl templates/pair.lmctl templates/trio.lmctl templates/qa-squad.lmctl
  templates/triple-review.lmctl lmscript/commands/plan.txt)
# Index pages: each is stored under three keys (DIR/index.html, DIR/, DIR), served as text/html.
INDEX_DIRS=(templates lmscript/commands)

mode="${1:-}"
if [[ $# -ne 1 || ( "$mode" != --dry-run && "$mode" != --publish ) ]]; then
  echo "usage: bash scripts/deploy-team-pages.sh --dry-run | --publish" >&2
  exit 2
fi
if [[ "$mode" == --publish ]]; then
  command -v aws > /dev/null || { echo "aws CLI not found; --publish needs it. --dry-run does not." >&2; exit 2; }
fi
cd "$ROOT"
if [[ -n "$(git status --porcelain -- "${DOC_SOURCES[@]}" "${TEXT_FILES[@]}" "${INDEX_DIRS[@]/%//index.html}")" ]]; then
  echo "The listed sources have uncommitted changes; commit or discard them first." >&2
  exit 1
fi
head_sha="$(git rev-parse HEAD)"
if [[ "$mode" == --publish ]]; then
  # Only what is on main goes live: not a branch, not a checkout from before a later change.
  git fetch --quiet origin main || { echo "Cannot fetch origin/main; nothing was changed." >&2; exit 1; }
  git diff --quiet FETCH_HEAD "$head_sha" -- scripts/deploy-team-pages.sh "${DOC_SOURCES[@]}" "${TEXT_FILES[@]}" "${INDEX_DIRS[@]/%//index.html}" \
    && [[ -z "$(git status --porcelain -- scripts/deploy-team-pages.sh)" ]] || {
    echo "The listed sources or this script differ from origin/main; publish from an up-to-date main. Nothing was changed." >&2; exit 1; }
fi
# The build tree lives inside this checkout so that it finds node_modules by the ordinary parent
# lookup; a symlinked node_modules gives the build two copies of its packages and it fails.
mkdir -p "$ROOT/.team-pages-work"
work="$(mktemp -d "$ROOT/.team-pages-work/run.XXXXXX")"
stage='' # what a stopped run left behind
restore=''
cleanup() {
  local status=$?
  if [[ $status -ne 0 ]]; then
    case "$stage" in
      saving) echo "Stopped while saving the old objects. Nothing was changed on the site." >&2 ;;
      assets) echo "Stopped while adding asset files. No page was changed; the added files are unused. Run --publish again." >&2 ;;
      pages) echo "Stopped while writing the pages: some are new, the others old (all assets are there). Go back: bash $restore  Or run --publish again; that run saves the present mix, so keep this restore.sh for the old pages." >&2 ;;
    esac
  fi
  git -C "$ROOT" worktree remove --force "$work/tree" > /dev/null 2>&1 || true
  rm -rf "$work"; rmdir "$ROOT/.team-pages-work" 2> /dev/null || true
}
trap cleanup EXIT

# Readable text of an HTML file, for the diff: tags, scripts and styles removed.
html_text() {
  python3 -I - "$1" <<'PY'
import sys, html.parser
class T(html.parser.HTMLParser):
    def __init__(self): super().__init__(); self.skip = 0; self.out = []
    def handle_starttag(self, tag, attrs):
        if tag in ('script', 'style'): self.skip += 1
        if tag in ('p', 'div', 'li', 'pre', 'tr', 'h1', 'h2', 'h3', 'h4', 'br', 'table', 'ul', 'ol', 'section', 'article'): self.out.append('\n')
    def handle_endtag(self, tag):
        if tag in ('script', 'style') and self.skip: self.skip -= 1
    def handle_data(self, data):
        if not self.skip: self.out.append(data)
t = T(); t.feed(open(sys.argv[1], encoding='utf-8', errors='replace').read())
print('\n'.join(line.strip() for line in ''.join(t.out).split('\n') if line.strip()))
PY
}
# The scripts and stylesheets an HTML file loads, one per line: the text diff cannot show them.
html_loads() {
  python3 -I - "$1" <<'PY'
import sys, html.parser
class T(html.parser.HTMLParser):
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'script' and a.get('src'): print('script ' + a['src'])
        if tag == 'link' and 'stylesheet' in (a.get('rel') or '') and a.get('href'): print('stylesheet ' + a['href'])
T().feed(open(sys.argv[1], encoding='utf-8', errors='replace').read())
PY
}
fetch_live() { # URL FILE -> 0 when the object is live
  [[ "$(curl -sS -o "$2" -w '%{http_code}' "$1")" == 200 ]]
}

# --- Build the three manual pages from the live revision plus the listed sources. ---
live_rev="$(git rev-parse --verify --quiet "$DOCS_BASE_REV^{commit}")" || { echo "Docs base revision $DOCS_BASE_REV is not in this checkout; fetch first." >&2; exit 1; }
git merge-base --is-ancestor "$live_rev" "$head_sha" || { echo "Docs base revision $live_rev is not an ancestor of HEAD." >&2; exit 1; }
git diff --quiet "$live_rev" "$head_sha" -- package-lock.json || {
  echo "package-lock.json changed since the live revision; the old tree cannot be built with this node_modules." >&2; exit 1; }
[[ -d node_modules ]] || { echo "node_modules is missing; run npm ci." >&2; exit 1; }
echo "Docs base revision: $live_rev"
echo "Sources from:       $head_sha"
git worktree add --detach "$work/tree" "$live_rev" > /dev/null 2>&1
git -C "$work/tree" checkout "$head_sha" -- "${DOC_SOURCES[@]}"
echo "Building the docs from the live revision with ${#DOC_SOURCES[@]} sources replaced ..."
(cd "$work/tree" && npx docusaurus build > "$work/build.log" 2>&1) || { tail -30 "$work/build.log" >&2; echo "docs build failed" >&2; exit 1; }
build="$work/tree/build"

# --- Prove the base: every page that is NOT in the list must match its live page. ---
echo "Checking that the other pages of this build match the live site ..."
loads_no_assets() { html_loads "$1" | grep -v ' /lmctl/assets/' | sort || true; }
base_wrong=0; checked=0
while IFS= read -r built; do
  rel="${built#"$build"/}"
  skip=0
  for page in "${DOC_PAGES[@]}"; do [[ "$rel" == "$page.html" ]] && skip=1; done
  [[ $skip -eq 1 ]] && continue
  other="$work/other/$rel"; mkdir -p "$(dirname "$other")"
  if ! fetch_live "$SITE_ORIGIN/lmctl/$rel" "$other"; then echo "  not live: /lmctl/$rel" >&2; base_wrong=1; continue; fi
  checked=$((checked + 1))
  if ! cmp -s <(html_text "$other") <(html_text "$built") || ! cmp -s <(loads_no_assets "$other") <(loads_no_assets "$built"); then
    echo "  differs from live: /lmctl/$rel" >&2; base_wrong=1
  fi
done < <(find "$build" -name '*.html' -type f | sort)
if [[ $base_wrong -ne 0 ]]; then
  echo "The docs base revision $live_rev does not give the pages that are live. Nothing was changed." >&2
  echo "Find the revision that was published and pass it as DOCS_BASE_REV." >&2
  exit 1
fi
echo "$checked other pages match the live site."

# --- The exact objects: "KEY<TAB>LOCAL FILE<TAB>CONTENT TYPE<TAB>CACHE CONTROL<TAB>URL PATH". ---
objects="$work/objects.tsv"; : > "$objects"
for page in "${DOC_PAGES[@]}"; do
  [[ -f "$build/$page.html" ]] || { echo "build has no $page.html" >&2; exit 1; }
  printf '%s\t%s\t%s\t%s\t%s\n' "lmctl/$page.html" "$build/$page.html" 'text/html; charset=utf-8' "$NO_CACHE" "/lmctl/$page.html" >> "$objects"
done
for file in "${TEXT_FILES[@]}"; do
  printf '%s\t%s\t%s\t%s\t%s\n' "$file" "$ROOT/$file" 'text/plain; charset=utf-8' "$NO_CACHE" "/$file" >> "$objects"
done
for dir in "${INDEX_DIRS[@]}"; do
  for key in "$dir/index.html" "$dir/" "$dir"; do
    printf '%s\t%s\t%s\t%s\t%s\n' "$key" "$ROOT/$dir/index.html" 'text/html; charset=utf-8' "$NO_CACHE" "/$key" >> "$objects"
  done
done
# Hashed asset files the new build needs and the site does not have yet (added, never replaced).
new_assets="$work/new-assets.txt"; : > "$new_assets"
while IFS= read -r asset; do
  rel="${asset#"$build"/}"
  code="$(curl -sS -o /dev/null -I -w '%{http_code}' "$SITE_ORIGIN/lmctl/$rel")"
  case "$code" in
    200) ;;
    403|404) echo "$rel" >> "$new_assets" ;;
    *) echo "Cannot tell whether /lmctl/$rel is live (HTTP $code). Nothing was changed." >&2; exit 1 ;;
  esac
done < <(find "$build/assets" -type f | sort)

# --- Show what would change. ---
changed=0
cached_longer=0
# Seconds a live object may be served without asking S3 again; 0 when it revalidates.
live_max_age() {
  curl -sS -I "$1" | tr -d '\r' | python3 -I -c '
import re, sys
value = ""
for line in sys.stdin:
    if line.lower().startswith("cache-control:"): value = line.split(":", 1)[1].strip().lower()
if "no-cache" in value or "no-store" in value: print(0)
else:
    found = re.search(r"s-maxage=(\d+)", value) or re.search(r"max-age=(\d+)", value)
    print(found.group(1) if found else "unknown")'
}
echo
echo "== Objects (no other key is written, nothing is deleted) =="
while IFS=$'\t' read -r key file ctype cache path; do
  live="$work/live/$key.live"; mkdir -p "$(dirname "$live")"
  if ! fetch_live "$SITE_ORIGIN$path" "$live"; then
    echo "NEW      $key"; changed=$((changed + 1)); continue
  fi
  if cmp -s "$live" "$file"; then echo "same     $key"; continue; fi
  changed=$((changed + 1))
  echo "REPLACE  $key"
  age="$(live_max_age "$SITE_ORIGIN$path")"
  if [[ "$age" != 0 ]]; then
    cached_longer=1
    echo "    CACHED: the live page does not revalidate (max-age $age s); the old page stays visible that long after the upload."
  fi
  if [[ "$ctype" == text/html* ]]; then
    html_text "$live" > "$live.txt"; html_text "$file" > "$live.new.txt"
    diff -u --label "live $path" --label "new $path" "$live.txt" "$live.new.txt" | sed 's/^/    /' || true
    html_loads "$live" | sort > "$live.loads"; html_loads "$file" | sort > "$live.new.loads"
    if ! cmp -s "$live.loads" "$live.new.loads"; then
      echo "    scripts and stylesheets the page loads (- live, + new):"
      diff "$live.loads" "$live.new.loads" | grep '^[<>]' | sed 's/^</    -/; s/^>/    +/' || true
    fi
  else
    diff -u --label "live $path" --label "new $path" "$live" "$file" | sed 's/^/    /' || true
  fi
done < "$objects"
echo
echo "== New asset files under lmctl/assets/ (added beside the old ones): $(wc -l < "$new_assets") =="
sed 's/^/ADD      lmctl\//' "$new_assets"
echo
echo "== Every commit the listed manual sources carry since the docs base revision =="
for source in "${DOC_SOURCES[@]}"; do
  echo "$source"
  git log --format='    %h %ad %s' --date=short "$live_rev..$head_sha" -- "$source"
done
echo "(The template and command pages have no recorded live revision: their diff above is complete.)"
echo
if [[ $cached_longer -eq 0 ]]; then
  echo "Cache: every page to be replaced revalidates on each request (no-cache); no invalidation is needed."
else
  echo "Cache: at least one page above is cached for longer and this script does not invalidate." >&2
fi
if [[ "$mode" == --dry-run ]]; then
  echo "Dry run: $changed object(s) would be written, $(wc -l < "$new_assets") asset file(s) added. Nothing was changed."
  exit 0
fi
if [[ $cached_longer -ne 0 ]]; then
  echo "Not publishing: have the pages marked CACHED invalidated by someone who may, or wait out their max-age. Nothing was changed." >&2
  exit 1
fi

# --- Publish. ---
head_field() { python3 -I -c 'import json,sys; print(json.load(open(sys.argv[1])).get(sys.argv[2]) or "")' "$1" "$2"; }
backup="${BACKUP_DIR:-$HOME/lmctl-site-backups}/team-pages-$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$backup/objects"
restore="$backup/restore.sh"
{
  echo '#!/usr/bin/env bash'
  echo '# Puts back the objects that deploy-team-pages.sh replaced. Added asset files stay; they are unused then.'
  echo 'set -euo pipefail'
  echo 'here="$(cd "$(dirname "$0")" && pwd)"'
} > "$restore"
stage=saving
n=0
while IFS=$'\t' read -r key file ctype cache path; do
  n=$((n + 1))
  saved="$backup/objects/$n"
  if aws s3api head-object --bucket "$S3_BUCKET" --key "$key" --output json > "$saved.head.json" 2> "$saved.head.err"; then
    aws s3api get-object --bucket "$S3_BUCKET" --key "$key" "$saved" > /dev/null
    # Put back with the headers it had, not with the ones written now.
    old_type="$(head_field "$saved.head.json" ContentType)"; old_cache="$(head_field "$saved.head.json" CacheControl)"
    printf 'aws s3api put-object --bucket %q --key %q --body "$here/objects/%s"' "$S3_BUCKET" "$key" "$n" >> "$restore"
    if [[ -n "$old_type" ]]; then printf ' --content-type %q' "$old_type" >> "$restore"; fi
    if [[ -n "$old_cache" ]]; then printf ' --cache-control %q' "$old_cache" >> "$restore"; fi
    printf ' > /dev/null\n' >> "$restore"
  elif grep -q '(404)' "$saved.head.err"; then
    rm -f "$saved.head.json"
    printf 'aws s3api delete-object --bucket %q --key %q > /dev/null  # did not exist before\n' "$S3_BUCKET" "$key" >> "$restore"
  else
    # No access or no connection is not "does not exist": restore.sh would delete a live object.
    cat "$saved.head.err" >&2
    echo "Cannot read $key in the bucket." >&2
    exit 1
  fi
  rm -f "$saved.head.err"
  printf '%s\t%s\n' "$n" "$key" >> "$backup/index.tsv"
done < "$objects"
echo 'echo "Restored. The pages revalidate on each request; no invalidation is needed."' >> "$restore"
echo "Saved the old objects and a restore script in $backup"

stage=assets
# Assets first, so that no page ever names a file that is not there.
while IFS= read -r rel; do
  aws s3 cp "$build/$rel" "s3://$S3_BUCKET/lmctl/$rel" --cache-control "$IMMUTABLE" --only-show-errors
done < "$new_assets"
stage=pages
while IFS=$'\t' read -r key file ctype cache path; do
  aws s3api put-object --bucket "$S3_BUCKET" --key "$key" --body "$file" \
    --content-type "$ctype" --cache-control "$cache" > /dev/null
  echo "wrote    $key"
done < "$objects"
stage=''

# --- Compare the live bytes with what was uploaded. ---
# A new asset address may answer "not found" for a short while: CloudFront keeps an error answer
# for some seconds, and the dry run asked for these addresses. Try for up to two
# minutes, but only once after a mismatch: two minutes for each of some 70 addresses take hours.
live_is() { # URL FILE
  local try
  for try in 1 2 3 4 5 6 7 8 9 10 11 12; do
    if curl -fsS "$1" 2> /dev/null | cmp -s - "$2"; then return 0; fi
    [[ $failed -eq 0 && $try -lt 12 ]] || return 1
    sleep 10
  done
  return 1
}
failed=0
while IFS=$'\t' read -r key file ctype cache path; do
  if live_is "$SITE_ORIGIN$path" "$file"; then echo "live ok  $path"; else echo "MISMATCH $path" >&2; failed=1; fi
done < "$objects"
for page in "${DOC_PAGES[@]}"; do
  if live_is "$SITE_ORIGIN/lmctl/$page" "$build/$page.html"; then echo "live ok  /lmctl/$page"; else echo "MISMATCH /lmctl/$page" >&2; failed=1; fi
done
while IFS= read -r rel; do
  live_is "$SITE_ORIGIN/lmctl/$rel" "$build/$rel" || { echo "MISMATCH /lmctl/$rel" >&2; failed=1; }
done < "$new_assets"
if [[ $failed -ne 0 ]]; then
  echo "Live pages differ from the upload. To go back: bash $restore" >&2
  exit 1
fi
echo "Published and verified. To go back: bash $restore"
