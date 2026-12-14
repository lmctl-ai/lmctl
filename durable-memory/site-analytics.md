---
title: Site analytics - the shared /site.js
summary: Every public page of lmctl.com loads one same-origin script, /site.js, copied from github.com/lmctlhq/lmsite. It carries Google Analytics 4 today and any future site-wide behavior. Skills pages are excluded on purpose.
---

# Site analytics - the shared /site.js

lmctl.com measures page views with Google Analytics 4 through one shared script, /site.js. The source of truth is the private repository lmctlhq/lmsite (site.js, test/, scripts/sync.sh). The same file serves lmscript.io, lmnature.com, lmmol.com, neochart.com and egtry.com; it chooses the measurement id from the host name. Add future site-wide features there, not in individual pages. Since version 2 it also forwards a moved page: meta name="lmsite-redirect" content="/new/path" (same-site paths only).

## What the script does

- Looks up the host in a small table and does nothing for an unknown host, so localhost and preview URLs send no data.
- Skips visitors whose browser sends Do Not Track or Global Privacy Control.
- Reports the origin and path only: no query, no hash (hash-routed apps opt in), no referrer, and no ad signals.
- Loads Google's gtag from googletagmanager.com. That needs the CloudFront Content-Security-Policy below.

## lmctl.com setup

| Item | Value |
| --- | --- |
| Analytics account | www.egtry.com (25290142) |
| Property | lmctl.com, 567290032 |
| Web stream | https://lmctl.com, 16475968251 |
| Measurement id | G-N75P1M445L |
| Script URL | https://lmctl.com/site.js (file: homepage/site.js, published with the homepage area) |

The measurement id is public. The script is a plain file, not content-hashed, so editing it updates every page without re-uploading them. Copy a new version from lmsite with scripts/sync.sh into homepage/site.js and publish the homepage area.

## Where the script tag comes from

- Tools pages: scripts/tools/template.html carries a deferred script tag for /site.js after the stylesheet link, so npm run decorate:tools writes it into every generated tools page. decorate --check verifies the heads.
- The tools content contract in scripts/tools/check.lms allowed only /tools/lmctl-copy.js; it now also allows /site.js. The tests/tools/script*.html fixtures carry the new message.
- Homepage, levels, lmscript tutorials, templates, helloexample, autorun, lmscript commands and quickrun pages have the tag in the head. scripts/build-quickrun.mjs writes it for the generated quickrun page.
- Docusaurus (/lmctl/) loads it through the scripts list in docusaurus.config.ts.
- Skills pages do NOT load it. The skills contract (npm run check:skills) forbids any script, because skills are plain HTML for agents. Do not add the tag there. One exception: the short page left at a renamed skill's old URL carries meta name="lmsite-redirect" and this script, so browsers are forwarded; the checker allows the tag only with that meta, and scripts/tools/skills.lms writes both.
- The lmprobe manual (/lmprobe/) comes from another repository and is not covered here.

## Content-Security-Policy

The CSP is sent by CloudFront (response headers policy b418b3eb-e3c9-4e79-94ab-d3400692ddbc, distribution E1GKUWTM93U7IV), not by the pages. It now allows exactly: script-src https://www.googletagmanager.com; connect-src https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com; img-src https://*.google-analytics.com https://*.googletagmanager.com. It was applied with the AWS admin profile on 2026-12-04; it is not in Terraform in this repository.

## Not changed on purpose

neochart.com has millions of pages and already has working Analytics, so it was not converted; re-uploading it would cost money. Properties that already work (egtry.com, lmmol.com, neochart.com, lmctl.ai) keep their own code. lmctl.ai has its own analytics.js and excludes account pages.

## Status and checks

- Publishing is manual: see publishing.md. A dispatch of deploy-static publishes main as it is.
- A deploy-static run on 2026-12-04 failed at check:memory with index drift. Run npm run build:memory-index after editing notes, then npm run check:memory.
- npm run check:tools needs ffprobe locally; the tools self-test reports one failure (bad-anchor.html) that predates this work.
- Verify after publishing: open a page in a normal browser and watch Analytics Realtime for the lmctl.com property, or check that https://lmctl.com/site.js returns 200 and a page contains the script line.
