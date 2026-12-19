/*
 * link-core.mjs — the cip45-cli link, transcribed from lean/Link/Machine.lean.
 *
 * Pure: no DOM, no clock. The page inlines the slices between the
 * @@CORE:<id>@@ markers verbatim (link-build.mjs proves it); the gates
 * import this module. Values are the JSON the Lean's derived ToJson prints:
 * a nullary constructor is its name, a constructor with fields is
 * {name: {field: value}}, a structure is an object, Option is the value or
 * null, a ByteArray is the list of its bytes.
 *
 * The transcribed function is `Link.step : Parameters → Checks → State →
 * Event → Except Refusal (State × Observation)`. The Checks are four
 * functions in the Lean; here they are finite decision tables (a value is
 * accepted exactly when it is listed), the form the Lean trace driver builds
 * them from.
 */

/* @@CORE:model@@ */
const NAT_MAX = Number.MAX_SAFE_INTEGER;
const isNat = v => Number.isSafeInteger(v) && v >= 0;
const isInt = v => Number.isSafeInteger(v);
const isStr = v => typeof v === 'string';
const isBool = v => typeof v === 'boolean';
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
function canon(v) {
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  if (isObj(v)) return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
  return JSON.stringify(v === undefined ? null : v);
}
const same = (a, b) => canon(a) === canon(b);
const clone = v => JSON.parse(JSON.stringify(v));
// the constructor of a Lean value and its fields
const ctorOf = v => (isStr(v) ? v : (isObj(v) && Object.keys(v).length === 1 ? Object.keys(v)[0] : null));
const fieldsOf = v => (isObj(v) ? v[Object.keys(v)[0]] : {});
const mk = (c, f) => (f === undefined ? c : { [c]: f });

// The refusal names. One comes from the Lean (`Refusal.eventOutsideState`);
// the others are the simulator's boundary: a value that is not a Lean value.
const REASONS = ['event-outside-state', 'invalid-params', 'invalid-checks', 'invalid-state', 'invalid-event',
  'invalid-nat', 'invalid-int', 'invalid-byte'];
const BOUNDARY = new Set(REASONS.filter(r => r !== 'event-outside-state'));

const CALLS = ['identifier', 'signature'];
const BEFORE_DECISION = ['starting', 'announcing', 'waitingForScan', 'connected', 'waitingForAnswer'];
const GROUPS = ['success', 'refusedOrDeclined', 'timedOut', 'linkOrNetworkFailure', 'wrongWallet', 'unusableSignature', 'interrupted', 'badUsage'];
// constructor → fields (null = nullary), in the Lean's declaration order
const REQUEST_SHAPE = { identifier: null, signature: ['identifier', 'text'] };
const UNEXPECTED_SHAPE = { identifier: ['value', 'oobi'], signature: ['value'], error: ['code', 'text'] };
const TRACKER_FAILURE_SHAPE = { failed: ['description'], limitReached: ['limit'] };
const OUTCOME_SHAPE = {
  identifierReceived: ['identifier', 'oobi'], signatureReceived: ['signature'], declined: ['code', 'text'],
  walletCouldNotSign: ['code', 'text'], walletTimedOut: ['code', 'text'], scanTimedOut: ['limit'], answerTimedOut: ['limit'],
  trackerUnreachable: ['failure'], linkBroken: ['failure'], wrongWallet: ['walletName'], unexpectedAnswer: ['answer'],
  malformedSignature: ['received'], signatureDoesNotVerify: ['key'], interrupted: ['during'],
  badUsage: ['invalidArguments', 'invalidText'],
};
const STATE_SHAPE = {
  starting: null, announcing: ['elapsed'], waitingForScan: ['elapsed'], connected: ['wallet', 'offeredCalls'],
  waitingForAnswer: ['wallet', 'elapsed'], closing: ['wallet', 'outcome'], ended: ['outcome'],
};
const EVENT_SHAPE = {
  start: null, trackerAnswered: null, noTrackerAnswered: ['failure'], walletConnects: ['wallet', 'offeredCalls'],
  proceed: null, tick: null, answerIdentifier: ['identifier', 'oobi'], answerSignature: ['signature'],
  answerError: ['code', 'text'], linkBroken: ['failure'], closed: null, interrupt: null,
};
const OBSERVATION_SHAPE = {
  none: null, declared: ['wallet', 'callerName', 'address'], sent: ['wallet', 'request'], walletRefused: ['wallet'],
  alreadyConnected: ['wallet'], printed: ['outcome'],
};

/* ---- validation: every value exactly one Lean value, or refused by name --- */
class Bad extends Error { constructor(reason, field) { super(reason + '/' + field); this.reason = reason; this.field = field; } }
const need = (ok, reason, field) => { if (!ok) throw new Bad(reason, field); };
function vWallet(w, at, kind) {
  need(isObj(w) && Object.keys(w).length === 2 && isStr(w.address) && isStr(w.name), kind, at + '.wallet');
}
function vCalls(cs, at, kind) { need(Array.isArray(cs) && cs.every(c => CALLS.includes(c)), kind, at + '.offeredCalls'); }
function vBytes(bs, at) {
  need(Array.isArray(bs), 'invalid-byte', at);
  bs.forEach((b, i) => need(Number.isInteger(b) && b >= 0 && b <= 255, 'invalid-byte', at + '[' + i + ']'));
}
function vCtor(v, shape, at, kind) {
  const c = ctorOf(v);
  need(c !== null && Object.prototype.hasOwnProperty.call(shape, c), kind, at);
  const want = shape[c];
  if (want === null) { need(isStr(v), kind, at + '.' + c); return c; }
  const f = fieldsOf(v);
  need(isObj(f) && Object.keys(f).length === want.length && want.every(k => Object.prototype.hasOwnProperty.call(f, k)), kind, at + '.' + c);
  return c;
}
function vRequest(r, at, kind) {
  const c = vCtor(r, REQUEST_SHAPE, at, kind);
  if (c === 'signature') { need(isStr(r.signature.identifier), kind, at + '.identifier'); vBytes(r.signature.text, at + '.text'); }
}
function vOutcome(o, at, kind) {
  const c = vCtor(o, OUTCOME_SHAPE, at, kind), f = fieldsOf(o);
  for (const k of OUTCOME_SHAPE[c] || []) {
    if (k === 'limit') need(isNat(f.limit), 'invalid-nat', at + '.limit');
    else if (k === 'code') need(isInt(f.code), 'invalid-int', at + '.code');
    else if (k === 'failure' && c === 'trackerUnreachable') {
      const t = vCtor(f.failure, TRACKER_FAILURE_SHAPE, at + '.failure', kind), g = fieldsOf(f.failure);
      if (t === 'limitReached') need(isNat(g.limit), 'invalid-nat', at + '.failure.limit');
      else need(isStr(g.description), kind, at + '.failure.description');
    }
    else if (k === 'during') need(BEFORE_DECISION.includes(f.during), kind, at + '.during');
    else if (k === 'answer') {
      const a = vCtor(f.answer, UNEXPECTED_SHAPE, at + '.answer', kind), g = fieldsOf(f.answer);
      if (a === 'error') { need(g.code === null || isInt(g.code), 'invalid-int', at + '.answer.code'); need(isStr(g.text), kind, at + '.answer.text'); }
      else for (const x of UNEXPECTED_SHAPE[a]) need(isStr(g[x]), kind, at + '.answer.' + x);
    } else if (k === 'invalidArguments' || k === 'invalidText') need(isBool(f[k]), kind, at + '.' + k);
    else need(isStr(f[k]), kind, at + '.' + k);
  }
}
function validateState(s, at) {
  at = at || 'state';
  const c = vCtor(s, STATE_SHAPE, at, 'invalid-state'), f = fieldsOf(s), in_ = at + '.' + c;
  if (f.wallet !== undefined) vWallet(f.wallet, in_, 'invalid-state');
  if (f.offeredCalls !== undefined) vCalls(f.offeredCalls, in_, 'invalid-state');
  if (f.elapsed !== undefined) need(isNat(f.elapsed), 'invalid-nat', in_ + '.elapsed');
  if (f.outcome !== undefined) vOutcome(f.outcome, in_ + '.outcome', 'invalid-state');
  return c;
}
function validateEvent(e) {
  const c = vCtor(e, EVENT_SHAPE, 'event', 'invalid-event'), f = fieldsOf(e);
  if (c === 'walletConnects') { vWallet(f.wallet, 'event', 'invalid-event'); vCalls(f.offeredCalls, 'event', 'invalid-event'); }
  if (c === 'answerIdentifier') need(isStr(f.identifier) && isStr(f.oobi), 'invalid-event', 'event.answerIdentifier');
  if (c === 'answerSignature') need(isStr(f.signature), 'invalid-event', 'event.answerSignature');
  if (c === 'answerError') { need(f.code === null || isInt(f.code), 'invalid-int', 'event.code'); need(isStr(f.text), 'invalid-event', 'event.text'); }
  if (c === 'noTrackerAnswered' || c === 'linkBroken') need(isStr(f.failure), 'invalid-event', 'event.' + c + '.failure');
  return c;
}
const PARAM_KEYS = ['answerLimit', 'argumentsValid', 'callerName', 'expectedKey', 'request', 'scanLimit', 'trackerLimit', 'trackers'];
function validateParams(p) {
  need(isObj(p) && same(Object.keys(p).sort(), PARAM_KEYS), 'invalid-params', 'params');
  vRequest(p.request, 'params.request', 'invalid-params');
  need(isBool(p.argumentsValid), 'invalid-params', 'params.argumentsValid');
  need(isNat(p.scanLimit), 'invalid-nat', 'params.scanLimit');
  need(p.scanLimit > 0, 'invalid-params', 'params.scanLimit');
  need(isNat(p.answerLimit), 'invalid-nat', 'params.answerLimit');
  need(p.answerLimit > 0, 'invalid-params', 'params.answerLimit');
  need(isNat(p.trackerLimit), 'invalid-nat', 'params.trackerLimit');
  need(p.trackerLimit > 0, 'invalid-params', 'params.trackerLimit');
  need(p.expectedKey === null || isStr(p.expectedKey), 'invalid-params', 'params.expectedKey');
  need(p.callerName === null || isStr(p.callerName), 'invalid-params', 'params.callerName');
  need(Array.isArray(p.trackers) && p.trackers.every(isStr), 'invalid-params', 'params.trackers');
}
const CHECK_KEYS = ['isHttpUrl', 'verifies', 'wellFormedIdentifier', 'wellFormedSignature'];
function validateChecks(c) {
  need(isObj(c) && same(Object.keys(c).sort(), CHECK_KEYS), 'invalid-checks', 'checks');
  for (const k of ['wellFormedIdentifier', 'isHttpUrl', 'wellFormedSignature']) need(Array.isArray(c[k]) && c[k].every(isStr), 'invalid-checks', 'checks.' + k);
  need(Array.isArray(c.verifies), 'invalid-checks', 'checks.verifies');
  c.verifies.forEach((r, i) => {
    need(isObj(r) && same(Object.keys(r).sort(), ['key', 'signature', 'text']) && isStr(r.key) && isStr(r.signature), 'invalid-checks', 'checks.verifies[' + i + ']');
    vBytes(r.text, 'checks.verifies[' + i + '].text');
  });
}
const boundary = (fn) => { try { fn(); return null; } catch (e) { if (e instanceof Bad) return { ok: false, reason: e.reason, field: e.field }; throw e; } };

