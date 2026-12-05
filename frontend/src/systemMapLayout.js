import { autoLayout } from "./layout.js";

const supportTypes = new Set(["monitoring", "security"]);

export function buildSystemMap({ components, connections }) {
  const byId = new Map(components.map((component) => [component.id, component]));
  const outgoing = new Map(components.map(({ id }) => [id, []]));
  const edges = connections
    .filter(({ source, target }) => byId.has(source) && byId.has(target))
    .map((edge, index) => ({ ...edge, id: `connection-${index}` }));
  const targets = new Set();
  for (const edge of edges) {
    if (edge.source === edge.target) continue;
    outgoing.get(edge.source).push(edge);
    targets.add(edge.target);
  }

  // Keep feedback edges in the diagram and exclude back edges from rank calculation.
  const forward = [];
  const visited = new Set();
  const visiting = new Set();
  function visit(id) {
    if (visited.has(id)) return;
    visited.add(id);
    visiting.add(id);
    for (const edge of outgoing.get(id)) {
      if (visiting.has(edge.target)) continue;
      forward.push(edge);
      visit(edge.target);
    }
    visiting.delete(id);
  }
  const ids = components.map(({ id }) => id);
  ids.filter((id) => !targets.has(id)).forEach(visit);
  ids.forEach(visit);

  const positions = autoLayout(components, forward);
  const ranks = new Map(forward.map(({ source }) => [source, []]));
  forward.forEach((edge) => ranks.get(edge.source).push(edge));
  const routes = new Map();
  [...ids]
    .sort((a, b) => positions[b].x - positions[a].x)
    .forEach((id) => {
      let best = { weight: 0, edges: [] };
      for (const edge of ranks.get(id) || []) {
        const next = routes.get(edge.target);
        const weight = (supportTypes.has(byId.get(edge.target).type) ? -0.5 : 1) + next.weight;
        if (weight > best.weight) best = { weight, edges: [edge, ...next.edges] };
      }
      routes.set(id, best);
    });
  const routeTargets = new Set(forward.map(({ target }) => target));
  const starts = ids.filter((id) => !routeTargets.has(id));
  const start = starts.sort((a, b) => routes.get(b).weight - routes.get(a).weight)[0];
  const trace = routes.get(start)?.edges || [];
  const traceNodes = new Map(trace.map(({ source }, index) => [source, index + 1]));
  if (trace.length) traceNodes.set(trace.at(-1).target, trace.length + 1);

  const columns = new Map();
  for (const id of ids) {
    const rank = positions[id].x;
    if (!columns.has(rank)) columns.set(rank, []);
    columns.get(rank).push(id);
  }
  for (const column of columns.values()) {
    const main = column.find((id) => traceNodes.has(id));
    if (main) positions[main].y = 0;
    column
      .filter((id) => id !== main)
      .forEach((id, index) => {
        positions[id].y = main ? (index % 2 ? -1 : 1) * Math.ceil((index + 1) / 2) * 140 : index * 140;
      });
  }
  return { byId, edges, positions, trace, traceNodes };
}
