// Edificios de OpenStreetMap (sin API key) en un radio de 300 m de cada estación.
// Datos © colaboradores de OpenStreetMap (ODbL).
// 1) web/data/edificios/<ID>.json (descargado con herramientas/descargar_edificios.py)
// 2) si no existe, consulta en vivo a Overpass (OpenStreetMap), radio 300 m.
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
export const RADIO_EDIFICIOS = 300;

export function parsearOverpass(json) {
  const out = [];
  const altura = t => {
    const h = parseFloat(String(t.height || '').replace(',', '.'));
    if (h > 0) return h;
    const n = parseFloat(t['building:levels']);
    return n > 0 ? n * 3.2 : t.building === 'roof' ? 4 : 7;
  };
  const minimo = t => {
    const h = parseFloat(String(t.min_height || '').replace(',', '.'));
    if (h > 0) return h;
    const n = parseFloat(t['building:min_level']);
    return n > 0 ? n * 3.2 : 0;
  };
  for (const el of json.elements || []) {
    const t = el.tags || {};
    if (el.type === 'way' && el.geometry) out.push({ h: altura(t), m: minimo(t), c: el.geometry.map(p => [p.lat, p.lon]) });
    if (el.type === 'relation' && el.members) {
      for (const mb of el.members) if (mb.role === 'outer' && mb.geometry) out.push({ h: altura(t), m: minimo(t), c: mb.geometry.map(p => [p.lat, p.lon]) });
    }
  }
  return out;
}

export async function cargarEdificios(id, lat, lon) {
  try {
    const r = await fetch(`data/edificios/${encodeURIComponent(id)}.json`);
    if (r.ok) return await r.json();
  } catch (e) { /* sin archivo local */ }
  const q = `[out:json][timeout:25];(way["building"](around:${RADIO_EDIFICIOS},${lat},${lon});relation["building"](around:${RADIO_EDIFICIOS},${lat},${lon}););out geom;`;
  for (const url of OVERPASS) {
    try {
      const r = await fetch(url, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
      if (r.ok) return parsearOverpass(await r.json());
    } catch (e) { /* probar el siguiente */ }
  }
  return null;
}


const memoria = new Map();
/** Igual que cargarEdificios, con caché en memoria por estación. */
export function edificiosDe(id, lat, lon) {
  if (!memoria.has(id)) memoria.set(id, cargarEdificios(id, lat, lon).catch(() => null));
  return memoria.get(id);
}

/** GeoJSON (polígonos con altura) para MapLibre. */
export function aGeoJSON(lista) {
  return {
    type: 'FeatureCollection',
    features: (lista || []).filter(b => b.c.length >= 4).map(b => ({
      type: 'Feature', properties: { h: b.h, m: b.m || 0 },
      geometry: { type: 'Polygon', coordinates: [b.c.map(([la, lo]) => [lo, la])] },
    })),
  };
}