/* ---- the Lean's functions, in its order -------------------------------- */
// Request.call
const requestCall = r => (ctorOf(r) === 'identifier' ? 'identifier' : 'signature');
// validText: !text.isEmpty && (String.fromUTF8? text).isSome
function fromUTF8(bytes) {
  try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(new Uint8Array(bytes)); } catch (e) { return null; }
}
const validText = text => text.length !== 0 && fromUTF8(text) !== null;
// the Checks, from their decision tables
const checksOf = c => ({
  wellFormedIdentifier: i => c.wellFormedIdentifier.includes(i),
  isHttpUrl: u => c.isHttpUrl.includes(u),
  wellFormedSignature: s => c.wellFormedSignature.includes(s),
  verifies: (k, t, s) => c.verifies.some(r => r.key === k && r.signature === s && same(r.text, t)),
});
function outcomeGroup(o) {
  switch (ctorOf(o)) {
    case 'identifierReceived': case 'signatureReceived': return 'success';
    case 'declined': case 'walletCouldNotSign': return 'refusedOrDeclined';
    case 'scanTimedOut': case 'answerTimedOut': case 'walletTimedOut': return 'timedOut';
    case 'trackerUnreachable': case 'linkBroken': return 'linkOrNetworkFailure';
    case 'wrongWallet': case 'unexpectedAnswer': return 'wrongWallet';
    case 'malformedSignature': case 'signatureDoesNotVerify': return 'unusableSignature';
    case 'interrupted': return 'interrupted';
    case 'badUsage': return 'badUsage';
  }
  return null;
}
const OUTCOME_NAMES = {
  identifierReceived: 'identifier received', signatureReceived: 'signature received', declined: 'declined',
  walletCouldNotSign: 'wallet could not sign', walletTimedOut: 'wallet timed out', scanTimedOut: 'scan timed out',
  answerTimedOut: 'answer timed out', trackerUnreachable: 'tracker unreachable', linkBroken: 'link broken',
  wrongWallet: 'wrong wallet', unexpectedAnswer: 'unexpected answer', malformedSignature: 'malformed signature',
  signatureDoesNotVerify: 'signature does not verify', interrupted: 'interrupted', badUsage: 'bad usage',
};
const outcomeName = o => OUTCOME_NAMES[ctorOf(o)];

const DECLARED_ADDRESS = 'https://github.com/lambdasistemi/cip45-cli';
const move = (state, observation) => ({ ok: true, state, observation: observation === undefined ? 'none' : observation });
const finish = outcome => move(mk('ended', { outcome }), mk('printed', { outcome }));
const refuse = (state, event) => ({ ok: false, reason: 'event-outside-state', refusal: { eventOutsideState: { event, state } } });
// Nat successor, refused beyond the exact domain
const succ = (n, field) => { need(n + 1 <= NAT_MAX, 'invalid-nat', field); return n + 1; };

// checkSignature: the decisions it takes are recorded in `seen`
function checkSignature(checks, expected, text, signature, seen) {
  if (!checks.wellFormedSignature(signature)) { seen.push('signature-malformed'); return mk('malformedSignature', { received: signature }); }
  seen.push('signature-well-formed');
  if (expected !== null) {
    seen.push('expected-key-supplied');
    if (checks.verifies(expected, text, signature)) { seen.push('signature-verifies'); return mk('signatureReceived', { signature }); }
    seen.push('signature-fails-verification'); return mk('signatureDoesNotVerify', { key: expected });
  }
  seen.push('no-expected-key');
  return mk('signatureReceived', { signature });
}
// walletError
function walletError(code, text, seen) {
  if (code === 1) { seen.push('error-code-1'); return mk('walletCouldNotSign', { code: 1, text }); }
  if (code === 2) { seen.push('error-code-2'); return mk('declined', { code: 2, text }); }
  if (code === 3) { seen.push('error-code-3'); return mk('walletTimedOut', { code: 3, text }); }
  seen.push('error-code-other');
  return mk('unexpectedAnswer', { answer: mk('error', { code, text }) });
}

/* The arms of `step`, in the Lean's textual order; the first that matches
   decides. `lean` is each arm's pattern list as the Lean writes it: the gate
   reads the arms off Machine.lean and requires this list, in this order. */
const S = ctorOf;
const holdsAny = s => ['connected', 'waitingForAnswer', 'closing'].includes(S(s));
const STEP_ARMS = [
  { id: 'ended', lean: ['.ended o, _'], when: (s) => S(s) === 'ended', run: (p, c, s) => move(mk('ended', { outcome: s.ended.outcome })) },
  { id: 'start', lean: ['.starting, .start'], when: (s, e) => S(s) === 'starting' && S(e) === 'start',
    run: (p, c, s, e, seen) => {
      let invalidText;
      if (S(p.request) === 'identifier') { seen.push('identifier-needs-no-text'); invalidText = false; }
      else {
        seen.push('signature-text-checked');
        const t = p.request.signature.text;
        if (t.length === 0) seen.push('text-empty'); else seen.push(fromUTF8(t) !== null ? 'text-decodes' : 'text-not-utf8');
        invalidText = !validText(t);
      }
      if (!p.argumentsValid || invalidText) {
        if (!p.argumentsValid) seen.push('arguments-invalid');
        if (invalidText) seen.push('text-invalid');
        return finish(mk('badUsage', { invalidArguments: !p.argumentsValid, invalidText }));
      }
      seen.push('arguments-and-text-valid');
      return move(mk('announcing', { elapsed: 0 }));
    } },
  { id: 'no-tracker', lean: ['.announcing _, .noTrackerAnswered failure'], when: (s, e) => S(s) === 'announcing' && S(e) === 'noTrackerAnswered',
    run: (p, c, s, e) => finish(mk('trackerUnreachable', { failure: mk('failed', { description: e.noTrackerAnswered.failure }) })) },
  { id: 'tracker', lean: ['.announcing _, .trackerAnswered'], when: (s, e) => S(s) === 'announcing' && S(e) === 'trackerAnswered', run: () => move(mk('waitingForScan', { elapsed: 0 })) },
  { id: 'tracker-tick', lean: ['.announcing n, .tick'], when: (s, e) => S(s) === 'announcing' && S(e) === 'tick',
    run: (p, c, s, e, seen) => {
      const n1 = succ(s.announcing.elapsed, 'state.announcing.elapsed');
      if (n1 >= p.trackerLimit) { seen.push('tracker-limit-reached'); return finish(mk('trackerUnreachable', { failure: mk('limitReached', { limit: p.trackerLimit }) })); }
      seen.push('tracker-limit-not-reached');
      return move(mk('announcing', { elapsed: n1 }));
    } },
  { id: 'scan-tick', lean: ['.waitingForScan n, .tick'], when: (s, e) => S(s) === 'waitingForScan' && S(e) === 'tick',
    run: (p, c, s, e, seen) => {
      const n1 = succ(s.waitingForScan.elapsed, 'state.waitingForScan.elapsed');
      if (n1 >= p.scanLimit) { seen.push('scan-limit-reached'); return finish(mk('scanTimedOut', { limit: p.scanLimit })); }
      seen.push('scan-limit-not-reached');
      return move(mk('waitingForScan', { elapsed: n1 }));
    } },
  { id: 'scan-connect', lean: ['.waitingForScan _, .walletConnects w calls'], when: (s, e) => S(s) === 'waitingForScan' && S(e) === 'walletConnects',
    run: (p, c, s, e) => {
      const w = e.walletConnects.wallet, calls = e.walletConnects.offeredCalls;
      return move(mk('connected', { offeredCalls: calls, wallet: w }),
        mk('declared', { address: DECLARED_ADDRESS, callerName: p.callerName === null ? 'cip45-cli' : p.callerName, wallet: w }));
    } },
  { id: 'proceed', lean: ['.connected w calls, .proceed'], when: (s, e) => S(s) === 'connected' && S(e) === 'proceed',
    run: (p, c, s, e, seen) => {
      const w = s.connected.wallet;
      if (s.connected.offeredCalls.includes(requestCall(p.request))) { seen.push('call-offered'); return move(mk('waitingForAnswer', { elapsed: 0, wallet: w }), mk('sent', { request: p.request, wallet: w })); }
      seen.push('call-missing');
      return move(mk('closing', { outcome: mk('wrongWallet', { walletName: w.name }), wallet: w }));
    } },
  { id: 'held-connect', lean: ['.connected held _, .walletConnects w _', '.waitingForAnswer held _, .walletConnects w _', '.closing held _, .walletConnects w _'],
    when: (s, e) => holdsAny(s) && S(e) === 'walletConnects',
    run: (p, c, s, e, seen) => {
      const held = fieldsOf(s).wallet, w = e.walletConnects.wallet;
      if (held.address === w.address) { seen.push('same-address'); return move(s, mk('alreadyConnected', { wallet: w })); }
      seen.push('other-address');
      return move(s, mk('walletRefused', { wallet: w }));
    } },
  { id: 'link-broken', lean: ['.connected .., .linkBroken failure', '.waitingForAnswer .., .linkBroken failure'],
    when: (s, e) => (S(s) === 'connected' || S(s) === 'waitingForAnswer') && S(e) === 'linkBroken', run: (p, c, s, e) => finish(mk('linkBroken', { failure: e.linkBroken.failure })) },
  { id: 'answer-tick', lean: ['.waitingForAnswer w n, .tick'], when: (s, e) => S(s) === 'waitingForAnswer' && S(e) === 'tick',
    run: (p, c, s, e, seen) => {
      const w = s.waitingForAnswer.wallet, n1 = succ(s.waitingForAnswer.elapsed, 'state.waitingForAnswer.elapsed');
      if (n1 >= p.answerLimit) { seen.push('answer-limit-reached'); return move(mk('closing', { outcome: mk('answerTimedOut', { limit: p.answerLimit }), wallet: w })); }
      seen.push('answer-limit-not-reached');
      return move(mk('waitingForAnswer', { elapsed: n1, wallet: w }));
    } },
  { id: 'answer-identifier', lean: ['.waitingForAnswer w _, .answerIdentifier i o'], when: (s, e) => S(s) === 'waitingForAnswer' && S(e) === 'answerIdentifier',
    run: (p, c, s, e, seen) => {
      const w = s.waitingForAnswer.wallet, i = e.answerIdentifier.identifier, o = e.answerIdentifier.oobi;
      const unexpected = move(mk('closing', { outcome: mk('unexpectedAnswer', { answer: mk('identifier', { oobi: o, value: i }) }), wallet: w }));
      if (S(p.request) === 'identifier') {
        seen.push('identifier-request-gets-identifier');
        const wf = c.wellFormedIdentifier(i), url = c.isHttpUrl(o);
        seen.push(wf ? 'identifier-well-formed' : 'identifier-malformed');
        if (wf) seen.push(url ? 'oobi-is-http-url' : 'oobi-not-http-url');
        if (wf && url) return move(mk('closing', { outcome: mk('identifierReceived', { identifier: i, oobi: o }), wallet: w }));
        return unexpected;
      }
      seen.push('signature-request-gets-identifier');
      return unexpected;
    } },
  { id: 'answer-signature', lean: ['.waitingForAnswer w _, .answerSignature s'], when: (s, e) => S(s) === 'waitingForAnswer' && S(e) === 'answerSignature',
    run: (p, c, s, e, seen) => {
      const w = s.waitingForAnswer.wallet, sig = e.answerSignature.signature;
      if (S(p.request) === 'signature') { seen.push('signature-request-gets-signature'); return move(mk('closing', { outcome: checkSignature(c, p.expectedKey, p.request.signature.text, sig, seen), wallet: w })); }
      seen.push('identifier-request-gets-signature');
      return move(mk('closing', { outcome: mk('unexpectedAnswer', { answer: mk('signature', { value: sig }) }), wallet: w }));
    } },
  { id: 'answer-error', lean: ['.waitingForAnswer w _, .answerError code text'], when: (s, e) => S(s) === 'waitingForAnswer' && S(e) === 'answerError',
    run: (p, c, s, e, seen) => move(mk('closing', { outcome: walletError(e.answerError.code, e.answerError.text, seen), wallet: s.waitingForAnswer.wallet })) },
  { id: 'closing-ends', lean: ['.closing _ o, .closed', '.closing _ o, .interrupt', '.closing _ o, .linkBroken _'],
    when: (s, e) => S(s) === 'closing' && ['closed', 'interrupt', 'linkBroken'].includes(S(e)), run: (p, c, s) => finish(s.closing.outcome) },
  { id: 'interrupt-starting', lean: ['.starting, .interrupt'], when: (s, e) => S(s) === 'starting' && S(e) === 'interrupt', run: () => finish(mk('interrupted', { during: 'starting' })) },
  { id: 'interrupt-announcing', lean: ['.announcing _, .interrupt'], when: (s, e) => S(s) === 'announcing' && S(e) === 'interrupt', run: () => finish(mk('interrupted', { during: 'announcing' })) },
  { id: 'interrupt-scan', lean: ['.waitingForScan _, .interrupt'], when: (s, e) => S(s) === 'waitingForScan' && S(e) === 'interrupt', run: () => finish(mk('interrupted', { during: 'waitingForScan' })) },
  { id: 'interrupt-connected', lean: ['.connected w _, .interrupt'], when: (s, e) => S(s) === 'connected' && S(e) === 'interrupt',
    run: (p, c, s) => move(mk('closing', { outcome: mk('interrupted', { during: 'connected' }), wallet: s.connected.wallet })) },
  { id: 'interrupt-answer', lean: ['.waitingForAnswer w _, .interrupt'], when: (s, e) => S(s) === 'waitingForAnswer' && S(e) === 'interrupt',
    run: (p, c, s) => move(mk('closing', { outcome: mk('interrupted', { during: 'waitingForAnswer' }), wallet: s.waitingForAnswer.wallet })) },
  { id: 'outside', lean: ['_, _'], when: () => true, run: (p, c, s, e) => refuse(s, e) },
];

