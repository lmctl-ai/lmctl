---
title: Teamfile Format
sidebar_position: 1.5
---

# Teamfile format

A teamfile is a plain text roster with one `_AGENT_` line per agent. Create a
team, then send its first prompt:

```sh
lmctl team shop --agent Lead:claude:claude-haiku-5-5 --agent Coder:codex:gpt-6-luna --yes
lmctl prompt shop/shop.lmctl Lead "hello"
```

`lmctl team` (lmctl 0.2.549 or newer; see
[Install lmctl](../tutorials/install-first-run.md#install-lmctl)) writes the
teamfile into the folder and names it after the folder: `shop/shop.lmctl`.
The first prompt starts Lead and saves its session ID in the teamfile. Coder
starts on its own first prompt or terminal. To start all missing sessions
ahead of time, run `lmctl seed shop/shop.lmctl` after creating or editing the file.

## Edit: what's in the file

Older teamfiles can also use `_MEMBER_` to declare agents. Ordinary text — headers, blank lines, notes to yourself — is free-form and isn't
parsed, so you can write yourself reminders or instructions to the Lead
anywhere outside an agent line.

Two exceptions aren't silently ignored: a line starting with `_SESSION_` is
the retired legacy member prefix and is a hard parse error (rename it to
`_AGENT_`), and any `{{...}}`-style placeholder left in the file triggers a
warning — it usually means a template file was used without filling it in
first.

### The `_AGENT_` line

A member line looks like this:

```
_AGENT_ alias=Coder provider=claude model=claude-haiku-5-5
```

It's a space-separated list of `key=value` pairs. Wrap a value in double
quotes if it contains spaces (`sessiondir="backend tools"`); otherwise quotes
aren't needed.

| Field | Required? | What it means |
| --- | --- | --- |
| `alias` | yes | The name you'll call this member by — `Lead`, `Coder`, `Reviewer`, anything. Must be unique within the file. |
| `provider` | yes | Which AI provider CLI runs this member. See the list below. |
| `model` | no | A specific model for that provider, e.g. `model=claude-haiku-5-5`. Leave it out to use the provider's default. |
| `effort` | no | A reasoning-effort/tier variant, for providers that support one. |
| `sessionid` | no | Omit this field for a new member. Its first prompt, first terminal, or an explicit seed saves the provider session ID. |
| `sessiondir` | no | Run this member from a different directory than the teamfile's own directory. |

**`teamfile=` is deprecated — don't use it for new work.** It used to be a
`provider=` alternative that wired a member up as a pointer to another
team's Lead. That's no longer necessary: [cross-team calls](./teams-connect)
now work automatically at runtime — any team's Lead can call any member of
any other team directly, with no declaration in either teamfile. `lint`
warns if it finds `teamfile=` still in use.

**Valid `provider=` values**: `claude`, `codex`, `copilot`,
`opencode`, `qwen`, `agy`, `kimi`, `dsh`, `hermes`, `pi`, `lmplayer`.

### Adding a member

Append a line with a unique alias and omit `sessionid=`. For example:

```
_AGENT_ provider=codex alias=QA model=gpt-6-luna
```

Run `lmctl lint shop/shop.lmctl`, then `lmctl prompt shop/shop.lmctl QA "hello"`.
Use `lmctl models PROVIDER` to look up model IDs for Claude, Codex, agy and
Kimi. For agy, include the effort suffix. For OpenCode, use the full
`provider/model` ID from `opencode models`, such as `opencode/big-pickle`.

### Removing a member

Delete the line. That's the whole procedure — there's nothing else to clean
up elsewhere.

### Renaming or reassigning a member

Edit the `alias=` or `provider=` value in place. If you change `provider=`
for a member that already has a `sessionid=`, delete the `sessionid=` too —
it belongs to the old provider's session and won't work with a different one.
Update `model=` for the new provider. The next prompt or terminal starts a fresh session.

### A full example

```
# Backend team
# Lead plans and delegates. Coder implements. Reviewer checks the Coder's
# work before anything ships.

_AGENT_ alias=Lead     provider=claude
_AGENT_ alias=Coder    provider=codex model=gpt-6-luna
_AGENT_ alias=Reviewer provider=claude
```

## Lint the teamfile

```
lmctl lint shop/shop.lmctl
```

`lint` checks the file's syntax and, where it can, validates provider/model
names against a known catalog. Run it after editing the roster to catch typos
before starting a provider session.

Output looks like this:

```
notice: checking teamfile and models ...
warning: [Lead] model "not-a-real-model-xyz" is unknown to the lmprice catalog for provider "claude" (214 known) -- not necessarily wrong: may be a model too new for lmprice to have published yet, or a typo. A matching lmprice catalog/alias entry would resolve this; lint cannot otherwise confirm whether claude accepts it.
notice: 0 errors, 1 warning
ok
```

**Warnings are advisory — `lint` always exits `0` when the only findings are
warnings**, no matter how many. A warning means "this might be wrong"
(usually a model name lint doesn't recognize), not "this is broken" — the
provider may accept it anyway, and lint's own catalog can be stale.

**Errors are different, and `lint` exits `1`.** Most mean the file itself is
malformed:

```
notice: checking teamfile and models ...
error: Lead: Invalid provider "cladue"
notice: 1 error, 0 warnings
```

An error like this means fix the file before doing anything else with it —
a typo'd `provider=`, a duplicate `alias=`, a line lint couldn't parse at
all. Fix what it names and run `lint` again.

Lint also reports an error when it recognizes a model but finds that it belongs
to a different provider. Check the member's `provider=` and `model=` together.

## Start a member on demand or seed the team

To start just Lead, send a prompt or open its terminal:

```sh
lmctl prompt shop/shop.lmctl Lead "hello"
lmctl terminal shop/shop.lmctl:Lead
```

To prepare all members with missing sessions in advance:

```sh
lmctl seed shop/shop.lmctl
```

Seeding makes a real provider call for each member that needs a session and
saves its `sessionid=` and resolved `sessiondir=`. Members with existing
sessions keep them. If a member has no explicit `model=`, seed records the
provider's selected model when it can identify it.

See the [CLI reference](./cli-reference) for the full command set, and
[Concepts & glossary](./concepts-glossary) for the bigger picture of
teamfiles, teams, and members.
