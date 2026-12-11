#!/usr/bin/env node
/*
 * link-trace-gate.mjs — parity of the simulator with the Lean, cell by cell.
 *
 *   node simulator/link-trace-gate.mjs             build the driver's imports, run lean/LinkTraceDriver.lean,
 *                                                  compare its output with the embedded corpus, replay every cell;
 *                                                  run lean/LinkTheorems.lean, compare its list with link-theorems.json
 *   node simulator/link-trace-gate.mjs --write     rewrite link-corpus.json and link-theorems.json from the Lean
 *   node simulator/link-trace-gate.mjs --selftest  prove each check can fail for its own reason, including the cold control
 *
 * Needs `lake` (elan) and node on PATH. The driver's imports are read off its
 * `import` lines and built first, so a fresh clone with no `.lake/` works.
 *
 * Checks, each with its denominator:
 *   fresh      the Lean's fresh output is byte-identical to simulator/link-corpus.json
 *   theorem list  the theorems the Lean lists from its compiled environment for
 *              lean/Link/Statements.lean are byte-identical to simulator/link-theorems.json,
 *              the list the scenario gate reads its guarantees from
 *   embedded   the page embeds that corpus with the same sha256, and its docs copy too
 *   replay     every cell (applied and refused) replayed through link-core.mjs agrees
 *   page       every cell replayed through the page's own inlined core agrees
 *   theorems   every theorem checked on every cell holds on the Lean's own transition
 *   bound      the cells beyond the exact range are exactly those the page refuses by name
 */
