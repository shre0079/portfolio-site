import { placeLayers } from './placement.js';
import { createCluster } from './cluster.js';
import { matchJob } from './matcher.js';
import { runCommand } from './shell.js';

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
// Writing only on change keeps live regions quiet and layout stable.
const setText = (e, text) => { if (e.textContent !== text) e.textContent = text; };
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let paused = false;
const still = () => reduced.matches || paused;

// Run `frame(dt)` only while the element is on screen and the tab is visible.
function whileVisible(target, frame, onToggle) {
  let seen = false, raf = 0, last = 0;
  const loop = t => {
    frame(Math.min(t - last, 250));
    last = t;
    raf = requestAnimationFrame(loop);
  };
  const update = () => {
    const on = seen && !document.hidden;
    if (on && !raf) { last = performance.now(); raf = requestAnimationFrame(loop); }
    if (!on && raf) { cancelAnimationFrame(raf); raf = 0; }
    onToggle?.(on);
  };
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; update(); }).observe(target);
  document.addEventListener('visibilitychange', update);
}

/* Hero court dots and the "Pause motion" button. The dots also stop when out of sight. */
function motion() {
  const court = $('.court-art svg'), btn = $('#motion-toggle');
  let seen = true;
  const apply = () => (seen && !paused ? court.unpauseAnimations() : court.pauseAnimations());
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; apply(); }).observe(court);
  btn.addEventListener('click', () => {
    paused = !paused;
    btn.setAttribute('aria-pressed', String(paused));
    document.documentElement.classList.toggle('motion-off', paused);
    // Script-driven animations ignore CSS, so finish any that are mid-flight.
    if (paused) document.getAnimations().forEach(a => { if (!(a instanceof CSSAnimation)) a.finish(); });
    apply();
  });
}

/* LLM network */
function llmLab() {
  const root = $('#llm-lab');
  const buttons = $$('[data-node]', root);
  const nodes = buttons.map(b => ({ id: b.dataset.node, vramGb: +b.dataset.vram, online: b.getAttribute('aria-pressed') === 'true' }));
  const status = $('#llm-status'), strip = $('#layers'), out = $('#llm-out'), ring = $('.ring', root);
  const wires = $('.wires path', root), token = $('.token', root);
  const blocks = Array.from({ length: 16 }, () => strip.appendChild(el('li')));
  const words = 'A model too big for one machine can still answer, one shard at a time.'.split(' ');
  let plan, points = [], word = 0, leg = 0, clock = 0;

  const measure = () => {
    points = plan.shards.map(s => {
      const c = $('.disc', buttons.find(b => b.dataset.node === s.id));
      const a = c.getBoundingClientRect(), r = ring.getBoundingClientRect();
      return [a.left - r.left + a.width / 2, a.top - r.top];
    });
    // Each hop is an arc from the top of one node to the top of the next.
    wires.setAttribute('d', points.slice(1).map((p, i) => `M${points[i].join(' ')}Q${control(points[i], p).join(' ')} ${p.join(' ')}`).join(''));
  };
  const control = (a, b) => [(a[0] + b[0]) / 2, Math.min(a[1], b[1]) - 56];
  const at = ([x, y]) => `translate(${x}px, ${y}px)`;
  const moveToken = i => {
    const p = points[i];
    token.hidden = !p || reduced.matches;
    token.getAnimations().forEach(a => a.cancel());
    if (!p) return;
    const from = points[i - 1];
    token.style.transform = at(p);
    if (from && !token.hidden && !paused) {
      const c = control(from, p), apex = [0, 1].map(k => (from[k] + 2 * c[k] + p[k]) / 4);
      token.animate([{ transform: at(from) }, { transform: at(apex) }, { transform: at(p) }], 380);
    }
  };

  const render = () => {
    plan = placeLayers(nodes);
    nodes.forEach((n, i) => {
      const s = plan.shards.find(x => x.id === n.id);
      buttons[i].setAttribute('aria-pressed', String(n.online));
      setText($('.load', buttons[i]), !n.online ? 'off' : s ? `${s.count} layers` : 'idle');
      buttons[i].classList.toggle('holds', !!s);
    });
    blocks.forEach((li, i) => {
      const s = plan.shards.find(x => i >= x.start && i <= x.end);
      li.className = s ? `own-${s.id}` : '';
      li.replaceChildren(el('span', 'sr', `Layer ${i + 1}: `), el('span', '', s ? s.id : '–'));
    });
    const k = plan.shards.length;
    setText(status, plan.mode === 'waiting'
      ? `Waiting for nodes. ${plan.missingLayers} of 16 layers have nowhere to go.`
      : plan.mode === 'local' ? 'Serving from 1 node, no network hops.'
      : `Serving from ${k} nodes, ${plan.hops} network ${plan.hops === 1 ? 'hop' : 'hops'} per token.`);
    root.classList.toggle('waiting', plan.mode === 'waiting');
    measure();
    leg = 0; moveToken(0);
    if (still() && plan.mode !== 'waiting') out.textContent = words.join(' ');
  };

  buttons.forEach((b, i) => b.addEventListener('click', () => { nodes[i].online = !nodes[i].online; render(); }));
  render();
  new ResizeObserver(() => { measure(); moveToken(Math.min(leg, points.length - 1)); }).observe(ring);

  whileVisible(root, dt => {
    if (plan.mode === 'waiting' || still()) return;
    if ((clock += dt) < 420) return;
    clock = 0;
    // The token visits each shard in order; after the last one a word comes out.
    if (leg < plan.shards.length - 1) return moveToken(++leg);
    word = word >= words.length + 6 ? 0 : word + 1;
    out.textContent = words.slice(0, Math.max(1, word)).join(' ');
    leg = 0; moveToken(0);
  });
}

