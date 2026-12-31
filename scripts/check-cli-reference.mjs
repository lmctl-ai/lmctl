#!/usr/bin/env node
// Compare docs/manuals/cli-reference.md with the installed lmctl, in both directions.
//
//   node scripts/check-cli-reference.mjs                 the lmctl on PATH
//   LMCTL_BIN=/path/to/lmctl node scripts/check-cli-reference.mjs [--flags] [page.md ...]
//
// It reports
//   1. commands in `lmctl help` that the page never names,
//   2. commands the page names that this lmctl does not have,
//   3. options the page gives a command that the command's own help does not have,
//   4. commands under the page's "Removed commands" heading that this lmctl has again.
// A removed command may be named only under that heading; anywhere else it counts under 2.
// --flags also lists, per command, the options of its help that the page does not
// name. That list is for reading at a release; it does not fail the check.
// Exit 0: nothing under 1 to 4. Exit 1: something is listed. Exit 2: lmctl cannot be read.
//
// Only help texts are read: `lmctl help` and `lmctl X --help`. No team is made, no
// provider is started. Run it at every lmctl release, with that release.

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const listFlags = args.includes('--flags');
const pages = args.filter((a) => !a.startsWith('--'));
if (pages.length === 0) pages.push(join(root, 'docs/manuals/cli-reference.md'));
const bin = process.env.LMCTL_BIN || 'lmctl';