/* The decision sites: every `if` conjunct (split at `||` / `&&`), every arm
   of an inner `match`, and every conjunct of `validText`, on the path from
   `step`, each with the decisions the core records when it is evaluated. The
   gate reads the sites off Machine.lean and requires each claimed exactly
   once, and each entry's text inside its declaration and arm. None of them
   refuses: `step` refuses only in its last arm. */
const DECISION_SITES = [
  { decl: 'step', arm: 'start', text: '.identifier', names: ['identifier-needs-no-text'] },
  { decl: 'step', arm: 'start', text: '.signature _ text', names: ['signature-text-checked'] },
  { decl: 'step', arm: 'start', text: '!p.argumentsValid', names: ['arguments-invalid', 'arguments-and-text-valid'] },
  { decl: 'step', arm: 'start', text: 'invalidText', names: ['text-invalid', 'arguments-and-text-valid'] },
  { decl: 'step', arm: 'tracker-tick', text: 'n + 1 ≥ p.trackerLimit.val', names: ['tracker-limit-reached', 'tracker-limit-not-reached'] },
  { decl: 'step', arm: 'scan-tick', text: 'n + 1 ≥ p.scanLimit.val', names: ['scan-limit-reached', 'scan-limit-not-reached'] },
  { decl: 'step', arm: 'proceed', text: 'p.request.call ∈ calls', names: ['call-offered', 'call-missing'] },
  { decl: 'step', arm: 'held-connect', text: 'held.address = w.address', names: ['same-address', 'other-address'] },
  { decl: 'step', arm: 'answer-tick', text: 'n + 1 ≥ p.answerLimit.val', names: ['answer-limit-reached', 'answer-limit-not-reached'] },
  { decl: 'step', arm: 'answer-identifier', text: '.identifier', names: ['identifier-request-gets-identifier'] },
  { decl: 'step', arm: 'answer-identifier', text: 'c.wellFormedIdentifier i', names: ['identifier-well-formed', 'identifier-malformed'] },
  { decl: 'step', arm: 'answer-identifier', text: 'c.isHttpUrl o', names: ['oobi-is-http-url', 'oobi-not-http-url'] },
  { decl: 'step', arm: 'answer-identifier', text: '.signature ..', names: ['signature-request-gets-identifier'] },
  { decl: 'step', arm: 'answer-signature', text: '.signature _ text', names: ['signature-request-gets-signature'] },
  { decl: 'step', arm: 'answer-signature', text: '.identifier', names: ['identifier-request-gets-signature'] },
  { decl: 'checkSignature', arm: null, text: '!checks.wellFormedSignature signature', names: ['signature-malformed', 'signature-well-formed'] },
  { decl: 'checkSignature', arm: null, text: 'some key', names: ['expected-key-supplied'] },
  { decl: 'checkSignature', arm: null, text: 'checks.verifies key text signature', names: ['signature-verifies', 'signature-fails-verification'] },
  { decl: 'checkSignature', arm: null, text: 'none', names: ['no-expected-key'] },
  { decl: 'walletError', arm: null, text: 'some 1', names: ['error-code-1'] },
  { decl: 'walletError', arm: null, text: 'some 2', names: ['error-code-2'] },
  { decl: 'walletError', arm: null, text: 'some 3', names: ['error-code-3'] },
  { decl: 'walletError', arm: null, text: 'other', names: ['error-code-other'] },
  { decl: 'validText', arm: null, text: '!text.isEmpty', names: ['text-empty', 'text-decodes', 'text-not-utf8'] },
  { decl: 'validText', arm: null, text: '(String.fromUTF8? text).isSome', names: ['text-decodes', 'text-not-utf8'] },
];
// the one refusing site, and its name
const LEAN_GUARDS = { 'event-outside-state': { decl: 'step', arm: 'outside', text: '.error (.eventOutsideState state event)' } };

/* step: validate params → checks → state → event, completely, before anything
   is evaluated; then the first arm that matches. Returns {ok, state,
   observation, arm, decisions} or {ok:false, reason, refusal | field}. */
function step(params, checks, state, event) {
  const bad = boundary(() => { validateParams(params); validateChecks(checks); validateState(state); validateEvent(event); });
  if (bad) return bad;
  const arm = STEP_ARMS.find(a => a.when(state, event));
  const seen = [];
  let r;
  const b2 = boundary(() => { r = arm.run(params, checksOf(checks), state, event, seen); });
  if (b2) return b2;
  return { ...r, arm: arm.id, decisions: seen };
}
// replay: fold a list of events from a state; refused events leave the state and record no observation
function replay(params, checks, origin, events) {
  const bad = boundary(() => { validateParams(params); validateChecks(checks); validateState(origin, 'origin'); });
  if (bad) return bad;
  let s = origin; const history = [];
  for (const e of events) {
    const r = step(params, checks, s, e);
    if (!r.ok && r.reason !== 'event-outside-state') return { ...r, at: history.length };
    history.push({ before: s, event: e, observation: r.ok ? r.observation : 'none' });
    if (r.ok) s = r.state;
  }
  return { ok: true, state: s, history };
}
/* @@CORE:model:END@@ */

/* @@CORE:session@@ */
/* A session is one run: fixed parameters and checks (the Lean's docstring:
   "Parameters and checks are fixed for the entire run"), the state, and the
   history of entries. Every operation returns a new session. */
function newSession(params, checks, opts) {
  return { params: clone(params), checks: clone(checks), state: 'starting', history: [], corpus: (opts && opts.corpus) || null, reachable: true };
}
function seeded(sess, state) { return { ...sess, state: clone(state), history: [], reachable: false }; }
function attempt(sess, event) {
  const record = stepRecord(sess.params, sess.checks, sess.state, event, sess.history, sess.reachable, sess.corpus);
  if (!record.ok && BOUNDARY.has(record.reason)) return { session: sess, record };
  const entry = { before: sess.state, event: record.event, observation: record.ok ? record.observation : 'none' };
  return { session: { ...sess, state: record.ok ? record.state : sess.state, history: [...sess.history, entry] }, record };
}
// the record of one step: everything the lamps read
function stepRecord(params, checks, before, event, history, reachable, corpus) {
  const r = step(params, checks, before, event);
  const rec = { params, checks, before, event, history: history || [], reachable: !!reachable, ...r };
  if (r.ok) {
    const decided = decidedOutcome(before, r.state);
    rec.outcome = decided ? { value: decided, group: outcomeGroup(decided), name: outcomeName(decided) } : null;
  }
  if (S(before) === 'starting' && S(event) === 'start' && isObj(params) && params.request && S(params.request) === 'signature') rec.textValid = (r.ok ? validText(params.request.signature.text) : null);
  if (S(before) === 'connected' && S(event) === 'proceed' && r.ok) rec.requiredCall = { identifier: requestCall('identifier'), signature: requestCall({ signature: { identifier: '', text: [] } }) };
  if (corpus) rec.cell = leanCellOf(corpus, params, checks, before, event);
  rec.lamps = theoremReport(rec);
  return rec;
}
// an outcome this step decided: entering Closing, or printing from a state that had not yet decided
function decidedOutcome(before, after) {
  if (S(after) === 'closing' && S(before) !== 'closing') return after.closing.outcome;
  if (S(after) === 'ended' && S(before) !== 'ended') return after.ended.outcome;
  return null;
}
// the lamps' counters along a session's own history are kept by the page per node
function heldSoFar(records) {
  const out = {};
  for (const th of THEOREMS) out[th.id] = { exhibited: 0, held: 0, broken: 0 };
  for (const r of records) for (const id of Object.keys(r.lamps || {})) {
    const l = r.lamps[id]; if (!out[id] || !l.exhibited) continue;
    out[id].exhibited++; if (l.holds) out[id].held++; else out[id].broken++;
  }
  return out;
}
/* @@CORE:session:END@@ */

