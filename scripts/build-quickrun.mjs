import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'quickrun');
const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const samples = readdirSync(root).filter(name => name.endsWith('.lms')).sort().map(file => {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]*\.lms$/.test(file)) throw new Error(`Invalid sample name: ${file}`);
  const description = /^\/\/ description: (.+)$/m.exec(readFileSync(join(root, file), 'utf8'))?.[1];
  if (!description) throw new Error(`Missing description: ${file}`);
  return { file, name: file.slice(0, -4), description };
});
if (!samples.length) throw new Error('No quickrun samples');
writeFileSync(join(root, 'index.txt'), samples.map(s => `${s.name}\t${s.description}`).join('\n') + '\n');
writeFileSync(join(root, 'index.html'), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Quickrun samples · lmctl</title><base href="/quickrun/">
<style>
body{font:16px/1.6 system-ui,sans-serif;max-width:800px;margin:3rem auto;padding:0 1.2rem;color:#202124;background:#fff}h1{font-size:2rem;margin-bottom:.3rem}h2{font-size:1.2rem}a{color:#075db9}code,pre{background:#f3f4f6;border-radius:5px}code{padding:.15em .3em}pre{padding:1rem;overflow:auto}pre code{padding:0}article{border-top:1px solid #ddd;padding:1rem 0}p{margin:.5rem 0 1rem}.muted{color:#62666d}footer{margin-top:2rem}@media(prefers-color-scheme:dark){body{background:#151619;color:#eee}a{color:#83baff}code,pre{background:#25272c}.muted{color:#bbb}article{border-color:#41434a}}
</style><script src="/site.js" defer></script></head><body>
<p><a href="/lmctl/">lmctl docs</a></p><h1>Quickrun samples</h1>
<p class="muted">Small, editable scripts for getting a team ready.</p>
<pre><code>lmctl quickrun
lmctl quickrun solo</code></pre>
<p>The samples need lmctl 0.2.374 or newer. Update with <code>npm install -g @lmctl-ai/lmctl@latest</code>. Quickrun fetches the current script each time, so new samples do not require another CLI release.</p>
${samples.map(s => `<article><h2>${escape(s.name)}</h2><p>${escape(s.description)}</p><p><code>lmctl quickrun ${escape(s.name)}</code> · <a href="${escape(s.file)}">Read the script</a></p></article>`).join('\n')}
<h2>Your providers and models</h2>
<p>Each script names its roles in leading comments such as <code>// autorun-role: Lead provider=claude model=claude-sonnet-5-5</code> and writes <code>@role(Lead.provider)</code> and <code>@role(Lead.model)</code> where the teamfile needs them. lmctl fills these in before the script runs. No properties file is needed.</p>
<p>If a named provider is not installed, lmctl suggests installed providers and models for those roles. In a terminal you can accept the suggestion, which runs the script at once, or edit or save it. With <code>lmctl --non-interactive quickrun solo-auto "your request"</code>, lmctl saves the mapped script in the current folder (<code>solo-auto.lms</code>, or <code>solo-auto2.lms</code> if that exists) and stops. A saved mapped script has its providers written in, so run it as written with <code>lmscript ./solo-auto.lms "your request"</code>, not with quickrun. If no provider is installed at all, lmctl has nothing to suggest and only saves the script.</p>
<p><code>ARGV</code> is the script’s argument list, with index 0 as the first argument. Everything after the source, including <code>--</code>, remains data. Directory and NonInteractive are invocation facts.</p>
<p>The samples preserve existing teamfiles by choosing a numbered filename. They seed a tracked team before opening the terminal. With <code>lmctl --non-interactive quickrun solo</code>, they seed and print continuation commands without opening a TUI.</p>
<h2>Adapt a sample</h2>
<p>Download a script, edit it, then run <code>lmctl quickrun ./my-script.lms</code>. Explicit script URLs work too. This works while the script keeps its <code>// autorun-role:</code> lines and the matching <code>@role(...)</code> names. To write the providers in yourself, replace every <code>@role(...)</code>, also the one in the check at the top of the script, then remove the role lines or run it with <code>lmscript ./my-script.lms</code>. The scripts execute locally with your permissions; read a script before running it.</p>
<footer><a href="index.txt">Plain-text catalog</a> · <a href="https://lmctl.com/lmctl/docs/manuals/cli-reference">CLI reference</a></footer>
</body></html>\n`);
console.log(`Built quickrun indexes for ${samples.length} samples`);
