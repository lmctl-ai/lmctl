---
title: CLI Reference
sidebar_position: 2
---

# CLI reference

`lmctl` is a local command-line tool. It runs on your machine and works
directly against your local lmctl state DB, normally under `~/.lmctl/`.
Provider CLIs still use their own configured services when they run model
turns. The commands for lmctl.ai (`login`, `site`, `remote`, `upload` and
others) are used only when you sign this machine in.

This page lists every command of `lmctl help`, checked against lmctl 0.2.552.
The help of the installed version is the authority:

```bash
lmctl help
lmctl help prompt
lmctl prompt --help
```

`lmctl audit` and `lmctl state` have no help page of their own; their usage is
given below.

## General form

```text
lmctl [--db PATH] [--debug] [--non-interactive] <command|target> [args]
```

Missing information is asked for in the terminal. `--non-interactive` turns the
questions off, and `--json` implies it. Put global flags before the command.

- `--db PATH` uses a specific database file.
- `--debug` writes verbose diagnostics to `~/.lmctl/debug-*.log`, not to the
  terminal. For `lmctl script` and `lmctl autorun` put it before the script
  name; later arguments belong to the script.

## Create a team and talk to an agent

`lmctl team` needs lmctl 0.2.549 or newer; see
[Install lmctl](../tutorials/install-first-run.md#install-lmctl) for how to get it.

```bash
lmctl models
lmctl team ./backend --agent Lead:codex --yes
lmctl team add ./backend --agent Reviewer:claude
lmctl prompt ./backend/backend.lmctl Lead "hello"
```

`lmctl team FOLDER` writes the teamfile `FOLDER/FOLDER.lmctl`, named after the
folder, with one `_AGENT_` line per `--agent NAME:PROVIDER[:MODEL]`. Without a
model the provider chooses one; `--yes` also accepts a model that is not in the
provider's list. `lmctl team add` adds an agent to an existing team. Without
`--agent`, both ask their questions in the terminal (`--typed`: with typed
answers instead of lists). `--dry-run` shows the change and writes nothing;
`--json` prints the result as JSON and needs `--agent`.

Saving starts no agent: the first `lmctl prompt` to an agent starts it. A
provider that is installed but not signed in is refused with exit code 1 and
nothing is written; sign in to that provider and run the same command again.
Exit codes of `lmctl team`: 0 done, 1 not possible now, 2 wrong command, 130
stopped.

`lmctl teams [--json]` lists the teams registered in lmctl, with name and
teamfile path.

## Onboarding samples

```bash
lmctl autorun
lmctl autorun lmdraw_solo
lmctl autorun --save-only ./my-script.lms
lmctl hello
lmctl hello claude
```

`lmctl autorun [--save-only] [example|url|file.lms] [script arguments...]`
lists the curated hosted scripts, or runs one. It checks the providers a script
declares and can adapt the script to the providers installed here;
`--save-only` saves that mapping to a numbered `.lms` file without running it.
A bare name always selects a hosted sample; use `./path` for a local script.
Only run scripts you trust.

`lmctl hello [name]` lists or runs a hosted hello example for one provider.

`lmctl quickrun` is deprecated: it still runs a template from the old sample
catalog. Use `lmctl autorun`.

## Prompts

```bash
lmctl prompt ./team.lmctl Coder "Implement the smallest safe fix."
lmctl prompt ./team.lmctl Coder --prompt-file task.md
lmctl prompt ./team.lmctl Coder "Run the long verification pass." --no-wait
lmctl prompt --jobs
lmctl prompt --job 12
```

`lmctl prompt <teamfile> <alias> "<prompt>"` sends one prompt to a team member
and prints the answer. The first prompt starts only that member and saves its
session id in the teamfile.

Every prompt is a job, run by lmctl's daemon, which is started if it is not
running. A person at a terminal, or a script, waits and gets the reply on
stdout; Ctrl+C stops the waiting, not the job. An agent that calls
`lmctl prompt` gets the job id at once. A member that is busy queues the prompt
in its own session, so any number may be sent. A sent prompt cannot be
cancelled: correct it with the next prompt.

- `--prompt-file <file-path>` reads the prompt from a file. Use it for prompts
  that contain backticks, `$(...)`, `$VAR` or quotes, which your shell would
  change in a positional prompt. On Windows, use it for text with line breaks,
  `&`, `%`, `|` or quotes.
- `--no-wait` returns at once with the job id. `--wait` waits for the reply
  even when the caller is an agent.
- `--job <id>` shows one job: queued, running, needs_attention, answered (with
  the reply), failed or timed_out. `--jobs` lists the open jobs and the last 20
  ended ones.
- `--timeout DUR` is an optional deadline for the answer (none by default).
  `--stall DUR` is the quiet time after which a job is shown as stalled
  (default 15m). `DUR` is minutes (`90`), or `30s`, `45m`, `2h`.
- `--json` emits JSON results. `--verbose` shows provider progress on stderr.
- `lmctl prompt --provider <name> --model <model> "<prompt>"` sends a prompt
  without a teamfile.

`lmctl batch <teamfile> <alias> <batchfile>` sends the paragraphs of a file,
separated by blank lines, as prompts to one member, one finished turn at a
time. Replies go to stdout, progress to stderr. It stops at the first busy,
stalled or failed turn. `--single` sends the whole file as one prompt.

## Read answers and sessions

```bash
lmctl read ./team.lmctl Coder
lmctl read ./team.lmctl Coder --status
lmctl read --job 12 --from 4000
lmctl tail ./team.lmctl Coder
lmctl tail --session <session-id> --provider codex
lmctl export ./team.lmctl Coder --prompt-only
lmctl ls
lmctl ls --runs --limit 10
lmctl terminal ./team.lmctl:Coder
```

| Command | What it gives |
|---|---|
| `lmctl read` | The final answer of a prompt job or of a member's last turn, without tool calls and interim messages, at most 4000 characters unless `--max` says otherwise. `--status` prints one status line, `--last K` the last K answers, `--grep WORD` the matching lines, `--from N` the next part. |
| `lmctl tail` | The message stream of a session: `--watch` follows it, `--tools` adds tool rows, `--json` and cursors are for programs. A bare teamfile tails its Lead. |
| `lmctl export` | All user and assistant messages of a member's session; `--prompt-only` only the user prompts, `--json` the complete session data. |
| `lmctl ls` | The provider sessions in scope, or with `--runs` the recent managed runs. |
| `lmctl session` | One provider session as JSON for programs: `lmctl session --query-file <path>`, with a query such as `{"teamfile":"/path/team.lmctl","alias":"Lead"}`. |
| `lmctl terminal` | Opens a member's own provider TUI: `lmctl terminal <teamfile>:<alias>`. Ctrl+] detaches and the member keeps running. `--size` reports message count, transcript bytes and a local token estimate, and changes nothing. |

`lmctl terminal screenshot|screen|keys|type|paste|choice <teamfile> <alias>`
reads a member's screen and types into it, for a member that is stuck
(`lmctl prompt --job` says `needs_attention`).

## Status and activity

```bash
lmctl status
lmctl status ./team.lmctl --details
lmctl status ./team.lmctl Coder
lmctl running
lmctl running --tree
lmctl in-flight
lmctl history
lmctl audit --since 2h
```

`lmctl status [--json] [--since <duration|ISO8601>]` shows the member and team
view when it is run by a team member, and a summary of all teams and their
activity from an operator shell. With a teamfile it shows the roster of that
team; `--details` also asks each member's provider session. With a teamfile and
an alias it shows one member in depth.

`lmctl running` shows the turns that run now, holders that are dead, and
targets that were idle lately, for the whole database. `--team`, `--member`,
`--state`, `--since` and `--limit` narrow it, `--tree` shows who prompted
whom, `--watch` repeats it. `lmctl in-flight` is the same as
`lmctl running --state running --json`.

`lmctl history [TEAM] [N] [--json]` prints the last N prompts between members
(default 20, at most 500), oldest first.

`lmctl audit [--since 30m|2h|7d|ISO] [--id REQUEST_ID] [--grep TEXT] [--limit 1-2000] [--json]`
shows this site's request audit: the requests that came from lmctl.ai, what
they started, and the sign-ins seen.

`lmctl state list`, `lmctl state get` and `lmctl state active` read saved team
state.

## Teamfiles

```bash
lmctl lint ./backend/backend.lmctl
lmctl lint ./AGENTS.md
lmctl seed ./backend/backend.lmctl
```

`lmctl lint <teamfile.lmctl | file.md>` validates a teamfile: its syntax, its
session ids and its models. The outcome is ok, warning or error; a warning
never fails the exit code. A `.md` file is checked as Markdown instead, for
links to missing files and anchors without a heading.

`lmctl seed <teamfile.lmctl>` is optional. It starts every member that has no
session id yet and saves the ids, so that the first prompt is faster. Without
it, `lmctl prompt` and `lmctl terminal` start the one member they need.

Cross-team calls work at runtime; there is no command to wire them up. See
[Cross-team calls](./teams-connect.md) and
[Teamfile format](./teamfile-format.md).

## Models and limits

```bash
lmctl models
lmctl models codex --json
lmctl ratelimit
lmctl ratelimit claude --json
```

`lmctl models [provider ...] [--old] [--json]` lists model ids and API prices
in USD per million tokens. Use the ids for `model=` in a teamfile or in
`lmctl team --agent`. For OpenCode, run `opencode models`.

`lmctl ratelimit [provider ...] [--json] [--debug] [--timeout <seconds>]` asks
the providers for your subscription limits now. Nothing is stored.

## Scripts

```bash
lmctl script --check ./job.lms
lmctl script ./job.lms "argument"
lmctl ./job.lms "argument"
```

`lmctl script [--check|--dry-run|--lint] <file> [args...]` runs an LMScript
file with lmctl's functions available; `lmctl script --help` lists them. A
script runs with your full local authority, without a sandbox: run only scripts
you trust. `lmctl FILE.lms` runs a script as written; use `lmctl autorun` when
it must be adapted to the providers of this machine.

## Install and upgrade

```bash
lmctl install list
lmctl install status
lmctl install claude codex
lmctl upgrade lmctl
lmctl upgrade --check
lmctl upgrade all
```

`lmctl install` installs provider CLIs and lmctl's tools (claude, codex, agy,
opencode, tuiauto and others) from their official channels; `list` shows what
can be installed and `status` what lmctl installed.