/* Compute marketplace */
function marketLab() {
  const root = $('#market-lab');
  const cluster = createCluster({ workers: [
    { id: 'w1', cpu: 4, memGb: 8 }, { id: 'w2', cpu: 8, memGb: 32, gpu: true },
    { id: 'w3', cpu: 8, memGb: 16 }, { id: 'w4', cpu: 4, memGb: 16 },
  ] });
  const specs = [
    { name: 'train-resnet', cpu: 4, memGb: 8, durationMs: 90000 },
    { name: 'embed-docs', cpu: 2, memGb: 4, durationMs: 60000 },
    { name: 'finetune-bert', cpu: 4, memGb: 16, gpu: true, durationMs: 100000 },
    { name: 'resize-images', cpu: 2, memGb: 2, durationMs: 45000 },
    { name: 'score-batch', cpu: 3, memGb: 6, durationMs: 55000 },
  ];
  let next = 0, sinceAuto = 0, seenEvents = new WeakSet(), lastKey = '';
  const live = () => cluster.snapshot().jobs.filter(j => j.status !== 'done').length;
  const submit = () => {
    if (live() >= 6) return false;
    const { workers, jobs } = cluster.snapshot();
    // A GPU job with nowhere to run, or behind another one, would only sit in the queue.
    const gpuFree = workers.some(w => w.gpu && w.plugged && w.status === 'online') && !jobs.some(j => j.gpu && j.status === 'queued');
    let spec = specs[next++ % specs.length];
    if (spec.gpu && !gpuFree) spec = specs[next++ % specs.length];
    cluster.submit(spec);
    return true;
  };
  submit(); submit(); cluster.tick(8000);

  const list = $('.workers', root), log = $('#market-log'), alerts = $('#market-alerts'), queue = $('#market-queue'), note = $('#submit-note');
  const meter = (label) => {
    const row = el('div', 'meter'), bar = el('span', 'bar'), fill = el('i'), value = el('span', 'val');
    bar.setAttribute('aria-hidden', 'true');
    bar.append(fill);
    row.append(el('span', '', label), bar, value);
    return { row, fill, value };
  };
  const cards = new Map(cluster.snapshot().workers.map(w => {
    const li = el('li', 'worker'), head = el('div', 'worker-head'), state = el('span', 'state');
    const beat = el('div', 'beat'), cpu = meter('CPU'), mem = meter('Memory'), slots = el('ul', 'jobs'), btn = el('button', 'plug');
    li.dataset.worker = w.id;
    head.append(el('b', '', w.id), el('span', 'spec', `${w.cpu} cores, ${w.memGb} GB${w.gpu ? ', GPU' : ''}`));
    beat.setAttribute('aria-hidden', 'true');
    // Static markup: two identical halves so the trace can scroll in a seamless loop.
    beat.innerHTML = '<svg viewBox="0 0 400 24" preserveAspectRatio="none"><path d="M0 12H86l6-9 9 18 7-14 5 5H286l6-9 9 18 7-14 5 5H400"/></svg>'
      + '<svg viewBox="0 0 400 24" preserveAspectRatio="none"><path d="M0 12H400"/></svg>';
    btn.type = 'button';
    btn.addEventListener('click', () => { (btn.dataset.plugged === 'true' ? cluster.unplug : cluster.plugIn)(w.id); render(); });
    li.append(head, state, beat, cpu.row, mem.row, slots, btn);
    list.append(li);
    return [w.id, { li, state, cpu, mem, slots, btn, rows: new Map() }];
  }));

  function render() {
    cluster.prune(4);
    const s = cluster.snapshot();
    for (const w of s.workers) {
      const c = cards.get(w.id), mine = s.jobs.filter(j => j.status === 'running' && j.workerId === w.id);
      c.li.dataset.status = w.status;
      c.li.dataset.busy = String(mine.length > 0);
      c.li.dataset.plugged = String(w.plugged);
      setText(c.state, w.status === 'dead' ? 'Dead' : w.status === 'silent' ? 'Missing heartbeats' : w.plugged ? 'Online' : 'Cable pulled, not yet noticed');
      c.cpu.fill.style.transform = `scaleX(${w.usedCpu / w.cpu})`;
      c.mem.fill.style.transform = `scaleX(${w.usedMemGb / w.memGb})`;
      setText(c.cpu.value, `${w.usedCpu}/${w.cpu}`);
      setText(c.mem.value, `${w.usedMemGb}/${w.memGb}`);
      c.btn.dataset.plugged = String(w.plugged);
      setText(c.btn, w.plugged ? 'Unplug' : 'Plug in');
      c.btn.setAttribute('aria-label', `${w.plugged ? 'Unplug' : 'Plug in'} ${w.id}`);
      for (const [id, row] of c.rows) if (!mine.some(j => j.id === id)) { row.li.remove(); c.rows.delete(id); }
      for (const j of mine) {
        let row = c.rows.get(j.id);
        if (!row) {
          const li = el('li'), fill = el('i'), pct = el('span', 'pct');
          li.append(fill, el('span', 'job-name', j.name), pct);
          c.slots.append(li);
          c.rows.set(j.id, row = { li, fill, pct });
        }
        row.fill.style.transform = `scaleX(${j.progress})`;
        setText(row.pct, `${Math.floor(j.progress * 100)}%`);
      }
    }
    const waiting = s.jobs.filter(j => j.status === 'queued');
    setText(queue, waiting.length ? `Queue: ${waiting.map(j => j.name).join(', ')}` : 'Queue: empty');

    const recent = s.events.slice(-6).reverse();
    const key = recent.map(e => e.t + e.text).join('|');
    if (key === lastKey) return;
    lastKey = key;
    log.replaceChildren(...recent.map(e => el('li', `ev-${e.type}`, e.text)));
  }

  // Announce only failures and recoveries to screen readers.
  let announcedT = -1;
  const announce = () => {
    const news = cluster.snapshot().events.filter(e => e.t > announcedT && (e.type === 'dead' || e.type === 'recovered'));
    if (!news.length) return;
    announcedT = news.at(-1).t;
    alerts.textContent = news.map(e => e.text).join('. ');
  };

  $('#submit-job').addEventListener('click', () => {
    setText(note, submit() ? '' : 'Six jobs are already in flight. Wait for one to finish.');
    cluster.tick(50);
    render();
  });
  render();

  let acc = 0;
  whileVisible(root, dt => {
    cluster.tick(dt * 5);
    if ((sinceAuto += dt) > 6000) { sinceAuto = 0; if (live() < 4 && !paused) submit(); }
    if ((acc += dt) < 100) return;
    acc = 0;
    render();
    announce();
  }, on => list.classList.toggle('paused', !on));
}

