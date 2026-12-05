// Calles de OpenStreetMap con su sentido de tránsito, 300 m alrededor de cada estación.
// Datos © colaboradores de OpenStreetMap (ODbL).
// 1) web/data/calles/<ID>.json (descargado con herramientas/descargar_calles.py)
// 2) si no existe, consulta en vivo a Overpass.
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
export const TIPOS_VIA = 'motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary|secondary_link|tertiary|tertiary_link|unclassified|residential|living_street';
const RADIO = 330;

/** Sentido OSM: 1 = un sentido según el dibujo, -1 = un sentido al revés, 0 = doble sentido. */
export function sentido(t) {
  const o = String(t.oneway || '').toLowerCase();
  if (o === '-1' || o === 'reverse') return -1;
  if (o === 'yes' || o === 'true' || o === '1') return 1;
  if (o === 'no' || o === 'false' || o === 'reversible' || o === 'alternating') return 0;
  if (t.junction === 'roundabout' || t.junction === 'circular') return 1;
  if (/^motorway/.test(t.highway || '')) return 1;
  return 0;
}

export function parsearCalles(json) {
  const out = [];
  for (const el of json.elements || []) {
    if (el.type !== 'way' || !el.geometry) continue;
    const t = el.tags || {};
    out.push({ k: (t.highway || '').replace('_link', ''), o: sentido(t), n: parseInt(t.lanes) || 0, nom: t.name || '',
      c: el.geometry.map(p => [p.lat, p.lon]) });
  }
  return out;
}

async function cargarCalles(id, lat, lon) {
  try {
    const r = await fetch(`data/calles/${encodeURIComponent(id)}.json`);
    if (r.ok) return await r.json();
  } catch (e) { /* sin archivo local */ }
  const q = `[out:json][timeout:25];way["highway"~"^(${TIPOS_VIA})$"](around:${RADIO},${lat},${lon});out geom;`;
  for (const url of OVERPASS) {
    try {
      const r = await fetch(url, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
      if (r.ok) return parsearCalles(await r.json());
    } catch (e) { /* probar el siguiente */ }
  }
  return null;
}

const memoria = new Map();
export function callesDe(id, lat, lon) {
  if (!memoria.has(id)) memoria.set(id, cargarCalles(id, lat, lon).catch(() => null));
  return memoria.get(id);
}
