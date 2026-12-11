#!/usr/bin/env node
/*
 * link-scenario-gate.mjs — the story suite of the cip45-cli link simulator.
 *
 *   node simulator/link-scenario-gate.mjs              run every section; exit 1 on any problem
 *   node simulator/link-scenario-gate.mjs --selftest   prove every section can fail, each for its own reason
 *   options: --core <file> --clauses <file> --guarantees <file> --theorems <file> --page <file>
 *            check another core, clause table, pinned list, Lean theorem list or page
 *
 * Sections, each with a stated denominator that must be non-zero and fully
 * executed:
 *   stories     every scenario tree replayed; every pinned expectation; every
 *               step found its Lean cell and agrees with it
 *   theorems    one row per guarantee of lean/Link/Statements.lean, keyed by
 *               its name, read off the theorem list the Lean prints from its
 *               compiled environment (link-theorems.json, kept fresh by the
 *               trace gate), so no modifier or attribute hides a theorem;
 *               each lamp is the first decision its docstring names;
 *               the guarantees are exactly those pinned in link-guarantees.json;
 *               every guarantee exhibited by some story step, and every case
 *               that file pins exhibited by a step of that case
 *   properties  each theorem row reds on a fabricated record that violates it,
 *               and on one record per conjunct where a checker tests several
 *   boundary    every entry point refuses a corrupted field by name, and a
 *               counter at 2^53 − 1 whose successor leaves the exact domain
 *   lean        the arms of `step` and every decision site on its path, both
 *               ways, read off lean/Link/Machine.lean
 *   clauses     every clause of every acceptance bullet of docs/stories/index.md
 *               is covered by atomic claims, each tied to the Lean and a step
 *   build       the page carries the core slices, scenarios and corpus verbatim
 *   page        the built page under a minimal DOM: no exception, the element
 *               contract, a story played through the picker, a refused step
 *               with its reason, ?selftest=1 titled PASS
 */
