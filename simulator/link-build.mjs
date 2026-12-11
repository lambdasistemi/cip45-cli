#!/usr/bin/env node
/*
 * link-build.mjs — inline the one core, the scenarios and the Lean corpus into
 * the single-file page, and keep the docs copy byte-identical.
 *
 *   node simulator/link-build.mjs           regenerate simulator/link.html and docs/simulator/link.html
 *   node simulator/link-build.mjs --check   exit 1 naming every stale slice, stale embedding or drifted copy
 *   --page <file>                           check another page instead of simulator/link.html
 *
 * The page carries the core's slices verbatim between `@@CORE:<id>@@` markers,
 * the scenario files between `@@SCENARIOS@@` and the corpus with its sha256
 * between `@@CORPUS@@`. A slice present on one side only is an error.
 */
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const arg = f => { const i = process.argv.indexOf(f); return i >= 0 ? process.argv[i + 1] : null; };
const PAGE = arg('--page') || join(HERE, 'link.html');
const CORE = join(HERE, 'link-core.mjs');
const SCENARIOS = join(HERE, 'link-scenarios');
const CORPUS = join(HERE, 'link-corpus.json');
const DOCS = join(HERE, '..', 'docs', 'simulator', 'link.html');
const CHECK = process.argv.includes('--check');
const sha256 = b => createHash('sha256').update(b).digest('hex');

const sliceRe = id => new RegExp(`/\\* @@CORE:${id}@@ \\*/\\n([\\s\\S]*?)/\\* @@CORE:${id}:END@@ \\*/`);
const blockRe = tag => new RegExp(`/\\* @@${tag}@@ \\*/\\n([\\s\\S]*?)/\\* @@${tag}:END@@ \\*/`);
function slicesOf(text, what) {
  const ids = [...text.matchAll(/\/\* @@CORE:([a-z-]+)@@ \*\//g)].map(m => m[1]);
  if (!ids.length) throw new Error(`no @@CORE@@ slice in ${what}`);
  const out = {};
  for (const id of ids) { const m = text.match(sliceRe(id)); if (!m) throw new Error(`slice ${id} has no closing marker in ${what}`); out[id] = m[1]; }
  return out;
}

const core = readFileSync(CORE, 'utf8');
const html = readFileSync(PAGE, 'utf8');
const problems = [];
const coreSlices = slicesOf(core, 'link-core.mjs');
const pageSlices = slicesOf(html, PAGE);
const ci = Object.keys(coreSlices).sort(), pi = Object.keys(pageSlices).sort();
if (JSON.stringify(ci) !== JSON.stringify(pi)) problems.push(`slice sets differ: core [${ci}] page [${pi}]`);
const stale = ci.filter(id => pageSlices[id] !== undefined && pageSlices[id] !== coreSlices[id]);

const files = readdirSync(SCENARIOS).filter(f => f.endsWith('.json')).sort();
const scenarioBlock = `const SCENARIOS = ${JSON.stringify(files.map(f => JSON.parse(readFileSync(join(SCENARIOS, f), 'utf8'))))};\n`;
const corpusText = readFileSync(CORPUS, 'utf8').trim();
const corpusSha = sha256(readFileSync(CORPUS));
const corpusBlock = `const LEAN_CORPUS = ${corpusText};\nconst LEAN_CORPUS_SHA256 = '${corpusSha}';\n`;
const mutants = JSON.parse(readFileSync(join(HERE, 'link-mutants.json'), 'utf8')).mutants;
const byTheorem = {};
for (const m of mutants) (byTheorem[m.theorem] = byTheorem[m.theorem] || []).push(m.name);
const mutantsBlock = `const MUTANTS = ${JSON.stringify(byTheorem)};\n`;
const sc = html.match(blockRe('SCENARIOS')), co = html.match(blockRe('CORPUS')), mu = html.match(blockRe('MUTANTS'));
if (!mu) problems.push('the page has no @@MUTANTS@@ block');
if (!sc) problems.push('the page has no @@SCENARIOS@@ block');
if (!co) problems.push('the page has no @@CORPUS@@ block');
if (problems.length) { console.error('RED: ' + problems.join('; ')); process.exit(1); }

let out = html;
for (const id of stale) out = out.replace(sliceRe(id), () => `/* @@CORE:${id}@@ */\n${coreSlices[id]}/* @@CORE:${id}:END@@ */`);
if (sc[1] !== scenarioBlock) out = out.replace(blockRe('SCENARIOS'), () => `/* @@SCENARIOS@@ */\n${scenarioBlock}/* @@SCENARIOS:END@@ */`);
if (co[1] !== corpusBlock) out = out.replace(blockRe('CORPUS'), () => `/* @@CORPUS@@ */\n${corpusBlock}/* @@CORPUS:END@@ */`);
if (mu[1] !== mutantsBlock) out = out.replace(blockRe('MUTANTS'), () => `/* @@MUTANTS@@ */\n${mutantsBlock}/* @@MUTANTS:END@@ */`);
const docs = existsSync(DOCS) ? readFileSync(DOCS, 'utf8') : null;
const changes = [...stale.map(id => 'slice ' + id), ...(sc[1] !== scenarioBlock ? ['scenarios'] : []), ...(co[1] !== corpusBlock ? ['corpus'] : []), ...(mu[1] !== mutantsBlock ? ['mutants'] : []),
  ...(docs !== out ? ['docs/simulator/link.html'] : [])];
if (CHECK) {
  if (changes.length) { console.error(`RED: stale or drifted — ${changes.join(', ')}`); process.exit(1); }
  console.log(`GREEN: ${ci.length} core slices, ${files.length} scenarios and the Lean corpus (sha256 ${corpusSha.slice(0, 12)}…) identical in the page and docs/simulator/link.html`);
  process.exit(0);
}
if (out !== html) writeFileSync(PAGE, out);
mkdirSync(dirname(DOCS), { recursive: true });
if (docs !== out) writeFileSync(DOCS, out);
console.log(changes.length ? `regenerated: ${changes.join(', ')}` : 'already up to date');
