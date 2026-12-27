// Vista de red: mapa con líneas, estaciones (nodos padre) y accesos.
import * as maplibregl from 'maplibre-gl';
import { ACC_TXT, esc, fmt } from './estilos.js';
import { edificiosDe, aGeoJSON } from './edificios.js';

// Mapa base vectorial gratuito y sin API key (OpenFreeMap, datos © OpenStreetMap).
// Tema claro: "positron"; tema oscuro: "dark".
const ESTILO_BASE = { claro: 'https://tiles.openfreemap.org/styles/positron', oscuro: 'https://tiles.openfreemap.org/styles/dark' };
const PALETA = {
  claro: { nucleo: '#ffffff', texto: '#202b36', halo: '#ffffff', accTexto: '#0f766e', borde: '#ffffff', fondo: '#eef1f4', sinRuta: '#9aa4b1' },
  oscuro: { nucleo: '#0b0f14', texto: '#e6edf3', halo: '#0b0f14', accTexto: '#7ee2a8', borde: '#0b0f14', fondo: '#0e141b', sinRuta: '#3a3f47' },
};
const temaActual = () => (document.documentElement.dataset.tema === 'oscuro' ? 'oscuro' : 'claro');
const offline = tema => ({ version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': PALETA[tema].fondo } }], _offline: true });

async function cargarEstilo(tema) {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 4000);
    const r = await fetch(ESTILO_BASE[tema], { signal: ctl.signal });
    clearTimeout(t);
    if (!r.ok) throw new Error(r.status);
    return await r.json();
  } catch (e) {
    console.warn('Mapa base no disponible (sin conexión). Se usa fondo liso.', e);
    return offline(tema);
  }
}

/** Color de relleno de las estaciones: hover, origen, isócrona, sin ruta o núcleo neutro. */
function colorEstacion(P) {
  return ['case',
    ['boolean', ['feature-state', 'hover'], false], '#2563eb',
    ['boolean', ['feature-state', 'origen'], false], P.texto,
    ['>=', ['coalesce', ['feature-state', 't'], -2], 0],
    ['interpolate', ['linear'], ['feature-state', 't'], 0, '#2ecc71', 900, '#f1c40f', 1800, '#e67e22', 3600, '#c0392b'],
    ['==', ['coalesce', ['feature-state', 't'], -2], -1], P.sinRuta,
    P.nucleo];
}

