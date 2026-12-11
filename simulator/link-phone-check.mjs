#!/usr/bin/env node
/*
 * link-phone-check.mjs — the page in a real browser at phone width.
 *
 *   node simulator/link-phone-check.mjs [--page <file>] [--browser <exe>] [--selftest]
 *
 * Opens the published page (docs/simulator/link.html) in headless Chromium at
 * 390 and 360 CSS pixels wide, picks every story from the picker and walks its
 * whole tree with the page's own controls: every branch button at every step,
 * forward into the branch and back with "one step back". At every step it opens
 * every drawer and lamp, then closes them, and measures both times. It also
 * measures free play.
 *
 * Scrollbars are hidden, as on a phone, where they are drawn over the content:
 * the page is laid out in the full 390 or 360 pixels, and a layout width
 * (`document.documentElement.clientWidth`) other than that fails. A step is a
 * problem when the page is wider than that layout width (`scrollWidth >
 * clientWidth`), or when an attempt to scroll the page to the right moves it
 * (`scrollX > 0`): an overflow of a single pixel is caught. The problem names
 * the elements that cross the right edge. Exit 1 on any problem, or when
 * nothing was measured.
 *
 * --selftest appends one faulty stylesheet at a time to a copy of the page and
 * exits 1 unless each fault turns the check red, naming the element it widens;
 * among the faults are a page 1 pixel and a page 10 pixels too wide.
 *
 * The browser is `chromium` on PATH unless --browser or $CHROMIUM names another;
 * the protocol is the DevTools protocol over Node's own WebSocket, so no package
 * is installed.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const arg = f => { const i = process.argv.indexOf(f); return i >= 0 ? process.argv[i + 1] : null; };
const PAGE = resolve(arg('--page') || join(HERE, '..', 'docs', 'simulator', 'link.html'));
const BROWSER = arg('--browser') || process.env.CHROMIUM || 'chromium';
const WIDTHS = [390, 360];
const HEIGHT = 844;

const profile = mkdtempSync(join(tmpdir(), 'link-phone-'));
let browser = null;
let browserErr = '';
const browserTail = () => browserErr.trim().split('\n').slice(-12).join('\n') || '(no output)';
// a step that has no answer within this many seconds fails, naming what the browser printed
const ANSWER_SECONDS = 300;
const cleanup = () => { try { browser && browser.kill('SIGKILL'); } catch (e) { /* gone */ } rmSync(profile, { recursive: true, force: true }); };
process.on('exit', cleanup);
const fail = msg => { console.error('RED: ' + msg); process.exit(1); };

async function launch() {
  browser = spawn(BROWSER, ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--disable-background-networking', '--no-zygote', '--in-process-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  browser.stderr.on('data', d => { browserErr = (browserErr + d).slice(-20000); });
  browser.on('exit', (c, sig) => { browserErr += `\n${BROWSER} exited (${c === null ? sig : c})`; });
  const failed = new Promise((_, rej) => { browser.on('error', e => rej(new Error(`cannot start ${BROWSER}: ${e.message}`))); browser.on('exit', c => rej(new Error(`${BROWSER} exited ${c}:\n${browserTail()}`))); });
  const port = join(profile, 'DevToolsActivePort');
  const ready = (async () => {
    for (let i = 0; i < 300; i++) {
      if (existsSync(port)) { const [p, path] = readFileSync(port, 'utf8').split('\n'); if (p && path) return `ws://127.0.0.1:${p}${path}`; }
      await new Promise(r => setTimeout(r, 100));
    }
    throw new Error(`${BROWSER} gave no DevTools port in 30 s`);
  })();
  return Promise.race([ready, failed]);
}

function connect(url) {
  const ws = new WebSocket(url);
  let id = 0;
  const pending = new Map();
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); }
  };
  let closed = false;
  ws.onclose = () => { closed = true; for (const { rej } of pending.values()) rej(new Error(`the DevTools socket closed; the browser printed:\n${browserTail()}`)); pending.clear(); };
  const send = (method, params = {}, sessionId) => new Promise((res, rej) => {
    if (closed) return rej(new Error(`the DevTools socket is closed; the browser printed:\n${browserTail()}`));
    const i = ++id;
    const timer = setTimeout(() => { if (pending.delete(i)) rej(new Error(`${method} had no answer in ${ANSWER_SECONDS} s; the browser printed:\n${browserTail()}`)); }, ANSWER_SECONDS * 1000);
    pending.set(i, { res: v => { clearTimeout(timer); res(v); }, rej: e => { clearTimeout(timer); rej(e); } });
    ws.send(JSON.stringify({ id: i, method, params, sessionId }));
  });
  return new Promise((res, rej) => { ws.onopen = () => res({ send, close: () => ws.close() }); ws.onerror = () => rej(new Error(`DevTools socket failed; the browser printed:\n${browserTail()}`)); });
}