/* Job description matcher */
function matcherLab() {
  const input = $('#jd'), result = $('#jd-result'), status = $('#jd-status');
  let timer;
  // Screen readers get one short summary after typing stops, not the whole panel on every key.
  const announce = () => {
    const r = matchJob(input.value);
    setText(status, r.score === null ? 'No skills recognised' : `${r.score} percent, ${r.matched.length} matched, ${r.missing.length} missing`);
  };
  const group = (title, items, cls) => {
    const box = el('div', cls);
    box.append(el('h4', '', title), el('p', '', items.length ? items.join(', ') : 'Nothing in this list.'));
    return box;
  };
  const run = () => {
    const r = matchJob(input.value);
    if (r.score === null) return result.replaceChildren(el('p', 'empty', 'No skills I recognise in that text yet.'));
    const score = el('p', 'score');
    score.append(el('strong', '', `${r.score}%`), el('span', '', 'of the skills it names are on my résumé'));
    result.replaceChildren(score, group('On my résumé', r.matched, 'yes'), group('Not on my résumé', r.missing, 'no'));
  };
  input.addEventListener('input', () => {
    run();
    clearTimeout(timer);
    timer = setTimeout(announce, 800);
  });
  run();
}

/* Terminal */
function terminal() {
  const out = $('#shell-output'), input = $('#shell-input'), form = $('#shell-form');
  const history = [];
  let at = 0;
  const print = (text, cls) => out.append(el('div', cls, text));
  const run = (cmd, follow = true) => {
    const r = runCommand(cmd);
    if (r.action === 'clear') return out.replaceChildren();
    print(`$ ${cmd}`, 'cmd');
    r.lines.forEach(line => print(line));
    if (r.href && follow) window.open(r.href, '_blank', 'noopener');
    out.scrollTop = out.scrollHeight;
  };
  form.addEventListener('submit', e => {
    e.preventDefault();
    const cmd = input.value.trim();
    input.value = '';
    if (!cmd) return;
    history.push(cmd);
    at = history.length;
    run(cmd);
  });
  input.addEventListener('keydown', e => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    at = Math.max(0, Math.min(history.length, at + (e.key === 'ArrowUp' ? -1 : 1)));
    input.value = history[at] ?? '';
  });
  $$('[data-cmd]').forEach(b => b.addEventListener('click', () => run(b.dataset.cmd)));
  print('Welcome. This terminal is for fun; type help, or use the buttons.');
  run('kubectl get pods', false);
}

/* Copy email */
function copyEmail() {
  const btn = $('#copy-email'), status = $('#copy-status'), link = $('#email');
  btn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(link.textContent.trim());
      status.textContent = 'Copied';
    } catch {
      getSelection().selectAllChildren(link);
      status.textContent = 'Press Ctrl+C or Cmd+C to copy the selected address';
    }
  });
}

// Set only once this module is running, so a failed download leaves the fallback text in place.
document.documentElement.classList.add('js');

// Each lab starts alone: one that throws shows its fallback and leaves the others working.
for (const [selector, start] of [['#llm-lab', llmLab], ['#market-lab', marketLab], ['#jd-lab', matcherLab], ['.terminal', terminal]]) {
  const lab = $(selector), fallback = lab.previousElementSibling;
  lab.classList.add('on');
  fallback.hidden = true;
  try { start(); } catch (error) {
    lab.classList.remove('on');
    fallback.hidden = false;
    console.error(error);
  }
}
for (const start of [motion, copyEmail]) {
  try { start(); } catch (error) { console.error(error); }
}
