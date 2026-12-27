// Grafo dirigido de pathways y búsqueda de rutas (Dijkstra).

// Regla única (igual que pipeline/servicio.py y pipeline/catalogo.py): si falta traversal_time,
// se estima con el largo a 1,2 m/s (8 m si tampoco hay largo) y nunca menos de 1 s. Es un valor ESTIMADO.
const VEL = 1.2; // m/s

export function costoArco(a) {
  const t = a.tiempo != null ? a.tiempo : (a.largo ?? 8) / VEL;
  return Math.max(t, 1);
}

export function construirGrafo(est) {
  const adj = new Map();
  const push = (u, v, a) => {
    if (!adj.has(u)) adj.set(u, []);
    adj.get(u).push({ v, a, c: costoArco(a) });
  };
  for (const a of est.arcos) {
    push(a.de, a.a, a);
    if (a.bidir) push(a.a, a.de, a);
  }
  return adj;
}

class Heap {
  constructor() { this.h = []; }
  push(x) { const h = this.h; h.push(x); let i = h.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (h[p][0] <= h[i][0]) break; [h[p], h[i]] = [h[i], h[p]]; i = p; } }
  pop() { const h = this.h; const top = h[0]; const last = h.pop(); if (h.length) { h[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < h.length && h[l][0] < h[m][0]) m = l; if (r < h.length && h[r][0] < h[m][0]) m = r; if (m === i) break; [h[m], h[i]] = [h[i], h[m]]; i = m; } } return top; }
  get size() { return this.h.length; }
}

/**
 * @param adj   grafo de construirGrafo
 * @param orig  id de nodo
 * @param dest  id de nodo o Set de ids
 * @param evitar Set de pathway_mode a excluir
 */
export function rutaMasCorta(adj, orig, dest, evitar = new Set()) {
  const metas = dest instanceof Set ? dest : new Set([dest]);
  const dist = new Map([[orig, 0]]);
  const prev = new Map();
  const pq = new Heap();
  pq.push([0, orig]);
  while (pq.size) {
    const [d, u] = pq.pop();
    if (d > (dist.get(u) ?? Infinity)) continue;
    if (metas.has(u)) {
      const pasos = [];
      let x = u;
      while (prev.has(x)) { const p = prev.get(x); pasos.unshift({ de: p.u, a: x, arco: p.a }); x = p.u; }
      return { tiempo: d, pasos, destino: u };
    }
    for (const { v, a, c } of adj.get(u) || []) {
      if (evitar.has(a.modo)) continue;
      const nd = d + c;
      if (nd < (dist.get(v) ?? Infinity)) { dist.set(v, nd); prev.set(v, { u, a }); pq.push([nd, v]); }
    }
  }
  return null;
}