/* @@CORE:words@@ */
const STATE_WORDS = {
  starting: 'Starting', announcing: 'Announcing', waitingForScan: 'Waiting for the scan', connected: 'Connected',
  waitingForAnswer: 'Waiting for the answer', closing: 'Closing the link', ended: 'Ended',
};
const GROUP_WORDS = {
  success: 'success', refusedOrDeclined: 'refused or declined', timedOut: 'timed out', linkOrNetworkFailure: 'link or network failure',
  wrongWallet: 'wrong wallet', unusableSignature: 'unusable signature', interrupted: 'interrupted', badUsage: 'bad usage',
};
const textOf = bytes => { const t = fromUTF8(bytes); return t === null ? '(' + bytes.length + ' bytes, not UTF-8)' : (t.length ? '“' + t + '”' : '(empty)'); };
const shortStr = (x, n) => (x.length > (n || 18) ? x.slice(0, (n || 18) - 1) + '…' : x);
function describeRequest(r) {
  return S(r) === 'identifier' ? 'the identifier' : 'a signature by ' + shortStr(r.signature.identifier) + ' over ' + textOf(r.signature.text);
}
function describeOutcome(o) {
  const f = fieldsOf(o), n = outcomeName(o);
  switch (S(o)) {
    case 'identifierReceived': return `${n}: ${shortStr(f.identifier)} at ${shortStr(f.oobi, 28)}`;
    case 'signatureReceived': return `${n}: ${shortStr(f.signature)}`;
    case 'declined': case 'walletCouldNotSign': case 'walletTimedOut': return `${n}: error ${f.code} “${f.text}”`;
    case 'trackerUnreachable': return `${n}: ` + (S(f.failure) === 'limitReached' ? `the tracker limit of ${f.failure.limitReached.limit} tick${f.failure.limitReached.limit === 1 ? '' : 's'} passed` : `“${f.failure.failed.description}”`);
    case 'linkBroken': return `${n}: “${f.failure}”`;
    case 'scanTimedOut': case 'answerTimedOut': return `${n} after ${f.limit} ticks`;
    case 'wrongWallet': return `${n}: ${f.walletName} does not offer the call`;
    case 'unexpectedAnswer': { const a = f.answer, g = fieldsOf(a); return `${n}: ` + (S(a) === 'error' ? `error ${g.code === null ? 'without a code' : g.code} “${g.text}”` : S(a) === 'identifier' ? `an identifier ${shortStr(g.value)}` : `a signature ${shortStr(g.value)}`); }
    case 'malformedSignature': return `${n}: ${shortStr(f.received)}`;
    case 'signatureDoesNotVerify': return `${n} with key ${shortStr(f.key)}`;
    case 'interrupted': return `${n} while ${STATE_WORDS[f.during].toLowerCase()}`;
    case 'badUsage': return `${n}` + (f.invalidArguments ? ' · invalid arguments' : '') + (f.invalidText ? ' · invalid text' : '');
  }
  return n || JSON.stringify(o);
}
function describeEvent(e) {
  const f = fieldsOf(e);
  switch (S(e)) {
    case 'start': return 'start'; case 'trackerAnswered': return 'a tracker answers'; case 'noTrackerAnswered': return `no tracker answers: “${f.failure}”`;
    case 'walletConnects': return `${f.wallet.name} connects from ${shortStr(f.wallet.address)}, offering ${f.offeredCalls.length ? f.offeredCalls.join(' and ') : 'no call'}`;
    case 'proceed': return 'proceed: send the request'; case 'tick': return 'one tick';
    case 'answerIdentifier': return `answer: identifier ${shortStr(f.identifier)} and OOBI ${shortStr(f.oobi, 28)}`;
    case 'answerSignature': return `answer: signature ${shortStr(f.signature)}`;
    case 'answerError': return `answer: error ${f.code === null ? 'without a code' : f.code} “${f.text}”`;
    case 'linkBroken': return `the link breaks: “${f.failure}”`; case 'closed': return 'the link has closed'; case 'interrupt': return 'Ctrl-C';
  }
  return JSON.stringify(e);
}
function describeObservation(o) {
  const f = fieldsOf(o);
  switch (S(o)) {
    case 'none': return 'nothing observable';
    case 'declared': return `${f.wallet.name} is told: name “${f.callerName}”, address ${f.address}`;
    case 'sent': return `sent to ${f.wallet.name}: ${describeRequest(f.request)}`;
    case 'walletRefused': return `${f.wallet.name} at ${shortStr(f.wallet.address)} sees its connection refused`;
    case 'alreadyConnected': return `${f.wallet.name} at ${shortStr(f.wallet.address)} sees an acknowledgement`;
    case 'printed': return `printed on standard output: ${describeOutcome(f.outcome)} — group ${GROUP_WORDS[outcomeGroup(f.outcome)]}`;
  }
  return JSON.stringify(o);
}
// why a step was refused, in words
function explain(rec) {
  if (rec.reason === 'event-outside-state') return `${STATE_WORDS[S(rec.before)]} has no transition for “${describeEvent(rec.event)}”: the Lean refuses the pair (event outside state), the run stays where it is, and nothing is observed.`;
  const what = { 'invalid-params': 'the parameters are not Lean parameters', 'invalid-checks': 'the checks table is not well formed', 'invalid-state': 'the state is not a Lean state',
    'invalid-event': 'the event is not a Lean event', 'invalid-nat': 'a natural number leaves the exact range 0 … 2^53 − 1 of this page',
    'invalid-int': 'an integer leaves the exact range of this page', 'invalid-byte': 'a byte is not a whole number from 0 to 255' }[rec.reason];
  return `Refused before the machine was asked: ${what || rec.reason}` + (rec.field ? ` (${rec.field}).` : '.');
}
// why an accepted step went the way it did: the decisions the Lean's `if`s and `match`es took
const DECISION_WORDS = {
  'identifier-needs-no-text': 'an identifier request needs no text', 'signature-text-checked': 'a signature request: its text is checked',
  'arguments-invalid': 'the arguments are invalid', 'text-invalid': 'the text is empty or not UTF-8', 'arguments-and-text-valid': 'arguments and text are valid',
  'tracker-limit-reached': 'this tick reaches the tracker limit', 'tracker-limit-not-reached': 'the tracker limit is not reached yet',
  'scan-limit-reached': 'this tick reaches the scan limit', 'scan-limit-not-reached': 'the scan limit is not reached yet',
  'call-offered': 'the wallet offers the requested call', 'call-missing': 'the wallet does not offer the requested call',
  'same-address': 'the same address as the held wallet', 'other-address': 'a different address from the held wallet',
  'answer-limit-reached': 'this tick reaches the answer limit', 'answer-limit-not-reached': 'the answer limit is not reached yet',
  'identifier-request-gets-identifier': 'an identifier was asked for and arrived', 'identifier-well-formed': 'the identifier is well formed',
  'identifier-malformed': 'the identifier is not well formed', 'oobi-is-http-url': 'the OOBI is an HTTP URL', 'oobi-not-http-url': 'the OOBI is not an HTTP URL',
  'signature-request-gets-identifier': 'a signature was asked for, an identifier arrived', 'signature-request-gets-signature': 'a signature was asked for and arrived',
  'identifier-request-gets-signature': 'an identifier was asked for, a signature arrived', 'signature-malformed': 'the signature is not well formed',
  'signature-well-formed': 'the signature is well formed', 'expected-key-supplied': 'an expected key was supplied', 'signature-verifies': 'it verifies with that key over the exact bytes',
  'signature-fails-verification': 'it does not verify with that key', 'no-expected-key': 'no expected key was supplied',
  'text-empty': 'the text is empty', 'text-decodes': 'the text decodes as UTF-8', 'text-not-utf8': 'the text does not decode as UTF-8',
  'error-code-1': 'error code 1: the wallet could not sign', 'error-code-2': 'error code 2: declined', 'error-code-3': 'error code 3: the wallet timed out', 'error-code-other': 'no code, or a code the program does not know',
};
/* @@CORE:words:END@@ */

/* @@CORE:theorems@@ */
/* Every theorem of lean/Link/Statements.lean is one row: {exhibited, holds,
   notes, by: [its Lean name]}. `exhibited` is the antecedent holding on this
   step, non-vacuously; `holds` is the consequent, read off the record's own
   transition (so a fabricated record reds it) and, for the statement's second
   step, off `step`. A record refused at the simulator's boundary exhibits
   nothing: the theorems quantify over Lean values. */