// Runs in the page: walk every story's tree with the page's own buttons.
function walkInPage(width) {
  const $ = id => document.getElementById(id);
  const problems = [];
  let measured = 0, branchings = 0;
  // the width the content is laid out in: without a scrollbar beside it, the phone's own
  const laidOut = () => document.documentElement.clientWidth;
  if (laidOut() !== width) problems.push(`the page is laid out in ${laidOut()} px, not the ${width} px of the screen (innerWidth ${innerWidth})`);
  // the elements that cross the right edge while their parent does not; those inside
  // a scroller (any element but <details>, which Chromium does not clip) come last
  const offenders = () => {
    const w = laidOut(), free = [], inside = [];
    const name = el => `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${el.classList.length ? '.' + [...el.classList].join('.') : ''}`;
    for (const el of document.querySelectorAll('body, body *')) {
      const r = el.getBoundingClientRect();
      if (!(r.width && r.right > w + 0.5) || el.parentElement.getBoundingClientRect().right > w + 0.5) continue;
      let p = el.parentElement, clipped = false;
      for (; p && p !== document.body; p = p.parentElement) if (p.tagName !== 'DETAILS' && getComputedStyle(p).overflowX !== 'visible') { clipped = true; break; }
      (clipped ? inside : free).push(`${name(el)} in ${name(el.parentElement)} (right ${Math.round(r.right)})`);
    }
    // text that runs out of a box that itself fits: the deepest such box
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (el instanceof SVGElement || !r.width || r.right > w + 0.5 || getComputedStyle(el).overflowX !== 'visible' || r.left + el.scrollWidth <= w + 0.5) continue;
      if ([...el.children].some(c => c.getBoundingClientRect().left + c.scrollWidth > w + 0.5)) continue;
      free.push(`text of ${name(el)} in ${name(el.parentElement)} (runs to ${Math.round(r.left + el.scrollWidth)}: “${el.textContent.trim().slice(0, 40)}”)`);
    }
    return [...free, ...inside.map(x => x + ' inside a scroller')].slice(0, 4);
  };
  const details = () => [...document.querySelectorAll('details')];
  const measure = where => {
    for (const open of [false, true]) {
      for (const d of details()) d.open = open;
      measured++;
      const sw = document.documentElement.scrollWidth, cw = laidOut();
      // try to scroll the page to the right; any movement is a sideways scroll
      const y = scrollY;
      scrollTo({ left: 1e6, top: y, behavior: 'instant' });
      const sx = scrollX;
      scrollTo({ left: 0, top: y, behavior: 'instant' });
      if (sw > cw || sx > 0) problems.push(`${where}${open ? ', every drawer and lamp open' : ''}: scrollWidth ${sw} > clientWidth ${cw}, scrolls sideways ${sx} px; crossing the edge: ${offenders().join(', ')}`);
    }
    for (const d of details()) d.open = false;
  };
  const walk = (story, depth, last) => {
    measure(depth ? `${story}, step ${depth} (${last})` : story);
    const n = $('branches').querySelectorAll('button.branch').length;
    if (n > 1) branchings++;
    for (let i = 0; i < n; i++) {
      const b = $('branches').querySelectorAll('button.branch')[i];
      const label = [...b.children].map(c => c.textContent.trim()).filter(Boolean).slice(1, 3).join(': ').replace(/\s+/g, ' ').slice(0, 60);
      b.click();
      walk(story, depth + 1, label);
      $('hist-prev').click();
    }
  };
  const picker = $('story-picker');
  const stories = [...picker.options].map(o => o.value);
  for (const v of stories) {
    picker.value = v;
    picker.dispatchEvent(new Event('change'));
    $('hist-first').click();
    walk(v === '' ? 'free play' : `story ${v}`, 0);
  }
  return { problems, measured, branchings, stories: stories.filter(v => v !== '').length };
}

const wsUrl = await launch().catch(e => fail(e.message));
process.on('unhandledRejection', e => fail(e && e.message || String(e)));
const cdp = await connect(wsUrl).catch(e => fail(e.message));
const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
const s = (m, p) => cdp.send(m, p, sessionId);
await s('Page.enable');
await s('Runtime.enable');
// as on a phone: scrollbars drawn over the content, which is laid out in the full width
await s('Emulation.setScrollbarsHidden', { hidden: true });

