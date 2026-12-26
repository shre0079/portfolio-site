// Browser checks. Needs playwright available; the site itself has no dependencies.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require('/opt/node22/lib/node_modules/playwright'); }
const PORT = 4179, URL = `http://127.0.0.1:${PORT}/`, SHOTS = process.env.SHOTS;
const srv = spawn('python3', ['-m', 'http.server', PORT, '--bind', '127.0.0.1'], { stdio: 'ignore' });
await new Promise(r => setTimeout(r, 900));
const b = await pw.chromium.launch(); let bad = 0;
const t = async (name, fn) => { try { await fn(); console.log('ok   ', name); } catch (e) { bad++; console.log('FAIL ', name, '\n      ', String(e.message).slice(0, 600)); } };
const open = async (o = {}) => { const c = await b.newContext({ viewport: { width: 1440, height: 900 }, ...o }); const p = await c.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => m.type() === 'error' && p.errs.push(m.text())); await p.goto(URL, { waitUntil: 'networkidle' }); return p; };
try {
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  for (const w of [360, 400, 720, 1024, 1440]) await t(`${w}px: no sideways scroll, no errors, no clipped controls`, async () => {
    const p = await open({ viewport: { width: w, height: w < 500 ? 800 : 900 }, reducedMotion: 'reduce' });
    const r = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, small: [...document.querySelectorAll('button,input,textarea,select,nav a,.btn')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.height < 43.5) && !e.closest('label'); }).map(e => e.outerHTML.slice(0, 80)), out: [...document.querySelectorAll('h1,h2,h3,p,li,button,a')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1) && !e.closest('.scroll') && !e.matches('.skip'); }).map(e => e.outerHTML.slice(0, 80)) }));
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/${w}.png`, fullPage: true });
    assert.ok(r.sw <= r.iw, `scrollWidth ${r.sw}`); assert.deepEqual(r.small, []); assert.deepEqual(r.out, []); assert.deepEqual(p.errs, []);
    await p.context().close();
  });
  for (const w of [360, 720, 1440]) await t(`${w}px: no sideways scroll while things are moving`, async () => {
    const q = await open({ viewport: { width: w, height: 850 } }); let max = 0;
    for (const id of ['top', 'llm', 'market', 'experience', 'contact']) { await q.evaluate(i => document.getElementById(i)?.scrollIntoView(), id); for (let i = 0; i < 6; i++) { max = Math.max(max, await q.evaluate(() => document.documentElement.scrollWidth)); await q.waitForTimeout(250); } }
    await q.context().close(); assert.ok(max <= w, `scrollWidth reached ${max}`);
  });
  await t('motion can be paused and resumed', async () => {
    const q = await open(), b = q.locator('#motion-toggle'); await b.click(); assert.equal(await b.getAttribute('aria-pressed'), 'true');
    assert.equal(await q.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length), 0);
    await b.click(); assert.equal(await b.getAttribute('aria-pressed'), 'false'); await q.context().close();
  });
  await t('a failed script leaves a readable fallback, not blank labs', async () => {
    const c = await b.newContext(), q = await c.newPage(); await q.route('**/js/app.js', r => r.abort()); await q.goto(URL);
    assert.ok(await q.locator('.lab-fallback').first().isVisible()); assert.ok(!(await q.locator('#submit-job').isVisible())); await c.close();
  });
  await t('typing in the matcher does not flood screen readers', async () => {
    const q = await open(); await q.evaluate(() => { window.n = 0; for (const e of document.querySelectorAll('[aria-live],[role=status],[role=log]')) if (e.closest('#pipeline')) new MutationObserver(m => n += m.length).observe(e, { childList: true, subtree: true, characterData: true }); });
    await q.fill('#jd', ''); await q.locator('#jd').pressSequentially('Java engineer with good communication', { delay: 25 }); await q.waitForTimeout(1200);
    const n = await q.evaluate(() => window.n); assert.ok(n >= 1 && n <= 4, `${n} updates`); await q.context().close();
  });
  const p = await open();
  await t('structure: one h1, landmarks, alt text, labelled controls, heading order', async () => {
    const r = await p.evaluate(() => { const hs = [...document.querySelectorAll('h1,h2,h3,h4')].map(h => +h.tagName[1]); return { h1: document.querySelectorAll('h1').length, lm: ['header', 'main', 'footer', 'nav'].every(s => document.querySelector(s)), alt: [...document.images].every(i => i.hasAttribute('alt')), skip: hs.some((h, i) => i && h - hs[i - 1] > 1), un: [...document.querySelectorAll('button,input,textarea,select')].filter(e => !(e.textContent.trim() || e.getAttribute('aria-label') || e.labels?.length)).length }; });
    assert.deepEqual(r, { h1: 1, lm: true, alt: true, skip: false, un: 0 });
  });
  await t('contrast: all visible text on solid grounds is at least 4.5:1 (3:1 large)', async () => {
    const r = await p.evaluate(() => { const P = c => (c.match(/[\d.]+/g) || []).map(Number), L = c => { const [r, g, b] = c.map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; }; const out = new Set();
      const w = document.createTreeWalker(document.body, 4); while (w.nextNode()) { const e = w.currentNode.parentElement; if (!w.currentNode.data.trim() || e.closest('script,style,noscript,svg,.skip,[aria-hidden=true]') || !e.getClientRects().length) continue; const cs = getComputedStyle(e); let a = e, bg; while (a) { const c = P(getComputedStyle(a).backgroundColor); if (c.length === 3 || c[3] === 1) { bg = c; break; } a = a.parentElement; } bg ||= [255, 255, 255]; const c = P(cs.color), al = c[3] ?? 1, f = [0, 1, 2].map(i => c[i] * al + bg[i] * (1 - al)); const x = L(f), y = L(bg), k = (Math.max(x, y) + .05) / (Math.min(x, y) + .05), s = parseFloat(cs.fontSize), big = s >= 24 || (s >= 18.6 && +cs.fontWeight >= 700); if (k < (big ? 3 : 4.5)) out.add(`${k.toFixed(2)} ${w.currentNode.data.trim().slice(0, 40)}`); if (s < 13) out.add(`${s}px ${w.currentNode.data.trim().slice(0, 40)}`); } return [...out]; });
    assert.deepEqual(r, []);
  });
  await t('LLM lab: turning nodes off re-places layers, then waits, then recovers', async () => {
    const s = p.locator('#llm-status'), tog = id => p.locator(`[data-node="${id}"]`).click();
    assert.match(await s.textContent(), /2 nodes/i);
    await tog('n1'); assert.match(await s.textContent(), /2 nodes/i);
    await tog('n2'); assert.match(await s.textContent(), /waiting/i);
    await tog('n5'); assert.match(await s.textContent(), /1 node/i);
    assert.equal(await p.locator('[data-node="n5"]').getAttribute('aria-pressed'), 'true');
  });
  await t('marketplace lab: unplugging a busy worker leads to recovery elsewhere', async () => {
    await p.locator('#market').scrollIntoViewIfNeeded(); await p.click('#submit-job'); await p.waitForSelector('[data-worker][data-busy="true"]');
    await p.locator('[data-worker][data-busy="true"] button').first().click();
    await p.waitForFunction(() => /recovered|requeued/i.test(document.querySelector('#market-log').textContent), null, { timeout: 15000 });
    assert.ok(await p.locator('[data-worker][data-status="dead"]').count());
  });
  await t('matcher: scores pasted text, and markup stays text', async () => {
    await p.fill('#jd', 'Docker, Kubernetes, Rust <img src=x onerror=alert(1)>');
    await p.waitForFunction(() => /67/.test(document.querySelector('#jd-result').textContent));
    assert.match(await p.textContent('#jd-result'), /Rust/); assert.equal(await p.locator('#jd-result img').count(), 0);
    await p.fill('#jd', ''); assert.ok(!/NaN|null|undefined/.test(await p.textContent('#jd-result')));
  });
  await t('terminal: runs, recalls history, escapes input, clears', async () => {
    const i = p.locator('#shell-input'), o = p.locator('#shell-output');
    await i.fill('kubectl get pods'); await i.press('Enter'); assert.match(await o.textContent(), /Running/);
    await i.press('ArrowUp'); assert.equal(await i.inputValue(), 'kubectl get pods');
    await i.fill('<b>x</b>'); await i.press('Enter'); assert.equal(await o.locator('b').count(), 0);
    await i.fill('clear'); await i.press('Enter'); assert.equal((await o.textContent()).trim(), '');
  });
  await t('keyboard: skip link first, focus is visible', async () => {
    const q = await open(); await q.keyboard.press('Tab'); assert.equal(await q.evaluate(() => document.activeElement.className), 'skip');
    await q.keyboard.press('Tab'); assert.ok(await q.evaluate(() => { const c = getComputedStyle(document.activeElement); return parseFloat(c.outlineWidth) >= 2 && c.outlineStyle !== 'none'; })); await q.context().close();
  });
  await t('works without JavaScript', async () => {
    const q = await open({ javaScriptEnabled: false }); assert.ok(await q.locator('#experience').isVisible()); assert.match(await q.locator('body').innerText(), /TerminalBench-2/); await q.context().close();
  });
  await t('layout shift under 0.05', async () => {
    const c = await b.newContext({ viewport: { width: 1440, height: 900 } }), q = await c.newPage(); await q.addInitScript(() => { window.cls = 0; new PerformanceObserver(l => l.getEntries().forEach(e => cls += e.value)).observe({ type: 'layout-shift', buffered: true }); });
    await q.goto(URL, { waitUntil: 'networkidle' }); await q.waitForTimeout(800); const v = await q.evaluate(() => cls); assert.ok(v < .05, String(v)); await c.close();
  });
  await t('no page errors after all interactions', async () => assert.deepEqual(p.errs, []));
} finally { await b.close(); srv.kill(); }
console.log(bad ? `${bad} failed` : 'all browser checks passed'); process.exit(bad ? 1 : 0);