const G = {
  one: 'One JSON object for every outcome', waits: 'Both waits are bounded by command-line parameters',
  request: 'One scan carries one request', first: 'The first wallet that connects is served',
  sigcheck: 'What is checked before a signature is printed', groups: 'Exit status groups for the failures of a signature request',
  text: 'The text to sign comes on standard input', unread: 'An answer the program cannot read', kept: 'Once the result is in, it is kept',
  name: 'The name shown on the approval screen', trackers: 'The trackers the program announces on',
  repeat: 'A repeat connection from the held address is the same wallet',
  wrongkind: 'An answer of the wrong kind ends the wait',
  trackerwait: 'The wait for the trackers is bounded',
};
// the lamp a theorem lights is the first guarantee its docstring names
const THEOREMS = [
  ['exactlyOneOutcome', G.one, 'A run that reaches Ended has printed its one outcome exactly once, and every later event leaves it there silently.'],
  ['everyRunEnds', G.waits, 'From any reachable live state, every schedule of driving events, a tick alone driving Announcing, ends the run within the tracker, scan and answer limits plus five events.'],
  ['scanLimitHonoured', G.waits, 'With one scan tick left, the tick ends the run and prints scan timed out.'],
  ['answerLimitHonoured', G.waits, 'With one answer tick left, the tick decides answer timed out and closing prints it.'],
  ['trackerLimitHonoured', G.trackerwait, 'With one tracker tick left while announcing, the tick ends the run and prints tracker unreachable, carrying the tracker limit.'],
  ['announcingEndsWithinLimit', G.trackerwait, 'Any event accepted while announcing finds the tracker clock below the limit, and only a tick below the limit keeps the run announcing.'],
  ['trackerWaitBounded', G.trackerwait, 'A run receives at most the tracker limit of ticks while announcing, and leaves Announcing only by a tracker answer, tracker unreachable or Ctrl-C.'],
  ['oneRequestPerRun', G.request, 'A run sends nothing, or exactly the request in its parameters, once.'],
  ['firstWalletServed', G.first, 'While a wallet is held, another address that connects sees a refusal and the run keeps the held wallet.'],
  ['missingCall', G.one, 'A connected wallet that does not offer the call gets nothing sent; the run closes and prints wrong wallet.'],
  ['successOnlyWithResult', G.one, 'An ended run in the success group was answered by its accepted wallet with exactly the returned data.'],
  ['signatureChecked', G.sigcheck, 'A printed signature passed its shape check and verified with every supplied expected key over the exact request bytes.'],
  ['malformedSignature', G.sigcheck, 'A malformed signature closes the run as malformed signature, group unusable signature.'],
  ['signatureDoesNotVerify', G.sigcheck, 'A well-formed signature that fails with the expected key closes as signature does not verify, group unusable signature.'],
  ['outcomesMatchRequest', G.request, 'An identifier request never ends with a signature result or signature failure, and a signature request never with an identifier.'],
  ['walletErrorsToldApart', G.one, 'Error codes 2, 3 and 1 close as declined, wallet timed out and wallet could not sign, in their groups, carrying the code and the text.'],
  ['walletErrorDataKept', G.one, 'A run that ended declined, wallet could not sign or wallet timed out was answered by its accepted wallet with exactly that code and text.'],
  ['badTextNeverReachesNetwork', G.text, 'Empty or invalid UTF-8 text ends the run at start with bad usage, and nothing after it moves.'],
  ['unreadableIdentifier', G.unread, 'A malformed identifier or a non-HTTP OOBI closes as unexpected answer, group wrong wallet.'],
  ['unreadableError', G.unread, 'An error with no code or an unknown code closes as unexpected answer, group wrong wallet.'],
  ['interruptEndsRun', G.waits, 'Ctrl-C before a decision ends the run interrupted; an open link closes first.'],
  ['decidedOutcomeKept', G.kept, 'Ctrl-C or a broken link while closing ends the run with the outcome already decided.'],
  ['openLinkClosedBeforeResult', G.request, 'Once a wallet was connected, the run ends from Closing with that wallet and the outcome it prints, unless the link broke.'],
  ['approvalScreenDeclaration', G.name, 'A wallet that connects at scan time is told the calling program’s name (cip45-cli by default) and the project address.'],
  ['trackerUnreachableOnlyIfNoneAnswered', G.trackers, 'Tracker unreachable ends a run only from Announcing, carrying what no tracker answering reported or the tracker limit at its last tick, with no wallet ever accepted.'],
  ['exitGroupsDistinctAndComplete', G.one, 'Only the two results succeed, and the eight groups are distinct and all occur.'],
  ['validStartAnnounces', G.text, 'Valid arguments and valid text: start announces, the tracker clock at zero.'],
  ['invalidArgumentsEndRun', G.text, 'Invalid arguments: start prints bad usage, recording whether the text was invalid too.'],
  ['trackerAnswerStartsScan', G.trackers, 'A tracker answers, whatever the tracker clock shows: the scan wait starts at zero.'],
  ['noTrackerEndsRun', G.trackers, 'No tracker answers: the run ends and prints tracker unreachable, carrying exactly what the event reported.'],
  ['scanTickBelowLimit', G.waits, 'A scan tick below the limit advances the scan clock by one.'],
  ['offeredCallSendsRequest', G.request, 'A wallet offering the call is sent the request; the answer clock starts at zero.'],
  ['answerTickBelowLimit', G.waits, 'An answer tick below the limit: the same wallet waits one tick longer.'],
  ['identifierAccepted', G.unread, 'A well-formed identifier with an HTTP OOBI is kept as the result.'],
  ['signatureAccepted', G.sigcheck, 'A well-formed signature that verifies with any supplied key is kept as the result.'],
  ['brokenLinkEndsRun', G.one, 'The link breaking before a decision ends the run and prints link broken, carrying exactly what the event reported.'],
  ['linkBrokenKeepsWhatFailed', G.one, 'A run that ended link broken broke while its accepted wallet was connected or awaited, and that break reported the failure the outcome carries.'],
  ['closedPrintsOutcome', G.kept, 'When the link finishes closing, the run ends and prints the decided outcome.'],
  ['refusedPairs', G.request, 'A step is refused exactly when the transition table lists a refusal for the pair, and with that refusal.'],
  ['outcomeGroupTable', G.groups, 'Each outcome kind has the group of the lifecycle table.'],
  ['outcomeNameTable', G.one, 'Each outcome kind has the JSON name of the lifecycle table.'],
  ['outcomeNamesDistinguishCases', G.one, 'Two outcomes have the same name exactly when they are the same kind.'],
  ['repeatConnectionAcknowledged', G.repeat, 'The held address connecting again is acknowledged, and the state does not change.'],
  ['wrongKindAnswerCloses', G.wrongkind, 'A reply of the other kind ends the wait at once; closing keeps it as unexpected answer.'],
  ['validTextIff', G.text, 'Text is valid exactly when it is non-empty and decodes as UTF-8.'],
  ['requestCallMatchesKind', G.request, 'The call a request needs is the one its kind names.'],
  ['heldWalletPreserved', G.first, 'Once a reachable state holds a wallet, the run holds it until it ends.'],
  ['elapsedBelowLimits', G.waits, 'In every reachable announcing or waiting state, the elapsed ticks are below the limit.'],
].map(([id, group, plain]) => ({ id, group, plain }));
const LAMPS = [...new Set(THEOREMS.map(t => t.group))].map(g => ({ id: g, title: g, lean: THEOREMS.filter(t => t.group === g).map(t => t.id) }));

/* the statements' own vocabulary, transcribed from Statements.lean */
const printedOf = h => h.filter(r => S(r.observation) === 'printed').map(r => r.observation.printed.outcome);
const sentOf = h => h.filter(r => S(r.observation) === 'sent').map(r => r.observation.sent.request);
const heldBy = s => (holdsAny(s) ? fieldsOf(s).wallet : null);
const holdsW = (w, s) => { const a = heldBy(s); return !!a && same(a, w); };
const answered = (h, w, ev) => h.some(r => S(r.before) === 'waitingForAnswer' && same(r.before.waitingForAnswer.wallet, w) && same(r.event, ev) && same(r.observation, 'none'));
const acceptedWallet = (h, w) => h.some(r => S(r.observation) === 'declared' && same(r.observation.declared.wallet, w));
const beforeDecision = s => (BEFORE_DECISION.includes(S(s)) ? S(s) : null);
const isEnded = s => S(s) === 'ended';
// refusalFor, as Statements.lean writes it
function refusalFor(s, e) {
  const st = S(s), ev = S(e);
  const listed = st === 'ended' || (st === 'starting' && ev === 'start') || (st === 'announcing' && (ev === 'tick' || ev === 'trackerAnswered' || ev === 'noTrackerAnswered'))
    || (st === 'waitingForScan' && (ev === 'tick' || ev === 'walletConnects'))
    || (st === 'connected' && (ev === 'proceed' || ev === 'walletConnects' || ev === 'linkBroken'))
    || (st === 'waitingForAnswer' && ['tick', 'walletConnects', 'linkBroken', 'answerError', 'answerIdentifier', 'answerSignature'].includes(ev))
    || (st === 'closing' && ['closed', 'linkBroken', 'walletConnects'].includes(ev))
    || ev === 'interrupt';
  return listed ? null : { eventOutsideState: { event: e, state: s } };
}
// driving events, and drive
function drivingEvents(s) {
  switch (S(s)) {
    case 'starting': return ['start']; case 'announcing': return ['tick', 'trackerAnswered', mk('noTrackerAnswered', { failure: 'no tracker answered' })];
    case 'waitingForScan': case 'waitingForAnswer': return ['tick']; case 'connected': return ['proceed']; case 'closing': return ['closed'];
  }
  return [];
}
// every driving schedule from s ends within `bound` events (the choice at Announcing is the only branching;
// no tracker answering is followed with one report, the step being the same for every report)
const DRIVE_CAP = 20000;
function everyScheduleEnds(p, c, s, bound) {
  let visited = 0;
  const go = (st, i) => {
    if (isEnded(st)) return true;
    if (i >= bound || ++visited > DRIVE_CAP) return false;
    return drivingEvents(st).every(e => { const r = step(p, c, st, e); return r.ok ? go(r.state, i + 1) : false; });
  };
  return go(s, 0);
}
// one of each Outcome constructor, and one of each Event constructor
const OUTCOME_SAMPLES = [mk('identifierReceived', { identifier: 'i', oobi: 'u' }), mk('signatureReceived', { signature: 's' }), mk('declined', { code: 2, text: 't' }),
  mk('walletCouldNotSign', { code: 1, text: 't' }), mk('walletTimedOut', { code: 3, text: 't' }), mk('scanTimedOut', { limit: 1 }), mk('answerTimedOut', { limit: 1 }),
  mk('trackerUnreachable', { failure: mk('failed', { description: 'f' }) }), mk('trackerUnreachable', { failure: mk('limitReached', { limit: 1 }) }),
  mk('linkBroken', { failure: 'f' }), mk('wrongWallet', { walletName: 'n' }), mk('unexpectedAnswer', { answer: mk('error', { code: null, text: 't' }) }),
  mk('malformedSignature', { received: 'r' }), mk('signatureDoesNotVerify', { key: 'k' }), mk('interrupted', { during: 'starting' }),
  mk('badUsage', { invalidArguments: true, invalidText: false })];
const EVENT_SAMPLES = ['start', 'trackerAnswered', mk('noTrackerAnswered', { failure: 'f' }), mk('walletConnects', { offeredCalls: ['identifier'], wallet: { address: 'a', name: 'n' } }),
  'proceed', 'tick', mk('answerIdentifier', { identifier: 'i', oobi: 'u' }), mk('answerSignature', { signature: 's' }), mk('answerError', { code: 2, text: 't' }),
  mk('linkBroken', { failure: 'f' }), 'closed', 'interrupt'];
// the theorems' tables (outcomeGroupTable, outcomeNameTable), written from Statements.lean, not from the core
const GROUP_TABLE = { identifierReceived: 'success', signatureReceived: 'success', declined: 'refusedOrDeclined', walletCouldNotSign: 'refusedOrDeclined',
  walletTimedOut: 'timedOut', scanTimedOut: 'timedOut', answerTimedOut: 'timedOut', trackerUnreachable: 'linkOrNetworkFailure', linkBroken: 'linkOrNetworkFailure',
  wrongWallet: 'wrongWallet', unexpectedAnswer: 'wrongWallet', malformedSignature: 'unusableSignature', signatureDoesNotVerify: 'unusableSignature',
  interrupted: 'interrupted', badUsage: 'badUsage' };
