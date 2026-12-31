# Deploying lmctl.com

This repository is the source of **lmctl.com** — the homepage plus the
Docusaurus documentation site published to `lmctl.com/lmctl/` via S3 +
CloudFront. It also hosts the runnable assets at `lmctl.com/workflows/`,
`lmctl.com/skills/`, `lmctl.com/examples/`, and the lmprobe static manual at
`lmctl.com/lmprobe/`.

## Develop the docs locally

```bash
npm ci
npm run start
```

## Build

```bash
npm ci
npm run build
```

The static artifact is written to `build/` with Docusaurus `baseUrl` set to
`/lmctl/`.

## Build the TeaVM demo

Canonical sources and browser integration tests are in
`github.com/lmctl-ai/lmteavm`. Install lmcode-java, install the public compiler
package, then override its output directory:

```bash
(cd /path/to/lmcode-java && mvn install)
npm install --prefix /tmp/lmteavm-compiler @lmctl-ai/lmctl@0.2.482
LMCODE_COMPILER_MODULE=/tmp/lmteavm-compiler/node_modules/@lmctl-ai/lmctl/dist/dsl.js \
  mvn -f /path/to/lmteavm/pom.xml -Ddemo.output="$PWD/tools/lmteavm" clean package
```

The web assets and generated JavaScript are copied to `tools/lmteavm/`. The tools
publisher serves the demo at `/tools/lmteavm/demo.html` and the LLM quick
reference at `/tools/lmteavm/`. Commit the regenerated assets with documentation
changes. The raw demo page uses the restricted demo role; documentation pages
retain the normal decoration and content contract.

## Build the lm3d demo

Canonical Java 3D sources and browser integration tests are in
`github.com/lmctl-ai/lm3d`. Install Java 21, lmcode-java at the pinned runtime
commit, and the exact public LMCode compiler, then override the output directory:

```bash
(cd /path/to/lmcode-java && git checkout b88d3401ee10210a0a6583991d6a81427d5f112a && mvn -DskipTests install)
npm install --prefix /tmp/lm3d-compiler @lmctl-ai/lmctl@0.2.482
LMCODE_COMPILER_MODULE=/tmp/lm3d-compiler/node_modules/@lmctl-ai/lmctl/dist/dsl.js \
  mvn -f /path/to/lm3d/pom.xml -Ddemo.output="$PWD/tools/lm3d" clean package
```

The tools publisher serves `/tools/lm3d/demo.html` and the LLM quick reference at
`/tools/lm3d/`. Commit the generated TeaVM JavaScript and static assets with the
documentation changes.

## Deploy

| Target | Script |
| --- | --- |
| Full deployment (all surfaces below) | `./scripts/deploy.sh` |
| Docs (`/lmctl/`) | Included in `deploy.sh` |
| Homepage (root) | `./scripts/deploy-homepage.sh` (also in `deploy.sh`) |
| lmprobe static manual (`/lmprobe/`) | `./scripts/deploy-lmprobe.sh` |
| HTML-only skills (`/skills/`) | `./scripts/deploy-skills.sh` (also in `deploy.sh`) |
| Hello examples (`/helloexample/`) | Included in `deploy.sh` |
| Templates (`/templates/`) | Included in `deploy.sh` |
| LMScript commands (`/lmscript/commands/`) | Included in `deploy.sh` |
| Example configs (`/examples/`) | `./scripts/deploy-examples.sh` (mirrored from lmctl-src) |
| Quickrun catalog (`/quickrun/`) | `./scripts/deploy-quickrun.sh` (also in `deploy.sh`) |
| Historical workflow catalog (`/workflows/`) | `./scripts/deploy-workflows.sh` (retired mirror target) |
| Tool pages (`/tools/`, new) | `./scripts/deploy-tools.sh` only — **not** part of `deploy.sh` |

The production defaults target `s3://lmctl-website-prod/` and CloudFront
distribution `E1GKUWTM93U7IV`. Operators can override either target with env
vars:

```bash
S3_BUCKET=<bucket> CF_DISTRIBUTION_ID=<distribution-id> ./scripts/deploy.sh
```

`scripts/deploy.sh` syncs the docs artifact to `s3://$S3_BUCKET/lmctl/`, sets
long-lived immutable caching for hashed `assets/*`, sets no-cache headers for
HTML and `sitemap.xml`, and invalidates `/lmctl/*`. The `deploy-workflows.sh` /
`deploy-examples.sh` scripts mirror their content from the canonical lmctl-src
repo and sync it under the matching prefix.

