// Exercise the current website scripts through the actual quickrun CLI without AI calls.
// The samples name real providers in // autorun-role: lines. Each test runs a copy whose roles are
// filled in with the stand-in provider and whose role lines are removed, so quickrun runs it as
// written and never starts a real provider, whatever is installed on this machine.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const catalog = resolve(dirname(fileURLToPath(import.meta.url)), '../quickrun');
const root = mkdtempSync(join(tmpdir(), 'lmctl-quickrun-site-'));
try {
  const home = join(root, 'home'); mkdirSync(join(home, '.lmctl'), { recursive: true });
  const env = { ...process.env, HOME: home, LMCTL_HOME: join(home, '.lmctl'), LMCTL_DB: join(root, 'state.db'), LMCTL_CLAUDE_MOCK_STORE: join(root, 'mock.json'), LMCTL_NO_UPDATE_NOTIFIER: '1', LMCTL_ENABLE_MOCK_PROVIDER: '1', LMCTL_LMBEE_BRIDGE: '0' };
  delete env.LMCTL_SELF_SESSIONID; delete env.LMCTL_INVOCATION_ID;
  const helloPrompt = 'Reply with the single word ACK and nothing else.';
  writeFileSync(env.LMCTL_CLAUDE_MOCK_STORE, JSON.stringify({ schemaVersion: 1, sessions: {}, scriptContains: { [helloPrompt]: 'ACK' } }));
  const listed = readFileSync(join(catalog, 'index.txt'), 'utf8').trim().split('\n').map(line => line.split('\t')[0]);
  const files = readdirSync(catalog).filter(name => name.endsWith('.lms')).sort();
  assert.deepEqual(listed, files.map(name => name.slice(0, -4)));
  const roleLine = /^\/\/ autorun-role: ([A-Za-z][A-Za-z0-9_-]*) provider=\S+ model=\S+$/;
  const rolesOf = source => source.split('\n').map(line => roleLine.exec(line)?.[1]).filter(Boolean);
  // Every sample must work without a properties file: roles declared, each used, a version guard for old clients.
  for (const file of files) {
    const source = readFileSync(join(catalog, file), 'utf8');
    const roles = rolesOf(source);
    assert.ok(roles.length > 0, `${file}: no // autorun-role: line`);
    assert.doesNotMatch(source, /\bPROPS\b/, `${file}: reads the properties file`);
    for (const role of roles) for (const field of ['provider', 'model']) assert.ok(source.includes(`@role(${role}.${field})`), `${file}: @role(${role}.${field}) is not used`);
    const used = new Set([...source.matchAll(/@role\(([A-Za-z0-9_-]+)\.(?:provider|model)\)/g)].map(match => match[1]));
    assert.deepEqual([...used].sort(), [...roles].sort(), `${file}: @role names differ from the declared roles`);
    assert.match(source, /are not filled in\. Run it with lmctl quickrun, which needs lmctl 0\.2\.374 or newer \(update: npm install -g @lmctl-ai\/lmctl@latest\), or replace every @role\(\.\.\.\)/, `${file}: no advice for unfilled roles`);
  }
  const sourceOf = async name => process.env.QUICKRUN_REMOTE === '1' ? await (async () => { const response = await fetch(`https://lmctl.com/quickrun/${name}.lms`); assert.ok(response.ok, `GET ${name}.lms: ${response.status}`); return response.text(); })() : readFileSync(join(catalog, `${name}.lms`), 'utf8');
  const standIn = async name => {
    const mapped = (await sourceOf(name)).split('\n').filter(line => !roleLine.test(line)).join('\n').replace(/@role\([A-Za-z0-9_-]+\.provider\)/g, 'ClaudeMock').replace(/@role\([A-Za-z0-9_-]+\.model\)/g, 'mock-default');
    assert.doesNotMatch(mapped, /@role\([A-Za-z]|autorun-role/, `${name}: a role was left unfilled`);
    const dir = join(root, 'scripts'); mkdirSync(dir, { recursive: true });
    const file = join(dir, `${name}.lms`); writeFileSync(file, mapped);
    return file;
  };
  for (const name of ['solo', 'review', 'hello']) {
    assert.ok(listed.includes(name));
    const cwd = join(root, name); mkdirSync(cwd);
    writeFileSync(join(cwd, `${name}.lmctl`), 'keep existing team');
    const output = execFileSync(process.env.LMCTL_BIN || 'lmctl', ['--non-interactive', 'quickrun', await standIn(name)], { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    assert.equal(readFileSync(join(cwd, `${name}.lmctl`), 'utf8'), 'keep existing team');
    const team = readFileSync(join(cwd, `${name}2.lmctl`), 'utf8');
    const members = team.split('\n').filter(line => line.startsWith('_MEMBER_'));
    assert.equal(members.length, name === 'review' ? 2 : 1);
    assert.ok(members.every(line => line.includes('sessionid=')));
    assert.ok(members.every(line => /provider="?ClaudeMock/.test(line)));
    if (name === 'hello') {
      assert.match(output, /^ACK$/m);
      assert.ok(members[0].includes('alias=Lead'));
      assert.match(members[0], /model="?mock-default/);
      const source = readFileSync(join(catalog, 'hello.lms'), 'utf8');
      assert.match(source, /permissionMode:\s*"plan"/);
      assert.doesNotMatch(source, /\blm_terminal\s*\(|^\s*import\b/m);
      const sessions = Object.values(JSON.parse(readFileSync(env.LMCTL_CLAUDE_MOCK_STORE, 'utf8')).sessions).filter(session => session.cwd === cwd);
      assert.equal(sessions.length, 1);
      assert.equal(sessions[0].messages.length, 4); // Seed exchange, then one prompt exchange.
      assert.equal(sessions[0].messages[2].content.split(helloPrompt).length - 1, 1);
      console.log('PASS hello: one Lead seeded; existing file preserved; one ACK prompt; reply printed; plan mode requested; no terminal');
    } else {
      assert.match(output, /Resume: lmctl terminal/); assert.match(output, /Prompt: lmctl prompt/);
      console.log(`PASS ${name}: tracked members seeded; existing file preserved; non-interactive TUI skipped`);
    }
  }
  const store = JSON.parse(readFileSync(env.LMCTL_CLAUDE_MOCK_STORE, 'utf8'));
  store.scriptContains[helloPrompt] = { error: 'Deliberate hello failure' };
  writeFileSync(env.LMCTL_CLAUDE_MOCK_STORE, JSON.stringify(store));
  const failedCwd = join(root, 'hello-failure'); mkdirSync(failedCwd);
  const failed = spawnSync(process.env.LMCTL_BIN || 'lmctl', ['--non-interactive', 'quickrun', await standIn('hello')], { cwd: failedCwd, env, encoding: 'utf8', timeout: 30000 });
  assert.ifError(failed.error);
  assert.equal(failed.status, 1, failed.stderr);
  assert.match(failed.stdout, /Error: .*Deliberate hello failure/);
  console.log('PASS hello failure: error printed; exit 1');
  // A client that does not fill in roles runs the script as written (here: lmctl script). It must say what to do and write nothing.
  const oldCwd = join(root, 'old-client'); mkdirSync(oldCwd);
  for (const file of files) {
    const old = spawnSync(process.env.LMCTL_BIN || 'lmctl', ['--non-interactive', 'script', join(catalog, file), 'a request'], { cwd: oldCwd, env, encoding: 'utf8', timeout: 30000 });
    assert.ifError(old.error);
    assert.equal(old.status, 1, `${file}: ${old.stderr}`);
    assert.match(old.stdout, /roles in this script are not filled in\. Run it with lmctl quickrun, which needs lmctl 0\.2\.374 or newer \(update: npm install -g @lmctl-ai\/lmctl@latest\), or replace every @role\(\.\.\.\) with your provider and model, also in this check\./, file);
    assert.deepEqual(readdirSync(oldCwd), [], `${file}: wrote files before the version advice`);
  }
  console.log(`PASS roles not filled in: ${files.length} samples say how to run or fill in; exit 1; nothing written`);
} finally { rmSync(root, { recursive: true, force: true }); }
