// Decides which node holds which layers of the model. Pure: no DOM.
export function placeLayers(nodes, { layers = 16, modelGb = 6, headroomGb = 2, reserve = 0.25 } = {}) {
  const online = nodes.filter(n => n.online).sort((a, b) => b.vramGb - a.vramGb);
  const shard = (id, start, count) => ({ id, start, end: start + count - 1, count });
  if (online.length && online[0].vramGb >= modelGb + headroomGb)
    return { mode: 'local', shards: [shard(online[0].id, 0, layers)], hops: 0, missingLayers: 0 };

  const shards = [];
  let next = 0;
  for (const n of online) {
    const capacity = Math.floor((n.vramGb * (1 - reserve)) / (modelGb / layers));
    const count = Math.min(capacity, layers - next);
    if (count > 0) { shards.push(shard(n.id, next, count)); next += count; }
    if (next === layers) return { mode: 'sharded', shards, hops: shards.length - 1, missingLayers: 0 };
  }
  return { mode: 'waiting', shards: [], hops: 0, missingLayers: layers - next };
}