`lmctl upgrade` upgrades lmctl itself when no component is named, `all` every
installed component that is outdated, or the named ones (`lmctl upgrade
claude`). `--check` compares the installed version with the latest and installs
nothing; `--version V` installs an exact version. On native Windows, lmctl
upgrades itself from 0.2.553 on; see
[Update lmctl](../tutorials/install-first-run.md#update-lmctl).

Both work on another machine with `--remote SITE`, through lmctl.ai.

## Daemon and scheduled jobs

```bash
lmctl serve status
lmctl serve install
lmctl serve start
lmctl serve restart
lmctl daemon status
lmctl cron list
lmctl cron show ID
```

`lmctl serve install|start|stop|restart|status|uninstall` manages the local
daemon. `install` registers it as a service that starts by itself: a systemd
user service on Linux, a scheduled task on Windows. Without a service,
`start` runs the daemon in the background. `lmctl prompt` starts the daemon
when it is not running.

`lmctl daemon status|upgrade|restart` shows and steers the daemon's
extensions: `tuiauto`, the terminal server, and `web`, the machine's websites.

`lmctl cron` is lmctl's job scheduler, run by the daemon every minute.
`lmctl cron list|show|runs|gaps` read the jobs and their runs;
`lmctl cron create|enable|disable|remove|reset|run` change and run them. A job
is a command, a script, or a prompt to a session.

`lmctl db backfill-events` rebuilds the event log from the legacy tables. Run
it against a copy of the database with `--db`, never the live file.

## lmctl.ai

These commands need an account on lmctl.ai. Nothing here runs unless you sign
the machine in.

```bash
lmctl login
lmctl whoami
lmctl site setup --name HOST
lmctl site status
lmctl remote sites
lmctl upload ./report.html
lmctl uploads list
lmctl logout
```

| Command | What it does |
|---|---|
| `lmctl login [--json]` | Signs this machine in: prints a link and a code that you approve on lmctl.ai. Works over ssh. `lmctl logout` removes the saved key file. |
| `lmctl whoami [--json]` | Shows the configured account. |
| `lmctl appkey rotate [--json]` | Replaces this machine's key with a new one and revokes the old one. |
| `lmctl site` | Makes this machine a site of lmctl.ai: `lmctl site install`, `setup`, `enable`, `disable`, `status`, `key`. The daemon runs the site. |
| `lmctl remote GROUP VERB` | What the website can do, from a terminal: sites, sessions, tail, send, job, files, schedules, search and more, each with `--json`. |
| `lmctl browser` | Drives your own signed-in Chrome through the LM Bridge extension: `tabs`, `new URL`, and with `--tab ID` the verbs `goto`, `text`, `click` and others. |
| `lmctl editor` | The commands of the session editor (`info`, `list`, `read`, `save`, `views`, `view`) on a folder, with JSON output, for scripts and tests. |
| `lmctl upload` | Puts a file, a folder or a zipped website (`--unzip`) into your temporary web space on lmctl.ai and prints its URL. `--link` makes a report anyone with the link can open. |
| `lmctl uploads` | `lmctl uploads list` and `lmctl uploads rm <name-or-dir>` list and remove what is there. |

`lmctl --web` shows the requests a site answers for lmctl.ai, run here without
the network.

## Partial input

A target instead of a command is completed by lmctl; an explicit command always
takes precedence.

```text
lmctl team.lmctl                 lint or show the sessions, without starting members
lmctl script.lms [args...]       run a local script as written
lmctl prompts.lmb                batch prompts
lmctl <sessionid>                show the session
lmctl team.lmctl:Lead "do this"  send the prompt
```

`.lmc` and `.lmctl` are the same. Use explicit commands when you need options.

## Removed commands

Older pages and scripts may still name these. lmctl 0.2.552 does not have them
any more, except where the table says so.

| Removed | Use instead |
|---|---|
| `lmctl plan`, `lmctl init` | `lmctl team` |
| `lmctl clone` | Copy the teamfile by hand and remove its session ids, or create the new team with `lmctl team`. |
| `lmctl chat` | `lmctl prompt`. The old name still runs, with a warning, and is being phased out. |
| `lmctl mail` | `lmctl read`, `lmctl prompt --job` and `lmctl history`. There is no mailbox queue. |
| `lmctl health`, `lmctl diagnose` | `lmctl status` and `lmctl running` |
| `lmctl refresh` | No replacement. |
| `lmctl api` | The commands on this page; `--json` for programs. |
| `lmctl device` | No direct replacement. For lmctl.ai see `lmctl login` and `lmctl site`. |
| `lmctl usage`, `lmctl cost`, `lmctl prices` | `lmctl ratelimit` for subscription limits, `lmctl models` for prices. lmctl no longer stores token usage, costs or prices. |

## Keeping this page current

`scripts/check-cli-reference.mjs` in the website repository compares this page
with the installed lmctl and lists what is missing on either side, and whether a
command of the list above exists again. It is run at every lmctl release.