`scripts/deploy-lmprobe.sh` publishes the lmprobe static manual to
`s3://$S3_BUCKET/lmprobe/` and invalidates `/lmprobe` plus `/lmprobe/*`. Its
default source is the `site/` directory of the public lmprobe repo
(`../lmprobe/site`; the repo root also holds the Rust source and is never
uploaded), with `../lmprobe/LICENSE` and `../lmprobe/ATTRIBUTION.md` copied
when present. The script refuses a source directory that contains `Cargo.toml`
or `crates/`. Override the
bundle with `LMPROBE_SITE_DIR=/path/to/site` and the metadata root with
`LMPROBE_REPO_DIR=/path/to/lmprobe`. Use `DRY_RUN=1` to preview the scoped S3
sync without invalidating CloudFront. Hidden files such as `.git/` are stripped
from the staging tree before upload.

## Automatic static publishing

Pushes to main affecting tools, skills, migration notices, homepage, deploy scripts,
tooling or the static workflow run `.github/workflows/deploy-static.yml`. There is
no approval gate. The workflow checks tools, skills and memory plus their selftests,
then uses GitHub OIDC for `arn:aws:iam::254332045686:role/lmctl-website-deploy`.
Checkout credentials are not persisted; actions are SHA-pinned. Dispatch publishes
all three areas; pushes select areas from the push range. The existing full manual
workflow remains available. Both use `site-deploy` concurrency without cancellation.

The independent scripts `deploy-tools.sh`, `deploy-skills.sh` and
`deploy-homepage.sh` do not need a Docusaurus build. `DRY_RUN=1` reads S3 and the
CDN, and prints proposed uploads, deletions and exact invalidation paths without
writes, invalidations or polling. To run locally:

```sh
export AWS_PROFILE=lmctl-website-deploy
DRY_RUN=1 bash scripts/deploy-tools.sh
bash scripts/deploy-tools.sh
bash scripts/deploy-skills.sh
bash scripts/deploy-homepage.sh
bash scripts/tools/verify-live.sh
```

