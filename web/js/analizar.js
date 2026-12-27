// Espacio «Analizar»: medir el costo del desplazamiento.
// Herramientas: tiempos desde una estación (desglosados) · accesibilidad acumulada y brechas ·
// costo de entrar y salir · matriz origen–destino. Período y perfil vienen de la barra de contexto.
import { esc } from './estilos.js';
import { icono } from './iconos.js';
import { miles } from './graficos.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

export const COMP = [
  ['acceso', 'Acceso (calle → andén)', '#147d78'],
  ['espera', 'Espera del primer tren', '#e3a43b'],
  ['viaje', 'Viaje en tren', '#3b82f6'],
  ['transbordo', 'Transbordo (caminata + espera)', '#a855f7'],
  ['salida', 'Salida (andén → calle)', '#55b8b0'],
];
const ELEM = [
  ['pasillo', 'Pasillos', '#147d78'], ['escalera', 'Escaleras fijas', '#e3a43b'], ['mecanica', 'Escaleras mecánicas', '#3b82f6'],
  ['ascensor', 'Ascensores', '#a855f7'], ['torniquete', 'Torniquetes', '#94a3b8'], ['pasillo_movil', 'Pasillos móviles', '#55b8b0'], ['puerta_salida', 'Puertas de salida', '#64748b'],
];
const mmss = s => (s == null ? '—' : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`);
const minutos = s => (s == null ? '—' : `${Math.round(s / 60)} min`);
const pct = (q, arr) => { if (!arr.length) return null; const a = [...arr].sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(q * a.length))]; };
const mediana = arr => pct(0.5, arr);

/** Descarga un CSV con encabezado de metadatos (fuente, fecha, versiones, configuración, unidades, límites). */
export function descargarCSV(nombre, columnas, filas, meta, estado) {
  const v = estado.versiones;
  const cab = [
    `# Cururo · ${meta.titulo}`,
    `# Generado: ${new Date().toISOString()}`,
    v ? `# Versiones: feed ${v.feed.id} · ${v.grafo.id} · ${v.servicio?.id || ''} · ${v.demanda?.id || ''} · ${v.codigo?.id || ''}` : '# Versiones: no disponibles',
    `# Configuración: ${meta.config}`,
    `# Unidades: ${meta.unidades}`,
    `# Evidencia: ${meta.evidencia}`,
    ...(meta.limites || []).map(l => `# Limitación: ${l}`),
  ];
  const q = x => (x == null ? '' : /[",;\n]/.test(String(x)) ? `"${String(x).replace(/"/g, '""')}"` : String(x));
  const txt = [...cab, columnas.map(q).join(','), ...filas.map(f => f.map(q).join(','))].join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + txt], { type: 'text/csv;charset=utf-8' }));
  a.download = nombre;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/** Histograma SVG simple (valores en segundos, eje en minutos). */
function histograma(vals, { paso = 300, max = 4800, etiqueta = 'min' } = {}) {
  const n = Math.ceil(max / paso), c = new Array(n).fill(0);
  for (const v of vals) c[Math.min(n - 1, Math.floor(v / paso))]++;
  const m = Math.max(1, ...c), W = 300, H = 70;
  const bw = W / n;
  return `<svg viewBox="0 0 ${W} ${H + 14}" class="hist" role="img" aria-label="Distribución de tiempos">${c.map((x, i) => `<rect x="${i * bw + 1}" y="${H - (x / m) * H}" width="${bw - 2}" height="${(x / m) * H}" fill="var(--accent)" opacity=".8"><title>${(i * paso) / 60}–${((i + 1) * paso) / 60} ${etiqueta}: ${x}</title></rect>`).join('')}
    ${[0, 0.25, 0.5, 0.75, 1].map(f => `<text x="${f * W}" y="${H + 12}" font-size="9" fill="var(--muted)" text-anchor="${f === 0 ? 'start' : f === 1 ? 'end' : 'middle'}">${Math.round((f * max) / 60)}${f === 1 ? '+' : ''}</text>`).join('')}</svg>`;
}

function barraComp(valores, defs) {
  const tot = defs.reduce((s, [k]) => s + (valores[k] || 0), 0) || 1;
  return `<div class="barra-comp" role="img" aria-label="${defs.filter(([k]) => valores[k]).map(([k, n]) => `${n}: ${Math.round((100 * valores[k]) / tot)} %`).join(', ')}">${defs.map(([k, n, c]) => valores[k] ? `<i style="width:${(100 * valores[k]) / tot}%;background:${c}" title="${n}: ${mmss(valores[k])} (${Math.round((100 * valores[k]) / tot)} %)"></i>` : '').join('')}</div>`;
}
const leyendaComp = (defs, valores) => `<div class="leyenda-comp">${defs.filter(([k]) => !valores || valores[k]).map(([k, n, c]) => `<span style="--c:${c}">${n}${valores ? ` ${mmss(valores[k])}` : ''}</span>`).join('')}</div>`;

export function crearAnalizar(ctx) {
  const { estado, getJSON, activarOD, PERIODOS } = ctx;
  let OD = null, ODC = null, COST = null;
  let herr = 'tiempos', activo = false, selCosto = null, selAcum = null, ordenCosto = 'horas';
  const nom = id => estado.red.estaciones.find(e => e.id === id)?.nombre || id;
  const idsRed = () => estado.red.estaciones.map(e => e.id);
  const clave = () => `${$('#od-periodo').value}|${estado.ctx.perfil === 'sin_escaleras' ? 'sin_escaleras' : 'normal'}`;
  const claveGen = () => `${$('#od-periodo').value}|normal`;
  const perTxt = () => PERIODOS[$('#od-periodo').value];
  const perfTxt = () => (estado.ctx.perfil === 'sin_escaleras' ? 'sin escaleras' : 'general');

  async function od() { if (!OD) OD = estado.odData || (estado.odData = await getJSON('data/od.json')); return OD; }
  async function odc() { if (!ODC) ODC = await getJSON('data/od_componentes.json'); return ODC; }
  async function costos() { if (!COST) COST = await getJSON('data/costos.json'); return COST; }

  function mostrar(h) {
    herr = h;
    $$('.an-herr').forEach(d => (d.hidden = d.dataset.herr !== h));
  }

  // ------------------------------------------------------------------ tiempos desde una estación (desglose)
  async function tiempos(origen) {
    const el = $('#od-desglose');
    if (!origen || !el) return;
    let C;
    try { C = await odc(); } catch (e) { el.innerHTML = '<p class="ayuda">Sin desglose por componente (falta <code>od_componentes.json</code>).</p>'; return; }
    const D = await od();
    const i = D.ids.indexOf(origen);
    const fila = D.matrices[clave()][i], filaC = C.matrices[clave()][i];
    const gen = D.matrices[claveGen()][i], sin = D.matrices[`${$('#od-periodo').value}|sin_escaleras`][i];
    const v = fila.filter((x, j) => j !== i && x != null);
    const medio = {};
    let n = 0;
    filaC.forEach((c, j) => { if (j === i || !c) return; n++; COMP.forEach(([k], q) => (medio[k] = (medio[k] || 0) + c[q])); });
    COMP.forEach(([k]) => (medio[k] = n ? medio[k] / n : 0));
    const brechas = gen.map((g, j) => (j !== i && g != null && sin[j] != null ? sin[j] - g : null)).filter(x => x != null);
    const en30 = v.filter(x => x <= 1800).length;
    const lejanas = fila.map((t, j) => [t, j]).filter(([t, j]) => j !== i && t != null).sort((a, b) => b[0] - a[0]).slice(0, 5);
    el.innerHTML = `
      <div class="an-kpis">
        <div class="an-kpi"><b>${minutos(mediana(v))}</b><span>mediana hacia la red</span></div>
        <div class="an-kpi"><b>${minutos(pct(0.9, v))}</b><span>percentil 90</span></div>
        <div class="an-kpi"><b>${en30}</b><span>estaciones a 30 min o menos</span></div>
        <div class="an-kpi"><b>${brechas.length ? '+' + minutos(mediana(brechas)) : '—'}</b><span>brecha mediana sin escaleras</span></div>
      </div>
      <h4 class="sec">Distribución de tiempos (min)</h4>${histograma(v)}
      <h4 class="sec">¿En qué se va el tiempo? <span class="muted">promedio hacia todas</span></h4>
      ${barraComp(medio, COMP)}${leyendaComp(COMP, medio)}
      <h4 class="sec">Más lejanas</h4>
      <table class="tabla-an"><thead><tr><th>Destino</th><th class="n">Total</th><th class="n">Transb.</th></tr></thead><tbody>
      ${lejanas.map(([t, j]) => `<tr data-par="${esc(D.ids[j])}"><td>${esc(nom(D.ids[j]))}</td><td class="n">${minutos(t)}</td><td class="n">${filaC[j]?.[5] ?? '—'}</td></tr>`).join('')}</tbody></table>
      <div id="od-par"><p class="ayuda">Haz clic en otra estación del mapa (o en una fila) para ver el desglose de ese viaje.</p></div>
      <div class="btnrow"><button class="btn sm" id="od-csv">${icono('descargar', 13)} Descargar CSV</button></div>
      <details class="metodo"><summary>Método y supuestos</summary><ul>
        <li>Perfil <b>${perfTxt()}</b> · período <b>${esc(perTxt())}</b> · día laboral.</li>
        <li>Acceso y salida: recorrido más rápido por los pathways (<code>traversal_time</code>); sin escaleras excluye escaleras fijas y mecánicas.</li>
        <li>Espera: media de los intervalos programados (E[g²]/2E[g]); supone llegada aleatoria y servicio regular. Tiempo <b>programado</b>, no observado.</li>
        <li>Transbordo: caminata entre andenes más la espera del tren siguiente; un mismo segundo no se cuenta dos veces.</li>
        <li>Sin penalizaciones por incomodidad: solo componentes físicos.</li></ul></details>`;
    el.querySelector('#od-csv').onclick = () => {
      descargarCSV(`tiempos_${origen}_${clave().replace('|', '_')}.csv`, ['origen', 'destino', 'total_s', ...COMP.map(c => c[0] + '_s'), 'n_transbordos'],
        D.ids.map((d, j) => [origen, d, fila[j], ...(filaC[j] ? filaC[j].slice(0, 6) : ['', '', '', '', '', ''])]),
        { titulo: `Tiempos puerta a puerta desde ${nom(origen)}`, config: `origen=${origen}; periodo=${$('#od-periodo').value}; perfil=${perfTxt()}; día laboral`, unidades: 'segundos; n_transbordos en cantidad', evidencia: 'MODELADO (tiempos programados del GTFS y pathways)', limites: ['Vacío = sin ruta para el perfil', 'Espera supone llegada aleatoria'] }, estado);
    };
    el.querySelector('tbody').onclick = e => { const tr = e.target.closest('tr'); if (tr) par(origen, tr.dataset.par); };
  }

  async function par(o, d) {
    const D = await od(), C = await odc();
    const i = D.ids.indexOf(o), j = D.ids.indexOf(d);
    const t = D.matrices[clave()][i][j], c = C.matrices[clave()][i][j];
    const g = D.matrices[claveGen()][i][j];
    const box = $('#od-par'); if (!box) return;
    if (t == null) { box.innerHTML = `<div class="vacio"><p><b>Sin ruta</b> ${perfTxt() === 'sin escaleras' ? 'sin escaleras ' : ''}de ${esc(nom(o))} a ${esc(nom(d))}.</p></div>`; return; }
    const val = Object.fromEntries(COMP.map(([k], q) => [k, c[q]]));
    box.innerHTML = `<h4 class="sec">${esc(nom(o))} → ${esc(nom(d))}</h4>
      <p><b>${minutos(t)}</b> puerta a puerta · ${c[5]} transbordo${c[5] === 1 ? '' : 's'}${perfTxt() === 'sin escaleras' && g != null ? ` · <span class="delta ${t > g ? 'peor' : ''}">${t > g ? '+' : ''}${mmss(t - g)}</span> respecto del perfil general` : ''}</p>
      ${barraComp(val, COMP)}${leyendaComp(COMP, val)}`;
  }

  // ------------------------------------------------------------------ accesibilidad acumulada
  const acum = { umbral: 30, oport: 'personas', vista: 'acc' };
  async function pintarAcumulada() {
    const el = $('#an-acumulada');
    el.innerHTML = '<p class="muted">Calculando…</p>';
    let D, CO;
    try { [D, CO] = await Promise.all([od(), costos()]); } catch (e) { el.innerHTML = '<div class="vacio"><p><b>Error de datos:</b> faltan od.json o costos.json.</p></div>'; return; }
    const peso = Object.fromEntries(CO.estaciones.map(f => [f.id, acum.oport === 'personas' ? f.salidas_dia || 0 : 1]));
    const T = acum.umbral * 60;
    const calc = k => {
      const M = D.matrices[k], out = {};
      const tot = D.ids.reduce((s, id) => s + (peso[id] || 0), 0) || 1;
      D.ids.forEach((o, i) => {
        if (M[i].every((x, j) => j === i || x == null)) { out[o] = null; return; }   // sin ruta desde la calle
        let s = 0; M[i].forEach((t, j) => { if (t != null && t <= T) s += peso[D.ids[j]] || 0; });
        out[o] = (100 * s) / tot;
      });
      return out;
    };
    const per = $('#od-periodo').value;
    const G = calc(`${per}|normal`), S = calc(`${per}|sin_escaleras`);
    const P = estado.ctx.perfil === 'sin_escaleras' ? S : G;
    const B = Object.fromEntries(D.ids.map(id => [id, G[id] != null ? G[id] - (S[id] ?? 0) : null]));
    const vals = Object.values(P).filter(x => x != null);
    const conBrecha = Object.values(B).filter(x => x != null && x >= 10).length;
    const sinRuta = Object.values(S).filter(x => x == null).length;
    if (acum.vista === 'acc') estado.mapa?.colorear(P, { min: 0, max: Math.max(1, ...vals), altoEsBueno: true });
    else estado.mapa?.colorear(B, { min: 0, max: Math.max(10, ...Object.values(B).filter(x => x != null)) });
    const filas = D.ids.map(id => ({ id, p: P[id], g: G[id], s: S[id], b: B[id] })).sort((a, b) => (acum.vista === 'acc' ? (a.p ?? -1) - (b.p ?? -1) : (b.b ?? -1) - (a.b ?? -1)));
    const op = acum.oport === 'personas' ? 'de las personas que llegan a una estación en un día laboral' : 'de las estaciones de la red';
    el.innerHTML = `
      <div class="block-h"><h2><i data-ico="alcance"></i> Accesibilidad acumulada <span class="ev ev-mod">Modelado</span> <span class="ev ev-obs">Observado</span></h2></div>
      <p class="ayuda">Desde cada estación, qué porcentaje ${op} se alcanza en <b>${acum.umbral} minutos</b> o menos (perfil <b>${perfTxt()}</b>, ${esc(perTxt())}). La brecha compara el perfil general con el perfil sin escaleras.</p>
      <div class="viaje-ctrl">
        <label class="field inline">Umbral <select id="ac-umbral">${[15, 20, 30, 45, 60].map(u => `<option value="${u}" ${u === acum.umbral ? 'selected' : ''}>${u} min</option>`).join('')}</select></label>
        <label class="field inline">Oportunidades <select id="ac-oport"><option value="personas" ${acum.oport === 'personas' ? 'selected' : ''}>Personas que llegan (bip!)</option><option value="estaciones" ${acum.oport === 'estaciones' ? 'selected' : ''}>Estaciones</option></select></label>
      </div>
      <div class="seg" id="ac-vista" role="group" aria-label="Mostrar en el mapa"><button data-v="acc" class="${acum.vista === 'acc' ? 'on' : ''}" aria-pressed="${acum.vista === 'acc'}">Accesibilidad</button><button data-v="brecha" class="${acum.vista === 'brecha' ? 'on' : ''}" aria-pressed="${acum.vista === 'brecha'}">Brecha sin escaleras</button></div>
      <div class="an-kpis">
        <div class="an-kpi"><b>${Math.round(mediana(vals) ?? 0)} %</b><span>mediana de la red</span></div>
        <div class="an-kpi"><b>${Math.round(pct(0.1, vals) ?? 0)} %</b><span>el 10 % peor conectado</span></div>
        <div class="an-kpi"><b>${conBrecha}</b><span>estaciones con brecha de 10 puntos o más</span></div>
        <div class="an-kpi"><b>${sinRuta}</b><span>sin ruta sin escaleras desde la calle</span></div>
      </div>
      <div class="escala-sec"></div><div class="escala-sec-txt">${acum.vista === 'acc' ? '<span>más alcance</span><span>menos alcance</span>' : '<span>sin brecha</span><span>brecha mayor</span>'}</div>
      <div id="ac-sel"></div>
      <h4 class="sec">${acum.vista === 'acc' ? 'Estaciones con menos alcance' : 'Estaciones con mayor brecha'}</h4>
      <div class="tabla-scroll" style="max-height:300px"><table class="tabla-an"><thead><tr><th>Estación</th><th class="n">General</th><th class="n">Sin esc.</th><th class="n">Brecha</th></tr></thead><tbody>
        ${filas.map(f => `<tr data-id="${esc(f.id)}"><td>${esc(nom(f.id))}</td><td class="n">${f.g == null ? '—' : Math.round(f.g) + ' %'}</td><td class="n">${f.s == null ? 'sin ruta' : Math.round(f.s) + ' %'}</td><td class="n">${f.b == null ? '—' : Math.round(f.b)}</td></tr>`).join('')}</tbody></table></div>
      <div class="btnrow"><button class="btn sm" id="ac-csv">${icono('descargar', 13)} Descargar CSV</button></div>
      <details class="metodo"><summary>Método y supuestos</summary><ul>
        <li>Tiempo puerta a puerta de la matriz modelada (${esc(perTxt())}, día laboral).</li>
        <li>Personas que llegan: salidas por estación en día laboral, promedio de 5 días de abril 2026 (agregados bip!). Aproxima la atracción de cada destino; no es empleo ni servicios.</li>
        <li>Brecha = puntos porcentuales de diferencia entre el perfil general y el perfil sin escaleras.</li>
        <li>Una estación sin ruta sin escaleras desde la calle aparece como «sin ruta», no como 0 % (desconocido no es lo mismo que inaccesible).</li></ul></details>`;
    pintarIconosLocal(el);
    el.querySelector('#ac-umbral').onchange = e => { acum.umbral = +e.target.value; pintarAcumulada(); };
    el.querySelector('#ac-oport').onchange = e => { acum.oport = e.target.value; pintarAcumulada(); };
    el.querySelector('#ac-vista').onclick = e => { const b = e.target.closest('button'); if (b) { acum.vista = b.dataset.v; pintarAcumulada(); } };
    el.querySelector('tbody').onclick = e => { const tr = e.target.closest('tr'); if (tr) { selAcum = tr.dataset.id; estado.mapa?.bip.volarA(tr.dataset.id, 12.5); detalleAcum(); } };
    el.querySelector('#ac-csv').onclick = () => descargarCSV(`accesibilidad_acumulada_${acum.umbral}min.csv`, ['estacion', 'nombre', 'general_pct', 'sin_escaleras_pct', 'brecha_pts'],
      filas.map(f => [f.id, nom(f.id), f.g?.toFixed(1), f.s?.toFixed(1), f.b?.toFixed(1)]),
      { titulo: 'Accesibilidad acumulada', config: `umbral=${acum.umbral} min; oportunidades=${acum.oport}; periodo=${$('#od-periodo').value}`, unidades: 'porcentaje del total de oportunidades; brecha en puntos', evidencia: 'MODELADO (tiempos) + OBSERVADO (personas, bip! abril 2026)', limites: ['Vacío = sin ruta sin escaleras desde la calle'] }, estado);
    acum._G = G; acum._S = S;
    detalleAcum();
  }
  function detalleAcum() {
    const el = $('#ac-sel'); if (!el || !selAcum) return;
    const g = acum._G?.[selAcum], s = acum._S?.[selAcum];
    el.innerHTML = `<div class="nota"><b>${esc(nom(selAcum))}</b>: ${g == null ? 'sin ruta' : Math.round(g) + ' %'} en perfil general · ${s == null ? 'sin ruta sin escaleras' : Math.round(s) + ' % sin escaleras'}. <button class="linklike" data-analizar-est="${esc(selAcum)}">Ver tiempos desde aquí</button> · <a href="#/estacion/${encodeURIComponent(selAcum)}">Ficha</a></div>`;
  }

  // ------------------------------------------------------------------ costo de entrar y salir
  async function pintarCostos() {
    const el = $('#an-costos');
    el.innerHTML = '<p class="muted">Cargando…</p>';
    let C;
    try { C = await costos(); } catch (e) { el.innerHTML = '<div class="vacio"><p><b>Error de datos:</b> falta <code>costos.json</code>. Ejecuta <code>python -m pipeline.catalogo</code>.</p></div>'; return; }
    const sin = estado.ctx.perfil === 'sin_escaleras';
    const F = C.estaciones;
    const t = f => (sin ? f.sin_escaleras?.entrada_s : f.normal.entrada_s);
    const hp = f => (f.entradas_dia != null && t(f) != null ? ((f.entradas_dia + f.salidas_dia) * t(f)) / 3600 : null);
    const totalHP = F.reduce((s, f) => s + (hp(f) || 0), 0);
    const totalEx = F.reduce((s, f) => s + (f.exceso_horas_dia || 0), 0);
    const ts = F.map(t).filter(x => x != null);
    // composición de la red ponderada por entradas
    const red = {}; let w = 0;
    for (const f of F) { const a = (sin ? f.sin_escaleras : f.normal)?.aporte_s; if (!a || !f.entradas_dia) continue; w += f.entradas_dia; for (const [k, v] of Object.entries(a)) red[k] = (red[k] || 0) + v * f.entradas_dia; }
    for (const k in red) red[k] /= w || 1;
    const valoresMapa = Object.fromEntries(F.map(f => [f.id, ordenCosto === 'horas' ? hp(f) : ordenCosto === 'pen' ? f.penalizacion_sin_escaleras_s ?? null : t(f) ?? null]));
    const vm = Object.values(valoresMapa).filter(x => x != null);
    estado.mapa?.colorear(valoresMapa, { min: Math.min(...vm), max: pct(0.95, vm) });
    const orden = [...F].sort((a, b) => (valoresMapa[b.id] ?? -1) - (valoresMapa[a.id] ?? -1));
    el.innerHTML = `
      <div class="block-h"><h2><i data-ico="escalera"></i> Costo de entrar y salir <span class="ev ev-mod">Modelado</span> <span class="ev ev-obs">Observado</span></h2></div>
      <p class="ayuda">Cuánto tiempo suma el diseño y la profundidad de cada estación entre la calle y el andén (perfil <b>${perfTxt()}</b>), y cuántas horas-persona representa en un día laboral.</p>
      <div class="an-kpis">
        <div class="an-kpi"><b>${mmss(mediana(ts))}</b><span>mediana acceso → andén</span></div>
        <div class="an-kpi"><b>${miles(Math.round(totalHP))}</b><span>horas-persona al día entrando y saliendo</span></div>
        <div class="an-kpi"><b>${miles(totalEx)}</b><span>horas-persona sobre una estación corta (${Math.round(C.referencia_s)} s)</span></div>
        <div class="an-kpi"><b>${C.correlacion_profundidad ?? '—'}</b><span>correlación con la profundidad</span></div>
      </div>
      <h4 class="sec">Composición de la red <span class="muted">ponderada por entradas</span></h4>
      ${barraComp(red, ELEM)}${leyendaComp(ELEM, red)}
      <div class="seg" id="co-orden" role="group" aria-label="Indicador en el mapa">
        <button data-v="horas" class="${ordenCosto === 'horas' ? 'on' : ''}" aria-pressed="${ordenCosto === 'horas'}">Horas-persona</button>
        <button data-v="tiempo" class="${ordenCosto === 'tiempo' ? 'on' : ''}" aria-pressed="${ordenCosto === 'tiempo'}">Tiempo</button>
        <button data-v="pen" class="${ordenCosto === 'pen' ? 'on' : ''}" aria-pressed="${ordenCosto === 'pen'}">Penalización sin escaleras</button>
      </div>
      <div class="escala-sec"></div><div class="escala-sec-txt"><span>menor</span><span>mayor</span></div>
      <div id="co-sel"></div>
      <div class="tabla-scroll" style="max-height:300px"><table class="tabla-an"><thead><tr><th>Estación</th><th class="n">Acceso→andén</th><th class="n">Horas/día</th><th class="n">Sin esc.</th></tr></thead><tbody>
        ${orden.map(f => `<tr data-id="${esc(f.id)}"><td>${esc(nom(f.id))}</td><td class="n">${mmss(t(f))}</td><td class="n">${hp(f) == null ? '—' : miles(Math.round(hp(f)))}</td><td class="n">${f.penalizacion_sin_escaleras_s == null ? 'sin ruta' : '+' + mmss(f.penalizacion_sin_escaleras_s)}</td></tr>`).join('')}</tbody></table></div>
      <div class="btnrow"><button class="btn sm" id="co-csv">${icono('descargar', 13)} Descargar CSV</button></div>
      <details class="metodo"><summary>Método y limitaciones</summary><p class="ayuda">${esc(C.metodo)}</p><ul>${C.limitaciones.map(l => `<li>${esc(l)}</li>`).join('')}</ul></details>`;
    pintarIconosLocal(el);
    el.querySelector('#co-orden').onclick = e => { const b = e.target.closest('button'); if (b) { ordenCosto = b.dataset.v; pintarCostos(); } };
    el.querySelector('tbody').onclick = e => { const tr = e.target.closest('tr'); if (tr) { selCosto = tr.dataset.id; estado.mapa?.bip.volarA(tr.dataset.id, 12.5); detalleCosto(); } };
    el.querySelector('#co-csv').onclick = () => descargarCSV('costo_entrar_salir.csv', ['estacion', 'nombre', 'profundidad_m', 'entrada_s', 'entrada_sin_escaleras_s', 'penalizacion_s', 'entradas_dia', 'salidas_dia', 'horas_persona_dia', 'exceso_horas_dia', ...ELEM.map(e => 'aporte_' + e[0] + '_s')],
      F.map(f => [f.id, nom(f.id), f.profundidad_m, f.normal.entrada_s, f.sin_escaleras?.entrada_s, f.penalizacion_sin_escaleras_s, f.entradas_dia, f.salidas_dia, f.horas_persona_dia, f.exceso_horas_dia, ...ELEM.map(e => f.normal.aporte_s[e[0]] ?? 0)]),
      { titulo: 'Costo de entrar y salir de las estaciones', config: `referencia=${C.referencia_s} s (percentil 10)`, unidades: 'segundos; personas/día; horas-persona/día', evidencia: C.evidencia, limites: C.limitaciones }, estado);
    detalleCosto();
    function detalleCosto() {
      const box = el.querySelector('#co-sel'); if (!selCosto) { box.innerHTML = ''; return; }
      const f = F.find(x => x.id === selCosto); if (!f) return;
      box.innerHTML = `<div class="paso"><h4>${esc(nom(f.id))} <span class="muted">${f.profundidad_m != null ? Math.abs(f.profundidad_m).toFixed(0) + ' m de profundidad' : ''}</span></h4>
        <p class="ayuda">General: <b>${mmss(f.normal.entrada_s)}</b>${f.sin_escaleras ? ` · sin escaleras: <b>${mmss(f.sin_escaleras.entrada_s)}</b>` : ' · sin ruta sin escaleras'}</p>
        ${barraComp(f.normal.aporte_s, ELEM)}${leyendaComp(ELEM, f.normal.aporte_s)}
        ${f.sin_escaleras ? `<p class="ayuda" style="margin-top:6px">Sin escaleras</p>${barraComp(f.sin_escaleras.aporte_s, ELEM)}${leyendaComp(ELEM, f.sin_escaleras.aporte_s)}` : ''}
        <div class="btnrow"><a class="btn sm" href="#/estacion/${encodeURIComponent(f.id)}">Abrir ficha</a></div></div>`;
    }
  }

  // ------------------------------------------------------------------ matriz origen–destino
  async function pintarMatriz() {
    const el = $('#an-matriz');
    el.innerHTML = '<p class="muted">Cargando…</p>';
    let D, C;
    try { [D, C] = await Promise.all([od(), odc()]); } catch (e) { el.innerHTML = '<div class="vacio"><p><b>Error de datos:</b> faltan od.json u od_componentes.json.</p></div>'; return; }
    estado.mapa?.colorear(null);
    const M = D.matrices[clave()], MC = C.matrices[clave()];
    const todos = [], sinPar = [];
    M.forEach((f, i) => f.forEach((t, j) => { if (i === j) return; if (t == null) sinPar.push([D.ids[i], D.ids[j]]); else todos.push(t); }));
    const meta = { titulo: 'Matriz origen–destino', config: `periodo=${$('#od-periodo').value}; perfil=${perfTxt()}; día laboral`, unidades: 'segundos', evidencia: 'MODELADO (tiempos programados del GTFS y pathways)', limites: ['Vacío = par no conectado para el perfil', 'Acceso y salida: mejor acceso de cada estación'] };
    el.innerHTML = `
      <div class="block-h"><h2><i data-ico="tabla"></i> Matriz origen–destino <span class="ev ev-mod">Modelado</span></h2></div>
      <p class="ayuda">Tiempo puerta a puerta entre las ${D.ids.length} estaciones, con sus componentes. Perfil <b>${perfTxt()}</b> · ${esc(perTxt())}.</p>
      <div class="an-kpis">
        <div class="an-kpi"><b>${miles(todos.length)}</b><span>pares conectados</span></div>
        <div class="an-kpi"><b>${miles(sinPar.length)}</b><span>pares sin ruta</span></div>
        <div class="an-kpi"><b>${minutos(mediana(todos))}</b><span>mediana</span></div>
        <div class="an-kpi"><b>${minutos(pct(0.9, todos))}</b><span>percentil 90</span></div>
      </div>
      <h4 class="sec">Distribución de todos los pares (min)</h4>${histograma(todos, { max: 6000 })}
      <div class="btnrow" style="flex-direction:column;align-items:stretch">
        <button class="btn" id="mx-ancho">${icono('descargar', 14)} Matriz completa (CSV, filas = origen)</button>
        <button class="btn" id="mx-largo">${icono('descargar', 14)} Pares con componentes (CSV largo)</button>
        <button class="btn ghost" id="mx-sin" ${sinPar.length ? '' : 'disabled'}>${icono('descargar', 14)} Pares sin ruta (${sinPar.length})</button>
      </div>
      ${sinPar.length ? `<details class="metodo"><summary>Ver pares sin ruta</summary><ul>${[...new Set(sinPar.map(p => p[0]))].slice(0, 40).map(o => `<li>${esc(nom(o))}: ${sinPar.filter(p => p[0] === o).length} destinos</li>`).join('')}</ul></details>` : '<p class="ayuda">Todos los pares están conectados para este perfil.</p>'}`;
    pintarIconosLocal(el);
    el.querySelector('#mx-ancho').onclick = () => descargarCSV(`matriz_od_${clave().replace('|', '_')}.csv`, ['origen \\ destino', ...D.ids], M.map((f, i) => [D.ids[i], ...f]), meta, estado);
    el.querySelector('#mx-largo').onclick = () => descargarCSV(`pares_od_${clave().replace('|', '_')}.csv`, ['origen', 'destino', 'total_s', ...COMP.map(c => c[0] + '_s'), 'n_transbordos'],
      M.flatMap((f, i) => f.map((t, j) => (i === j ? null : [D.ids[i], D.ids[j], t, ...(MC[i][j] || ['', '', '', '', '', ''])])).filter(Boolean)), meta, estado);
    el.querySelector('#mx-sin').onclick = () => descargarCSV(`pares_sin_ruta_${clave().replace('|', '_')}.csv`, ['origen', 'destino'], sinPar, meta, estado);
  }

  function pintarIconosLocal(el) { el.querySelectorAll('i[data-ico]').forEach(i => (i.outerHTML = icono(i.dataset.ico, 16))); }

  return {
    init() {},
    async activar(on, { herramienta, q } = {}) {
      activo = on;
      if (!on) { estado.mapa?.colorear(null); return; }
      mostrar(herramienta || herr);
      if (herr === 'tiempos') {
        const o = q?.get?.('o');
        if (o) await activarOD(o);
        else if (estado.od) await activarOD(estado.od.origen);
        else await activarOD(null);
      }
      if (herr === 'acumulada') await pintarAcumulada();
      if (herr === 'costos') await pintarCostos();
      if (herr === 'matriz') await pintarMatriz();
    },
    contexto() {
      if (!activo) return;
      if (herr === 'acumulada') pintarAcumulada();
      if (herr === 'costos') pintarCostos();
      if (herr === 'matriz') pintarMatriz();
    },
    tiempos,
    seleccionar(id) {
      if (herr === 'tiempos') { if (estado.od && estado.od.origen !== id) par(estado.od.origen, id); else activarOD(id); }
      if (herr === 'acumulada') { selAcum = id; detalleAcum(); }
      if (herr === 'costos') { selCosto = id; pintarCostos(); }
    },
    popup(id) {
      if (herr === 'tiempos') return estado.od ? (estado.od.origen === id ? '<div class="cta">Origen del análisis</div>' : '<div class="cta">Clic: desglose del viaje desde el origen →</div>') : '<div class="cta">Clic: usar como origen →</div>';
      if (herr === 'costos' && COST) { const f = COST.estaciones.find(x => x.id === id); return f ? `<div class="cta">Acceso → andén ${mmss(f.normal.entrada_s)} · ${miles(f.horas_persona_dia || 0)} h-persona/día</div>` : ''; }
      if (herr === 'acumulada' && acum._G) return `<div class="cta">${acum._G[id] == null ? 'sin ruta' : Math.round(acum._G[id]) + ' %'} en ${acum.umbral} min · sin escaleras ${acum._S[id] == null ? 'sin ruta' : Math.round(acum._S[id]) + ' %'}</div>`;
      return '';
    },
  };
}