function lmctl(...argv) {
  const r = spawnSync(bin, argv, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  if (r.error) {
    console.error(`cannot run ${bin}: ${r.error.message}`);
    process.exit(2);
  }
  return { status: r.status, text: `${r.stdout}${r.stderr}` };
}

// 1. What the CLI has: the command rows of `lmctl help`. A row is two spaces, a name,
// then its verbs or its description. The examples above and below the lists are not rows.
const help = lmctl('help').text;
const version = lmctl('--version').text.trim();
function section(from, to) {
  const start = help.indexOf(from);
  const end = help.indexOf(to, start);
  if (start < 0 || end < 0) {
    console.error(`unrecognized lmctl help layout: no "${from}" ... "${to}"`);
    process.exit(2);
  }
  return help.slice(start, end);
}
const rows = section('Onboarding:', 'Partial input') + section('\nlmctl.ai', "Run 'lmctl help");
const cliCommands = new Set([...rows.matchAll(/^ {2}([a-z][a-z0-9-]*)\s/gm)].map((m) => m[1]));
if (cliCommands.size < 10) {
  console.error('unrecognized lmctl help layout: fewer than 10 commands found');
  process.exit(2);
}

const helpTexts = new Map();
function helpOf(...words) {
  const key = words.join(' ');
  if (!helpTexts.has(key)) helpTexts.set(key, lmctl(...words, '--help'));
  return helpTexts.get(key);
}
// A command that `lmctl help` does not list still exists when its own help starts
// with its usage (logout). A warning, "unknown command", "retired" or "removed" does not.
function existsUnlisted(name) {
  const first = helpOf(name).text.split('\n').find((l) => l.trim()) || '';
  return new RegExp(`^usage:\\s+lmctl ${name}\\b`, 'i').test(first.trim());
}

// 2. What the page names: every `lmctl WORD` in a code block or in inline code.
// A teamfile, a path, a session id in <>, a URL or a provider/model is not a WORD.
const GLOBAL_FLAGS = new Set(['--db', '--debug', '--non-interactive', '--help', '--version', '--web']);
const NOT_COMMANDS = new Set(['help']);
const uses = []; // { page, line, command, sub, flags }
const removed = []; // { page, line, command }: named under "Removed commands"
const flagsOnPage = new Set();
for (const page of pages) {
  const lines = readFileSync(page, 'utf8').split('\n');
  let fenced = false;
  let inRemoved = false;
  lines.forEach((text, i) => {
    if (!fenced && /^#{1,6}\s/.test(text)) inRemoved = /^#{1,6}\s+Removed commands\s*$/.test(text);
    if (/^\s*```/.test(text)) {
      fenced = !fenced;
      return;
    }
    const spans = fenced ? [text] : [...text.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
    for (const span of spans) {
      for (const f of span.matchAll(/(?<![\w-])--[a-z][a-z0-9-]*/g)) flagsOnPage.add(f[0]);
      const tokens = span.trim().split(/\s+/);
      tokens.forEach((token, at) => {
        if (token !== 'lmctl') return;
        let j = at + 1;
        while (tokens[j] && tokens[j].startsWith('--')) j += tokens[j] === '--db' ? 2 : 1;
        const command = tokens[j];
        if (!command || !/^[a-z][a-z0-9-]*$/.test(command) || NOT_COMMANDS.has(command)) return;
        // In that section the first cell of a table row names what is gone; the second names what to use.
        if (inRemoved && text.indexOf('|', 1) > text.indexOf(span)) {
          removed.push({ page: relative(root, page), line: i + 1, command });
          return;
        }
        const rest = [];
        for (let k = j + 1; k < tokens.length && tokens[k] !== 'lmctl' && !/^[|&;>]/.test(tokens[k]); k++) rest.push(tokens[k]);
        uses.push({
          page: relative(root, page),
          line: i + 1,
          command,
          sub: rest[0] && /^[a-z][a-z-]*$/.test(rest[0]) ? rest[0] : null,
          flags: rest.map((t) => (t.match(/^\[?(--[a-z][a-z0-9-]*)/) || [])[1]).filter(Boolean),
        });
      });
    }
  });
}

const pageCommands = new Set(uses.map((u) => u.command));
const missingOnPage = [...cliCommands].filter((c) => !pageCommands.has(c)).sort();
const missingInCli = new Map();
const unlisted = new Set();
for (const u of uses) {
  if (cliCommands.has(u.command)) continue;
  if (existsUnlisted(u.command)) {
    unlisted.add(u.command);
    continue;
  }
  if (!missingInCli.has(u.command)) missingInCli.set(u.command, []);
  missingInCli.get(u.command).push(`${u.page}:${u.line}`);
}

// 3. Options: each one the page puts after `lmctl X` must be in the help of X, or of
// its verb (`lmctl terminal screen --help`).
const hasFlag = (text, flag) => new RegExp(`(?<![\\w-])${flag}(?![\\w-])`).test(text);
const wrongFlags = [];
for (const u of uses) {
  if (missingInCli.has(u.command)) continue;
  for (const flag of u.flags) {
    if (GLOBAL_FLAGS.has(flag) || hasFlag(helpOf(u.command).text, flag)) continue;
    if (u.sub && hasFlag(helpOf(u.command, u.sub).text, flag)) continue;
    wrongFlags.push(`${u.page}:${u.line}  lmctl ${u.command}${u.sub ? ` ${u.sub}` : ''} ${flag}`);
  }
}

// 4. A command listed as removed must be gone: no row in lmctl help and no usage of its own.
const back = removed.filter((r) => cliCommands.has(r.command) || existsUnlisted(r.command));

console.log(`${version}: ${cliCommands.size} commands in lmctl help; ${pageCommands.size} command names on ${pages.map((p) => relative(root, p)).join(', ')}`);
console.log(`\nIn lmctl help, not on the page: ${missingOnPage.length ? '' : 'none'}`);
for (const c of missingOnPage) console.log(`  ${c}`);
console.log(`\nOn the page, not in this lmctl: ${missingInCli.size ? '' : 'none'}`);
for (const [c, where] of [...missingInCli].sort()) console.log(`  ${c}  (${where.join(', ')})`);
console.log(`\nOptions on the page that the command's help does not have: ${wrongFlags.length ? '' : 'none'}`);
for (const w of wrongFlags) console.log(`  ${w}`);
console.log(`\nListed as removed on the page, but in this lmctl: ${back.length ? '' : 'none'}`);
for (const r of back) console.log(`  ${r.command}  (${r.page}:${r.line})`);
if (unlisted.size) console.log(`\nOn the page, with a help of their own, but no row in lmctl help: ${[...unlisted].sort().join(', ')}`);

if (listFlags) {
  console.log('\nOptions in a command\'s help that the page does not name (for reading, not a fault):');
  for (const c of [...cliCommands].sort()) {
    const all = new Set([...helpOf(c).text.matchAll(/(?<![\w-])--[a-z][a-z0-9-]*/g)].map((m) => m[0]));
    const absent = [...all].filter((f) => !flagsOnPage.has(f) && f !== '--help').sort();
    if (absent.length) console.log(`  ${c}: ${absent.join(' ')}`);
  }
}

const faults = missingOnPage.length + missingInCli.size + wrongFlags.length + back.length;
console.log(faults ? `\nFAIL: ${faults} difference(s)` : '\nOK: the page and lmctl name the same commands');
process.exit(faults ? 1 : 0);