The shared Python transport (`scripts/tools/static-site.py`) compares local MD5
with S3 ETag and checks MIME/cache metadata, then uploads only changed objects via
PutObject. It uses exact keys, including trailing-slash index aliases. HTML and
notices are `no-cache, max-age=0, must-revalidate`; CSS/images have a one-day cache.
README, hidden files and tool templates are excluded. Homepage files are copied
individually, never root-synced or root-deleted. Each area publishes a deterministic
`deploy-manifest.json` (homepage's is under assets/). Only obsolete keys owned by
a previous manifest can be deleted. Out-of-band files are preserved.

Invalidations include uploaded/deleted paths AND paths whose live bytes or headers
still differ from the repo after syncing, even if S3 was already current. The root
alias `/` is checked too. Homepage directory indexes such as `levels/index.html`
also publish and verify the exact `levels` and `levels/` keys.
The publisher polls only differing paths for about five minutes and re-invalidates
remaining differences once halfway through. It does not require GetInvalidation.
CI runs `verify-live.sh --repair-cdn` for the same targeted repair/poll on any
remaining live mismatches (AWS credentials required); plain `verify-live.sh`
remains read-only and immediately reports differences. No IAM edits are made.
Live verification compares every managed file/alias byte-for-byte, including Content-Type and
Cache-Control. It detects missing/extra entries in the published inventories and
hash differences. HTTP cannot enumerate unlinked, unmanaged bucket objects;
those are outside the inventory and are not deleted or claimed as verified.

`SITE_ORIGIN=https://other.example bash scripts/tools/verify-live.sh` checks any
HTTP(S) origin (no AWS credentials). Optional arguments select `tools`, `skills`
and/or `homepage`. The live HTML is parsed by `live-links.lms` running the locked
lmhtml binary, not a hand-written tokenizer. It follows links/images and checks
anchors, expanding tools/skills pages and homepage links while ignoring external
origins. Referenced pages on other hosted sections are checked but not recursively
crawled. Production absolute lmctl.com URLs are remapped to the selected origin.

## CloudFront constraints for prefix behaviors

- Origin Path must be empty. Objects already live under the `lmctl/` key prefix;
  setting Origin Path to `/lmctl` double-prefixes requests and returns 404. The
  same rule applies to `lmprobe/` and `internal/lmctl/` objects.
- The production viewer-request CloudFront Function is `lmctl-www-redirect`,
  with source in `infra/lmctl-www-redirect.js`. It keeps the existing
  `www.lmctl.com` → apex redirect, adds `/lmctl/*` and `/lmprobe/*` clean-URL
  resolution, and rewrites bare `/internal/lmctl` to
  `/internal/lmctl/index.html`. The source now also routes `/tools/*`
  (`/tools` → `/tools/index.html`, `/tools/<tool>` → `/tools/<tool>/index.html`,
  deeper extensionless pages → `.html`, trailing slash → 301 slashless) and
  301s `/skills/durable-memory.html` to `/skills/agents-durable-memory.html`;
  publishing those changes is an admin deployment step. Index aliases work before and after it;
  the static workflow never publishes the function. Test: `node tests/infra/lmctl-www-redirect.test.mjs`. lmprobe assets are written with `/lmprobe/...`
  absolute URLs, so no Origin Path is needed. The function does not implement
  404 handling.

Rollback source for the prior LIVE function is kept in `.rollback/`. To roll
back the function, update DEVELOPMENT with the saved source, then publish the
returned ETag:

```bash
aws cloudfront update-function \
  --name lmctl-www-redirect \
  --if-match <current-ETag> \
  --function-config Comment="301 redirect www.lmctl.com to lmctl.com",Runtime=cloudfront-js-2.0 \
  --function-code fileb://.rollback/lmctl-www-redirect.LIVE.js

aws cloudfront publish-function \
  --name lmctl-www-redirect \
  --if-match <rollback-update-ETag>
```

## 404 strategy

Docusaurus emits `build/404.html`; confirm it is present before deploy. The
runtime 404 strategy is topology-dependent and deferred to the operator's
CloudFront decision:

- Dedicated docs distribution: use distribution-level custom error responses
  for 403/404 to `/lmctl/404.html`, with response code 404.
- Shared `/templates/` distribution: use Lambda@Edge origin-response on the
  `/lmctl/*` behavior to map both S3 403 and 404 responses to `/lmctl/404.html`
  and force the final response status to 404. Distribution-level custom error
  responses are distribution-wide and would affect the `/templates/` co-tenant.

## Quickrun catalog

`quickrun/*.lms` are website-owned, self-contained task scripts. Add a script with
an initial `// description: ...` comment, then run `node scripts/build-quickrun.mjs`
to regenerate both indexes. Publish with `bash scripts/deploy-quickrun.sh`.
It uploads only `/quickrun` assets, sets correct HTML/plain-text content types,
and waits for invalidation of that prefix before checking the public bytes. The CLI fetches `index.txt` and named scripts live;
adding samples using existing LMScript APIs does not need a new lmctl release.
The samples do not read a properties file. Each declares its roles in leading
`// autorun-role: NAME provider=... model=...` comments and uses `@role(NAME.provider)`
and `@role(NAME.model)`; lmctl 0.2.374 or newer fills these in, and each sample
starts with a guard that tells older clients to update. Format commands with `cmd_render`.
Keep remote samples self-contained; relative imports are for local scripts.

### Publishing a few pages without the full deployment

`scripts/deploy-team-pages.sh` publishes a fixed list of objects and nothing else: the
manual pages `cli-reference`, `teamfile-format` and `install-first-run`, the five
templates with their index page, and the command library index with `plan.txt`. Use it
as the pattern when a few pages must go live and the full `scripts/deploy.sh` (whole of
main, `--delete` under `/lmctl/`) would publish too much.

```sh
bash scripts/deploy-team-pages.sh --dry-run   # no AWS access needed; changes nothing
bash scripts/deploy-team-pages.sh --publish   # aws CLI with the deploy profile
```

The dry run prints every object it would write with a text diff against the live
page, the scripts and stylesheets a page loads when they differ, the asset files it
would add, and every commit the listed manual sources carry since the docs base
revision. Read it before publishing: a listed page goes live whole, including changes
other than the one you came for. The manual pages are built from the docs base revision
(`DOCS_BASE_REV` in the script) with only the listed sources replaced, so other
unpublished docs changes stay out. `/lmctl/sourceRevision.json` is not that revision:
it still names a commit of 2026-09-30, while the docs were last published on
2026-12-04. The script therefore first checks that every other page of its build reads
like the live page and stops if not. `--publish` saves each replaced object and a
`restore.sh` under `~/lmctl-site-backups/` (`BACKUP_DIR` overrides), uploads, and compares
the live bytes. It never deletes and never invalidates CloudFront, so a role that may only
write the bucket is enough: the pages it replaces are served with `no-cache, max-age=0,
must-revalidate`, which the script checks on the live objects first. It refuses to publish
a page that is cached for longer, and it publishes only what is on `origin/main`: run it from
an up-to-date `main`. `restore.sh` puts the old bytes and headers back. If a run stops in the
middle, the message says what was written; after a second run keep the first `restore.sh`,
only that one holds the old pages.

Before deploying, use the candidate or current CLI to run the bundled sample
regressions with mock providers (no AI calls):

```sh
LMCTL_BIN=/absolute/path/to/lmctl node scripts/test-quickrun.mjs
```

The test checks catalog/index consistency, that every sample declares and uses its
roles and carries the version guard, and exercises `solo`, `review` and `hello` in
isolated workspaces, including existing-file preservation. It runs copies with the
roles filled in for the stand-in provider, so no real provider starts even where one
is installed. Add appropriate
coverage when publishing a new sample with a different contract.

Skills are HTML only. `build:skills` decorates HTML and generates the grouped
HTML index; it does not export another format. Publish `skills/*.html` with
`text/html; charset=utf-8`, including the `/skills/lmctl-lead.html` alias.
The checked-in one-paragraph notices in `skills-moved/*.md` are deployed at old
skill URLs with `text/plain; charset=utf-8`. They contain only a move notice,
not skill content, and the operator will remove them after one release cycle.
The three index keys (`skills`, `skills/`, `skills/index.html`) remain unchanged.
No CloudFront change is needed. Builds/checks never deploy.

## CLI reference against the installed lmctl

At every lmctl release, compare `docs/manuals/cli-reference.md` with that release:

```sh
LMCTL_BIN=/absolute/path/to/lmctl npm run check:cli-reference
LMCTL_BIN=/absolute/path/to/lmctl node scripts/check-cli-reference.mjs --flags
```

Without `LMCTL_BIN` it uses the `lmctl` on `PATH`. It reads only `lmctl help` and each
`lmctl X --help`, starts nothing, and lists: commands of `lmctl help` the page does not
name, commands the page names that lmctl does not have, options the page gives a command
that its help does not have, and commands under the page's "Removed commands" heading
that exist again. Exit 0 means none of these. `--flags` adds, for reading, the options
of each help that the page does not name. Other pages can be given as arguments; the
check is not part of a workflow, because CI has no pinned lmctl release.

## Install rules (/install/)

lmctl reads `https://lmctl.com/install/v0/latest.json` and the `rules-N.dslb` it names, to
learn what to install. The files are made in the lmctl source repository (its
`install-rules/README.md`) and copied here into `install/v0/`: `latest.json` and every
`rules-N.dslb`, nothing else. Keep the earlier numbers in the folder.

```sh
python3 scripts/tools/test-install-area.py     # simulated bucket; no AWS, no network
DRY_RUN=1 bash scripts/deploy-install.sh       # reads S3 and the live site, writes nothing
bash scripts/deploy-install.sh
```

`install` is an area of `scripts/tools/static-site.py`, but it is published only by this
script: a `deploy-static` dispatch, a push and a plain `verify-live.sh` leave it out.
These rules decide what every computer installs, so they go out by a deliberate step,
after someone other than the author has read the change. What the area does:

- Only `install/vN/latest.json` and `install/vN/rules-N.dslb` are accepted; any other
  file in `install/` stops the run before anything is read from AWS (a `README.md`
  directly in `install/` is skipped).
- `latest.json` must fit the rules file beside it: form, number, file name, size, sha256.
- `latest.json` and the area's `install/deploy-manifest.json` are served with
  `no-cache, max-age=0, must-revalidate`; a numbered file with
  `public, max-age=31536000, immutable` and `application/octet-stream`.
- A numbered file is never overwritten: other bytes under a published name stop the run,
  and a new one is written with `If-None-Match: *`, so S3 refuses it when an object is
  already there. Changed rules need a new number.
- Nothing is deleted. A numbered file that is no longer in the folder stays published.
- The published `latest.json` is read from S3 before anything is written, also in a dry
  run. The run stops when the published number is higher than the checkout's (unless the
  checkout takes it back and lists it as withdrawn), when the same number has other
  content, when the checkout's number is published as withdrawn, when the checkout lacks
  a published withdrawn number, or when the published file cannot be read. It may be
  absent only while nothing of that form is published, or after a first publication that
  stopped before `latest.json`: then every object there must be a numbered file of this
  checkout with the same bytes, and the run can be repeated. So an old checkout cannot move
  the rules back: update it first.
- The numbered files are uploaded first, `latest.json` after them, the manifest last.
- It lists and writes keys under `install/` only, and invalidates only `/install/` paths.

To check the live files afterwards: `bash scripts/tools/verify-live.sh install`.
The role needs to list the bucket with the prefix `install/` and to get and put objects
under `install/*`, plus the invalidation it already uses. Whether the publishing role's
policy covers that prefix is not recorded in this repository; ask the administrator
before the first publication, and do not change the policy as part of a deploy.

