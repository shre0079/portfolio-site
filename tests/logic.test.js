import test from 'node:test';
import assert from 'node:assert/strict';
import { placeLayers } from '../js/placement.js';
import { createCluster } from '../js/cluster.js';
import { matchJob } from '../js/matcher.js';
import { runCommand, COMMANDS } from '../js/shell.js';

const n = (id, vramGb, online = true) => ({ id, vramGb, online });
const covers = shards => {
  let next = 0;
  for (const s of shards) { assert.equal(s.start, next); assert.equal(s.count, s.end - s.start + 1); next = s.end + 1; }
  return next;
};

test('placement: one node with 8 GB or more takes the whole model', () => {
  const p = placeLayers([n('a', 6), n('b', 12)]);
  assert.equal(p.mode, 'local'); assert.equal(p.hops, 0);
  assert.deepEqual(p.shards.map(s => [s.id, s.start, s.end]), [['b', 0, 15]]);
});
test('placement: smaller nodes share contiguous layers, largest first', () => {
  const p = placeLayers([n('a', 4), n('b', 6), n('c', 4)]);
  assert.equal(p.mode, 'sharded'); assert.equal(covers(p.shards), 16);
  assert.deepEqual(p.shards.map(s => [s.id, s.count]), [['b', 12], ['a', 4]]); assert.equal(p.hops, 1);
});
test('placement: losing a node re-places every layer', () => {
  const p = placeLayers([n('a', 4), n('b', 6, false), n('c', 4)]);
  assert.equal(p.mode, 'sharded'); assert.equal(covers(p.shards), 16);
  assert.ok(!p.shards.some(s => s.id === 'b'));
});
test('placement: waits and reports the shortfall when it cannot fit', () => {
  const p = placeLayers([n('a', 4), n('d', 3)]);
  assert.equal(p.mode, 'waiting'); assert.deepEqual(p.shards, []); assert.equal(p.missingLayers, 2);
  assert.equal(placeLayers([]).missingLayers, 16);
});

const W = [{ id: 'w1', cpu: 4, memGb: 8 }, { id: 'w2', cpu: 8, memGb: 16, gpu: true }];
const job = (o = {}) => ({ name: 'train', cpu: 2, memGb: 4, durationMs: 30000, ...o });
test('cluster: only schedules onto a worker with the resources', () => {
  const c = createCluster({ workers: W });
  const a = c.submit(job({ gpu: true })), b = c.submit(job({ cpu: 64 }));
  c.tick(100); const s = c.snapshot(); const g = id => s.jobs.find(j => j.id === id);
  assert.equal(g(a).workerId, 'w2'); assert.equal(g(b).status, 'queued');
});
test('cluster: never over-commits a worker', () => {
  const c = createCluster({ workers: [W[0]] });
  for (let i = 0; i < 5; i++) c.submit(job());
  c.tick(100);
  assert.equal(c.snapshot().jobs.filter(j => j.status === 'running').length, 2);
});
test('cluster: a silent worker is dead only after the timeout, then its job is recovered', () => {
  const c = createCluster({ workers: W, heartbeatMs: 5000, timeoutMs: 15000 });
  const id = c.submit(job({ cpu: 2, durationMs: 60000 })); c.tick(100);
  const first = c.snapshot().jobs[0].workerId;
  c.unplug(first); c.tick(9000);
  assert.notEqual(c.snapshot().workers.find(w => w.id === first).status, 'dead');
  for (let i = 0; i < 20; i++) c.tick(500);
  const s = c.snapshot(), j = s.jobs.find(j => j.id === id);
  assert.equal(s.workers.find(w => w.id === first).status, 'dead');
  assert.equal(j.status, 'running'); assert.notEqual(j.workerId, first); assert.equal(j.retries, 1);
  for (let i = 0; i < 200; i++) c.tick(500);
  assert.equal(c.snapshot().jobs[0].status, 'done');
});
test('cluster: an unplugged worker cannot finish a job; plugging in restores it', () => {
  const c = createCluster({ workers: [W[0]] });
  c.submit(job({ durationMs: 1000 })); c.tick(100); c.unplug('w1');
  for (let i = 0; i < 100; i++) c.tick(500);
  assert.equal(c.snapshot().jobs[0].status, 'queued');
  c.plugIn('w1'); for (let i = 0; i < 10; i++) c.tick(500);
  assert.equal(c.snapshot().jobs[0].status, 'done');
});

test('matcher: recognises aliases and respects word boundaries', () => {
  const r = matchJob('We use k8s, Postgres and Spring Boot. JavaScript a plus.');
  for (const s of ['Kubernetes', 'PostgreSQL', 'Spring Boot', 'JavaScript']) assert.ok(r.matched.includes(s), s);
  assert.ok(!r.matched.includes('Java'));
});
test('matcher: is honest about what is not on the resume', () => {
  const r = matchJob('Rust, Go and Docker');
  assert.deepEqual(r.matched, ['Docker']); assert.deepEqual(r.missing.sort(), ['Go', 'Rust']); assert.equal(r.score, 33);
  assert.ok(!matchJob('We go to market fast with Docker').missing.includes('Go'));
});
test('matcher: no recognised skills gives a null score, not zero', () => {
  assert.equal(matchJob('Looking for a pastry chef').score, null); assert.equal(matchJob('').score, null);
});

test('shell: every listed command answers; unknown ones say so', () => {
  for (const c of COMMANDS) assert.ok(runCommand(c.name).lines.length, c.name);
  assert.match(runCommand('frobnicate').lines.join(), /not found/);
  assert.deepEqual(runCommand('   ').lines, []);
  assert.match(runCommand('constructor').lines.join(), /not found/);
});
test('shell: kubectl, clear, open', () => {
  assert.match(runCommand('kubectl get pods').lines.join('\n'), /Running/);
  assert.equal(runCommand('clear').action, 'clear');
  assert.match(runCommand('open github').href, /^https:\/\/github\.com\/shre0079/);
});
test('matcher: common job-ad phrasing', () => {
  const m = t => matchJob(t);
  for (const t of ['Node.js', 'Vue.js', 'Next.js']) assert.ok(!m(t).matched.includes('JavaScript'), t);
  assert.ok(!m('We build fast APIs').matched.includes('FastAPI'));
  for (const t of ['Go-to-market strategy', 'A go-getter', 'Go-getter wanted']) assert.ok(!m(t).missing.includes('Go'), t);
  assert.deepEqual(m('Python3, PostgreSQL14, java 17').matched.sort(), ['Java', 'PostgreSQL', 'Python']);
  assert.deepEqual(m('rust, C++17').missing.sort(), ['C++', 'Rust']);
});