const NAME_TABLE = { identifierReceived: 'identifier received', signatureReceived: 'signature received', declined: 'declined', walletCouldNotSign: 'wallet could not sign',
  walletTimedOut: 'wallet timed out', scanTimedOut: 'scan timed out', answerTimedOut: 'answer timed out', trackerUnreachable: 'tracker unreachable',
  linkBroken: 'link broken', wrongWallet: 'wrong wallet', unexpectedAnswer: 'unexpected answer', malformedSignature: 'malformed signature',
  signatureDoesNotVerify: 'signature does not verify', interrupted: 'interrupted', badUsage: 'bad usage' };
// RFC 3629 well-formed UTF-8, written independently of the core's decoder
function utf8WellFormed(b) {
  for (let i = 0; i < b.length;) {
    const x = b[i];
    const cont = (k, lo, hi) => { if (i + k >= b.length) return false; const y = b[i + k]; return y >= (lo || 0x80) && y <= (hi || 0xBF); };
    if (x <= 0x7F) { i += 1; continue; }
    if (x >= 0xC2 && x <= 0xDF) { if (!cont(1)) return false; i += 2; continue; }
    if (x === 0xE0) { if (!cont(1, 0xA0, 0xBF) || !cont(2)) return false; i += 3; continue; }
    if ((x >= 0xE1 && x <= 0xEC) || x === 0xEE || x === 0xEF) { if (!cont(1) || !cont(2)) return false; i += 3; continue; }
    if (x === 0xED) { if (!cont(1, 0x80, 0x9F) || !cont(2)) return false; i += 3; continue; }
    if (x === 0xF0) { if (!cont(1, 0x90, 0xBF) || !cont(2) || !cont(3)) return false; i += 4; continue; }
    if (x >= 0xF1 && x <= 0xF3) { if (!cont(1) || !cont(2) || !cont(3)) return false; i += 4; continue; }
    if (x === 0xF4) { if (!cont(1, 0x80, 0x8F) || !cont(2) || !cont(3)) return false; i += 4; continue; }
    return false;
  }
  return true;
}
const okIs = (r, state, obs) => !!r && r.ok === true && same(r.state, state) && same(r.observation, obs);
const resultOf = rec => ({ ok: rec.ok, state: rec.state, observation: rec.observation, reason: rec.reason, refusal: rec.refusal });