export async function crearMapa(contenedor, red, { onSelect, tiempoDe, popupExtra, bipPopup } = {}) {
  let tema = temaActual();
  let P = PALETA[tema];
  const estilo = await cargarEstilo(tema);
  const fuente = (estilo.layers.find(l => l.layout && l.layout['text-font']) || {}).layout?.['text-font'];
  const map = new maplibregl.Map({
    container: contenedor, style: estilo, center: [-70.62, -33.46], zoom: 11.2,
    attributionControl: { compact: true }, maxPitch: 70,
  });
  map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
  map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');

  const colorLinea = Object.fromEntries(red.lineas.map(l => [l.id, l.color]));
  const fcLineas = {
    type: 'FeatureCollection',
    features: red.lineas.map(l => ({ type: 'Feature', properties: { id: l.id, color: l.color }, geometry: { type: 'LineString', coordinates: l.coords } })),
  };
  const fcEst = {
    type: 'FeatureCollection',
    features: red.estaciones.map(e => ({
      type: 'Feature', id: red.estaciones.indexOf(e),
      properties: {
        id: e.id, nombre: e.nombre, n: e.lineas.length,
        color: e.lineas.length > 1 ? '#ffffff' : (colorLinea[e.lineas[0]] || '#ccc'),
        acc: e.metricas.accesibilidad, nodos: e.metricas.nodos,
      },
      geometry: { type: 'Point', coordinates: [e.geo[1], e.geo[0]] },
    })),
  };
  const fcAcc = { type: 'FeatureCollection', features: [] };
  const fcConn = { type: 'FeatureCollection', features: [] };
  for (const e of red.estaciones) {
    for (const a of e.accesos) {
      fcAcc.features.push({ type: 'Feature', properties: { est: e.id, id: a.id, nombre: a.nombre }, geometry: { type: 'Point', coordinates: [a.geo[1], a.geo[0]] } });
      fcConn.features.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[e.geo[1], e.geo[0]], [a.geo[1], a.geo[0]]] } });
    }
  }

  await new Promise(res => (map.loaded() ? res() : map.once('load', res)));

  // ---- edificios 3D: solo a 300 m de la estación más cercana, desde zoom 15 ----
  const zonas = {
    type: 'FeatureCollection',
    features: red.estaciones.map(e => {
      const kx = 111320 * Math.cos((e.geo[0] * Math.PI) / 180), ky = 110540, ring = [];
      for (let i = 0; i <= 48; i++) { const a = (2 * Math.PI * i) / 48; ring.push([e.geo[1] + (300 * Math.cos(a)) / kx, e.geo[0] + (300 * Math.sin(a)) / ky]); }
      return { type: 'Feature', properties: { id: e.id }, geometry: { type: 'Polygon', coordinates: [ring] } };
    }),
  };
  map.addSource('radio300', { type: 'geojson', data: zonas });
  map.addLayer({ id: 'radio300', type: 'line', source: 'radio300', minzoom: 14.5, paint: { 'line-color': '#4fc3f7', 'line-width': 1, 'line-opacity': 0.35, 'line-dasharray': [3, 3] } });
  const edif = { type: 'FeatureCollection', features: [] };
  const cargadas = new Set();
  map.addSource('edificios', { type: 'geojson', data: edif });
  map.addLayer({
    id: 'edificios-3d', type: 'fill-extrusion', source: 'edificios', minzoom: 14.5,
    paint: {
      'fill-extrusion-color': '#8da2b8', 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-base': ['get', 'm'],
      'fill-extrusion-opacity': ['interpolate', ['linear'], ['zoom'], 14.5, 0, 15.5, 0.6],
    },
  });
  async function edificiosCercanos() {
    if (map.getZoom() < 14.5) return;
    const c = map.getCenter();
    const kx = 111320 * Math.cos((c.lat * Math.PI) / 180);
    const cerca = red.estaciones
      .map(e => ({ e, d: Math.hypot((e.geo[1] - c.lng) * kx, (e.geo[0] - c.lat) * 110540) }))
      .filter(x => x.d < 900 && !cargadas.has(x.e.id)).sort((a, b) => a.d - b.d).slice(0, 3);
    for (const { e } of cerca) {
      cargadas.add(e.id);
      const lista = await edificiosDe(e.id, e.geo[0], e.geo[1]);
      if (!lista) { cargadas.delete(e.id); continue; }
      edif.features.push(...aGeoJSON(lista).features);
      map.getSource('edificios').setData(edif);
    }
  }
  map.on('moveend', edificiosCercanos);

  map.addSource('lineas', { type: 'geojson', data: fcLineas });
  map.addSource('est', { type: 'geojson', data: fcEst });
  map.addSource('acc', { type: 'geojson', data: fcAcc });
  map.addSource('conn', { type: 'geojson', data: fcConn });

  map.addLayer({ id: 'lineas-glow', type: 'line', source: 'lineas', paint: { 'line-color': ['get', 'color'], 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 6, 15, 16], 'line-opacity': 0.18, 'line-blur': 4 }, layout: { 'line-cap': 'round', 'line-join': 'round' } });
  map.addLayer({ id: 'lineas', type: 'line', source: 'lineas', paint: { 'line-color': ['get', 'color'], 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2.2, 15, 6] }, layout: { 'line-cap': 'round', 'line-join': 'round' } });
  map.addLayer({ id: 'conn', type: 'line', source: 'conn', minzoom: 14.5, paint: { 'line-color': '#2ecc71', 'line-width': 1, 'line-dasharray': [2, 2], 'line-opacity': 0.7 } });
  map.addLayer({ id: 'acc', type: 'circle', source: 'acc', minzoom: 14.5, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 14.5, 3, 18, 7], 'circle-color': '#2ecc71', 'circle-stroke-color': P.borde, 'circle-stroke-width': 1.5 } });
  map.addLayer({
    id: 'est', type: 'circle', source: 'est',
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, ['case', ['>', ['get', 'n'], 1], 5, 3.5], 15, ['case', ['>', ['get', 'n'], 1], 13, 9]],
      'circle-color': colorEstacion(P),
      'circle-stroke-color': ['get', 'color'],
      'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 10, 2, 15, 4],
    },
  });
  if (fuente && !estilo._offline) {
    map.addLayer({
      id: 'est-lbl', type: 'symbol', source: 'est', minzoom: 12.2,
      layout: { 'text-field': ['get', 'nombre'], 'text-font': fuente, 'text-size': ['interpolate', ['linear'], ['zoom'], 12, 10.5, 16, 14], 'text-offset': [0, 1.3], 'text-anchor': 'top', 'text-optional': true },
      paint: { 'text-color': P.texto, 'text-halo-color': P.halo, 'text-halo-width': 1.6 },
    });
    map.addLayer({
      id: 'acc-lbl', type: 'symbol', source: 'acc', minzoom: 16.3,
      layout: { 'text-field': ['get', 'nombre'], 'text-font': fuente, 'text-size': 11, 'text-offset': [0, 1], 'text-anchor': 'top', 'text-optional': true },
      paint: { 'text-color': P.accTexto, 'text-halo-color': P.halo, 'text-halo-width': 1.4 },
    });
  }

  // ---- capas de demanda observada (bip!): se insertan bajo las estaciones y parten ocultas ----
  const vacio = () => ({ type: 'FeatureCollection', features: [] });
  const geoEst = Object.fromEntries(red.estaciones.map(e => [e.id, [e.geo[1], e.geo[0]]]));
  for (const src of ['bip-est', 'bip-flujos', 'bip-carga', 'bip-cuenca']) map.addSource(src, { type: 'geojson', data: vacio() });
  const RAMPA = ['interpolate', ['linear'], ['get', 'r'], 0, '#2c7fb8', 0.25, '#41b6c4', 0.5, '#fdd835', 0.75, '#fb8c00', 1, '#e53935'];
  map.addLayer({ id: 'bip-cuenca', type: 'fill', source: 'bip-cuenca', layout: { visibility: 'none' },
    paint: { 'fill-color': ['interpolate', ['linear'], ['get', 'r'], 0, '#fec44f', 0.35, '#fb8c00', 0.7, '#e53935', 1, '#8e0000'], 'fill-opacity': ['interpolate', ['linear'], ['get', 'r'], 0, 0.12, 0.3, 0.45, 1, 0.8], 'fill-outline-color': 'rgba(255,255,255,0.25)' } }, 'lineas-glow');
  map.addLayer({ id: 'bip-calor', type: 'heatmap', source: 'bip-est', layout: { visibility: 'none' },
    paint: {
      'heatmap-weight': ['get', 'r'], 'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 9, 0.9, 13, 1.6],
      'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 9, 22, 12, 46, 15, 90],
      'heatmap-opacity': 0.75,
      'heatmap-color': ['interpolate', ['linear'], ['heatmap-density'], 0, 'rgba(0,0,0,0)', 0.15, 'rgba(44,127,184,0.55)', 0.35, '#41b6c4', 0.55, '#fdd835', 0.8, '#fb8c00', 1, '#e53935'],
    } }, 'est');
  map.addLayer({ id: 'bip-carga', type: 'line', source: 'bip-carga', layout: { visibility: 'none', 'line-cap': 'round' },
    paint: { 'line-color': ['get', 'color'], 'line-width': ['interpolate', ['linear'], ['get', 'r'], 0, 0.6, 1, 14], 'line-offset': ['interpolate', ['linear'], ['get', 'r'], 0, 1, 1, 8], 'line-opacity': 0.85 } }, 'est');
  map.addLayer({ id: 'bip-flujos', type: 'line', source: 'bip-flujos', layout: { visibility: 'none', 'line-cap': 'round' },
    paint: { 'line-color': ['get', 'color'], 'line-width': ['interpolate', ['linear'], ['get', 'r'], 0, 0.5, 1, 9], 'line-opacity': ['interpolate', ['linear'], ['get', 'r'], 0, 0.25, 1, 0.85] } }, 'est');
  map.addLayer({ id: 'bip-circ', type: 'circle', source: 'bip-est', layout: { visibility: 'none' },
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, ['*', ['sqrt', ['get', 'r']], 18], 14, ['*', ['sqrt', ['get', 'r']], 42]],
      'circle-color': RAMPA, 'circle-opacity': 0.6, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': ['case', ['boolean', ['get', 'sel'], false], 3, 0.6],
    } }, 'est');
  const CAPAS_BIP = { demanda: ['bip-calor', 'bip-circ'], flujos: ['bip-flujos', 'bip-circ'], carga: ['bip-carga'], cuencas: ['bip-cuenca', 'bip-circ'], acc: ['bip-circ'] };
  const curva = (a, b) => {
    // arco suave hacia la derecha del sentido de viaje: se distinguen ida y vuelta
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dx = b[0] - a[0], dy = b[1] - a[1];
    const c = [mx + dy * 0.18, my - dx * 0.18], pts = [];
    for (let i = 0; i <= 16; i++) { const t = i / 16, u = 1 - t; pts.push([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]); }
    return pts;
  };

  // ---- interacción ----
  const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 12, maxWidth: '280px' });
  let hovered = null;
  const byId = Object.fromEntries(red.estaciones.map(e => [e.id, e]));
  map.on('mousemove', 'est', ev => {
    const f = ev.features[0];
    map.getCanvas().style.cursor = 'pointer';
    if (hovered !== null) map.setFeatureState({ source: 'est', id: hovered }, { hover: false });
    hovered = f.id;
    map.setFeatureState({ source: 'est', id: hovered }, { hover: true });
    const e = byId[f.properties.id];
    const m = e.metricas;
    popup.setLngLat(f.geometry.coordinates).setHTML(`
      <div class="pop"><h4>${esc(e.nombre)}</h4>
        <div class="grid">
          <span>Líneas</span><b>${e.lineas.join(' · ')}</b>
          <span>Niveles</span><b>${m.niveles}</b>
          <span>Cotas</span><b>${fmt.n(m.profundidad_m)} a +${fmt.n(m.altura_m)} m</b>
          <span>Nodos / arcos</span><b>${m.nodos} / ${m.arcos}</b>
          <span>Accesos</span><b>${m.accesos}</b>
          <span>Ascensores</span><b>${m.ascensores}</b>
          <span>Críticos ♿</span><b>${m.criticos ?? 0} sin respaldo</b>
          ${tiempoDe ? (t => t === undefined ? '' : `<span>Tiempo de viaje</span><b>${t === null ? 'sin ruta' : Math.round(t / 60) + ' min'}</b>`)(tiempoDe(e.id)) : ''}
          <span>Accesibilidad</span><b>${ACC_TXT[m.accesibilidad] || m.accesibilidad}</b>
        </div>
        ${popupExtra ? popupExtra(e.id) || '' : '<div class="cta">Clic para abrir el modelo 3D →</div>'}
      </div>`).addTo(map);
  });
  map.on('mouseleave', 'est', () => {
    map.getCanvas().style.cursor = '';
    if (hovered !== null) map.setFeatureState({ source: 'est', id: hovered }, { hover: false });
    hovered = null;
    popup.remove();
  });
  map.on('click', 'est', ev => onSelect(ev.features[0].properties.id));
  // ---- información de las capas de demanda (tramo, línea de deseo, zona) ----
  const popBip = new maplibregl.Popup({ closeButton: false, closeOnClick: true, offset: 8, maxWidth: '280px' });
  for (const capa of ['bip-carga', 'bip-flujos']) {
    map.on('mousemove', capa, ev => {
      if (!bipPopup) return;
      map.getCanvas().style.cursor = 'pointer';
      popBip.setLngLat(ev.lngLat).setHTML(bipPopup(capa.slice(4), ev.features[0].properties)).addTo(map);
    });
    map.on('mouseleave', capa, () => { map.getCanvas().style.cursor = ''; popBip.remove(); });
    map.on('click', capa, ev => bipPopup && popBip.setLngLat(ev.lngLat).setHTML(bipPopup(capa.slice(4), ev.features[0].properties)).addTo(map));
  }
  map.on('click', 'bip-cuenca', ev => {
    if (!bipPopup || map.queryRenderedFeatures(ev.point, { layers: ['est'] }).length) return;
    popBip.setLngLat(ev.lngLat).setHTML(bipPopup('cuenca', ev.features[0].properties)).addTo(map);
  });
  map.on('click', 'acc', ev => onSelect(ev.features[0].properties.est));

  const PROPIAS = new Set(['lineas', 'est', 'acc', 'conn', 'radio300', 'edificios', 'bip-est', 'bip-flujos', 'bip-carga', 'bip-cuenca']);
  let ultimoIso = [null, null];
  let ultimoFiltro = null;
  const api = {
    map,
    sinBase: !!estilo._offline,
    /** Cambia el mapa base al tema indicado conservando las capas propias. */
    async setTema(t) {
      if (t === tema) return;
      tema = t; P = PALETA[t];
      const nuevo = await cargarEstilo(t);
      if (nuevo._offline) return;
      const fuenteNueva = (nuevo.layers.find(l => l.layout && l.layout['text-font']) || {}).layout?.['text-font'];
      map.setStyle(nuevo, {
        transformStyle: (prev, next) => {
          const fuentes = { ...next.sources };
          for (const k of PROPIAS) if (prev.sources[k]) fuentes[k] = prev.sources[k];
          const propias = prev.layers.filter(l => PROPIAS.has(l.source)).map(l => {
            if (l.type === 'symbol' && fuenteNueva) l = { ...l, layout: { ...l.layout, 'text-font': fuenteNueva } };
            return l;
          });
          return { ...next, sources: fuentes, layers: [...next.layers, ...propias] };
        },
      });
      map.once('style.load', () => {
        map.setPaintProperty('est', 'circle-color', colorEstacion(P));
        map.setPaintProperty('acc', 'circle-stroke-color', P.borde);
        if (map.getLayer('est-lbl')) { map.setPaintProperty('est-lbl', 'text-color', P.texto); map.setPaintProperty('est-lbl', 'text-halo-color', P.halo); }
        if (map.getLayer('acc-lbl')) { map.setPaintProperty('acc-lbl', 'text-color', P.accTexto); map.setPaintProperty('acc-lbl', 'text-halo-color', P.halo); }
        api.isocronas(ultimoIso[0], ultimoIso[1], false);
        api.filtrar(ultimoFiltro);
      });
    },
    volarA(id) {
      const e = byId[id];
      if (e) map.flyTo({ center: [e.geo[1], e.geo[0]], zoom: 16.2, pitch: 55, speed: 1.6 });
    },
    isocronas(tiempos, origen, mover = true) {
      ultimoIso = [tiempos, origen];
      red.estaciones.forEach((e, i) => {
        const t = tiempos ? tiempos[e.id] : undefined;
        map.setFeatureState({ source: 'est', id: i }, { t: t === undefined ? -2 : t === null ? -1 : t, origen: !!tiempos && e.id === origen });
      });
      if (mover && tiempos && origen) { const e = byId[origen]; map.easeTo({ center: [e.geo[1], e.geo[0]], zoom: Math.min(map.getZoom(), 11.2), pitch: 0 }); }
    },
    /** Colorea estaciones por un indicador cualquiera con la escala secuencial verde → rojo.
     *  valores: { id: número | null } (null = sin dato o sin ruta). altoEsBueno invierte la escala. */
    colorear(valores, { min = 0, max = 1, altoEsBueno = false } = {}) {
      if (!valores) { api.isocronas(null, null, false); return; }
      const t = {};
      for (const e of red.estaciones) {
        const v = valores[e.id];
        if (v === undefined) continue;
        if (v === null) { t[e.id] = null; continue; }
        let r = Math.min(1, Math.max(0, (v - min) / ((max - min) || 1)));
        if (altoEsBueno) r = 1 - r;
        t[e.id] = r * 3600;
      }
      api.isocronas(t, null, false);
    },
    filtrar(ids) {
      ultimoFiltro = ids;
      const f = ids ? ['in', ['get', 'id'], ['literal', [...ids]]] : null;
      for (const l of ['est', 'est-lbl']) if (map.getLayer(l)) map.setFilter(l, f);
    },
    redimensionar() { map.resize(); },
    /** Capas de demanda: capa = demanda | flujos | carga | cuencas | acc | null */
    bip: {
      mostrar(capa) {
        const on = new Set(capa ? CAPAS_BIP[capa] : []);
        for (const id of new Set(Object.values(CAPAS_BIP).flat())) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', on.has(id) ? 'visible' : 'none');
      },
      /** valores: { id: número }; max: escala fija para que la animación sea comparable entre horas */
      estaciones(valores, max, sel = null) {
        const m = max || Math.max(1, ...Object.values(valores));
        map.getSource('bip-est')?.setData({ type: 'FeatureCollection', features: Object.entries(valores).filter(([id]) => geoEst[id]).map(([id, v]) => ({ type: 'Feature', properties: { id, v, r: Math.min(1, v / m), sel: id === sel }, geometry: { type: 'Point', coordinates: geoEst[id] } })) });
      },
      /** pares: [[origen, destino, n]] */
      flujos(pares, max, color) {
        const m = max || Math.max(1, ...pares.map(p => p[2]));
        map.getSource('bip-flujos')?.setData({ type: 'FeatureCollection', features: pares.filter(p => geoEst[p[0]] && geoEst[p[1]]).map(([a, b, n]) => ({ type: 'Feature', properties: { a, b, n, r: Math.min(1, n / m), color }, geometry: { type: 'LineString', coordinates: curva(geoEst[a], geoEst[b]) } })) });
      },
      /** tramos: [[línea, a, b, carga, color]] */
      carga(tramos, max) {
        const m = max || Math.max(1, ...tramos.map(t => t[3]));
        map.getSource('bip-carga')?.setData({ type: 'FeatureCollection', features: tramos.filter(t => geoEst[t[1]] && geoEst[t[2]] && t[3] > 0).map(([l, a, b, n, color]) => ({ type: 'Feature', properties: { a, b, n, r: Math.min(1, n / m), color, l }, geometry: { type: 'LineString', coordinates: [geoEst[a], geoEst[b]] } })) });
      },
      cuenca(features) { map.getSource('bip-cuenca')?.setData({ type: 'FeatureCollection', features }); },
      /** margen inferior para que la barra de tiempo no tape el centro del mapa */
      margen(px) { map.easeTo({ padding: { top: 0, left: 0, right: 0, bottom: px }, duration: 300 }); },
      volarA(id, zoom = 12.2) { if (geoEst[id]) map.flyTo({ center: geoEst[id], zoom: Math.max(map.getZoom(), zoom), duration: 900 }); },
      encuadrarRed(abajo = 50) { const b = new maplibregl.LngLatBounds(); Object.values(geoEst).forEach(c => b.extend(c)); map.fitBounds(b, { padding: { top: 40, left: 40, right: 40, bottom: abajo }, duration: 800 }); },
    },
  };
  return api;
}