import { readFileSync, readdirSync, writeFileSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const arg = f => { const i = process.argv.indexOf(f); return i >= 0 ? process.argv[i + 1] : null; };
const SELFTEST = process.argv.includes('--selftest');
const QUIET = process.argv.includes('--quiet');
const PATHS = {
  core: arg('--core') || join(HERE, 'link-core.mjs'),
  clauses: arg('--clauses') || join(HERE, 'link-clauses.json'),
  guarantees: arg('--guarantees') || join(HERE, 'link-guarantees.json'),
  page: arg('--page') || join(ROOT, 'docs', 'simulator', 'link.html'),
  scenarios: join(HERE, 'link-scenarios'),
  corpus: join(HERE, 'link-corpus.json'),
  machine: join(ROOT, 'lean', 'Link', 'Machine.lean'),
  statements: join(ROOT, 'lean', 'Link', 'Statements.lean'),
  theoremList: arg('--theorems') || join(HERE, 'link-theorems.json'),
  stories: join(ROOT, 'docs', 'stories', 'index.md'),
  decisions: join(ROOT, 'docs', 'design', 'decisions.md'),
};
const read = p => readFileSync(p, 'utf8');
let tmpN = 0;
const TMP = mkdtempSync(join(tmpdir(), 'link-gate-'));
process.on('exit', () => rmSync(TMP, { recursive: true, force: true }));
async function loadCore(src) {
  const f = join(TMP, `core-${process.pid}-${tmpN++}.mjs`);
  writeFileSync(f, src);
  return import(pathToFileURL(f).href);
}
function loadEnv() {
  const scenarioFiles = readdirSync(PATHS.scenarios).filter(f => f.endsWith('.json')).sort();
  return {
    coreSrc: read(PATHS.core),
    scenarios: scenarioFiles.map(f => JSON.parse(read(join(PATHS.scenarios, f)))),
    scenarioFiles,
    corpus: JSON.parse(read(PATHS.corpus)),
    machine: read(PATHS.machine),
    statements: read(PATHS.statements),
    theoremList: JSON.parse(read(PATHS.theoremList)),
    storiesMd: read(PATHS.stories),
    decisionsMd: read(PATHS.decisions),
    clauses: JSON.parse(read(PATHS.clauses)),
    guarantees: JSON.parse(read(PATHS.guarantees)),
    page: existsSync(PATHS.page) ? read(PATHS.page) : null,
  };
}
const squash = t => t.replace(/\s+/g, ' ').trim();

/* ---- stories ------------------------------------------------------------- */
function sectionStories(C, env) {
  const problems = [];
  const discovered = env.scenarios.length;
  let executed = 0, steps = 0;
  for (const sc of env.scenarios) {
    const r = C.checkScenario(sc, 'story ' + sc.story, env.corpus);
    executed++; steps += r.stepsRun;
    problems.push(...r.problems);
  }
  if (discovered === 0) problems.push('stories: zero scenarios discovered');
  if (executed !== discovered) problems.push(`stories: ${discovered} discovered, ${executed} executed`);
  if (steps === 0) problems.push('stories: zero steps executed');
  const titles = env.scenarios.map(s => s.heading);
  const headings = storyHeadings(env.storiesMd);
  for (const hd of headings) if (!titles.includes(hd)) problems.push(`stories: the story "${hd}" has no scenario`);
  for (const t of titles) if (!headings.includes(t)) problems.push(`stories: scenario heading "${t}" is not a story`);
  return { problems, counts: { discovered, executed, steps } };
}

/* ---- theorems: one row per declaration ------------------------------------ */
// Every theorem of Statements.lean, in file order, with its docstring: the list the Lean
// prints from its compiled environment, whatever modifiers or attributes a theorem carries.
function leanTheoremsAll(list, problems = []) {
  const ts = list && Array.isArray(list.theorems) ? list.theorems : [];
  if (!list || list.source !== 'lean/Link/Statements.lean') problems.push('theorems: the theorem list is not the one of lean/Link/Statements.lean');
  if (!ts.length) problems.push('theorems: zero theorems in the Lean theorem list');
  return ts.map(t => ({ name: t.name, doc: typeof t.doc === 'string' ? squash(t.doc) : '', at: t.line }));
}
const helpersLineOf = list => { const s = ((list && list.sections) || []).find(x => /^### Proof helpers\b/.test(x.doc)); return s ? s.line : -1; };
const firstGuarantee = doc => doc.split(/[.;]/)[0].trim();
const decisionHeadings = md => [...md.matchAll(/^## (.+)$/gm)].map(m => m[1].trim());
// A guarantee is a theorem whose docstring names a decision of docs/design/decisions.md
// first. Every other theorem must sit in the "Proof helpers" section, which ends where
// the first guarantee starts: a guarantee that lost its docstring is a problem, not a
// silently dropped row.
function leanTheorems(list, decisionsMd, problems = []) {
  const all = leanTheoremsAll(list, problems);
  const headings = decisionHeadings(decisionsMd);
  if (!headings.length) problems.push('theorems: zero decisions read from docs/design/decisions.md');
  const helpers = helpersLineOf(list);
  const guarantees = all.filter(t => headings.includes(firstGuarantee(t.doc)));
  const firstAt = guarantees.length ? guarantees[0].at : Infinity;
  for (const t of all) if (!guarantees.includes(t) && !(helpers >= 0 && t.at > helpers && t.at < firstAt))
    problems.push(`theorems: ${t.name} names no decision first and is not a proof helper`);
  return guarantees;
}
function sectionTheorems(C, env) {
  const problems = [];
  const decls = leanTheorems(env.theoremList, env.decisionsMd, problems);
  const rows = C.THEOREMS.map(t => t.id);
  if (!decls.length) problems.push('theorems: zero declarations read from Statements.lean');
  for (const d of decls) {
    if (!rows.includes(d.name)) problems.push(`theorems: declaration ${d.name} has no checker row`);
    const row = C.THEOREMS.find(t => t.id === d.name);
    if (row && row.group !== firstGuarantee(d.doc)) problems.push(`theorems: ${d.name} is in the lamp "${row.group}" but its docstring names "${firstGuarantee(d.doc)}" first`);
  }
  for (const r of rows) if (!decls.some(d => d.name === r)) problems.push(`theorems: row ${r} names no declaration`);
  if (new Set(rows).size !== rows.length) problems.push('theorems: a row is listed twice');
  for (const r of rows) {
    const n = C.LAMPS.filter(l => l.lean.includes(r)).length;
    if (n !== 1) problems.push(`theorems: ${r} is listed in ${n} lamps`);
  }
  // the report has exactly one row per declaration, each naming itself
  const rec = C.stepRecord(env.scenarios[0] ? env.scenarios[0].params : null, env.scenarios[0] ? env.scenarios[0].checks : null, 'starting', 'start', [], true, null);
  const keys = Object.keys(rec.lamps || {});
  for (const d of decls) if (!keys.includes(d.name)) problems.push(`theorems: the report has no row ${d.name}`);
  for (const k of keys) { if (!decls.some(d => d.name === k)) problems.push(`theorems: the report row ${k} names no declaration`); else if (!(rec.lamps[k].by.length === 1 && rec.lamps[k].by[0] === k)) problems.push(`theorems: the row ${k} is by ${rec.lamps[k].by}`); }
  // every declaration exhibited by a pinned story step
  const shown = new Set();
  for (const sc of env.scenarios) for (const st of [...sc.steps, ...(sc.forks || []).flatMap(f => f.steps)]) for (const x of (st.expect && st.expect.exhibits) || []) shown.add(x);
  for (const d of decls) if (!shown.has(d.name)) problems.push(`theorems: no story step exhibits ${d.name}`);
  // the pinned list: a guarantee leaves the set, or joins it, only with this file in the same change
  const pinned = (env.guarantees && env.guarantees.guarantees) || [];
  const all = leanTheoremsAll(env.theoremList);
  if (!pinned.length) problems.push('theorems: zero guarantees pinned in link-guarantees.json');
  if (new Set(pinned).size !== pinned.length) problems.push('theorems: a pinned guarantee is listed twice');
  for (const n of pinned) if (!decls.some(d => d.name === n)) problems.push(`theorems: the pinned guarantee ${n} is not a guarantee of Statements.lean: ${all.some(t => t.name === n) ? 'its docstring no longer names a decision first' : 'there is no such theorem'}`);
  for (const d of decls) if (!pinned.includes(d.name)) problems.push(`theorems: the guarantee ${d.name} is not pinned in link-guarantees.json`);
  for (const r of rows) if (!pinned.includes(r)) problems.push(`theorems: the checker row ${r} is not a pinned guarantee`);
  // the pinned cases: each shown by a story step accepted from that state on that event
  const cases = (env.guarantees && env.guarantees.cases) || [];
  const played = [];
  for (const sc of env.scenarios) {
    const r = C.checkScenario(sc, 'story ' + sc.story, null);
    for (const t of r.timeline) played.push(t.record);
    for (const fk of r.forks) for (const t of fk.timeline) played.push(t.record);
  }
  let shownCases = 0;
  for (const k of cases) {
    const what = `the case ${k.theorem} on ${k.event} in ${k.before}`;
    if (!pinned.includes(k.theorem)) problems.push(`theorems: ${what} is not of a pinned guarantee`);
    if (!k.source || !env.statements.includes(k.source)) problems.push(`theorems: ${what} cites “${k.source}”, which is not in Statements.lean`);
    const hit = played.some(r => r.ok && C.ctorOf(r.before) === k.before && C.ctorOf(r.event) === k.event && r.lamps && r.lamps[k.theorem] && r.lamps[k.theorem].exhibited);
    if (hit) shownCases++; else problems.push(`theorems: no story step exhibits ${k.theorem} on ${k.event} in ${k.before} (${k.why})`);
  }
  if (!played.length) problems.push('theorems: zero story steps played for the pinned cases');
  return { problems, counts: { theorems: all.length, declarations: decls.length, pinned: pinned.length, rows: rows.length, lamps: C.LAMPS.length, exhibitedByStories: [...shown].filter(x => rows.includes(x)).length, cases: cases.length, casesShown: shownCases } };
}

/* ---- properties: each row reds on a record that violates it -------------- */
const W = { address: 'peer:4f1c2a', name: 'Veridian' };
const W2 = { address: 'peer:9b0277', name: 'Veridian' };
function fabricated(C, env) {
  const sc = env.scenarios.find(s => s.story === 2) || env.scenarios[0];
  const pS = sc.params, pI = { ...pS, request: 'identifier', expectedKey: null }, ch = sc.checks;
  const sig = ch.verifies[0].signature, aid = ch.wellFormedIdentifier[0], url = ch.isHttpUrl[0];
  const mk = C.mk;
  const R = (o) => ({ history: [], reachable: false, ok: true, observation: 'none', ...o });
  const wfa = n => mk('waitingForAnswer', { elapsed: n, wallet: W });
  const closing = o => mk('closing', { outcome: o, wallet: W });
  const ended = o => mk('ended', { outcome: o });
  const printed = o => mk('printed', { outcome: o });
  const out = mk('declined', { code: 2, text: 't' });
  const ann = n => mk('announcing', { elapsed: n });
  const tu = f => mk('trackerUnreachable', { failure: f });
  const lb = f => mk('linkBroken', { failure: f });
  const histTo = (p, evs) => { const r = C.replay(p, ch, 'starting', evs); return r.history; };
  const runId = ['start', 'trackerAnswered', mk('walletConnects', { offeredCalls: ['identifier'], wallet: W }), 'proceed'];
  const runSig = ['start', 'trackerAnswered', mk('walletConnects', { offeredCalls: ['signature'], wallet: W }), 'proceed'];
  return {
    exactlyOneOutcome: R({ params: pI, checks: ch, before: closing(out), event: 'closed', state: ended(out), observation: 'none', reachable: true, history: histTo(pI, [...runId, mk('answerError', { code: 2, text: 't' })]) }),
    everyRunEnds: null,
    scanLimitHonoured: R({ params: pI, checks: ch, before: mk('waitingForScan', { elapsed: 4 }), event: 'tick', state: mk('waitingForScan', { elapsed: 5 }) }),
    answerLimitHonoured: R({ params: pI, checks: ch, before: wfa(59), event: 'tick', state: wfa(60) }),
    trackerLimitHonoured: R({ params: pI, checks: ch, before: ann(0), event: 'tick', state: ann(1) }),
    announcingEndsWithinLimit: [
      { what: 'a tick that keeps announcing at the limit', rec: R({ params: pI, checks: ch, before: ann(0), event: 'tick', state: ann(1), reachable: true, history: histTo(pI, ['start']) }) },
      { what: 'a tracker answer accepted with the clock at the limit', rec: R({ params: pI, checks: ch, before: ann(pI.trackerLimit), event: 'trackerAnswered', state: mk('waitingForScan', { elapsed: 0 }), reachable: true, history: histTo(pI, ['start']) }) },
    ],
    trackerWaitBounded: [
      { what: 'leaves Announcing into a scan wait already running', rec: R({ params: pI, checks: ch, before: ann(0), event: 'trackerAnswered', state: mk('waitingForScan', { elapsed: 2 }), reachable: true, history: histTo(pI, ['start']) }) },
      { what: 'more ticks than the limit while announcing', rec: R({ params: pI, checks: ch, before: ann(pI.trackerLimit), event: 'tick', state: ann(pI.trackerLimit + 1), reachable: true, history: [...histTo(pI, ['start']), ...Array.from({ length: pI.trackerLimit }, (_, k) => ({ before: ann(k), event: 'tick', observation: 'none' }))] }) },
    ],
    oneRequestPerRun: R({ params: pS, checks: ch, before: mk('connected', { offeredCalls: ['signature'], wallet: W }), event: 'proceed', state: wfa(0), observation: mk('sent', { request: 'identifier', wallet: W }), reachable: true, history: histTo(pS, runSig.slice(0, 3)) }),
    firstWalletServed: R({ params: pS, checks: ch, before: closing(out), event: mk('walletConnects', { offeredCalls: [], wallet: W2 }), state: mk('closing', { outcome: out, wallet: W2 }), observation: mk('walletRefused', { wallet: W2 }) }),
    missingCall: R({ params: pI, checks: ch, before: mk('connected', { offeredCalls: ['signature'], wallet: W }), event: 'proceed', state: wfa(0), observation: mk('sent', { request: 'identifier', wallet: W }) }),
    successOnlyWithResult: R({ params: pI, checks: ch, before: closing(mk('identifierReceived', { identifier: 'x', oobi: url })), event: 'closed', state: ended(mk('identifierReceived', { identifier: 'x', oobi: url })), observation: printed(mk('identifierReceived', { identifier: 'x', oobi: url })), reachable: true, history: histTo(pI, runId) }),
    signatureChecked: R({ params: pS, checks: ch, before: closing(mk('signatureReceived', { signature: 'hello' })), event: 'closed', state: ended(mk('signatureReceived', { signature: 'hello' })), observation: printed(mk('signatureReceived', { signature: 'hello' })), reachable: true, history: histTo(pS, runSig) }),
    malformedSignature: R({ params: pS, checks: ch, before: wfa(0), event: mk('answerSignature', { signature: 'hello' }), state: closing(mk('signatureReceived', { signature: 'hello' })) }),
    signatureDoesNotVerify: R({ params: pS, checks: ch, before: wfa(0), event: mk('answerSignature', { signature: ch.wellFormedSignature[1] }), state: closing(mk('signatureReceived', { signature: ch.wellFormedSignature[1] })) }),
    outcomesMatchRequest: R({ params: pI, checks: ch, before: closing(mk('signatureReceived', { signature: sig })), event: 'closed', state: ended(mk('signatureReceived', { signature: sig })), observation: printed(mk('signatureReceived', { signature: sig })), reachable: true, history: histTo(pI, runId) }),
    walletErrorsToldApart: R({ params: pS, checks: ch, before: wfa(0), event: mk('answerError', { code: 2, text: 't' }), state: closing(mk('declined', { code: 3, text: 't' })) }),
    walletErrorDataKept: R({ params: pS, checks: ch, before: closing(mk('declined', { code: 2, text: 'other' })), event: 'closed', state: ended(mk('declined', { code: 2, text: 'other' })), observation: printed(mk('declined', { code: 2, text: 'other' })), reachable: true, history: histTo(pS, [...runSig, mk('answerError', { code: 2, text: 't' })]) }),
    badTextNeverReachesNetwork: R({ params: { ...pS, request: { signature: { identifier: aid, text: [] } } }, checks: ch, before: 'starting', event: 'start', state: ann(0) }),
    unreadableIdentifier: R({ params: pI, checks: ch, before: wfa(0), event: mk('answerIdentifier', { identifier: 'bad', oobi: url }), state: closing(mk('identifierReceived', { identifier: 'bad', oobi: url })) }),
    unreadableError: R({ params: pS, checks: ch, before: wfa(0), event: mk('answerError', { code: 42, text: 't' }), state: closing(mk('declined', { code: 2, text: 't' })) }),
    interruptEndsRun: R({ params: pS, checks: ch, before: mk('waitingForScan', { elapsed: 0 }), event: 'interrupt', state: mk('waitingForScan', { elapsed: 0 }), reachable: true, history: histTo(pS, ['start', 'trackerAnswered']) }),
    decidedOutcomeKept: R({ params: pS, checks: ch, before: closing(out), event: 'interrupt', state: ended(mk('interrupted', { during: 'connected' })), observation: printed(mk('interrupted', { during: 'connected' })) }),
    openLinkClosedBeforeResult: R({ params: pI, checks: ch, before: wfa(0), event: 'tick', state: ended(out), observation: printed(out), reachable: true, history: histTo(pI, runId) }),
    approvalScreenDeclaration: R({ params: pI, checks: ch, before: mk('waitingForScan', { elapsed: 0 }), event: mk('walletConnects', { offeredCalls: [], wallet: W }), state: mk('connected', { offeredCalls: [], wallet: W }), observation: mk('declared', { address: 'https://example.org', callerName: 'cip45-cli', wallet: W }) }),
    trackerUnreachableOnlyIfNoneAnswered: [
      { what: 'a report ending on the limit', rec: R({ params: pI, checks: ch, before: ann(0), event: mk('noTrackerAnswered', { failure: 'f' }), state: ended(tu(mk('limitReached', { limit: 1 }))), observation: printed(tu(mk('limitReached', { limit: 1 }))), reachable: true, history: histTo(pI, ['start']) }) },
      { what: 'after a wallet was accepted', rec: R({ params: pI, checks: ch, before: ann(0), event: mk('noTrackerAnswered', { failure: 'f' }), state: ended(tu(mk('failed', { description: 'f' }))), observation: printed(tu(mk('failed', { description: 'f' }))), reachable: true, history: histTo(pI, runId.slice(0, 3)) }) },
    ],
    exitGroupsDistinctAndComplete: null,
    validStartAnnounces: R({ params: pI, checks: ch, before: 'starting', event: 'start', state: ended(mk('badUsage', { invalidArguments: false, invalidText: false })) }),
    invalidArgumentsEndRun: R({ params: { ...pI, argumentsValid: false }, checks: ch, before: 'starting', event: 'start', state: ann(0) }),
    trackerAnswerStartsScan: R({ params: pI, checks: ch, before: ann(0), event: 'trackerAnswered', state: mk('waitingForScan', { elapsed: 1 }) }),
    noTrackerEndsRun: R({ params: pI, checks: ch, before: ann(0), event: mk('noTrackerAnswered', { failure: 'f' }), state: ended(tu(mk('failed', { description: 'g' }))), observation: printed(tu(mk('failed', { description: 'g' }))) }),
    scanTickBelowLimit: R({ params: pI, checks: ch, before: mk('waitingForScan', { elapsed: 1 }), event: 'tick', state: mk('waitingForScan', { elapsed: 1 }) }),
    offeredCallSendsRequest: R({ params: pI, checks: ch, before: mk('connected', { offeredCalls: ['identifier'], wallet: W }), event: 'proceed', state: wfa(1), observation: mk('sent', { request: 'identifier', wallet: W }) }),
    answerTickBelowLimit: R({ params: pI, checks: ch, before: wfa(1), event: 'tick', state: wfa(3) }),
    identifierAccepted: R({ params: pI, checks: ch, before: wfa(0), event: mk('answerIdentifier', { identifier: aid, oobi: url }), state: closing(mk('identifierReceived', { identifier: url, oobi: aid })) }),
    signatureAccepted: R({ params: pS, checks: ch, before: wfa(0), event: mk('answerSignature', { signature: sig }), state: closing(mk('malformedSignature', { received: sig })) }),
    brokenLinkEndsRun: R({ params: pI, checks: ch, before: wfa(0), event: mk('linkBroken', { failure: 'f' }), state: ended(lb('g')), observation: printed(lb('g')) }),
    linkBrokenKeepsWhatFailed: R({ params: pI, checks: ch, before: wfa(0), event: mk('linkBroken', { failure: 'f' }), state: ended(lb('g')), observation: printed(lb('g')), reachable: true, history: histTo(pI, runId) }),
    closedPrintsOutcome: R({ params: pI, checks: ch, before: closing(out), event: 'closed', state: ended(out), observation: 'none' }),
    refusedPairs: R({ params: pI, checks: ch, before: mk('waitingForScan', { elapsed: 0 }), event: mk('linkBroken', { failure: 'f' }), state: ended(lb('f')), observation: printed(lb('f')) }),
    outcomeGroupTable: R({ params: pI, checks: ch, before: wfa(0), event: mk('answerError', { code: 2, text: 't' }), state: closing(out), outcome: { value: out, group: 'timedOut', name: 'declined' } }),
    outcomeNameTable: R({ params: pI, checks: ch, before: wfa(0), event: mk('answerError', { code: 2, text: 't' }), state: closing(out), outcome: { value: out, group: 'refusedOrDeclined', name: 'refused' } }),
    outcomeNamesDistinguishCases: R({ params: pI, checks: ch, before: wfa(0), event: mk('answerError', { code: 2, text: 't' }), state: closing(out), outcome: { value: out, group: 'refusedOrDeclined', name: 'wallet timed out' } }),
    repeatConnectionAcknowledged: R({ params: pS, checks: ch, before: closing(out), event: mk('walletConnects', { offeredCalls: [], wallet: W }), state: ended(out), observation: printed(out) }),
    wrongKindAnswerCloses: R({ params: pS, checks: ch, before: wfa(0), event: mk('answerIdentifier', { identifier: aid, oobi: url }), state: wfa(0) }),
    validTextIff: R({ params: pS, checks: ch, before: 'starting', event: 'start', state: ann(0), textValid: false }),
    requestCallMatchesKind: R({ params: pS, checks: ch, before: mk('connected', { offeredCalls: ['signature'], wallet: W }), event: 'proceed', state: wfa(0), observation: mk('sent', { request: pS.request, wallet: W }), requiredCall: { identifier: 'identifier', signature: 'identifier' } }),
    heldWalletPreserved: R({ params: pS, checks: ch, before: mk('connected', { offeredCalls: ['signature'], wallet: W }), event: mk('walletConnects', { offeredCalls: [], wallet: W2 }), state: mk('connected', { offeredCalls: [], wallet: W2 }), observation: mk('walletRefused', { wallet: W2 }), reachable: true, history: histTo(pS, runSig.slice(0, 3)) }),
    elapsedBelowLimits: R({ params: pI, checks: ch, before: ann(0), event: 'trackerAnswered', state: mk('waitingForScan', { elapsed: 5 }), reachable: true, history: histTo(pI, ['start']) }),
  };
}
// exitGroupsDistinctAndComplete reads the core's Outcome.group over every constructor, and everyRunEnds
// drives the core's own step from the record's state: no record can violate them; their named mutants red them
const STRUCTURAL = { exitGroupsDistinctAndComplete: 'interrupted group becomes bad usage', everyRunEnds: 'closed no longer ends Closing' };
function sectionProperties(C, env) {
  const problems = [];
  const V = fabricated(C, env);
  let fed = 0;
  for (const th of C.THEOREMS) {
    if (!(th.id in V)) { problems.push(`properties: no fabricated record for ${th.id}`); continue; }
    if (V[th.id] === null) { if (!STRUCTURAL[th.id]) problems.push(`properties: ${th.id} has neither a fabricated record nor a structural mutant`); continue; }
    const cases = Array.isArray(V[th.id]) ? V[th.id] : [{ what: null, rec: V[th.id] }];
    if (!cases.length) problems.push(`properties: zero fabricated records for ${th.id}`);
    for (const { what, rec } of cases) {
      const rows = C.theoremReport(rec);
      fed++;
      const which = what ? ` (${what})` : '';
      if (!rows[th.id] || !rows[th.id].exhibited) problems.push(`properties: the fabricated record for ${th.id} does not exhibit it${which}`);
      else if (rows[th.id].holds) problems.push(`properties: ${th.id} holds on a record that violates it${which}`);
    }
  }
  if (!fed) problems.push('properties: zero fabricated records fed');
  return { problems, counts: { fed, structural: Object.keys(STRUCTURAL).length } };
}

/* ---- boundary: exact values at every entry point -------------------------- */
function sectionBoundary(C, env) {
  const problems = [];
  const sc = env.scenarios[0];
  const p = sc.params, ch = sc.checks, MAX = C.NAT_MAX;
  const W0 = { address: 'a', name: 'n' };
  const cases = [
    ['params.scanLimit', { p: { ...p, scanLimit: 1.5 } }, 'invalid-nat'],
    ['params.scanLimit', { p: { ...p, scanLimit: MAX + 1 } }, 'invalid-nat'],
    ['params.scanLimit', { p: { ...p, scanLimit: -1 } }, 'invalid-nat'],
    ['params.scanLimit', { p: { ...p, scanLimit: 0 } }, 'invalid-params'],
    ['params.answerLimit', { p: { ...p, answerLimit: '3' } }, 'invalid-nat'],
    ['params.answerLimit', { p: { ...p, answerLimit: 0 } }, 'invalid-params'],
    ['params.trackerLimit', { p: { ...p, trackerLimit: MAX + 1 } }, 'invalid-nat'],
    ['params.trackerLimit', { p: { ...p, trackerLimit: 0 } }, 'invalid-params'],
    ['params.callerName', { p: { ...p, callerName: 7 } }, 'invalid-params'],
    ['params', { p: (({ trackerLimit, ...rest }) => rest)(p) }, 'invalid-params'],
    ['params', { p: { ...p, seed: 0 } }, 'invalid-params'],
    ['params.argumentsValid', { p: { ...p, argumentsValid: 1 } }, 'invalid-params'],
    ['params.request', { p: { ...p, request: 'everything' } }, 'invalid-params'],
    ['params.request.text[1]', { p: { ...p, request: { signature: { identifier: 'i', text: [1, 256] } } } }, 'invalid-byte'],
    ['params.trackers', { p: { ...p, trackers: [1] } }, 'invalid-params'],
    ['checks.verifies[0].text[0]', { c: { ...ch, verifies: [{ key: 'k', signature: 's', text: [-1] }] } }, 'invalid-byte'],
    ['checks', { c: { ...ch, extra: [] } }, 'invalid-checks'],
    ['checks.isHttpUrl', { c: { ...ch, isHttpUrl: [3] } }, 'invalid-checks'],
    ['state.waitingForScan.elapsed', { s: { waitingForScan: { elapsed: MAX + 2 } } }, 'invalid-nat'],
    ['state.announcing.elapsed', { s: { announcing: { elapsed: -1 } } }, 'invalid-nat'],
    ['state.announcing', { s: 'announcing' }, 'invalid-state'],
    ['state.ended.outcome.failure.limit', { s: { ended: { outcome: { trackerUnreachable: { failure: { limitReached: { limit: 0.5 } } } } } } }, 'invalid-nat'],
    ['state.ended.outcome.failure', { s: { ended: { outcome: { trackerUnreachable: { failure: 'none' } } } } }, 'invalid-state'],
    ['state.ended.outcome.code', { s: { ended: { outcome: { declined: { code: null, text: 't' } } } } }, 'invalid-int'],
    ['state.ended.outcome.linkBroken', { s: { ended: { outcome: 'linkBroken' } } }, 'invalid-state'],
    ['state.waitingForAnswer.elapsed', { s: { waitingForAnswer: { elapsed: -1, wallet: W0 } } }, 'invalid-nat'],
    ['state.waitingForScan', { s: { waitingForScan: { elapsed: 0, stranger: 1 } } }, 'invalid-state'],
    ['state', { s: { waitingForScan: { elapsed: 0 }, starting: null } }, 'invalid-state'],
    ['state', { s: 'idle' }, 'invalid-state'],
    ['state.connected.wallet', { s: { connected: { offeredCalls: [], wallet: { address: 'a' } } } }, 'invalid-state'],
    ['state.connected.offeredCalls', { s: { connected: { offeredCalls: ['pay'], wallet: W0 } } }, 'invalid-state'],
    ['state.ended.outcome.limit', { s: { ended: { outcome: { scanTimedOut: { limit: 2.5 } } } } }, 'invalid-nat'],
    ['state.ended.outcome.answer.code', { s: { ended: { outcome: { unexpectedAnswer: { answer: { error: { code: 0.5, text: 't' } } } } } } }, 'invalid-int'],
    ['event.code', { e: { answerError: { code: MAX + 2, text: 't' } } }, 'invalid-int'],
    ['event.answerError', { e: { answerError: { code: 1 } } }, 'invalid-event'],
    ['event.noTrackerAnswered.failure', { e: { noTrackerAnswered: { failure: 3 } } }, 'invalid-event'],
    ['event.linkBroken', { e: 'linkBroken' }, 'invalid-event'],
    ['event', { e: { steal: {} } }, 'invalid-event'],
  ];
  const entry = {
    step: (q) => C.step(q.p, q.c, q.s, q.e),
    stepRecord: (q) => C.stepRecord(q.p, q.c, q.s, q.e, [], false, null),
    attempt: (q) => C.attempt(C.seeded(C.newSession(q.p, q.c), q.s), q.e).record,
    replay: (q) => { const r = C.replay(q.p, q.c, q.s, [q.e]); return r; },
  };
  let driven = 0;
  for (const [field, over, reason] of cases) {
    const q = { p: over.p || p, c: over.c || ch, s: over.s || 'starting', e: over.e || 'start' };
    for (const [name, fn] of Object.entries(entry)) {
      let r;
      try { r = fn(q); } catch (e) { problems.push(`boundary: ${name} threw on ${field}: ${e.message}`); continue; }
      driven++;
      const want = name === 'replay' ? field.replace(/^state/, 'origin') : field;
      if (!r || r.ok !== false || r.reason !== reason || r.field !== want) problems.push(`boundary: ${name} on corrupted ${want} gives ${r && (r.ok ? 'accepted' : r.reason + '/' + r.field)}, expected ${reason}/${want}`);
    }
  }
  // the corpus verifier refuses a corrupted cell by name instead of replaying it
  const cell = { ...env.corpus.grid[0], state: { waitingForScan: { elapsed: -3 } } };
  const cc = C.checkCorpus({ ...env.corpus, grid: [cell], traces: [], stories: [] });
  driven++;
  if (!cc.reasons.some(x => /corrupted cell invalid-nat\/state\.waitingForScan\.elapsed/.test(x))) problems.push('boundary: checkCorpus does not refuse a corrupted cell by name');
  const res = { ...env.corpus.grid[0], result: { state: { waitingForScan: { elapsed: 0.5 } }, observation: 'none' }, refusal: null };
  const cr = C.checkCorpus({ ...env.corpus, grid: [res], traces: [], stories: [] });
  driven++;
  if (!cr.reasons.some(x => /corrupted cell invalid-nat\/result\.state\.waitingForScan\.elapsed/.test(x))) problems.push('boundary: checkCorpus does not validate a cell\'s result');
  // counters at the bound: valid inputs whose successor is not exact
  const big = { ...p, scanLimit: MAX, answerLimit: MAX, trackerLimit: MAX };
  for (const [s, field] of [[{ announcing: { elapsed: MAX } }, 'state.announcing.elapsed'], [{ waitingForScan: { elapsed: MAX } }, 'state.waitingForScan.elapsed'], [{ waitingForAnswer: { elapsed: MAX, wallet: W0 } }, 'state.waitingForAnswer.elapsed']]) {
    const r = C.step(big, ch, s, 'tick'); driven++;
    if (r.ok !== false || r.reason !== 'invalid-nat' || r.field !== field) problems.push(`boundary: a tick at 2^53 − 1 gives ${r.ok ? 'accepted' : r.reason + '/' + r.field}, expected invalid-nat/${field}`);
    const rec = C.stepRecord(big, ch, s, 'tick', [], false, null);
    if (Object.values(rec.lamps).some(l => l.exhibited)) problems.push('boundary: a step refused at the boundary exhibits a theorem');
  }
  // one below the bound is exact and accepted
  for (const s of [{ announcing: { elapsed: MAX - 1 } }, { waitingForScan: { elapsed: MAX - 1 } }]) { const r = C.step(big, ch, s, 'tick'); driven++; if (!r.ok) problems.push('boundary: a tick at 2^53 − 2 is refused'); }
  if (!driven) problems.push('boundary: zero cases driven');
  return { problems, counts: { cases: cases.length, driven } };
}

/* ---- lean: the arms of step and every decision site ---------------------- */
function leanDecls(text) {
  const lines = text.split('\n');
  const starts = [];
  lines.forEach((l, i) => {
    const m = /^(?:private\s+)?(def|theorem|abbrev|structure|inductive|instance)\s+([\w.]+)/.exec(l);
    if (m) starts.push({ name: m[2], kind: m[1], line: i });
    else if (/^(end|namespace|\/--)/.test(l)) starts.push({ name: null, line: i });
  });
  const out = {};
  starts.forEach((s, k) => { if (s.name) out[s.name] = { kind: s.kind, lines: lines.slice(s.line, k + 1 < starts.length ? starts[k + 1].line : lines.length).filter(l => !/^\s*--/.test(l)) }; });
  return out;
}
// the arms of a declaration's top-level match: the least-indented `| ` lines; a head without `=>` continues
function armsOf(decl) {
  const ls = decl.lines;
  const bars = ls.map((l, i) => ({ l, i, ind: /^(\s*)\| /.exec(l) })).filter(x => x.ind);
  if (!bars.length) return [];
  const min = Math.min(...bars.map(b => b.ind[1].length));
  const arms = [];
  let open = null;
  ls.forEach((l, i) => {
    const m = /^(\s*)\| (.*)$/.exec(l);
    if (m && m[1].length === min) {
      if (open && !open.headDone) { open.head += ' | ' + m[2]; open.lines.push(l); if (m[2].includes('=>')) open.headDone = true; return; }
      open = { head: m[2], lines: [l], headDone: m[2].includes('=>') };
      arms.push(open);
    } else if (open) open.lines.push(l);
  });
  return arms.map(a => {
    const [pat, ...body] = a.head.split('=>');
    return { patterns: splitTop(squash(pat), '|').map(squash), text: squash(a.lines.join('\n')), lines: a.lines, body: squash(body.join('=>')) };
  });
}
function splitTop(t, sep) {
  const out = []; let depth = 0, cur = '';
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if ('([{'.includes(ch)) depth++; if (')]}'.includes(ch)) depth--;
    if (depth === 0 && t.startsWith(sep, i) && !(sep === '|' && (t[i + 1] === '|' || t[i - 1] === '|'))) { out.push(cur); cur = ''; i += sep.length - 1; continue; }
    cur += ch;
  }
  out.push(cur);
  return out.map(s => s.trim()).filter(Boolean);
}
// every site in a block of Lean: if-conditions split at || && ∧ ∨, and the arms of inner matches
function sitesIn(lines, minInd) {
  const sites = [];
  const text = lines.join('\n');
  for (const m of text.matchAll(/\bif\s+([^\n]*?)\s+then\b/g)) {
    let parts = [m[1]];
    for (const op of ['||', '&&', '∧', '∨']) parts = parts.flatMap(p => splitTop(p, op));
    sites.push(...parts.map(squash));
  }
  for (const l of lines) {
    const m = /^(\s*)\| (.*?) =>/.exec(l);
    if (m && m[1].length > minInd) sites.push(squash(m[2]));
  }
  return sites;
}
const DECISION_DECLS = ['step', 'checkSignature', 'walletError', 'validText'];
const NON_DECISION = { move: 'builds a result', finish: 'builds a result', 'Request.call': 'maps a request to its call, total' };
function sectionLean(C, env) {
  const problems = [];
  const decls = leanDecls(env.machine);
  if (!decls.step) return { problems: ['lean: no step declaration in Machine.lean'], counts: {} };
  const arms = armsOf(decls.step);
  if (arms.length !== C.STEP_ARMS.length) problems.push(`lean: step has ${arms.length} arms, the core ${C.STEP_ARMS.length}`);
  arms.forEach((a, i) => {
    const js = C.STEP_ARMS[i];
    if (!js) return;
    if (JSON.stringify(a.patterns) !== JSON.stringify(js.lean.map(squash))) problems.push(`lean: arm ${i + 1} is “${a.patterns.join(' | ')}” in the Lean, “${js.lean.join(' | ')}” in the core (${js.id})`);
  });
  // the sites, Lean side
  const leanSites = [];
  arms.forEach((a, i) => {
    const minInd = /^(\s*)/.exec(a.lines[0])[1].length;
    const body = [a.lines[0].replace(/^[^=]*=>/, ''), ...a.lines.slice(1)];
    for (const t of sitesIn(body, minInd)) leanSites.push({ decl: 'step', arm: C.STEP_ARMS[i] ? C.STEP_ARMS[i].id : '?', text: t });
  });
  for (const d of DECISION_DECLS.slice(1)) {
    if (!decls[d]) { problems.push(`lean: no declaration ${d}`); continue; }
    if (d === 'validText') {
      const body = squash(decls[d].lines.join(' ')).split(':=').slice(1).join(':=');
      for (const t of splitTop(body, '&&')) leanSites.push({ decl: d, arm: null, text: squash(t) });
    } else for (const t of sitesIn(decls[d].lines, -1)) leanSites.push({ decl: d, arm: null, text: t });
  }
  const key = s => `${s.decl}/${s.arm}/${squash(s.text)}`;
  const claimed = C.DECISION_SITES.map(key);
  for (const s of leanSites) {
    const n = claimed.filter(k => k === key(s)).length;
    if (n !== 1) problems.push(`lean: the site “${s.text}” (${s.decl}${s.arm ? ' arm ' + s.arm : ''}) is claimed ${n} times`);
  }
  for (const s of C.DECISION_SITES) if (!leanSites.some(l => key(l) === key(s))) problems.push(`lean: the claimed site “${s.text}” (${s.decl}${s.arm ? ' arm ' + s.arm : ''}) is not in the Lean`);
  // the refusing site
  for (const [name, g] of Object.entries(C.LEAN_GUARDS)) {
    const i = C.STEP_ARMS.findIndex(a => a.id === g.arm);
    if (i < 0 || !arms[i] || !arms[i].body.includes(squash(g.text))) problems.push(`lean: the refusal ${name} is not “${g.text}” in the arm ${g.arm}`);
  }
  if (!C.REASONS.includes('event-outside-state')) problems.push('lean: the core does not name the Lean refusal');
  const refusing = arms.filter(a => /\.error\b/.test(a.body));
  if (refusing.length !== Object.keys(C.LEAN_GUARDS).length) problems.push(`lean: ${refusing.length} arms of step refuse, ${Object.keys(C.LEAN_GUARDS).length} refusal names claim them`);
  // functions on the path from step: each a decision declaration or declared non-deciding
  const names = Object.keys(decls).filter(n => decls[n].kind === 'def' || decls[n].kind === 'abbrev');
  const fields = new Set(Object.values(decls).filter(d => d.kind === 'structure').flatMap(d => d.lines.map(l => /^\s+(\w+)\s*:/.exec(l)).filter(Boolean).map(m => m[1])));
  const calls = d => names.filter(n => n !== d && new RegExp(`(^|[^\\w.])${n.replace('.', '\\.')}\\b` + (fields.has(n.split('.').pop()) ? '' : `|\\.${n.split('.').pop()}\\b`)).test(decls[d].lines.slice(1).join('\n').replace(/^.*?:=/s, '')));
  const reach = new Set(['step']); const queue = ['step'];
  while (queue.length) for (const n of calls(queue.shift())) if (!reach.has(n)) { reach.add(n); queue.push(n); }
  for (const n of reach) if (!DECISION_DECLS.includes(n) && !NON_DECISION[n]) problems.push(`lean: step calls ${n}, which is neither read for decision sites nor declared non-deciding`);
  // every decision name the core records belongs to a site, and every site was taken by some story or corpus step
  const known = new Set(C.DECISION_SITES.flatMap(s => s.names));
  const seen = new Set();
  for (const sc of env.scenarios) { const r = C.checkScenario(sc, 's', null); for (const t of [...r.timeline, ...r.forks.flatMap(f => f.timeline)]) for (const d of t.record.decisions || []) seen.add(d); }
  for (const cell of C.allCells(env.corpus)) { const r = C.step(cell.params, cell.checks, cell.state, cell.event); for (const d of r.decisions || []) seen.add(d); }
  for (const d of seen) if (!known.has(d)) problems.push(`lean: the core records the decision ${d}, which no site claims`);
  for (const s of C.DECISION_SITES) if (!s.names.some(n => seen.has(n))) problems.push(`lean: the site “${s.text}” was never taken`);
  if (!leanSites.length) problems.push('lean: zero decision sites read');
  return { problems, counts: { arms: arms.length, sites: leanSites.length, claimed: C.DECISION_SITES.length, reached: [...reach].sort().join(' ') } };
}

/* ---- clauses -------------------------------------------------------------- */
function storyHeadings(md) { return [...md.matchAll(/^## (.+)$/gm)].map(m => m[1].trim()).filter(h => h !== 'Who this page is for'); }
function storyBullets(md) {
  const out = {}; let cur = null;
  for (const l of md.split('\n')) {
    const h = /^## (.+)$/.exec(l); if (h) { cur = h[1].trim(); out[cur] = []; continue; }
    const b = /^- (.+)$/.exec(l); if (b && cur) out[cur].push(b[1].replace(/’/g, '\''));
  }
  return out;
}
function sectionClauses(C, env) {
  const problems = [];
  const atoms = env.clauses.atoms || [];
  const bullets = storyBullets(env.storiesMd);
  const decls = { ...leanDecls(env.machine) };
  const arms = decls.step ? armsOf(decls.step) : [];
  const theorems = leanTheorems(env.theoremList, env.decisionsMd).map(t => t.name);
  const ids = atoms.map(a => a.id);
  if (!atoms.length) problems.push('clauses: zero atoms');
  for (const id of ids) if (ids.filter(x => x === id).length !== 1) { problems.push(`clauses: the atom ${id} is listed twice`); break; }
  // the atoms each story declares are exactly its rows
  for (const sc of env.scenarios) {
    const mine = atoms.filter(a => a.story === sc.story).map(a => a.id).sort();
    const decl = [...(sc.atoms || [])].sort();
    if (JSON.stringify(mine) !== JSON.stringify(decl)) problems.push(`clauses: story ${sc.story} declares ${decl.length} atoms, the table has ${mine.length} for it`);
  }
  // coverage: every character of every bullet that is not punctuation is inside a clause of that story
  let coveredBullets = 0;
  for (const sc of env.scenarios) {
    const bs = bullets[sc.heading] || [];
    if (!bs.length) problems.push(`clauses: story ${sc.story} has no bullets`);
    const clauses = [...new Set(atoms.filter(a => a.story === sc.story).map(a => a.clause))].sort((a, b) => b.length - a.length);
    for (const c of clauses) if (!bs.some(b => b.includes(c))) problems.push(`clauses: “${c}” is not in story ${sc.story}`);
    for (const b of bs) {
      let rest = b;
      for (const c of clauses) rest = rest.split(c).join(' ');
      const left = rest.replace(/[\s;:.,()—"“”]/g, '');
      if (left) problems.push(`clauses: story ${sc.story}: “${rest.trim()}” is not covered by any clause`);
      coveredBullets++;
    }
  }
  // each atom's tie
  const play = {};
  for (const sc of env.scenarios) { const r = C.checkScenario(sc, 's', null); play[sc.story] = { trunk: r.timeline }; for (const f of r.forks) play[sc.story][f.id] = f.timeline; }
  const declText = d => (decls[d] ? squash(decls[d].lines.join('\n')) : null);
  const armIndex = id => C.STEP_ARMS.findIndex(a => a.id === id);
  let tied = 0;
  for (const a of atoms) {
    const where = `clauses: ${a.id}`;
    if (!env.clauses.kinds.includes(a.kind)) { problems.push(`${where}: unknown kind ${a.kind}`); continue; }
    if (a.kind === 'omission') { if (!a.note || !a.source) problems.push(`${where}: an omission needs a note and a source`); if (a.decl) problems.push(`${where}: an omission names no declaration`); continue; }
    const t = a.match && play[a.story] && play[a.story][a.match.branch] && play[a.story][a.match.branch][a.match.step];
    if (!t) { problems.push(`${where}: no step ${a.match && a.match.branch} ${a.match && a.match.step} in story ${a.story}`); continue; }
    const r = t.record;
    if (a.kind === 'verdict') {
      if (!theorems.includes(a.decl)) problems.push(`${where}: ${a.decl} is not a theorem`);
      else if (!(r.lamps[a.decl] && r.lamps[a.decl].exhibited && r.lamps[a.decl].holds && r.lamps[a.decl].by.includes(a.decl))) problems.push(`${where}: the step does not show ${a.decl}`);
      else tied++;
      continue;
    }
    const dt = declText(a.decl);
    if (dt === null) { problems.push(`${where}: no declaration ${a.decl}`); continue; }
    if (!dt.includes(squash(a.text))) { problems.push(`${where}: “${a.text}” is not in ${a.decl}`); continue; }
    const out = r.ok ? (r.outcome ? r.outcome.value : (r.observation && C.ctorOf(r.observation) === 'printed' ? r.observation.printed.outcome : null)) : null;
    const printedOut = r.ok && C.ctorOf(r.observation) === 'printed' ? r.observation.printed.outcome : out;
    let ok = true, why = '';
    const fail = w => { ok = false; why = w; };
    if (a.decl === 'step') {
      const i = armIndex(r.arm);
      if (i < 0 || !arms[i] || !arms[i].text.includes(squash(a.text))) fail(`“${a.text}” is not in the arm the step went through (${r.arm})`);
    }
    if (ok && a.kind === 'guard') {
      const site = C.DECISION_SITES.find(s => s.decl === a.decl && squash(s.text) === squash(a.text) && (a.decl !== 'step' || s.arm === r.arm));
      if (!site) fail(`“${a.text}” is not a decision site of ${a.decl}${a.decl === 'step' ? ' arm ' + r.arm : ''}`);
      else if (!site.names.some(n => (r.decisions || []).includes(n))) fail(`the step did not take the site “${a.text}”`);
    }
    if (ok && a.kind === 'refusal') {
      if (r.ok || r.reason !== a.reason || !C.LEAN_GUARDS[a.reason] || squash(C.LEAN_GUARDS[a.reason].text) !== squash(a.text)) fail('the step is not refused by that site');
    }
    if (ok && a.kind === 'observation') {
      const o = r.ok ? C.ctorOf(r.observation) : 'none';
      const says = { printed: /\bfinish\b|\.printed\b/, declared: /\.declared\b|"https:\/\/github\.com\/lambdasistemi\/cip45-cli"/, sent: /\.sent\b/, walletRefused: /\.walletRefused\b/, alreadyConnected: /\.alreadyConnected\b/ }[o];
      if (!says) fail('the step observes nothing');
      else if (!says.test(a.text)) fail(`“${a.text}” does not produce the observation ${o}`);
    }
    if (ok && a.kind === 'post-state') {
      if (!r.ok) fail('the step was refused');
      else if (a.decl === 'checkSignature' || a.decl === 'walletError') {
        const own = C.DECISION_SITES.filter(s => s.decl === a.decl).flatMap(s => s.names);
        if (!(r.decisions || []).some(d => own.includes(d))) fail(`the step did not go through ${a.decl}`);
        else if (!out || !squash(a.text).includes('.' + C.ctorOf(out))) fail(`the step decided ${out && C.ctorOf(out)}, not “${a.text}”`);
      } else if (a.decl === 'Outcome' || a.decl === 'UnexpectedAnswer' || a.decl === 'TrackerFailure') {
        const o = printedOut;
        const inner = { UnexpectedAnswer: ['unexpectedAnswer', 'answer'], TrackerFailure: ['trackerUnreachable', 'failure'] }[a.decl];
        const ctor = o && (a.decl === 'Outcome' ? C.ctorOf(o) : (C.ctorOf(o) === inner[0] ? C.ctorOf(o[inner[0]][inner[1]]) : null));
        if (!ctor || !new RegExp(`^\\| ${ctor}\\b`).test(squash(a.text))) fail(`the step's outcome is ${o && C.ctorOf(o)}, not “${a.text}”`);
      } else if (a.decl === 'Outcome.group' || a.decl === 'Outcome.name') {
        const o = printedOut;
        if (!o) fail('the step decides no outcome');
        else if (!new RegExp(`\\.${C.ctorOf(o)}\\b`).test(a.text)) fail(`the step's outcome ${C.ctorOf(o)} is not in “${a.text}”`);
        else if (a.decl === 'Outcome.group' && !a.text.includes('.' + C.outcomeGroup(o))) fail(`the group ${C.outcomeGroup(o)} is not in “${a.text}”`);
        else if (a.decl === 'Outcome.name' && !a.text.includes('"' + C.outcomeName(o) + '"')) fail(`the name ${C.outcomeName(o)} is not in “${a.text}”`);
      } else if (a.decl !== 'step') fail(`no rule ties a post-state to ${a.decl}`);
    }
    if (ok) tied++; else problems.push(`${where}: ${why}`);
  }
  return { problems, counts: { atoms: atoms.length, tied, omissions: atoms.filter(a => a.kind === 'omission').length, bullets: coveredBullets } };
}

/* ---- build drift ------------------------------------------------------------ */
function sectionBuild() {
  const r = spawnSync(process.execPath, [join(HERE, 'link-build.mjs'), '--check', ...(arg('--page') ? ['--page', arg('--page')] : [])], { encoding: 'utf8' });
  return { problems: r.status === 0 ? [] : ['build: ' + (r.stderr || r.stdout).trim()], counts: { status: r.status } };
}

/* ---- page smoke under the minimal DOM -------------------------------------- */
const PAGE_IDS = ['story-picker', 'story-goal', 'tree', 'hist-first', 'hist-prev', 'btn-play', 'hist-next', 'hist-last', 'btn-coda', 'scrub', 'pos', 'where',
  'pots', 'hub', 'pots-dl', 'narration', 'branches', 'next-moves', 'act-form', 'act-fields', 'act-why', 'act-submit', 'act-cancel', 'refused-moves', 'refused-summary',
  'refused-list', 'scene-drawer', 'scene', 'lamps', 'found', 'ledger', 'checks-drawer', 'checks-table', 'params-table', 'numbers-drawer', 'state-name', 'run-numbers', 'verdict',
  'chart-drawer', 'value-chart', 'history-drawer', 'history', 'about-drawer', 'selftest-out', 'btn-theme', 'btn-reset', 'toast', 'hud'];
async function sectionPage(env, html) {
  const problems = [];
  if (!html) return { problems: ['page: no built page'], counts: {} };
  const { createWindow } = await import(pathToFileURL(join(HERE, 'link-minidom.mjs')).href);
  let win;
  try { win = createWindow(html, { search: '' }); } catch (e) { return { problems: ['page: did not load: ' + e.message], counts: {} }; }
  const doc = win.document, $ = id => doc.getElementById(id);
  const errs = () => win.__errors.map(e => (e && e.message) || String(e));
  if (win.__errors.length) problems.push('page: errors on load: ' + errs().join('; '));
  for (const id of PAGE_IDS) if (!$(id)) problems.push(`page: no #${id}`);
  if (problems.length) return { problems, counts: {} };
  const L = win.LINK;
  if (!L) return { problems: ['page: no window.LINK'], counts: {} };
  const picker = $('story-picker');
  const opts = picker.querySelectorAll('option').length;
  if (opts !== env.scenarios.length + 1) problems.push(`page: the picker offers ${opts} options for ${env.scenarios.length} stories and free play`);
  let played = 0, lampThrows = 0, missingCells = 0;
  try {
    for (const sc of env.scenarios) {
      picker.value = String(sc.story); picker.dispatchEvent(win.makeEvent('change'));
      let guard = 0;
      while (!$('hist-next').disabled && guard++ < 200) $('hist-next').click();
      played++;
      // every node of every branch: its record found its Lean cell; no lamp threw
      for (const n of L.app.nodes) if (n.record && !(n.step && n.step.hidden)) {
        if (!(n.record.cell && n.record.cell.found && n.record.cell.agrees)) missingCells++;
        if (!n.record.lamps || Object.keys(n.record.lamps).length !== L.THEOREMS.length) lampThrows++;
      }
      const endState = $('state-name').textContent;
      const want = L.STATE_WORDS[L.ctorOf(L.app.nodes[L.app.cursor].session.state)];
      if (endState !== want) problems.push(`page: story ${sc.story} ends showing “${endState}”, the session is ${want}`);
    }
  } catch (e) { problems.push('page: playing the stories threw: ' + e.message); }
  if (missingCells) problems.push(`page: ${missingCells} story steps found no agreeing Lean cell`);
  if (lampThrows) problems.push(`page: ${lampThrows} steps have no full theorem report`);
  // story 1 to its end: identifier received, printed
  try {
    picker.value = '1'; picker.dispatchEvent(win.makeEvent('change'));
    while (!$('hist-next').disabled) $('hist-next').click();
    if (!/Ended/.test($('state-name').textContent) || !/identifier received/.test($('narration').textContent)) problems.push(`page: story 1 does not end printing identifier received (${$('state-name').textContent}; ${$('narration').textContent.slice(0, 120)})`);
    // a refused step shows its reason: the hiccup fork
    const chip = [...$('tree').querySelectorAll('.node.no')][0];
    if (!chip) problems.push('page: story 1 draws no refused node');
    else {
      chip.dispatchEvent(win.makeEvent('click'));
      const txt = $('narration').textContent;
      if (!/refused: event-outside-state/.test(txt) || !/has no transition for/.test(txt)) problems.push(`page: the refused step does not show its reason: ${txt.slice(0, 160)}`);
    }
    // story 6: the tracker limit passes, and the printed outcome says which limit
    picker.value = '6'; picker.dispatchEvent(win.makeEvent('change'));
    const lim = L.app.nodes.find(n => n.record && n.record.ok && L.ctorOf(n.record.event) === 'tick' && L.ctorOf(n.record.state) === 'ended'
      && L.ctorOf(n.record.state.ended.outcome) === 'trackerUnreachable' && L.ctorOf(n.record.state.ended.outcome.trackerUnreachable.failure) === 'limitReached');
    if (!lim) problems.push('page: story 6 draws no tracker-limit branch');
    else {
      L.goTo(lim.id);
      const want = 'tracker unreachable: the tracker limit of ' + lim.record.state.ended.outcome.trackerUnreachable.failure.limitReached.limit + ' tick';
      if (!/Ended/.test($('state-name').textContent) || !$('narration').textContent.includes(want) || !$('where').textContent.includes(want)) problems.push(`page: the tracker-limit branch does not show “${want}” (${$('state-name').textContent}; ${$('narration').textContent.slice(0, 160)})`);
    }
    picker.value = '1'; picker.dispatchEvent(win.makeEvent('change'));
    while (!$('hist-next').disabled) $('hist-next').click();
    [...$('tree').querySelectorAll('.node.no')][0].dispatchEvent(win.makeEvent('click'));
    // the branches panel switches a branch
    const n0 = L.app.cursor;
    const fork = [...$('branches').querySelectorAll('.branch')];
    if (!fork.length) problems.push('page: no continuation offered after the refused step');
    else { fork[0].click(); if (L.app.cursor === n0) problems.push('page: a continuation does not move the play'); }
    // free play: the moves panel offers accepted moves, and one plays
    picker.value = ''; picker.dispatchEvent(win.makeEvent('change'));
    const acts = [...$('next-moves').querySelectorAll('.act')].filter(b => !b.disabled);
    if (!acts.length) problems.push('page: free play offers no move');
    else { acts[0].click(); $('act-submit').click(); if (L.app.nodes.length < 2) problems.push('page: submitting a move adds no node'); }
    if ($('scene').querySelectorAll('[data-obj]').length < 6) problems.push('page: the scene draws fewer than six entities');
    if ($('ledger').querySelectorAll('.thm').length !== L.LAMPS.length) problems.push('page: the lamps are not one per guarantee');
  } catch (e) { problems.push('page: driving the controls threw: ' + e.message); }
  if (win.__errors.length) problems.push('page: errors while driving: ' + errs().join('; '));
  // the page's own self-test
  let title = '';
  try { const w2 = createWindow(html, { search: '?selftest=1' }); title = w2.document.title; if (w2.__errors.length) problems.push('page: self-test errors: ' + w2.__errors.map(e => e.message).join('; ')); }
  catch (e) { problems.push('page: self-test threw: ' + e.message); }
  if (!/^PASS/.test(title)) problems.push(`page: ?selftest=1 titled “${title}”`);
  if (!played) problems.push('page: zero stories played');
  return { problems, counts: { played, ids: PAGE_IDS.length, selftest: title } };
}

/* ---- run --------------------------------------------------------------------- */
async function runAll(env, opts) {
  opts = opts || {};
  const C = await loadCore(env.coreSrc);
  const only = opts.only;
  const res = {};
  const want = s => !only || only.includes(s);
  if (want('stories')) res.stories = sectionStories(C, env);
  if (want('theorems')) res.theorems = sectionTheorems(C, env);
  if (want('properties')) res.properties = sectionProperties(C, env);
  if (want('boundary')) res.boundary = sectionBoundary(C, env);
  if (want('lean')) res.lean = sectionLean(C, env);
  if (want('clauses')) res.clauses = sectionClauses(C, env);
  if (want('build') && !opts.noBuild) res.build = sectionBuild();
  if (want('page')) res.page = await sectionPage(env, env.page);
  return res;
}
const problemsOf = res => Object.values(res).flatMap(r => r.problems);

/* ---- self-test: every section can fail, for its own reason --------------------- */
const replaceOnce = (src, find, repl, what) => {
  const n = src.split(find).length - 1;
  if (n !== 1) throw new Error(`needle for ${what} found ${n} times: ${find.slice(0, 60)}`);
  return src.split(find).join(repl);
};
function controls(env) {
  const E = (patch) => ({ ...env, ...patch });
  const core = (find, repl, what) => { try { return { coreSrc: replaceOnce(env.coreSrc, find, repl, what) }; } catch (e) { return { needle: e.message }; } };
  const sc0 = env.scenarios;
  const clauses = f => ({ clauses: { ...env.clauses, atoms: f(env.clauses.atoms.map(a => ({ ...a }))) } });
  const atom = id => env.clauses.atoms.findIndex(a => a.id === id);
  // the Lean's theorem list, edited: a theorem changed, removed or added
  const listed = (f) => ({ theoremList: { ...env.theoremList, theorems: f(env.theoremList.theorems.map(t => ({ ...t }))) } });
  const theorem = (name, f) => listed(ts => { const i = ts.findIndex(t => t.name === name); if (i < 0) return ts; const r = f(ts[i]); return r ? ts.map((t, j) => j === i ? r : t) : ts.filter((t, j) => j !== i); });
  const lastLine = Math.max(...env.theoremList.theorems.map(t => t.line));
  const added = (mods) => listed(ts => [...ts, { doc: 'The wait for the trackers is bounded. Given a tick below the tracker limit while announcing, then the tracker clock advances by one and the run keeps announcing.', line: lastLine + 5, name: 'trackerTickBelowLimit', private: false, protected: false, ...mods }]);
  // a checker row of the core, deleted whole: the one line that starts with its name
  const dropRow = id => { const ls = env.coreSrc.split('\n'), at = ls.filter(l => l.startsWith(`  ['${id}', G.`)); return at.length === 1 ? { coreSrc: ls.filter(l => l !== at[0]).join('\n') } : { needle: `the row ${id} found ${at.length} times` }; };
  return [
    { name: 'stories emptied', only: ['stories'], env: E({ scenarios: [] }), expect: /zero scenarios discovered/ },
    { name: 'a pinned state changed', only: ['stories'], env: E({ scenarios: sc0.map((s, i) => i ? s : { ...s, steps: s.steps.map((t, j) => j === 1 ? { ...t, expect: { ...t.expect, state: { waitingForScan: { elapsed: 1 } } } } : t) }) }), expect: /story 1 step 1: expected state/ },
    { name: 'a pinned exhibit removed', only: ['stories'], env: E({ scenarios: sc0.map((s, i) => i ? s : { ...s, steps: s.steps.map((t, j) => j === 0 ? { ...t, expect: { ...t.expect, exhibits: t.expect.exhibits.slice(1) } } : t) }) }), expect: /story 1 step 0: exhibits/ },
    { name: 'a story without a cell', only: ['stories'], env: E({ corpus: { ...env.corpus, stories: [] , grid: [], traces: [] } }), expect: /no Lean cell for this step/ },
    { name: 'a story heading missing', only: ['stories'], env: E({ scenarios: sc0.slice(1) }), expect: /the story "Hand over the identity with one scan" has no scenario/ },
    { name: 'a guarantee loses its docstring', only: ['theorems'], env: E(theorem('elapsedBelowLimits', t => ({ ...t, doc: null }))), expect: /elapsedBelowLimits names no decision first and is not a proof helper/ },
    { name: 'the proof helpers heading removed', only: ['theorems'], env: E({ theoremList: { ...env.theoremList, sections: env.theoremList.sections.map(x => ({ ...x, doc: x.doc.replace(/^### Proof helpers/, '### Helpers') })) } }), expect: /step_ended names no decision first and is not a proof helper/ },
    { name: 'the Lean theorem list emptied', only: ['theorems'], env: E(listed(() => [])), expect: /zero theorems in the Lean theorem list/ },
    { name: 'a theorem list of another file', only: ['theorems'], env: E({ theoremList: { ...env.theoremList, source: 'lean/Link/Machine.lean' } }), expect: /the theorem list is not the one of lean\/Link\/Statements\.lean/ },
    { name: 'a guarantee declared protected', only: ['theorems'], env: E(added({ protected: true })), expect: /declaration trackerTickBelowLimit has no checker row/ },
    { name: 'a guarantee declared private', only: ['theorems'], env: E(added({ private: true })), expect: /the guarantee trackerTickBelowLimit is not pinned in link-guarantees\.json/ },
    { name: 'a guarantee among the proof helpers', only: ['theorems'], env: E(added({ line: helpersLineOf(env.theoremList) + 2 })), expect: /no story step exhibits trackerTickBelowLimit/ },
    { name: 'a decision heading renamed', only: ['theorems'], env: E({ decisionsMd: env.decisionsMd.replace('## Both waits are bounded by command-line parameters', '## Both waits are bounded') }), expect: /everyRunEnds names no decision first and is not a proof helper/ },
    { name: 'a theorem row deleted', only: ['theorems'], env: E(core("  ['elapsedBelowLimits', G.waits, 'In every reachable announcing or waiting state, the elapsed ticks are below the limit.'],\n", '', 'row deleted')), expect: /declaration elapsedBelowLimits has no checker row/ },
    { name: 'a theorem row renamed', only: ['theorems'], env: E(core("['validTextIff', G.text,", "['validTextIsValid', G.text,", 'row renamed')), expect: /row validTextIsValid names no declaration/ },
    { name: 'a row in the wrong lamp', only: ['theorems'], env: E(core("['repeatConnectionAcknowledged', G.repeat,", "['repeatConnectionAcknowledged', G.first,", 'lamp moved')), expect: /repeatConnectionAcknowledged is in the lamp "The first wallet that connects is served"/ },
    { name: 'a lamp drops a name', only: ['theorems'], env: E(core("lean: THEOREMS.filter(t => t.group === g).map(t => t.id) }", "lean: THEOREMS.filter(t => t.group === g && t.id !== 'validTextIff').map(t => t.id) }", 'lamp drops')), expect: /validTextIff is listed in 0 lamps/ },
    { name: 'a lamp lists a name twice', only: ['theorems'], env: E(core("lean: THEOREMS.filter(t => t.group === g).map(t => t.id) }", "lean: THEOREMS.filter(t => t.group === g || t.id === 'validTextIff').map(t => t.id) }", 'lamp twice')), expect: /validTextIff is listed in \d+ lamps/ },
    { name: 'a theorem never exhibited by a story', only: ['theorems'], env: E({ scenarios: sc0.map(s => ({ ...s, steps: s.steps.map(t => ({ ...t, expect: { ...t.expect, exhibits: (t.expect.exhibits || []).filter(x => x !== 'missingCall') } })), forks: (s.forks || []).map(f => ({ ...f, steps: f.steps.map(t => ({ ...t, expect: { ...t.expect, exhibits: (t.expect.exhibits || []).filter(x => x !== 'missingCall') } })) })) })) }), expect: /no story step exhibits missingCall/ },
    { name: 'the only story step on a broken link while closing removed', only: ['theorems'], env: E({ scenarios: sc0.map(s => ({ ...s, forks: (s.forks || []).filter(f => f.id !== 'link-breaks-closing') })) }), expect: /no story step exhibits decidedOutcomeKept on linkBroken in closing/ },
    { name: 'a guarantee rewords its docstring and loses its checker row', only: ['theorems'], env: E({ ...theorem('exactlyOneOutcome', t => ({ ...t, doc: t.doc.replace(/^One JSON object for every outcome\. /, '') })), ...dropRow('exactlyOneOutcome') }), expect: /the pinned guarantee exactlyOneOutcome is not a guarantee of Statements\.lean: its docstring no longer names a decision first/ },
    { name: 'a guarantee deleted from the Lean with its row', only: ['theorems'], env: E({ ...theorem('validTextIff', () => null), ...dropRow('validTextIff') }), expect: /the pinned guarantee validTextIff is not a guarantee of Statements\.lean: there is no such theorem/ },
    { name: 'a guarantee missing from the pinned list', only: ['theorems'], env: E({ guarantees: { ...env.guarantees, guarantees: env.guarantees.guarantees.filter(n => n !== 'refusedPairs') } }), expect: /the guarantee refusedPairs is not pinned/ },
    { name: 'a pinned case citing text the Lean does not have', only: ['theorems'], env: E({ guarantees: { ...env.guarantees, cases: env.guarantees.cases.map((k, i) => i ? k : { ...k, source: k.source + ' ∨ e = .closed' }) } }), expect: /cites “[^”]*\.closed”, which is not in Statements\.lean/ },
    { name: 'a property that cannot fail', only: ['properties'], env: E(core("set('closedPrintsOutcome', final(F.outcome));", "set('closedPrintsOutcome', true);", 'lying lamp')), expect: /closedPrintsOutcome holds on a record that violates it/ },
    { name: 'the tracker wait check drops the tick count', only: ['properties'], env: E(core("set('trackerWaitBounded', ticks <= T && leaves,", "set('trackerWaitBounded', leaves,", 'tick count dropped')), expect: /trackerWaitBounded holds on a record that violates it \(more ticks than the limit while announcing\)/ },
    { name: 'the tracker wait check drops how the run leaves', only: ['properties'], env: E(core("set('trackerWaitBounded', ticks <= T && leaves,", "set('trackerWaitBounded', ticks <= T,", 'leaving dropped')), expect: /trackerWaitBounded holds on a record that violates it \(leaves Announcing into a scan wait already running\)/ },
    { name: 'the announcing check drops the clock below the limit', only: ['properties'], env: E(core("set('announcingEndsWithinLimit', n < T && (", "set('announcingEndsWithinLimit', (", 'clock bound dropped')), expect: /announcingEndsWithinLimit holds on a record that violates it \(a tracker answer accepted with the clock at the limit\)/ },
    { name: 'the tracker unreachable check drops the no-wallet condition', only: ['properties'], env: E(core("      && !h.some(r => S(r.observation) === 'declared'));", "      );", 'no-wallet dropped')), expect: /trackerUnreachableOnlyIfNoneAnswered holds on a record that violates it \(after a wallet was accepted\)/ },
    { name: 'a property that is never exhibited', only: ['properties'], env: E(core("  if (st === 'announcing' && ev === 'noTrackerAnswered') set(", "  if (false) set(", 'never exhibited')), expect: /fabricated record for noTrackerEndsRun does not exhibit it/ },
    { name: 'step without validation', only: ['boundary'], env: E(core("  const bad = boundary(() => { validateParams(params); validateChecks(checks); validateState(state); validateEvent(event); });\n  if (bad) return bad;\n  const arm", "  const bad = null;\n  const arm", 'step validation')), expect: /boundary: step on corrupted/ },
    { name: 'replay without validation of its origin', only: ['boundary'], env: E(core("  const bad = boundary(() => { validateParams(params); validateChecks(checks); validateState(origin, 'origin'); });", "  const bad = null;", 'replay validation')), expect: /boundary: replay on corrupted/ },
    { name: 'attempt that hides a boundary refusal', only: ['boundary'], env: E(core("  if (!record.ok && BOUNDARY.has(record.reason)) return { session: sess, record };", "  if (!record.ok && BOUNDARY.has(record.reason)) return { session: sess, record: { ...record, reason: 'event-outside-state' } };", 'attempt')), expect: /boundary: attempt on corrupted/ },
    { name: 'checkCorpus without validation', only: ['boundary'], env: E(core("    if (bad) { reasons.push(`${where}: corrupted cell ${bad.reason}/${bad.field}`); return null; }", "    if (false) return null;", 'corpus validation')), expect: /checkCorpus does not refuse a corrupted cell/ },
    { name: 'step that does not validate the tracker limit', only: ['boundary'], env: E(core("  need(isNat(p.trackerLimit), 'invalid-nat', 'params.trackerLimit');\n  need(p.trackerLimit > 0, 'invalid-params', 'params.trackerLimit');\n", '', 'tracker limit validation')), expect: /boundary: step on corrupted params\.trackerLimit/ },
    { name: 'a successor that rounds', only: ['boundary'], env: E(core("const succ = (n, field) => { need(n + 1 <= NAT_MAX, 'invalid-nat', field); return n + 1; };", "const succ = (n, field) => n + 1;", 'succ')), expect: /a tick at 2\^53 − 1 gives/ },
    { name: 'a renamed arm in the Lean', only: ['lean'], env: E({ machine: replaceOnce(env.machine, '| .announcing _, .trackerAnswered => move', '| .announcing _, .trackerAnswered2 => move', 'arm') }), expect: /arm 4 is “\.announcing _, \.trackerAnswered2”/ },
    { name: 'an edited tracker conjunct in the Lean', only: ['lean'], env: E({ machine: replaceOnce(env.machine, 'if n + 1 ≥ p.trackerLimit.val then', 'if n + 2 ≥ p.trackerLimit.val then', 'tracker conjunct') }), expect: /the site “n \+ 2 ≥ p\.trackerLimit\.val” \(step arm tracker-tick\) is claimed 0 times/ },
    { name: 'the tracker tick arm removed from the core', only: ['lean'], env: E(core("  { id: 'tracker-tick', lean: ['.announcing n, .tick'],", "  { id: 'tracker-tick-gone', lean: ['.announcing n, .tick'],", 'tracker arm renamed')), expect: /the site “n \+ 1 ≥ p\.trackerLimit\.val” \(step arm tracker-tick-gone\) is claimed 0 times/ },
    { name: 'an edited conjunct in the Lean', only: ['lean'], env: E({ machine: replaceOnce(env.machine, 'if n + 1 ≥ p.scanLimit.val then', 'if n + 2 ≥ p.scanLimit.val then', 'conjunct') }), expect: /the site “n \+ 2 ≥ p\.scanLimit\.val” \(step arm scan-tick\) is claimed 0 times/ },
    { name: 'a new conjunct in the Lean', only: ['lean'], env: E({ machine: replaceOnce(env.machine, 'if held.address = w.address then', 'if held.address = w.address && held.name = w.name then', 'new conjunct') }), expect: /the site “held\.name = w\.name” \(step arm held-connect\) is claimed 0 times/ },
    { name: 'a claimed site removed from the core', only: ['lean'], env: E(core("  { decl: 'walletError', arm: null, text: 'some 3', names: ['error-code-3'] },\n", '', 'site removed')), expect: /the site “some 3” \(walletError\) is claimed 0 times/ },
    { name: 'a second refusing arm in the Lean', only: ['lean'], env: E({ machine: replaceOnce(env.machine, '| .announcing _, .noTrackerAnswered failure => finish (.trackerUnreachable (.failed failure))', '| .announcing _, .noTrackerAnswered failure => .error (.eventOutsideState state event)', 'refusing arm') }), expect: /2 arms of step refuse, 1 refusal names claim them/ },
    { name: 'a new helper with a decision', only: ['lean'], env: E({ machine: replaceOnce(env.machine, 'def walletError (code : Option Int) (text : String) : Outcome :=\n  match code with', 'def codeOf (code : Option Int) : Option Int := if code = some 0 then none else code\n\ndef walletError (code : Option Int) (text : String) : Outcome :=\n  match codeOf code with', 'helper') }), expect: /step calls codeOf/ },
    { name: 'an atom deleted', only: ['clauses'], env: E(clauses(as => as.filter(a => a.id !== 'decline.decline'))), expect: /story 3 declares \d+ atoms, the table has/ },
    { name: 'an atom listed twice', only: ['clauses'], env: E(clauses(as => [...as, { ...as[atom('decline.decline')] }])), expect: /the atom decline\.decline is listed twice/ },
    { name: 'a clause dropped from coverage', only: ['clauses'], env: E(clauses(as => as.map(a => a.clause === 'it sees an acknowledgement' ? { ...a, clause: 'it sees' } : a))), expect: /story 9: “[^”]*an acknowledgement[^”]*” is not covered by any clause/ },
    { name: 'a row re-anchored to an unrelated declaration', only: ['clauses'], env: E(clauses(as => as.map(a => a.id === 'failures.link-broken' ? { ...a, decl: 'walletError' } : a))), expect: /failures\.link-broken: “finish \(\.linkBroken failure\)” is not in walletError/ },
    { name: 'the same text tied to a step on another arm', only: ['clauses'], env: E(clauses(as => as.map(a => a.id === 'hand-over.scan-connects' ? { ...a, match: { branch: 'trunk', step: 3 } } : a))), expect: /hand-over\.scan-connects: “move \(\.connected w calls\)” is not in the arm the step went through \(proceed\)/ },
    { name: 'wrong but existing text in the right declaration', only: ['clauses'], env: E(clauses(as => as.map(a => a.id === 'timeouts.scan-limit' ? { ...a, text: 'n + 1 ≥ p.answerLimit.val' } : a))), expect: /timeouts\.scan-limit: “n \+ 1 ≥ p\.answerLimit\.val” is not in the arm the step went through/ },
    { name: 'a verdict tied to a sibling theorem', only: ['clauses'], env: E(clauses(as => as.map(a => a.id === 'second-phone.acknowledgement-theorem' ? { ...a, decl: 'firstWalletServed' } : a))), expect: /second-phone\.acknowledgement-theorem: the step does not show firstWalletServed/ },
    { name: 'a guard the step did not take', only: ['clauses'], env: E(clauses(as => as.map(a => a.id === 'decline.decline-code' ? { ...a, text: 'some 3' } : a))), expect: /decline\.decline-code: the step did not take the site “some 3”/ },
    { name: 'what failed tied to the other tracker failure', only: ['clauses'], env: E(clauses(as => as.map(a => a.id === 'failures.says-tracker-limit' ? { ...a, text: '| failed (description : String)' } : a))), expect: /failures\.says-tracker-limit: the step's outcome is trackerUnreachable, not “\| failed/ },
    { name: 'the signing story loses its no-key run', only: ['clauses'], env: E({ scenarios: sc0.map(s => s.story === 2 ? { ...s, forks: s.forks.filter(f => f.id !== 'no-key') } : s) }), expect: /sign\.none-passed: no step no-key 4 in story 2/ },
    { name: 'an omission without its source', only: ['clauses'], env: E(clauses(as => as.map(a => a.id === 'hand-over.exit-zero' ? { ...a, note: '' } : a))), expect: /hand-over\.exit-zero: an omission needs a note and a source/ },
  ];
}
// the theorem checkers: each turns red under its own seeded fault of the core, for its own reason
const THEOREM_MUTANTS = JSON.parse(readFileSync(join(HERE, 'link-mutants.json'), 'utf8')).mutants.map(m => [m.theorem, m.name, m.edits]);
// replay every story and every corpus input through a core of its own: its own transitions, its own reports
function brokenUnder(C, env) {
  const broken = new Set();
  for (const sc of env.scenarios) {
    const r = C.checkScenario(sc, 's', null);
    for (const p of r.problems) { const m = /theorem (\w+) broken/.exec(p); if (m) broken.add(m[1]); }
  }
  const fold = (p, c, events) => { let s = C.newSession(p, c); for (const e of events) { const o = C.attempt(s, e); for (const [id, l] of Object.entries(o.record.lamps || {})) if (l.exhibited && !l.holds) broken.add(id); s = o.session; } };
  for (const t of env.corpus.traces) fold(env.corpus.params[t.p], env.corpus.checks[t.c], t.cells.map(c => c.event));
  for (const g of env.corpus.grid) {
    const rec = C.stepRecord(env.corpus.params[g.p], env.corpus.checks[g.c], g.state, g.event, [], false, null);
    for (const [id, l] of Object.entries(rec.lamps || {})) if (l.exhibited && !l.holds) broken.add(id);
  }
  return broken;
}

async function selftest(env) {
  const out = []; let fails = 0, run = 0;
  // the green baseline first
  const base = await runAll(env, { noBuild: false });
  const bp = problemsOf(base);
  out.push(`${bp.length ? 'FAIL' : 'PASS'}  baseline: ${bp.length} problems`);
  if (bp.length) { fails++; out.push('      ' + bp.slice(0, 8).join('\n      ')); }
  for (const c of controls(env)) {
    run++;
    if (c.env.needle) { fails++; out.push(`FAIL  ${c.name}: ${c.env.needle}`); continue; }
    let res;
    try { res = await runAll(c.env, { only: c.only, noBuild: true }); } catch (e) { fails++; out.push(`FAIL  ${c.name}: threw ${e.message}`); continue; }
    const ps = problemsOf(res);
    const hit = ps.some(p => c.expect.test(p));
    if (!hit) { fails++; out.push(`FAIL  ${c.name}: expected /${c.expect.source}/, got ${ps.length ? ps.slice(0, 3).join(' | ') : 'green'}`); }
    else out.push(`PASS  ${c.name} → ${ps.find(p => c.expect.test(p))}`);
  }
  // the theorem checkers, one seeded fault each
  const C0 = await loadCore(env.coreSrc);
  const covered = new Set();
  const baseline = brokenUnder(C0, env);
  if (baseline.size) { fails++; out.push(`FAIL  theorem checkers: broken on the unmodified core: ${[...baseline].join(' ')}`); }
  for (const [theorem, what, edits] of THEOREM_MUTANTS) {
    run++;
    let src = env.coreSrc;
    try { for (const [f, r] of edits) src = replaceOnce(src, f, r, what); } catch (e) { fails++; out.push(`FAIL  mutant “${what}”: ${e.message}`); continue; }
    const C = await loadCore(src);
    const broken = brokenUnder(C, env);
    if (!broken.has(theorem)) { fails++; out.push(`FAIL  mutant “${what}”: ${theorem} stays green (red: ${[...broken].join(' ') || 'none'})`); continue; }
    covered.add(theorem);
    out.push(`PASS  mutant “${what}” → ${theorem} red` + (broken.size > 1 ? ` (also ${[...broken].filter(x => x !== theorem).join(' ')})` : ''));
  }
  for (const th of C0.THEOREMS) if (!covered.has(th.id)) { fails++; out.push(`FAIL  no seeded mutant reds ${th.id}`); }
  // the page: an id removed, a script that throws
  if (env.page) {
    for (const [name, page, expect] of [
      ['an element of the contract removed', env.page.replace('id="history-drawer"', 'id="history-gone"'), /no #history-drawer/],
      ['a page script that throws', env.page.replace('function renderTree() {', 'function renderTree() { throw new Error("dead tree");'), /dead tree/],
      ['the tracker limit no longer shown in the outcome', env.page.replace('the tracker limit of ${f.failure.limitReached.limit}', 'the limit'), /the tracker-limit branch does not show/],
      ['the page self-test emptied of stories', env.page.replace('/* @@SCENARIOS@@ */\nconst SCENARIOS = ', '/* @@SCENARIOS@@ */\nconst SCENARIOS = [] || '), /picker offers|zero stories|titled|errors on load/],
    ]) {
      run++;
      const r = await sectionPage(env, page);
      const hit = r.problems.some(p => expect.test(p));
      if (!hit) { fails++; out.push(`FAIL  ${name}: expected /${expect.source}/, got ${r.problems.slice(0, 2).join(' | ') || 'green'}`); } else out.push(`PASS  ${name} → ${r.problems.find(p => expect.test(p))}`);
    }
    // build drift: a stale slice in a scratch copy of the page
    run++;
    const stale = join(TMP, 'stale.html');
    writeFileSync(stale, env.page.replace("const NAT_MAX = Number.MAX_SAFE_INTEGER;", "const NAT_MAX = 2 ** 31;"));
    const r = spawnSync(process.execPath, [join(HERE, 'link-build.mjs'), '--check', '--page', stale], { encoding: 'utf8' });
    if (r.status === 0) { fails++; out.push('FAIL  a stale slice in the page: build --check is green'); } else out.push('PASS  a stale slice in the page → ' + (r.stderr || r.stdout).trim().split('\n')[0]);
  } else { fails++; out.push('FAIL  no built page to self-test'); }
  out.push(`${fails ? 'FAIL' : 'PASS'}  scenario gate self-test: ${run} controls and mutants, ${fails} failed`);
  return { fails, out };
}

const env = loadEnv();
if (SELFTEST) {
  const r = await selftest(env);
  console.log(r.out.join('\n'));
  process.exit(r.fails ? 1 : 0);
} else {
  const res = await runAll(env);
  const ps = problemsOf(res);
  for (const [k, v] of Object.entries(res)) console.log(`${v.problems.length ? 'RED  ' : 'GREEN'} ${k.padEnd(10)} ${JSON.stringify(v.counts)}${v.problems.length ? ' — ' + v.problems.length + ' problems' : ''}`);
  if (ps.length) { console.log(ps.slice(0, QUIET ? 20 : 200).map(p => '  ' + p).join('\n')); process.exit(1); }
  console.log('GREEN: scenario gate');
}
