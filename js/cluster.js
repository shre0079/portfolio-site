// A small job scheduler with heartbeat failure detection, on a simulated clock. Pure: no DOM.
export function createCluster({ workers, heartbeatMs = 5000, timeoutMs = 15000 }) {
  let now = 0, seq = 0;
  const nodes = workers.map(w => ({ gpu: false, ...w, plugged: true, status: 'online', lastBeat: 0 }));
  const jobs = [], events = [];
  const log = (type, text) => { events.push({ t: now, type, text }); if (events.length > 100) events.shift(); };
  const running = id => jobs.filter(j => j.status === 'running' && j.workerId === id);
  const used = (w, key) => running(w.id).reduce((sum, j) => sum + j[key], 0);
  const find = id => nodes.find(w => w.id === id);
  // The scheduler cannot know a cable was pulled; it only trusts a recent heartbeat.
  const fresh = w => w.status === 'online' && now - w.lastBeat < heartbeatMs * 1.5;

  function schedule() {
    for (const j of jobs) {
      if (j.status !== 'queued') continue;
      let best, bestLoad = Infinity;
      for (const w of nodes) {
        if (!fresh(w) || (j.gpu && !w.gpu)) continue;
        const cpu = used(w, 'cpu'), mem = used(w, 'memGb');
        if (cpu + j.cpu > w.cpu || mem + j.memGb > w.memGb) continue;
        // Spread the load, and keep the GPU machine free for jobs that need it.
        const load = cpu / w.cpu + mem / w.memGb + (w.gpu && !j.gpu ? 0.5 : 0);
        if (load < bestLoad) { best = w; bestLoad = load; }
      }
      if (!best) continue;
      j.status = 'running'; j.workerId = best.id;
      if (j.retries) log('recovered', `${j.name} recovered on ${best.id}`);
      else log('start', `${j.name} started on ${best.id}`);
    }
  }

  function step(ms) {
    now += ms;
    for (const j of jobs) {
      if (j.status !== 'running' || !find(j.workerId).plugged) continue;
      j.progress = Math.min(1, j.progress + ms / j.durationMs);
      if (j.progress >= 1) { j.status = 'done'; log('done', `${j.name} finished on ${j.workerId}`); }
    }
    for (const w of nodes) {
      if (w.plugged) { if (now - w.lastBeat >= heartbeatMs) w.lastBeat = now; continue; }
      const ago = now - w.lastBeat;
      if (w.status === 'online' && ago >= heartbeatMs * 1.5) { w.status = 'silent'; log('missed', `${w.id} missed a heartbeat`); }
      if (w.status !== 'dead' && ago >= timeoutMs) {
        w.status = 'dead';
        log('dead', `${w.id} missed ${Math.round(timeoutMs / heartbeatMs)} heartbeats, marked dead`);
        for (const j of running(w.id)) {
          j.status = 'queued'; j.workerId = null; j.progress = 0; j.retries++;
          log('requeued', `${j.name} requeued after ${w.id} died`);
        }
      }
    }
    schedule();
  }

  return {
    submit({ name, cpu = 1, memGb = 1, gpu = false, durationMs = 30000 }) {
      const id = `job-${++seq}`;
      jobs.push({ id, name, cpu, memGb, gpu, durationMs, status: 'queued', workerId: null, progress: 0, retries: 0 });
      return id;
    },
    tick(ms) {
      const max = heartbeatMs / 20;
      for (let left = ms; left > 0; left -= max) step(Math.min(left, max));
    },
    unplug(id) {
      const w = find(id);
      if (w?.plugged) { w.plugged = false; log('unplug', `${id} unplugged`); }
    },
    plugIn(id) {
      const w = find(id);
      if (w && !w.plugged) { w.plugged = true; w.status = 'online'; w.lastBeat = now; log('plug', `${id} plugged back in`); }
    },
    // Forget the oldest finished jobs so a long visit does not grow without bound.
    prune(keep = 12) {
      let extra = jobs.filter(j => j.status === 'done').length - keep;
      for (let i = 0; extra > 0 && i < jobs.length; i++)
        if (jobs[i].status === 'done') { jobs.splice(i--, 1); extra--; }
    },
    snapshot() {
      return {
        workers: nodes.map(w => ({ id: w.id, cpu: w.cpu, memGb: w.memGb, gpu: w.gpu, status: w.status, plugged: w.plugged,
          usedCpu: used(w, 'cpu'), usedMemGb: used(w, 'memGb'), lastBeatAgo: now - w.lastBeat })),
        jobs: jobs.map(({ durationMs, ...j }) => ({ ...j })),
        events: events.map(e => ({ ...e })),
      };
    },
  };
}