function theoremReport(rec) {
  const rows = {};
  for (const th of THEOREMS) rows[th.id] = { exhibited: false, holds: true, notes: '', by: [th.id] };
  if (!rec.ok && BOUNDARY.has(rec.reason)) return rows;
  const p = rec.params, c = rec.checks, s = rec.before, e = rec.event, h = rec.history;
  const res = resultOf(rec);
  const after = rec.ok ? rec.state : s;
  const h2 = [...h, { before: s, event: e, observation: rec.ok ? rec.observation : 'none' }];
  const st = S(s), ev = S(e), F = fieldsOf(s), E = fieldsOf(e);
  const req = p.request, reqC = S(req);
  const L = p.scanLimit, A = p.answerLimit, T = p.trackerLimit;
  const set = (id, holds, notes) => { rows[id] = { exhibited: true, holds: !!holds, notes: notes || '', by: [id] }; };
  const stp = (s1, e1) => step(p, c, s1, e1);
  const closeThen = (w, o) => okIs(stp(mk('closing', { outcome: o, wallet: w }), 'closed'), mk('ended', { outcome: o }), mk('printed', { outcome: o }));
  const closingWith = (w, o) => okIs(res, mk('closing', { outcome: o, wallet: w }), 'none');
  const final = o => okIs(res, mk('ended', { outcome: o }), mk('printed', { outcome: o }));

  // exactlyOneOutcome: a run that has reached Ended
  if (rec.reachable && isEnded(after)) {
    const o = after.ended.outcome;
    set('exactlyOneOutcome', same(printedOf(h2), [o]) && [...EVENT_SAMPLES, e].every(x => okIs(stp(after, x), after, 'none')));
  }
  // everyRunEnds: a reachable live state
  if (rec.reachable && !isEnded(after)) {
    const bound = T + L + A + 5;
    if (bound <= DRIVE_CAP) set('everyRunEnds', everyScheduleEnds(p, c, after, bound), 'bound ' + bound);
  }
  if (st === 'waitingForScan' && ev === 'tick' && F.elapsed + 1 === L)
    set('scanLimitHonoured', final(mk('scanTimedOut', { limit: L })));
  if (st === 'waitingForAnswer' && ev === 'tick' && F.elapsed + 1 === A) {
    const o = mk('answerTimedOut', { limit: A });
    set('answerLimitHonoured', closingWith(F.wallet, o) && closeThen(F.wallet, o));
  }
  if (st === 'announcing' && ev === 'tick' && F.elapsed + 1 === T)
    set('trackerLimitHonoured', final(mk('trackerUnreachable', { failure: mk('limitReached', { limit: T }) })));
  if (rec.reachable && st === 'announcing' && rec.ok) {
    const t = rec.state, obs = rec.observation, n = F.elapsed;
    const tu = S(t) === 'ended' && S(t.ended.outcome) === 'trackerUnreachable' && same(obs, mk('printed', { outcome: t.ended.outcome }));
    set('announcingEndsWithinLimit', n < T && (
      (ev === 'tick' && n + 1 < T && same(t, mk('announcing', { elapsed: n + 1 })) && same(obs, 'none'))
      || (ev === 'trackerAnswered' && same(t, mk('waitingForScan', { elapsed: 0 })) && same(obs, 'none'))
      || tu
      || (ev === 'interrupt' && same(t, mk('ended', { outcome: mk('interrupted', { during: 'announcing' }) })) && same(obs, mk('printed', { outcome: mk('interrupted', { during: 'announcing' }) })))));
  }
  if (rec.reachable && h2.some(r => S(r.before) === 'announcing')) {
    const ticks = h2.filter(r => S(r.before) === 'announcing' && S(r.event) === 'tick').length;
    const leaves = h2.every((r, i) => {
      if (S(r.before) !== 'announcing') return true;
      const next = i + 1 < h2.length ? h2[i + 1].before : after;
      return S(next) === 'announcing'
        || (S(r.event) === 'trackerAnswered' && same(next, mk('waitingForScan', { elapsed: 0 })))
        || (S(next) === 'ended' && S(next.ended.outcome) === 'trackerUnreachable')
        || (S(r.event) === 'interrupt' && same(next, mk('ended', { outcome: mk('interrupted', { during: 'announcing' }) })));
    });
    set('trackerWaitBounded', ticks <= T && leaves, ticks + ' of ' + T + ' ticks while announcing');
  }
  if (rec.reachable && sentOf(h2).length) { const sn = sentOf(h2); set('oneRequestPerRun', sn.length === 0 || same(sn, [req])); }
  if (heldBy(s) && ev === 'walletConnects' && E.wallet.address !== heldBy(s).address)
    set('firstWalletServed', okIs(res, s, mk('walletRefused', { wallet: E.wallet })));
  if (st === 'connected' && ev === 'proceed' && !F.offeredCalls.includes(requestCall(req))) {
    const o = mk('wrongWallet', { walletName: F.wallet.name });
    set('missingCall', closingWith(F.wallet, o) && closeThen(F.wallet, o));
  }
  if (rec.reachable && isEnded(after) && GROUP_TABLE[S(after.ended.outcome)] === 'success') {
    const o = after.ended.outcome, of = fieldsOf(o);
    const wallets = h2.filter(r => S(r.observation) === 'declared').map(r => r.observation.declared.wallet);
    const ok = wallets.some(w => acceptedWallet(h2, w) && (
      (reqC === 'identifier' && S(o) === 'identifierReceived' && checksOf(c).wellFormedIdentifier(of.identifier) && checksOf(c).isHttpUrl(of.oobi) && answered(h2, w, mk('answerIdentifier', { identifier: of.identifier, oobi: of.oobi })))
      || (reqC === 'signature' && S(o) === 'signatureReceived' && answered(h2, w, mk('answerSignature', { signature: of.signature })))));
    set('successOnlyWithResult', ok);
  }
  if (rec.reachable && isEnded(after) && S(after.ended.outcome) === 'signatureReceived') {
    const sig = after.ended.outcome.signatureReceived.signature, ch = checksOf(c);
    const wallets = h2.filter(r => S(r.before) === 'waitingForAnswer').map(r => r.before.waitingForAnswer.wallet);
    set('signatureChecked', reqC === 'signature' && wallets.some(w => answered(h2, w, mk('answerSignature', { signature: sig })))
      && ch.wellFormedSignature(sig) && (p.expectedKey === null || ch.verifies(p.expectedKey, req.signature.text, sig)));
  }
  if (st === 'waitingForAnswer' && ev === 'answerSignature' && reqC === 'signature' && !checksOf(c).wellFormedSignature(E.signature)) {
    const o = mk('malformedSignature', { received: E.signature });
    set('malformedSignature', closingWith(F.wallet, o) && GROUP_TABLE[S(o)] === 'unusableSignature' && (!rec.outcome || rec.outcome.group === 'unusableSignature'));
  }
  if (st === 'waitingForAnswer' && ev === 'answerSignature' && reqC === 'signature' && p.expectedKey !== null
    && checksOf(c).wellFormedSignature(E.signature) && !checksOf(c).verifies(p.expectedKey, req.signature.text, E.signature)) {
    const o = mk('signatureDoesNotVerify', { key: p.expectedKey });
    set('signatureDoesNotVerify', closingWith(F.wallet, o) && (!rec.outcome || rec.outcome.group === 'unusableSignature'));
  }
  if (rec.reachable && isEnded(after)) {
    const o = after.ended.outcome, k = S(o);
    set('outcomesMatchRequest', reqC === 'identifier' ? !['signatureReceived', 'malformedSignature', 'signatureDoesNotVerify'].includes(k) : k !== 'identifierReceived');
  }
  if (st === 'waitingForAnswer' && ev === 'answerError' && [1, 2, 3].includes(E.code)) {
    const w = F.wallet, n = F.elapsed, t = E.text;
    const reports = (code, o, g) => {
      const r = code === E.code ? res : stp(mk('waitingForAnswer', { elapsed: n, wallet: w }), mk('answerError', { code, text: t }));
      return okIs(r, mk('closing', { outcome: o, wallet: w }), 'none') && (code !== E.code || !rec.outcome || rec.outcome.group === g) && GROUP_TABLE[S(o)] === g;
    };
    set('walletErrorsToldApart', reports(2, mk('declined', { code: 2, text: t }), 'refusedOrDeclined') && reports(3, mk('walletTimedOut', { code: 3, text: t }), 'timedOut')
      && reports(1, mk('walletCouldNotSign', { code: 1, text: t }), 'refusedOrDeclined'));
  }
  if (rec.reachable && isEnded(after) && ['declined', 'walletCouldNotSign', 'walletTimedOut'].includes(S(after.ended.outcome))) {
    const of = fieldsOf(after.ended.outcome);
    const wallets = h2.filter(r => S(r.observation) === 'declared').map(r => r.observation.declared.wallet);
    set('walletErrorDataKept', wallets.some(w => acceptedWallet(h2, w) && answered(h2, w, mk('answerError', { code: of.code, text: of.text }))));
  }
  if (st === 'starting' && ev === 'start' && reqC === 'signature' && (req.signature.text.length === 0 || !utf8WellFormed(req.signature.text))) {
    const o = mk('badUsage', { invalidArguments: !p.argumentsValid, invalidText: true }), end = mk('ended', { outcome: o });
    set('badTextNeverReachesNetwork', final(o) && EVENT_SAMPLES.every(x => okIs(stp(end, x), end, 'none')));
  }
  if (st === 'waitingForAnswer' && ev === 'answerIdentifier' && reqC === 'identifier'
    && (!checksOf(c).wellFormedIdentifier(E.identifier) || !checksOf(c).isHttpUrl(E.oobi))) {
    const o = mk('unexpectedAnswer', { answer: mk('identifier', { oobi: E.oobi, value: E.identifier }) });
    set('unreadableIdentifier', closingWith(F.wallet, o) && (!rec.outcome || rec.outcome.group === 'wrongWallet'));
  }
  if (st === 'waitingForAnswer' && ev === 'answerError' && ![1, 2, 3].includes(E.code)) {
    const o = mk('unexpectedAnswer', { answer: mk('error', { code: E.code, text: E.text }) });
    set('unreadableError', closingWith(F.wallet, o) && (!rec.outcome || rec.outcome.group === 'wrongWallet'));
  }
  if (rec.reachable && beforeDecision(s) && ev === 'interrupt') {
    const o = mk('interrupted', { during: beforeDecision(s) });
    set('interruptEndsRun', (st === 'connected' || st === 'waitingForAnswer') ? (closingWith(F.wallet, o) && closeThen(F.wallet, o)) : final(o));
  }
  if (st === 'closing' && (ev === 'interrupt' || ev === 'linkBroken')) set('decidedOutcomeKept', final(F.outcome));
  if (rec.reachable && !isEnded(s) && rec.ok && isEnded(rec.state) && S(rec.state.ended.outcome) !== 'linkBroken') {
    const o = rec.state.ended.outcome;
    const ws = [...(st === 'connected' ? [F.wallet] : []), ...h.filter(r => S(r.before) === 'connected').map(r => r.before.connected.wallet)];
    if (ws.length) set('openLinkClosedBeforeResult', ws.every(w => same(s, mk('closing', { outcome: o, wallet: w }))));
  }
  if (st === 'waitingForScan' && ev === 'walletConnects')
    set('approvalScreenDeclaration', okIs(res, mk('connected', { offeredCalls: E.offeredCalls, wallet: E.wallet }),
      mk('declared', { address: 'https://github.com/lambdasistemi/cip45-cli', callerName: p.callerName === null ? 'cip45-cli' : p.callerName, wallet: E.wallet })));
  if (rec.reachable && !isEnded(s) && rec.ok && isEnded(rec.state) && S(rec.state.ended.outcome) === 'trackerUnreachable') {
    const failure = rec.state.ended.outcome.trackerUnreachable.failure;
    set('trackerUnreachableOnlyIfNoneAnswered', st === 'announcing'
      && ((ev === 'noTrackerAnswered' && same(failure, mk('failed', { description: E.failure })))
        || (ev === 'tick' && F.elapsed + 1 === T && same(failure, mk('limitReached', { limit: T }))))
      && !h.some(r => S(r.observation) === 'declared'));
  }
  if (rec.ok && rec.outcome) {
    const groups = GROUPS;
    const reps = [...OUTCOME_SAMPLES, rec.outcome.value];
    const succ0 = reps.every(o => (outcomeGroup(o) === 'success') === ['identifierReceived', 'signatureReceived'].includes(S(o)));
    set('exitGroupsDistinctAndComplete', succ0 && new Set(groups).size === 8 && groups.every(g => reps.some(o => outcomeGroup(o) === g))
      && (rec.outcome.group === 'success') === ['identifierReceived', 'signatureReceived'].includes(S(rec.outcome.value)));
    set('outcomeGroupTable', rec.outcome.group === GROUP_TABLE[S(rec.outcome.value)] && OUTCOME_SAMPLES.every(o => outcomeGroup(o) === GROUP_TABLE[S(o)]));
    set('outcomeNameTable', rec.outcome.name === NAME_TABLE[S(rec.outcome.value)] && OUTCOME_SAMPLES.every(o => outcomeName(o) === NAME_TABLE[S(o)]));
    set('outcomeNamesDistinguishCases', OUTCOME_SAMPLES.every(b => (rec.outcome.name === outcomeName(b)) === (S(rec.outcome.value) === S(b))));
  }
  if (st === 'starting' && ev === 'start') {
    const textOk = reqC === 'identifier' ? true : (req.signature.text.length !== 0 && utf8WellFormed(req.signature.text));
    if (p.argumentsValid && textOk) set('validStartAnnounces', okIs(res, mk('announcing', { elapsed: 0 }), 'none'));
    if (!p.argumentsValid) { const o = mk('badUsage', { invalidArguments: true, invalidText: !textOk }); set('invalidArgumentsEndRun', final(o)); }
    if (reqC === 'signature') set('validTextIff', rec.textValid === (req.signature.text.length !== 0 && utf8WellFormed(req.signature.text)));
  }
  if (st === 'announcing' && ev === 'trackerAnswered') set('trackerAnswerStartsScan', okIs(res, mk('waitingForScan', { elapsed: 0 }), 'none'));
  if (st === 'announcing' && ev === 'noTrackerAnswered') set('noTrackerEndsRun', final(mk('trackerUnreachable', { failure: mk('failed', { description: E.failure }) })));
  if (st === 'waitingForScan' && ev === 'tick' && F.elapsed + 1 < L) set('scanTickBelowLimit', okIs(res, mk('waitingForScan', { elapsed: F.elapsed + 1 }), 'none'));
  if (st === 'connected' && ev === 'proceed' && F.offeredCalls.includes(requestCall(req)))
    set('offeredCallSendsRequest', okIs(res, mk('waitingForAnswer', { elapsed: 0, wallet: F.wallet }), mk('sent', { request: req, wallet: F.wallet })));
  if (st === 'waitingForAnswer' && ev === 'tick' && F.elapsed + 1 < A) set('answerTickBelowLimit', okIs(res, mk('waitingForAnswer', { elapsed: F.elapsed + 1, wallet: F.wallet }), 'none'));
  if (st === 'waitingForAnswer' && ev === 'answerIdentifier' && reqC === 'identifier' && checksOf(c).wellFormedIdentifier(E.identifier) && checksOf(c).isHttpUrl(E.oobi))
    set('identifierAccepted', closingWith(F.wallet, mk('identifierReceived', { identifier: E.identifier, oobi: E.oobi })));
  if (st === 'waitingForAnswer' && ev === 'answerSignature' && reqC === 'signature' && checksOf(c).wellFormedSignature(E.signature)
    && (p.expectedKey === null || checksOf(c).verifies(p.expectedKey, req.signature.text, E.signature)))
    set('signatureAccepted', closingWith(F.wallet, mk('signatureReceived', { signature: E.signature })));
  if ((st === 'connected' || st === 'waitingForAnswer') && ev === 'linkBroken') {
    const o = mk('linkBroken', { failure: E.failure });
    const fin = r => okIs(r, mk('ended', { outcome: o }), mk('printed', { outcome: o }));
    const other = st === 'connected' ? stp(mk('waitingForAnswer', { elapsed: 0, wallet: F.wallet }), e) : stp(mk('connected', { offeredCalls: [], wallet: F.wallet }), e);
    set('brokenLinkEndsRun', fin(res) && fin(other));
  }
  if (rec.reachable && isEnded(after) && S(after.ended.outcome) === 'linkBroken') {
    const o = after.ended.outcome, ev1 = mk('linkBroken', { failure: o.linkBroken.failure }), pr = mk('printed', { outcome: o });
    const wallets = h2.filter(r => S(r.observation) === 'declared').map(r => r.observation.declared.wallet);
    set('linkBrokenKeepsWhatFailed', wallets.some(w => acceptedWallet(h2, w) && h2.some(r => same(r.event, ev1) && same(r.observation, pr)
      && ((S(r.before) === 'connected' && same(r.before.connected.wallet, w)) || (S(r.before) === 'waitingForAnswer' && same(r.before.waitingForAnswer.wallet, w))))));
  }
  if (st === 'closing' && ev === 'closed') set('closedPrintsOutcome', final(F.outcome));
  // refusedPairs: every pair, both directions
  {
    const want = refusalFor(s, e);
    set('refusedPairs', want === null ? rec.ok === true : (rec.ok === false && rec.reason === 'event-outside-state' && same(rec.refusal, want)));
  }
  if (heldBy(s) && ev === 'walletConnects' && E.wallet.address === heldBy(s).address)
    set('repeatConnectionAcknowledged', okIs(res, s, mk('alreadyConnected', { wallet: E.wallet })));
  if (st === 'waitingForAnswer' && ((ev === 'answerIdentifier' && reqC === 'signature') || (ev === 'answerSignature' && reqC === 'identifier'))) {
    const o = ev === 'answerIdentifier' ? mk('unexpectedAnswer', { answer: mk('identifier', { oobi: E.oobi, value: E.identifier }) })
      : mk('unexpectedAnswer', { answer: mk('signature', { value: E.signature }) });
    set('wrongKindAnswerCloses', closingWith(F.wallet, o));
  }
  if (st === 'connected' && ev === 'proceed' && rec.ok)
    set('requestCallMatchesKind', !!rec.requiredCall && rec.requiredCall.identifier === 'identifier' && rec.requiredCall.signature === 'signature');
  if (rec.reachable) {
    const heldBefore = [...h.map(r => heldBy(r.before)), heldBy(s)].filter(Boolean);
    if (heldBefore.length) set('heldWalletPreserved', heldBefore.every(w => holdsW(w, after) || isEnded(after)));
    if (S(after) === 'announcing') set('elapsedBelowLimits', after.announcing.elapsed < T);
    if (S(after) === 'waitingForScan') set('elapsedBelowLimits', after.waitingForScan.elapsed < L);
    if (S(after) === 'waitingForAnswer') set('elapsedBelowLimits', after.waitingForAnswer.elapsed < A);
  }
  return rows;
}
// the lamps: each theorem row folded into the lamp of its first guarantee
function lampsOf(rows) {
  const out = {};
  for (const l of LAMPS) {
    const rs = l.lean.map(n => rows[n]);
    out[l.id] = { exhibited: rs.some(r => r.exhibited), holds: rs.every(r => r.holds), by: l.lean.filter(n => rows[n].exhibited) };
  }
  return out;
}
/* @@CORE:theorems:END@@ */

/* @@CORE:suite@@ */
/* The Lean corpus: cells {params, checks, state, event, result, refusal}
   printed by lean/LinkTraceDriver.lean. A cell is keyed by everything `step`
   reads. */
