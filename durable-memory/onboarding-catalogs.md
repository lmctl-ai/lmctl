# Hosted onboarding catalogs

The hosted onboarding catalogs let the CLI list and resolve new examples without embedding their names or URLs in a release.

## Hello examples

Add a short helloexample/NAME.lms script. It must have a one-sentence // description: line and exactly one leading // autorun-role: declaration. The script should seed one Lead, send one small prompt, and avoid opening a terminal. The provider and model in the role header go through autorun's normal provider preflight and substitution flow.

The provider-specific examples are agy, claude, codex, and kimi. Their legacy .lmctl teamfiles remain hosted for older clients. Do not remove the generic helloexample/hello.lms URL while it is still referenced by older clients.

## Curated autorun examples

Add a non-hello script to scripts/autorun-examples.json with a unique lowercase name, a one-sentence description, and an absolute URL such as https://lmctl.com/tools/lmdraw/lmdraw_solo.lms. The generator verifies that each URL maps to a nonempty script in this repository. Hello entries are added to this catalog automatically from helloexample/*.lms.

## Generate and verify

Run npm run build:onboarding-catalogs to regenerate helloexample/index.txt, helloexample/index.html, autorun/index.txt, and autorun/index.html. Run npm run check:onboarding-catalogs before committing; it checks generated-file freshness, catalog shape and the hello scripts with lmscript --check.

The hello index uses one tab-separated name and one-sentence description per line. The autorun index uses a tab-separated name, description, and absolute URL per line. The CLI fetches these fixed index URLs and resolves names from their contents. lmctl quickrun remains a deprecated alias that resolves its older scripts from /quickrun/; keep those URLs and that catalog intact.

## Quickrun samples

The seven quickrun/*.lms samples declare their roles with // autorun-role: lines and use @role(NAME.provider) and @role(NAME.model), like the hello examples. They must not read PROPS.ProviderN: a machine that never had a properties file stops there before any provider starts. The page text lives in scripts/build-quickrun.mjs; run node scripts/build-quickrun.mjs after editing a sample. Each sample starts with a guard that stops when the roles were not filled in (older lmctl, lmscript on an unmapped file, or a copy edited in part) and says to run it with quickrun on 0.2.374 or newer or to replace every role name. scripts/test-quickrun.mjs is the pre-deploy test (DEPLOY.md): it checks the role pattern and the guard and runs stand-in copies; run it with LMCTL_BIN set after any sample change. A saved mapped script runs with lmscript FILE, not quickrun. To test by hand without a signed-in provider, run a copy with the roles filled in by hand as provider=ClaudeMock under LMCTL_ENABLE_MOCK_PROVIDER=1, in a private HOME and LMCTL_HOME and one directory per sample (the stand-in derives its session id from the directory).

## Creating teams and the legacy templates

lmctl team (0.2.549 or newer) replaced lmctl plan and lmctl init, which 0.2.551 removed (they now print that the command has been retired). lmctl team FOLDER --agent NAME:PROVIDER[:MODEL] writes FOLDER/FOLDER.lmctl, named after the folder, not team.lmctl. In an empty test home use the provider name ClaudeMock (exact case) with LMCTL_ENABLE_MOCK_PROVIDER=1; a real provider that is not signed in is refused and nothing is written. Do not use lmctl team list or answer n at the Add another agent question with --typed in examples for 0.2.549; both were faulty there. To say which provider CLIs a machine has, name the provider list of lmctl team (ready, not signed in, not installed): lmctl install status reports only what lmctl itself installed, and Codex; a Claude installed another way is shown as absent.

The templates/NAME.lmctl files still take their providers from the three [ProviderN] slots of the properties file, which nothing writes any more; templates/index.html shows how to write it by hand. Every dollar-brace token in a template is parsed, also inside a comment: a comment that writes a range of slots that way makes quickrun fail with Invalid template reference.

scripts/tools/lmctl-subcommands.lms lists the commands the skill checker accepts; plan and init were removed from it and team, install and upgrade added by hand.