import { readFileSync, writeFileSync, mkdtempSync, rmSync, cpSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import vm from 'node:vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const SELFTEST = process.argv.includes('--selftest');
const sha256 = b => createHash('sha256').update(b).digest('hex');
const TMP = mkdtempSync(join(tmpdir(), 'link-trace-'));
process.on('exit', () => rmSync(TMP, { recursive: true, force: true }));

// build a Lean program's own imports, then run it; returns {status, stdout, stderr}
function runDriver(leanDir, opts) {
  opts = opts || {};
  const program = opts.program || 'LinkTraceDriver.lean';
  const driver = readFileSync(join(leanDir, program), 'utf8');
  const mods = [...driver.matchAll(/^import\s+(\S+)/gm)].map(m => m[1]).filter(m => m.startsWith('Link'));
  if (!opts.skipBuild) {
    const b = spawnSync('lake', ['build', ...mods], { cwd: leanDir, encoding: 'utf8' });
    if (b.status !== 0) return { status: b.status, stdout: '', stderr: 'lake build failed: ' + (b.stderr || b.stdout) };
  }
  const r = spawnSync('lake', ['env', 'lean', program], { cwd: leanDir, encoding: 'utf8', maxBuffer: 1 << 28 });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr, imports: mods };
}
const blockRe = tag => new RegExp(`/\\* @@${tag}@@ \\*/\\n([\\s\\S]*?)/\\* @@${tag}:END@@ \\*/`);
// the page's own core: its inlined slices evaluated in a fresh context
function pageCore(html) {
  const slices = [...html.matchAll(/\/\* @@CORE:([a-z-]+)@@ \*\/\n([\s\S]*?)\/\* @@CORE:\1:END@@ \*\//g)].map(m => m[2]);
  if (!slices.length) throw new Error('the page has no core slices');
  const ctx = vm.createContext({ TextDecoder, Uint8Array, JSON, Math, Number, String, Array, Object, Map, Set, WeakMap, Error, RegExp });
  vm.runInContext(slices.join('\n') + '\n;globalThis.__core = { checkCorpus, step, NAT_MAX };', ctx);
  return ctx.__core;
}
function pageCorpusSha(html) {
  const m = html.match(blockRe('CORPUS'));
  if (!m) return null;
  const s = /const LEAN_CORPUS_SHA256 = '([0-9a-f]{64})';/.exec(m[1]);
  return s ? s[1] : null;
}

async function check(inputs) {
  const problems = [];
  const counts = {};
  const { fresh, embedded, html, docsHtml, core, freshTheorems, theoremList } = inputs;
  // the theorem list: what the Lean lists from its compiled environment, against the file the scenario gate reads
  if (!freshTheorems) problems.push('theorem list: the Lean printed no theorem list');
  else if (sha256(freshTheorems) !== sha256(theoremList)) {
    const names = t => { try { return JSON.parse(t).theorems.map(x => x.name); } catch (e) { return null; } };
    const a = names(freshTheorems), b = names(theoremList);
    const why = a && b ? [...a.filter(n => !b.includes(n)).map(n => 'only the Lean lists ' + n), ...b.filter(n => !a.includes(n)).map(n => 'only the file lists ' + n)].join(', ') || 'same names, different content' : 'unparsable';
    problems.push(`theorem list: the Lean's list (sha256 ${sha256(freshTheorems).slice(0, 12)}) differs from link-theorems.json (sha256 ${sha256(theoremList).slice(0, 12)}): ${why}`);
  }
  try { counts.theorems = JSON.parse(theoremList).theorems.length; } catch (e) { problems.push('theorem list: link-theorems.json is not JSON'); }
  if (!counts.theorems) problems.push('theorem list: zero theorems in link-theorems.json');
  // fresh vs embedded
  if (fresh === null) problems.push('fresh: the driver produced no output');
  else if (sha256(fresh) !== sha256(embedded)) {
    let structural = 'unparsable';
    try { structural = core.canon(JSON.parse(fresh)) === core.canon(JSON.parse(embedded)) ? 'same structure, different bytes' : 'different content'; } catch (e) { /* keep */ }
    problems.push(`fresh: the Lean's output (sha256 ${sha256(fresh).slice(0, 12)}) differs from link-corpus.json (sha256 ${sha256(embedded).slice(0, 12)}): ${structural}`);
  }
  counts.sha256 = sha256(embedded).slice(0, 12);
  // embedded in the page and the docs copy
  for (const [what, page] of [['the page', html], ['the docs copy', docsHtml]]) {
    const ps = page && pageCorpusSha(page);
    if (ps !== sha256(embedded)) problems.push(`embedded: ${what} carries corpus sha256 ${ps ? ps.slice(0, 12) : 'none'}, the file is ${sha256(embedded).slice(0, 12)}`);
  }
  let corpus;
  try { corpus = JSON.parse(embedded); } catch (e) { problems.push('replay: the corpus is not JSON'); return { problems, counts }; }
  const total = (corpus.grid || []).length + (corpus.traces || []).reduce((a, t) => a + t.cells.length, 0) + (corpus.stories || []).reduce((a, s) => a + s.branches.reduce((b, x) => b + x.cells.length, 0), 0);
  // replay through the core
  const r = core.checkCorpus(corpus);
  Object.assign(counts, { cells: r.cells, applied: r.applied, refused: r.refused, beyond: r.beyond, theoremChecks: r.theoremChecks });
  if (r.cells !== total) problems.push(`replay: ${total} cells in the corpus, ${r.cells} replayed`);
  if (!r.cells) problems.push('replay: zero cells');
  if (!r.applied) problems.push('replay: zero applied cells');
  if (!r.refused) problems.push('replay: zero refused cells');
  if (!r.theoremChecks) problems.push('theorems: zero theorem checks');
  for (const x of r.reasons) problems.push('replay: ' + x);
  const missing = core.THEOREMS.map(t => t.id).filter(id => !r.exhibitedBy[id]);
  if (missing.length) problems.push('theorems: the corpus exhibits no ' + missing.join(', '));
  // the cells beyond the exact range, counted independently
  const atBound = core.allCells(corpus).filter(c => c.result !== null && c.event === 'tick' && core.ctorOf(c.state) && core.fieldsOf(c.state).elapsed === core.NAT_MAX).length;
  if (atBound !== r.beyond) problems.push(`bound: ${atBound} cells tick a counter at 2^53 − 1, ${r.beyond} were refused by name`);
  if (!atBound) problems.push('bound: the corpus has no cell at the exact bound');
  // replay through the page's own core
  try {
    const pc = pageCore(html);
    const pr = pc.checkCorpus(corpus);
    counts.pageCells = pr.cells;
    if (pr.cells !== total) problems.push(`page: ${total} cells, the page's core replayed ${pr.cells}`);
    for (const x of pr.reasons.slice(0, 20)) problems.push('page: ' + x);
  } catch (e) { problems.push('page: the inlined core does not run: ' + e.message); }
  return { problems, counts };
}

async function loadCore(path) { return import(pathToFileURL(path).href + '?' + Math.random()); }

async function main() {
  const leanDir = join(ROOT, 'lean');
  const d = runDriver(leanDir);
  if (d.status !== 0) { console.error('RED: the driver did not run: ' + d.stderr.slice(0, 2000)); process.exit(1); }
  const t = runDriver(leanDir, { program: 'LinkTheorems.lean' });
  if (t.status !== 0) { console.error('RED: the theorem list did not run: ' + (t.stderr + t.stdout).slice(0, 2000)); process.exit(1); }
  const inputs = {
    fresh: d.stdout, embedded: readFileSync(join(HERE, 'link-corpus.json'), 'utf8'),
    html: readFileSync(join(HERE, 'link.html'), 'utf8'), docsHtml: readFileSync(join(ROOT, 'docs', 'simulator', 'link.html'), 'utf8'),
    core: await loadCore(join(HERE, 'link-core.mjs')),
    freshTheorems: t.stdout, theoremList: readFileSync(join(HERE, 'link-theorems.json'), 'utf8'),
  };
  if (process.argv.includes('--write')) { writeFileSync(join(HERE, 'link-corpus.json'), d.stdout); writeFileSync(join(HERE, 'link-theorems.json'), t.stdout); console.log('wrote link-corpus.json and link-theorems.json'); return; }
  if (SELFTEST) return selftest(inputs, d);
  const r = await check(inputs);
  console.log(`${r.problems.length ? 'RED' : 'GREEN'}: trace gate ${JSON.stringify(r.counts)} (built ${[...new Set([...d.imports, ...t.imports])].join(', ')})`);
  if (r.problems.length) { console.log(r.problems.slice(0, 40).map(p => '  ' + p).join('\n')); process.exit(1); }
}

async function selftest(inputs, d) {
  const out = []; let fails = 0, run = 0;
  const base = await check(inputs);
  out.push(`${base.problems.length ? 'FAIL' : 'PASS'}  baseline: ${base.problems.length} problems ${JSON.stringify(base.counts)}`);
  if (base.problems.length) { fails++; out.push('      ' + base.problems.slice(0, 6).join('\n      ')); }
  const corpus = JSON.parse(inputs.embedded);
  const withCorpus = c => { const t = JSON.stringify(c); return { ...inputs, fresh: t, embedded: t, html: inputs.html.replace(/const LEAN_CORPUS_SHA256 = '[0-9a-f]{64}';/, `const LEAN_CORPUS_SHA256 = '${sha256(t)}';`), docsHtml: inputs.docsHtml.replace(/const LEAN_CORPUS_SHA256 = '[0-9a-f]{64}';/, `const LEAN_CORPUS_SHA256 = '${sha256(t)}';`) }; };
  const firstApplied = corpus.grid.findIndex(c => c.result !== null && c.result.observation === 'none');
  const firstRefused = corpus.grid.findIndex(c => c.result === null);
  const coreSrc = readFileSync(join(HERE, 'link-core.mjs'), 'utf8');
  const mutCore = async (find, repl) => { if (coreSrc.split(find).length !== 2) throw new Error('needle ' + find); const f = join(TMP, `core-${run}.mjs`); writeFileSync(f, coreSrc.split(find).join(repl)); return loadCore(f); };
  const controls = [
    ['the corpus emptied', () => withCorpus({ ...corpus, grid: [], traces: [], stories: [] }), /replay: zero cells/],
    ['a theorem the Lean lists that the file does not: a protected guarantee', () => { const j = JSON.parse(inputs.freshTheorems); j.theorems.push({ doc: 'The wait for the trackers is bounded. Given a tick below the tracker limit while announcing, then the tracker clock advances by one.', line: 99999, name: 'trackerTickBelowLimit', private: false, protected: true }); return { ...inputs, freshTheorems: JSON.stringify(j) }; }, /theorem list: the Lean's list .* differs from link-theorems\.json .*only the Lean lists trackerTickBelowLimit/],
    ['a theorem list the Lean did not print', () => ({ ...inputs, freshTheorems: '' }), /theorem list: the Lean printed no theorem list/],
    ['a fresh output that differs from the embedded corpus', () => ({ ...inputs, fresh: inputs.fresh.replace('"version":1', '"version":2') }), /fresh: the Lean's output .* differs/],
    ['the page embedding a stale corpus', () => ({ ...inputs, html: inputs.html.replace(/const LEAN_CORPUS_SHA256 = '[0-9a-f]{64}';/, "const LEAN_CORPUS_SHA256 = '" + '0'.repeat(64) + "';") }), /embedded: the page carries corpus sha256 000000000000/],
    ['an applied cell whose result was changed', () => { const c = JSON.parse(inputs.embedded); c.grid[firstApplied].result.observation = { printed: { outcome: 'linkBroken' } }; return withCorpus(c); }, new RegExp(`grid ${firstApplied}: result differs`)],
    ['a refused cell turned into an accepted one', () => { const c = JSON.parse(inputs.embedded); c.grid[firstRefused].result = { state: c.grid[firstRefused].state, observation: 'none' }; c.grid[firstRefused].refusal = null; return withCorpus(c); }, new RegExp(`grid ${firstRefused}: the Lean accepts, the core refuses event-outside-state`)],
    ['a corrupted cell', () => { const c = JSON.parse(inputs.embedded); c.grid[0].state = { waitingForScan: { elapsed: 1.5 } }; return withCorpus(c); }, /grid 0: corrupted cell invalid-nat/],
    ['the cells at the bound removed', () => { const c = JSON.parse(inputs.embedded); c.grid = c.grid.filter(x => !(x.event === 'tick' && x.state && ['announcing', 'waitingForScan', 'waitingForAnswer'].some(k => x.state[k] && x.state[k].elapsed === 9007199254740991))); return withCorpus(c); }, /bound: the corpus has no cell at the exact bound/],
    ['a core whose interrupt in Connected skips Closing', async () => ({ ...inputs, core: await mutCore("run: (p, c, s) => move(mk('closing', { outcome: mk('interrupted', { during: 'connected' }), wallet: s.connected.wallet })) }", "run: (p, c, s) => finish(mk('interrupted', { during: 'connected' })) }") }), /replay: .*result differs/],
    ['a core that accepts a broken link while waiting for the scan', async () => ({ ...inputs, core: await mutCore("when: (s, e) => (S(s) === 'connected' || S(s) === 'waitingForAnswer') && S(e) === 'linkBroken'", "when: (s, e) => (S(s) === 'connected' || S(s) === 'waitingForAnswer' || S(s) === 'waitingForScan') && S(e) === 'linkBroken'") }), /replay: .*the Lean refuses, the core accepts/],
    ['a core whose tracker clock ends on the scan limit', async () => ({ ...inputs, core: await mutCore("if (n1 >= p.trackerLimit) { seen.push('tracker-limit-reached');", "if (n1 >= p.scanLimit) { seen.push('tracker-limit-reached');") }), /replay: .*result differs/],
    ['a core that drops what the broken link reported', async () => ({ ...inputs, core: await mutCore("finish(mk('linkBroken', { failure: e.linkBroken.failure }))", "finish(mk('linkBroken', { failure: '' }))") }), /replay: .*result differs/],
    ['a page whose inlined core drifted', () => ({ ...inputs, html: inputs.html.replace("if (n1 >= p.scanLimit) { seen.push('scan-limit-reached');", "if (n1 > p.scanLimit) { seen.push('scan-limit-reached');") }), /page: .*(result differs|the Lean accepts)/],
    ['a page with no core', () => ({ ...inputs, html: inputs.html.replace(/\/\* @@CORE:/g, '/* @@GONE:') }), /page: the inlined core does not run/],
  ];
  for (const [name, mk, expect] of controls) {
    run++;
    let r;
    try { r = await check(await mk()); } catch (e) { fails++; out.push(`FAIL  ${name}: threw ${e.message}`); continue; }
    const hit = r.problems.find(p => expect.test(p));
    if (!hit) { fails++; out.push(`FAIL  ${name}: expected /${expect.source}/, got ${r.problems.slice(0, 2).join(' | ') || 'green'}`); }
    else out.push(`PASS  ${name} → ${hit}`);
  }
  // cold: a copy of lean/ without .lake, and the scenarios the driver reads, built from nothing
  run++;
  const cold = join(TMP, 'cold');
  mkdirSync(join(cold, 'simulator'), { recursive: true });
  cpSync(join(ROOT, 'lean'), join(cold, 'lean'), { recursive: true, filter: src => !src.includes('/.lake') });
  cpSync(join(HERE, 'link-scenarios'), join(cold, 'simulator', 'link-scenarios'), { recursive: true });
  if (existsSync(join(cold, 'lean', '.lake'))) { fails++; out.push('FAIL  cold: the copy carries .lake'); }
  const noBuild = runDriver(join(cold, 'lean'), { skipBuild: true });
  const why = (noBuild.stdout + '\n' + noBuild.stderr).split('\n').find(l => /Link\.Machine|\.olean|object file/.test(l));
  if (noBuild.status === 0) { fails++; out.push('FAIL  cold: the driver ran in a fresh copy without building its imports'); }
  else if (!why) { fails++; out.push('FAIL  cold, build step removed: the driver failed, but not for the missing module: ' + (noBuild.stdout + noBuild.stderr).slice(0, 200)); }
  else out.push('PASS  cold, build step removed → the driver fails for the missing module: ' + why.trim().slice(0, 160));
  run++;
  const built = runDriver(join(cold, 'lean'));
  if (built.status !== 0) { fails++; out.push('FAIL  cold, with the build step: ' + built.stderr.slice(0, 300)); }
  else if (built.stdout !== inputs.fresh) { fails++; out.push('FAIL  cold, with the build step: output differs from the warm run'); }
  else out.push(`PASS  cold, with the build step (lake build ${built.imports.join(' ')}) → byte-identical output, sha256 ${sha256(built.stdout).slice(0, 12)}`);
  out.push(`${fails ? 'FAIL' : 'PASS'}  trace gate self-test: ${run} controls, ${fails} failed`);
  console.log(out.join('\n'));
  process.exit(fails ? 1 : 0);
}

await main();