const cellKey = (p, c, s, e) => canon([p, c, s, e]);
const CORPUS_INDEX = new WeakMap();
function corpusIndex(corpus) {
  if (!CORPUS_INDEX.has(corpus)) {
    const m = new Map();
    for (const cell of allCells(corpus)) m.set(cellKey(cell.params, cell.checks, cell.state, cell.event), cell);
    CORPUS_INDEX.set(corpus, m);
  }
  return CORPUS_INDEX.get(corpus);
}
// a cell names its params and checks by index into the corpus tables
const expand = (corpus, cell) => ({ ...cell, params: corpus.params[cell.p], checks: corpus.checks[cell.c] });
function allCells(corpus) {
  const out = [];
  for (const g of corpus.grid || []) out.push(expand(corpus, g));
  for (const t of corpus.traces || []) for (const c of t.cells) out.push(expand(corpus, c));
  for (const s of corpus.stories || []) for (const b of s.branches) for (const c of b.cells) out.push(expand(corpus, c));
  return out;
}
function leanCellOf(corpus, p, c, s, e) {
  const cell = corpusIndex(corpus).get(cellKey(p, c, s, e));
  if (!cell) return { found: false };
  const r = step(p, c, s, e);
  const agrees = cell.result === null ? (!r.ok && r.reason === 'event-outside-state' && same(r.refusal, cell.refusal))
    : (r.ok && same(r.state, cell.result.state) && same(r.observation, cell.result.observation));
  return { found: true, agrees };
}
/* checkCorpus: validate every input and result of every cell, replay each
   through `step`, compare with the Lean's result, and check every theorem on
   every cell; traces and story branches are also folded as runs. */
function checkCorpus(corpus, opts) {
  const stepFn = (opts && opts.step) || step;
  const reasons = []; let applied = 0, refused = 0, theoremChecks = 0, cells = 0, beyond = 0;
  const seen = {};
  const one = (cell, where, history, reachable) => {
    cells++;
    const bad = boundary(() => {
      validateParams(cell.params); validateChecks(cell.checks); validateState(cell.state); validateEvent(cell.event);
      if (cell.result !== null) { validateState(cell.result.state, 'result.state'); need(cell.refusal === null, 'invalid-state', 'refusal'); vCtor(cell.result.observation, OBSERVATION_SHAPE, 'result.observation', 'invalid-state'); }
      else need(isObj(cell.refusal) && ctorOf(cell.refusal) === 'eventOutsideState', 'invalid-state', 'refusal');
    });
    if (bad) { reasons.push(`${where}: corrupted cell ${bad.reason}/${bad.field}`); return null; }
    const r = stepFn(cell.params, cell.checks, cell.state, cell.event);
    if (cell.result === null) {
      refused++;
      if (r.ok || r.reason !== 'event-outside-state' || !same(r.refusal, cell.refusal)) reasons.push(`${where}: the Lean refuses, the core ${r.ok ? 'accepts' : r.reason}`);
    } else {
      applied++;
      // a counter at 2^53 − 1 whose successor the step computes: the core refuses by name, never rounds
      const atBound = !r.ok && r.reason === 'invalid-nat' && /elapsed$/.test(r.field || '') && fieldsOf(cell.state).elapsed === NAT_MAX && S(cell.event) === 'tick';
      if (atBound) { beyond++; return null; }
      if (!r.ok) reasons.push(`${where}: the Lean accepts, the core refuses ${r.reason}`);
      else if (!same(r.state, cell.result.state) || !same(r.observation, cell.result.observation)) reasons.push(`${where}: result differs — Lean ${canon(cell.result)} core ${canon({ state: r.state, observation: r.observation })}`);
    }
    // the theorems, on the Lean's own transition
    const rec = { params: cell.params, checks: cell.checks, before: cell.state, event: cell.event, history: history || [], reachable: !!reachable };
    if (cell.result === null) Object.assign(rec, { ok: false, reason: 'event-outside-state', refusal: cell.refusal });
    else {
      Object.assign(rec, { ok: true, state: cell.result.state, observation: cell.result.observation });
      const d = decidedOutcome(cell.state, cell.result.state);
      rec.outcome = d ? { value: d, group: outcomeGroup(d), name: outcomeName(d) } : null;
      if (S(cell.state) === 'starting' && S(cell.event) === 'start' && S(cell.params.request) === 'signature') rec.textValid = validText(cell.params.request.signature.text);
      if (S(cell.state) === 'connected' && S(cell.event) === 'proceed') rec.requiredCall = { identifier: requestCall('identifier'), signature: requestCall({ signature: { identifier: '', text: [] } }) };
    }
    const rows = theoremReport(rec);
    for (const id of Object.keys(rows)) if (rows[id].exhibited) { theoremChecks++; seen[id] = (seen[id] || 0) + 1; if (!rows[id].holds) reasons.push(`${where}: theorem ${id} broken on the Lean's own step`); }
    return rec;
  };
  (corpus.grid || []).forEach((cell, i) => one(expand(corpus, cell), 'grid ' + i, [], false));
  const runs = [...(corpus.traces || []).map((t, i) => ({ cells: t.cells.map(c => expand(corpus, c)), where: 'trace ' + i })),
    ...(corpus.stories || []).flatMap(s => s.branches.map(b => ({ cells: b.cells.map(c => expand(corpus, c)), where: `story ${s.story} ${b.id}` })))];
  for (const run of runs) {
    let history = [], prev = null;
    run.cells.forEach((cell, i) => {
      if (prev !== null && !same(prev, cell.state)) reasons.push(`${run.where}.${i}: the run does not continue from the previous state`);
      one(cell, run.where + '.' + i, history, S(run.cells[0].state) === 'starting');
      history = [...history, { before: cell.state, event: cell.event, observation: cell.result === null ? 'none' : cell.result.observation }];
      prev = cell.result === null ? cell.state : cell.result.state;
    });
  }
  return { cells, applied, refused, beyond, theoremChecks, reasons, exhibitedBy: seen };
}
/* checkScenario: play a story tree — the trunk, then every fork from the
   trunk prefix it departs from (or from the start, with its own run) — and
   compare every pinned expectation. */
function playBranch(params, checks, steps, origin, corpus, prefixTimeline) {
  let sess = origin;
  const timeline = [];
  for (const st of steps) {
    const out = attempt(sess, st.event);
    timeline.push({ step: st, record: out.record, session: out.session });
    sess = out.session;
  }
  return timeline;
}
function checkScenario(sc, label, corpus) {
  const problems = [];
  const exhibited = new Set();
  let stepsRun = 0;
  const judge = (t, where) => {
    stepsRun++;
    const r = t.record, x = t.step.expect || {};
    for (const id of Object.keys(r.lamps)) { if (r.lamps[id].exhibited) exhibited.add(id); if (r.lamps[id].exhibited && !r.lamps[id].holds) problems.push(`${where}: theorem ${id} broken`); }
    if (x.ok !== undefined && x.ok !== r.ok) problems.push(`${where}: expected ${x.ok ? 'accepted' : 'refused'}, got ${r.ok ? 'accepted' : 'refused ' + r.reason}`);
    if (x.reason !== undefined && x.reason !== r.reason) problems.push(`${where}: expected reason ${x.reason}, got ${r.reason}`);
    if (x.state !== undefined && !same(x.state, t.session.state)) problems.push(`${where}: expected state ${canon(x.state)}, got ${canon(t.session.state)}`);
    if (x.observation !== undefined && !same(x.observation, r.ok ? r.observation : 'none')) problems.push(`${where}: expected observation ${canon(x.observation)}, got ${canon(r.observation)}`);
    if (x.exhibits !== undefined) {
      const got = Object.keys(r.lamps).filter(id => r.lamps[id].exhibited).sort();
      if (!same([...x.exhibits].sort(), got)) problems.push(`${where}: exhibits ${got.join(' ')} — pinned ${[...x.exhibits].sort().join(' ')}`);
    }
    if (corpus && !t.step.hidden && !(r.cell && r.cell.found)) problems.push(`${where}: no Lean cell for this step`);
    if (corpus && r.cell && r.cell.found && !r.cell.agrees) problems.push(`${where}: disagrees with the Lean cell`);
    if (!r.ok && !BOUNDARY.has(r.reason) && r.reason !== 'event-outside-state') problems.push(`${where}: unknown reason ${r.reason}`);
  };
  const v = boundary(() => { validateParams(sc.params); validateChecks(sc.checks); });
  if (v) return { timeline: [], forks: [], problems: [`${label}: ${v.reason}/${v.field}`], stepsRun: 0, exhibited: [] };
  const origin = newSession(sc.params, sc.checks, { corpus });
  const timeline = playBranch(sc.params, sc.checks, sc.steps, origin, corpus);
  timeline.forEach((t, i) => judge(t, `${label} step ${i}`));
  const forks = [];
  for (const fk of sc.forks || []) {
    let from;
    if (fk.at === -1) from = newSession(fk.params || sc.params, fk.checks || sc.checks, { corpus });
    else if (fk.params || fk.checks) { problems.push(`${label} fork ${fk.id}: parameters and checks are fixed for the run; a fork with its own must start at -1`); continue; }
    else if (!timeline[fk.at]) { problems.push(`${label} fork ${fk.id}: departs from step ${fk.at}, which the trunk does not have`); continue; }
    else from = timeline[fk.at].session;
    const tl = playBranch(null, null, fk.steps, from, corpus);
    tl.forEach((t, i) => judge(t, `${label} fork ${fk.id} step ${i}`));
    forks.push({ id: fk.id, at: fk.at, title: fk.title, timeline: tl });
  }
  return { timeline, forks, problems, stepsRun, exhibited: [...exhibited].sort() };
}
/* @@CORE:suite:END@@ */

export {
  NAT_MAX, isNat, canon, same, clone, ctorOf, fieldsOf, mk, REASONS, BOUNDARY, CALLS, GROUPS, STATE_SHAPE, EVENT_SHAPE, OUTCOME_SHAPE, OBSERVATION_SHAPE,
  validateParams, validateChecks, validateState, validateEvent, requestCall, validText, fromUTF8, checksOf, outcomeGroup, outcomeName,
  checkSignature, walletError, STEP_ARMS, DECISION_SITES, LEAN_GUARDS, step, replay, newSession, seeded, attempt, stepRecord, decidedOutcome, heldBy, heldSoFar,
  STATE_WORDS, GROUP_WORDS, DECISION_WORDS, describeEvent, describeObservation, describeOutcome, describeRequest, textOf, explain,
  THEOREMS, LAMPS, G, theoremReport, lampsOf, refusalFor, drivingEvents, everyScheduleEnds, utf8WellFormed, GROUP_TABLE, NAME_TABLE,
  OUTCOME_SAMPLES, EVENT_SAMPLES, cellKey, allCells, leanCellOf, checkCorpus, checkScenario,
};