// one page at the given widths: { problems, lines, total }
async function check(page, widths) {
  const problems = [], lines = [];
  let total = 0;
  for (const width of widths) {
    await s('Emulation.setDeviceMetricsOverride', { width, height: HEIGHT, deviceScaleFactor: 1, mobile: false });
    await s('Page.navigate', { url: pathToFileURL(page).href });
    let ok = false;
    for (let i = 0; i < 100 && !ok; i++) {
      await new Promise(r => setTimeout(r, 100));
      const r = await s('Runtime.evaluate', { expression: "document.readyState === 'complete' && !!window.LINK && document.getElementById('story-picker').options.length > 1", returnByValue: true });
      ok = r.result.value === true;
    }
    if (!ok) fail(`${page} did not load at ${width} px`);
    const r = await s('Runtime.evaluate', { expression: `(${walkInPage.toString()})(${width})`, returnByValue: true });
    if (r.exceptionDetails) fail(`the walk threw at ${width} px: ${r.exceptionDetails.exception ? r.exceptionDetails.exception.description : r.exceptionDetails.text}`);
    const v = r.result.value;
    if (!v.stories || !v.measured || !v.branchings) problems.push(`${width} px: walked ${v.stories} stories, ${v.measured} measurements, ${v.branchings} branching points — nothing to check`);
    for (const p of v.problems) problems.push(`${width} px, ${p}`);
    total += v.measured;
    lines.push(`${v.problems.length ? 'RED  ' : 'GREEN'} ${width} px: ${v.stories} stories and free play, ${v.measured} measurements, ${v.branchings} branching points, ${v.problems.length} overflowing`);
  }
  return { problems, lines, total };
}

if (process.argv.includes('--selftest')) {
  // each fault is a stylesheet appended to a copy of the page; the check must go red
  // naming the element the fault widens, and only through the pass that can see it
  const FAULTS = [
    { name: 'branch rows that do not wrap', css: '.branch { flex-wrap: nowrap } .branch .txt, .branch .fork-t { white-space: nowrap }', expect: /crossing the edge: .*button\.branch/ },
    { name: 'the scene without its own scroller', css: '#scene-wrap { overflow-x: visible }', expect: /crossing the edge: .*svg#scene in div#scene-wrap \(right \d+\)(?! inside)/ },
    { name: 'a long printed value that does not wrap', css: '#verdict { overflow-wrap: normal }', expect: /every drawer and lamp open: .*text of div#verdict/ },
    { name: 'a page 1 pixel too wide', css: 'body { margin-right: -1px }', expect: /scrollWidth 391 > clientWidth 390, scrolls sideways 1 px; crossing the edge: body in html/ },
    { name: 'a page 10 pixels too wide', css: 'body { margin-right: -10px }', expect: /scrollWidth 400 > clientWidth 390, scrolls sideways 10 px; crossing the edge: body in html/ },
    { name: 'a large lamp name that does not wrap', css: '.thm .body { overflow-wrap: normal } .thm .body b { font-size: 1.6rem }', expect: /every drawer and lamp open: .*(\bb in div|text of div in div\.body)/ },
  ];
  const src = readFileSync(PAGE, 'utf8');
  let fails = 0;
  for (const f of FAULTS) {
    const copy = join(profile, 'fault.html');
    if (!src.includes('</head>')) fail('the page has no </head> to add a fault before');
    writeFileSync(copy, src.replace('</head>', `<style>${f.css}</style>\n</head>`));
    const r = await check(copy, [WIDTHS[0]]);
    const hit = r.problems.some(p => f.expect.test(p));
    if (!hit) fails++;
    console.log(`${hit ? 'PASS' : 'FAIL'}  ${f.name} → ${r.problems.length} overflowing` + (hit ? '' : `; expected ${f.expect}; first: ${r.problems[0] || 'none'}`));
  }
  cdp.close();
  if (fails) fail(`phone-width self-test: ${fails} of ${FAULTS.length} faults not caught`);
  console.log(`PASS  phone-width self-test: ${FAULTS.length} faults, each caught`);
  process.exit(0);
}

const { problems, lines, total } = await check(PAGE, WIDTHS);
cdp.close();
for (const l of lines) console.log(l);
if (problems.length) {
  for (const p of problems.slice(0, 40)) console.error('  ' + p);
  if (problems.length > 40) console.error(`  … and ${problems.length - 40} more`);
  fail(`${problems.length} measurements overflow the screen width`);
}
console.log(`GREEN: laid out in the full width and no sideways scroll, not even by one pixel, at ${WIDTHS.join(' or ')} px over ${total} measurements`);
process.exit(0);
