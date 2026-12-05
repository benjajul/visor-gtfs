// Orquestación: carga de datos, navegación (#/estacion/ID), paneles.
import { crearMapa } from './mapa.js';
import { Visor3D } from './estacion3d.js';
import { construirGrafo, rutaMasCorta } from './grafo.js';
import { COLOR_CAT, COLOR_MODO, NOMBRE_CAT, NOMBRE_MODO, ACC_TXT, lineBadge, fmt, esc } from './estilos.js';
import { icono, pintarIconos } from './iconos.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

const estado = { red: null, mapa: null, visor: null, est: null, grafo: null, cache: new Map(), filtroAcc: '', filtroLinea: '', orden: 'nombre' };
window.pathways = estado; // acceso desde la consola del navegador (depuración)

function cargando(on) { $('#loading').hidden = !on; }

async function getJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
}

// =================================================================== RED
function kpisRed() {
  const E = estado.red.estaciones;
  const sum = k => E.reduce((s, e) => s + (e.metricas[k] || 0), 0);
  const acc = { completa: 0, parcial: 0, otra: 0 };
  for (const e of E) acc[e.metricas.accesibilidad in acc ? e.metricas.accesibilidad : 'otra']++;
  const obs = E.reduce((s, e) => s + (e.metricas.problemas.error + e.metricas.problemas.aviso), 0);
  const pc = v => ((v / E.length) * 100).toFixed(0);
  $('#kpis-red').innerHTML = `
    <div class="kpi"><b>${E.length}</b><span>Estaciones</span></div>
    <div class="kpi"><b>${fmt.n(sum('nodos'))}</b><span>Nodos</span></div>
    <div class="kpi"><b>${fmt.n(sum('arcos'))}</b><span>Arcos</span></div>
    <div class="kpi"><b>${sum('ascensores')}</b><span>Ascensores</span></div>
    <div class="kpi"><b>${sum('mecanicas')}</b><span>Esc. mecánicas</span></div>
    <div class="kpi"><b>${obs}</b><span>Observaciones</span></div>
    <div class="kpi wide" title="Ruta sin escaleras desde un acceso hasta todas las zonas de embarque, en ambos sentidos">
      <span style="width:84px">Accesibilidad</span>
      <div class="bar"><i style="width:${pc(acc.completa)}%;background:var(--ok)"></i><i style="width:${pc(acc.parcial)}%;background:var(--warn)"></i><i style="width:${pc(acc.otra)}%;background:var(--err)"></i></div>
      <b style="font-size:13px">${pc(acc.completa)}%</b>
    </div>`;
}

function listaEstaciones() {
  const { red, filtroAcc, filtroLinea, orden } = estado;
  let E = red.estaciones.filter(e => {
    if (filtroLinea && !e.lineas.includes(filtroLinea)) return false;
    if (filtroAcc === 'problemas') return e.metricas.problemas.error + e.metricas.problemas.aviso > 0;
    if (filtroAcc) return e.metricas.accesibilidad === filtroAcc;
    return true;
  });
  const key = {
    nombre: e => e.nombre, nodos: e => -e.metricas.nodos, profundidad: e => e.metricas.profundidad_m,
    niveles: e => -e.metricas.niveles, problemas: e => -(e.metricas.problemas.error * 100 + e.metricas.problemas.aviso),
    criticos: e => -((e.metricas.criticos || 0) * 100 + (e.metricas.ascensores || 0)),
  }[orden];
  E = E.slice().sort((a, b) => { const ka = key(a), kb = key(b); return typeof ka === 'string' ? ka.localeCompare(kb, 'es') : ka - kb; });
  $('#lista-est').innerHTML = E.map(e => {
    const m = e.metricas;
    const acc = m.accesibilidad === 'completa' ? 'completa' : m.accesibilidad === 'parcial' ? 'parcial' : 'sin';
    const obs = m.problemas.error + m.problemas.aviso;
    return `<li data-id="${esc(e.id)}">
      <span class="lineas">${e.lineas.map(l => lineBadge(l, red.lineas)).join('')}</span>
      <div><div class="nm">${esc(e.nombre)}</div>
        <div class="sub">${m.niveles} niveles · ${Math.abs(m.profundidad_m) < 0.5 && m.altura_m > 0 ? `+${fmt.m(m.altura_m)} (elevada)` : fmt.m(Math.abs(m.profundidad_m))} · ${m.nodos} nodos${m.criticos ? ` · ${m.criticos} críticos ♿` : ''}${obs ? ` · ${obs} obs.` : ''}</div></div>
      <span class="est-acc ${acc}" title="${ACC_TXT[m.accesibilidad] || ''}">${icono(acc === 'completa' ? 'ok' : acc === 'parcial' ? 'parcial' : 'no', 17)}<span class="sr">${ACC_TXT[m.accesibilidad] || ''}</span></span></li>`;
  }).join('');
  estado.mapa?.filtrar(filtroAcc || filtroLinea ? new Set(E.map(e => e.id)) : null);
}

function initRed() {
  const red = estado.red;
  $('#feed-info').textContent = `Metro de Santiago · GTFS ${red.feed.version || ''} · vigente ${red.feed.inicio || ''}–${red.feed.fin || ''}`;
  const sel = $('#filtro-linea');
  for (const l of red.lineas) sel.insertAdjacentHTML('beforeend', `<option value="${l.id}">${l.nombre}</option>`);
  sel.onchange = () => { estado.filtroLinea = sel.value; listaEstaciones(); };
  $('#orden').onchange = e => { estado.orden = e.target.value; listaEstaciones(); };
  $$('#filtro-acc .chip').forEach(b => (b.onclick = () => {
    $$('#filtro-acc .chip').forEach(x => x.classList.toggle('on', x === b));
    estado.filtroAcc = b.dataset.v; listaEstaciones();
  }));
  $('#lista-est').addEventListener('click', e => { const li = e.target.closest('li'); if (li) irA(li.dataset.id); });
  $('#lista-est').addEventListener('mouseover', e => { const li = e.target.closest('li'); if (li && estado.vista === 'red') estado.mapa?.volarA(li.dataset.id); });
  $('#map-legend').innerHTML = `<div class="t">Líneas</div>` + red.lineas.map(l => `<div class="row"><span class="sw" style="background:${l.color}"></span>${l.nombre}</div>`).join('') +
    `<div class="row"><span class="dot" style="background:#2ecc71"></span>Accesos (zoom ≥ 15)</div>` +
    `<div class="t">Accesibilidad (lista)</div>` +
    `<div class="row"><span class="est-acc completa">${icono('ok', 14)}</span>Ruta sin escaleras completa</div>` +
    `<div class="row"><span class="est-acc parcial">${icono('parcial', 14)}</span>Parcial</div>` +
    `<div class="row"><span class="est-acc sin">${icono('no', 14)}</span>Sin ruta sin escaleras</div>`;
  kpisRed();
  listaEstaciones();
  initBuscador();
}

function initBuscador() {
  const inp = $('#buscar'), ul = $('#buscar-res');
  const norm = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  let idx = 0, res = [];
  const pintar = () => {
    ul.innerHTML = res.map((e, i) => `<li data-id="${esc(e.id)}" class="${i === idx ? 'sel' : ''}"><span>${esc(e.nombre)}</span><span class="lineas">${e.lineas.map(l => lineBadge(l, estado.red.lineas)).join('')}</span></li>`).join('');
    ul.hidden = !res.length;
  };
  inp.addEventListener('input', () => {
    const q = norm(inp.value.trim());
    res = q ? estado.red.estaciones.filter(e => norm(e.nombre).includes(q) || norm(e.id).includes(q)).slice(0, 12) : [];
    idx = 0; pintar();
  });
  inp.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { idx = Math.min(idx + 1, res.length - 1); pintar(); e.preventDefault(); }
    if (e.key === 'ArrowUp') { idx = Math.max(idx - 1, 0); pintar(); e.preventDefault(); }
    if (e.key === 'Enter' && res[idx]) { irA(res[idx].id); inp.value = ''; res = []; pintar(); inp.blur(); }
    if (e.key === 'Escape') { res = []; pintar(); inp.blur(); }
  });
  ul.addEventListener('mousedown', e => { const li = e.target.closest('li'); if (li) { irA(li.dataset.id); inp.value = ''; res = []; pintar(); } });
  inp.addEventListener('blur', () => setTimeout(() => (ul.hidden = true), 150));
}

// =================================================================== ESTACIÓN
function irA(id) { location.hash = id ? `#/estacion/${encodeURIComponent(id)}` : '#/'; }

async function abrirEstacion(id) {
  cargando(true);
  try {
    let est = estado.cache.get(id);
    if (!est) { est = await getJSON(`data/estaciones/${encodeURIComponent(id)}.json`); estado.cache.set(id, est); }
    estado.est = est;
    estado.grafo = construirGrafo(est);
    mostrarVista('est');
    if (!estado.visor) {
      estado.visor = new Visor3D($('#escena'), $('#tip'));
      estado.visor.onSelect = sel => inspector(sel);
      window.visor3d = estado.visor;   // acceso desde la consola del navegador (depuración)
      initControlesEstacion();
    }
    estado.visor.resize();
    estado.visor.cargar(est, estado.red.lineas);
    panelEstacion();
    panelEsquema();
    panelViaje();
    inspector(null);
    $('#crumbs').innerHTML = `<a data-go="red">Red</a> <span>›</span> <span>${esc(est.nombre)}</span>`;
  } catch (e) {
    console.error(e);
    alert(`No se pudo abrir la estación ${id}: ${e.message}`);
    irA(null);
  } finally { cargando(false); }
}

function mostrarVista(v) {
  estado.vista = v;
  $('#vista-red').hidden = v !== 'red';
  $('#vista-est').hidden = v !== 'est';
  if (v === 'red') { $('#crumbs').innerHTML = ''; setTimeout(() => estado.mapa?.redimensionar(), 0); }
}

function panelEstacion() {
  const est = estado.est, m = est.metricas, red = estado.red;
  const t = m.tiempo_acceso_anden_s;
  $('#est-head').innerHTML = `
    <div class="lineas">${est.lineas.map(l => lineBadge(l, red.lineas)).join('')}</div>
    <h2>${esc(est.nombre)}</h2>
    <div class="meta">ID <code>${esc(est.id)}</code> · ${ACC_TXT[m.accesibilidad] || m.accesibilidad}${t ? ` · acceso→andén ${fmt.s(t.min)}–${fmt.s(t.max)}` : ''}</div>
    <div class="kpis">
      <div class="kpi"><b>${m.niveles}</b><span>Niveles</span></div>
      ${Math.abs(m.profundidad_m) < 0.5 && m.altura_m > 0
        ? `<div class="kpi" title="Estación sobre nivel de calle"><b>+${fmt.n(m.altura_m)}</b><span>Altura m</span></div>`
        : `<div class="kpi"><b>${fmt.n(Math.abs(m.profundidad_m))}</b><span>Prof. m</span></div>`}
      <div class="kpi"><b>${m.nodos}</b><span>Nodos</span></div>
      <div class="kpi"><b>${m.arcos}</b><span>Arcos</span></div>
      <div class="kpi"><b>${m.accesos}</b><span>Accesos</span></div>
      <div class="kpi"><b>${m.ascensores}</b><span>Ascens.</span></div>
      <div class="kpi"><b>${m.mecanicas}</b><span>Mecán.</span></div>
      <div class="kpi"><b>${m.escaleras}</b><span>Escaleras</span></div>
      <div class="kpi" title="Equipos sin respaldo en la ruta accesible (ascensores, puertas PMR, rampas)"><b style="color:${m.criticos ? 'var(--warn)' : 'var(--ok)'}">${m.criticos ?? 0}</b><span>Críticos ♿</span></div>
    </div>`;

  // niveles
  const v = estado.visor;
  $('#niveles').innerHTML = est.niveles.map(l => `
    <li data-id="${esc(l.id)}" title="Clic: mostrar/ocultar · Doble clic: aislar nivel">
      <span class="sw" style="background:${v.colorNivel[l.id]}"></span>
      <span>${esc(l.nombre)}<br><span class="z">${esc(l.id)} · index ${l.index} · ${l.nodos} nodos</span></span>
      <span class="z">${l.z > 0 ? '+' : ''}${l.z.toFixed(1)} m</span></li>`).join('');

  // modos presentes
  const presentes = new Set(est.arcos.map(a => a.modo));
  $('#toggles-modo').innerHTML = Object.entries(NOMBRE_MODO).filter(([k]) => presentes.has(+k)).map(([k, n]) =>
    `<label><input type="checkbox" data-modo="${k}" ${v.modosVisibles.has(+k) ? 'checked' : ''}><span class="sw" style="background:${COLOR_MODO[k]}"></span>${n}</label>`).join('');

  // leyenda 3D
  const cats = new Set(est.nodos.map(n => n.cat));
  $('#legend3d').innerHTML = `<div class="t">Nodos</div>` +
    Object.entries(NOMBRE_CAT).filter(([k]) => cats.has(k) && k !== 'anden').map(([k, n]) => `<div class="row"><span class="nd" style="background:${COLOR_CAT[k]}"></span>${n}</div>`).join('') +
    `<div class="t">Arcos</div>` +
    Object.entries(NOMBRE_MODO).filter(([k]) => presentes.has(+k)).map(([k, n]) => `<div class="row"><span class="sw" style="background:${COLOR_MODO[k]}"></span>${n}</div>`).join('');

  // rutas
  const nodo = id => est.nodos.find(n => n.id === id);
  const accesos = est.nodos.filter(n => n.lt === 2);
  const destinos = est.nodos.filter(n => n.lt === 4);
  const opt = n => `<option value="${esc(n.id)}">${esc(n.nombre || n.etiqueta)} — ${esc(n.id)}</option>`;
  const grupoAnden = {};
  for (const d of destinos) (grupoAnden[d.anden] ||= []).push(d);
  const optsDest = Object.entries(grupoAnden).map(([p, ds]) => {
    const a = est.andenes.find(x => x.id === p);
    return `<option value="@${esc(p)}">▸ Cualquier zona — ${esc(a?.nombre || p)}</option>` + ds.map(opt).join('');
  }).join('');
  const optsTodos = `<optgroup label="Accesos">${accesos.map(opt).join('')}</optgroup><optgroup label="Andenes">${optsDest}</optgroup>`;
  $('#ruta-o').innerHTML = optsTodos;
  $('#ruta-d').innerHTML = `<optgroup label="Andenes">${optsDest}</optgroup><optgroup label="Accesos">${accesos.map(opt).join('')}</optgroup><option value="@@acc">▸ Cualquier acceso (salida)</option>`;
  $('#ruta-res').innerHTML = '';

  // matriz de accesibilidad
  const acc = est.accesibilidad;
  const filas = Object.entries(acc);
  const ic = b => (b ? '<span class="ok">✓</span>' : '<span class="no">✕</span>');
  $('#acc-matriz').innerHTML = filas.length ? `<table class="matriz"><tr><th>Zona de embarque</th><th>Entrar</th><th>Salir</th><th title="Sin escaleras">♿ Ent.</th><th title="Sin escaleras">♿ Sal.</th></tr>` +
    filas.map(([id, v]) => `<tr><td title="${esc(id)}">${esc((nodo(id)?.nombre || id).replace(/^Punto |^Zona de embarque /, ''))}</td><td class="c">${ic(v.entrada)}</td><td class="c">${ic(v.salida)}</td><td class="c">${ic(v.entrada_sin_escaleras)}</td><td class="c">${ic(v.salida_sin_escaleras)}</td></tr>`).join('') + '</table>'
    : '<p class="muted">Sin zonas de embarque.</p>';

  // equipos críticos
  const crit = est.criticos || [];
  const nomAnden = id => { const a = est.andenes.find(x => x.id === id); return a ? `${a.linea} vía ${a.via ?? ''}` : id; };
  $('#acc-criticos').innerHTML = crit.length ? crit.map(c => `
    <li data-arco="${esc(c.arcos[0])}" title="${esc(c.arcos.join(', '))}">
      <b>${esc(c.equipo)}</b> <span class="muted">${esc(c.tipo)}</span>
      <span class="cnt">${c.andenes_afectados}/${c.total_andenes} andenes</span>
      <div class="muted">${c.afecta.map(x => `${esc(nomAnden(x.anden))}: ${x.sentido.join(' y ')}`).join(' · ')}</div>
    </li>`).join('')
    : `<p class="muted">${m.accesibilidad === 'completa' ? 'Todos los andenes tienen ruta accesible alternativa: ningún equipo es único. ✓' : 'Sin ruta accesible completa: no se evalúa respaldo.'}</p>`;

  // calidad
  const q = est.calidad;
  const ord = { error: 0, aviso: 1, info: 2 };
  $('#qa-badge').textContent = q.filter(x => x.severidad !== 'info').length || q.length || '';
  $('#qa-lista').innerHTML = q.length ? q.slice().sort((a, b) => ord[a.severidad] - ord[b.severidad])
    .map(x => `<li class="${x.severidad}" data-sev="${x.severidad}" data-ref="${esc(x.ref || '')}"><span class="sev">${icono(x.severidad === 'error' ? 'no' : x.severidad === 'aviso' ? 'alerta' : 'info', 13)} ${x.severidad.toUpperCase()}</span> · ${esc(x.mensaje)}</li>`).join('')
    : '<p class="muted">Sin observaciones. ✓</p>';
  $$('#qa-filtro .chip').forEach(x => x.classList.toggle('on', x.dataset.v === ''));
}

function initControlesEstacion() {
  const v = estado.visor;
  $$('.tab').forEach(t => (t.onclick = () => {
    $$('.tab').forEach(x => x.classList.toggle('on', x === t));
    $$('.tabpane').forEach(p => (p.hidden = p.dataset.pane !== t.dataset.tab));
  }));
  let clickT = null;
  $('#niveles').addEventListener('click', e => {
    const li = e.target.closest('li'); if (!li) return;
    clearTimeout(clickT);
    clickT = setTimeout(() => { v.toggleNivel(li.dataset.id); pintarNiveles(); }, 220);
  });
  $('#niveles').addEventListener('dblclick', e => {
    const li = e.target.closest('li'); if (!li) return;
    clearTimeout(clickT); v.soloNivel(li.dataset.id); pintarNiveles();
  });
  $('#toggles-modo').addEventListener('change', e => { const m = +e.target.dataset.modo; if (m) v.setModo(m, e.target.checked); });
  $('#vexag').oninput = e => { $('#vexag-o').textContent = `${e.target.value}×`; v.setVex(+e.target.value); };
  $('#chk-etiquetas').onchange = e => v.setOpt('etiquetas', e.target.checked);
  $('#chk-flujo').onchange = e => v.setOpt('flujo', e.target.checked);
  $('#chk-mapa').onchange = e => v.setOpt('mapa', e.target.checked);
  $('#chk-losas').onchange = e => v.setOpt('losas', e.target.checked);
  $('#chk-criticos').onchange = e => v.setOpt('criticos', e.target.checked);
  $('#chk-edificios').onchange = e => v.setOpt('edificios', e.target.checked);
  $('#chk-buses').onchange = e => v.setOpt('buses', e.target.checked);
  $('#chk-transito').onchange = e => v.setOpt('transito', e.target.checked);
  $('#v-periodo').onchange = () => { estado.visor?.setPeriodo($('#v-periodo').value); pintarViaje(); };
  $('#v-acc').onchange = () => pintarViaje();
  $('#v-ver-mapa').onclick = () => { const id = estado.est.id; irA(null); setTimeout(() => activarOD(id), 50); };
  $('#acc-criticos').addEventListener('click', e => {
    const li = e.target.closest('li'); if (!li) return;
    if (!v.opts.criticos) { $('#chk-criticos').checked = true; v.setOpt('criticos', true); }
    v.seleccionar('arco', li.dataset.arco, { enfocar: true });
  });
  $('#btn-encuadre').onclick = () => v.encuadrar('iso');
  $('#btn-planta').onclick = () => v.encuadrar('planta');
  $('#btn-corte').onclick = () => v.encuadrar('corte');
  $('#btn-png').onclick = () => v.png(`pathways_${estado.est.id}`);
  $('#btn-ruta').onclick = calcularRuta;
  $('#btn-ruta-inv').onclick = () => {
    const o = $('#ruta-o'), d = $('#ruta-d');
    const ov = o.value, dv = d.value;
    if (dv.startsWith('@')) return;
    o.value = dv; if ([...d.options].some(x => x.value === ov)) d.value = ov;
    calcularRuta();
  };
  $('#btn-ruta-x').onclick = () => { v.marcarRuta(null); $('#ruta-res').innerHTML = ''; };
  $('#ruta-acc').onchange = () => { if ($('#ruta-res').innerHTML) calcularRuta(); };
  $$('#qa-filtro .chip').forEach(b => (b.onclick = () => {
    $$('#qa-filtro .chip').forEach(x => x.classList.toggle('on', x === b));
    $$('#qa-lista li').forEach(li => (li.hidden = !!b.dataset.v && li.dataset.sev !== b.dataset.v));
  }));
  $('#qa-lista').addEventListener('click', e => {
    const li = e.target.closest('li'); if (!li || !li.dataset.ref) return;
    const ref = li.dataset.ref;
    const kind = estado.est.arcos.some(a => a.id === ref) ? 'arco' : 'nodo';
    v.seleccionar(kind, ref, { enfocar: true });
  });
  $('#insp-x').onclick = () => v.seleccionar(null, null);
  $('#inspector').addEventListener('click', e => {
    const accion = e.target.closest('[data-accion]');
    if (accion) {
      const { accion: a, valor } = accion.dataset;
      if (a === 'copiar') navigator.clipboard?.writeText(valor).then(() => { accion.lastChild.textContent = ' Copiado'; setTimeout(() => (accion.lastChild.textContent = ' Copiar ID'), 1200); });
      if (a === 'ubicar' && v.sel) v.seleccionar(v.sel.kind, v.sel.id, { enfocar: true });
      return;
    }
    const it = e.target.closest('[data-k]'); if (!it) return;
    v.seleccionar(it.dataset.k, it.dataset.id, { enfocar: true });
  });
}

function pintarNiveles() {
  const v = estado.visor;
  $$('#niveles li').forEach(li => {
    li.classList.toggle('off', !v._nivelVisible(li.dataset.id));
    li.classList.toggle('solo', v.nivelSolo === li.dataset.id);
  });
}

function calcularRuta() {
  const est = estado.est;
  const o = $('#ruta-o').value, d = $('#ruta-d').value;
  let dest;
  if (d === '@@acc') dest = new Set(est.nodos.filter(n => n.lt === 2).map(n => n.id));
  else if (d.startsWith('@')) dest = new Set(est.nodos.filter(n => n.anden === d.slice(1)).map(n => n.id));
  else dest = d;
  const evitar = $('#ruta-acc').checked ? new Set([2, 4]) : new Set();
  const r = rutaMasCorta(estado.grafo, o, dest, evitar);
  const N = Object.fromEntries(est.nodos.map(n => [n.id, n]));
  const box = $('#ruta-res');
  if (!r) {
    estado.visor.marcarRuta(null);
    box.innerHTML = `<p class="err">No existe ruta${evitar.size ? ' accesible (sin escaleras)' : ''} entre estos puntos respetando el sentido de los arcos.</p>`;
    return;
  }
  estado.visor.marcarRuta(r);
  const largo = r.pasos.reduce((s, p) => s + (p.arco.largo || 0), 0);
  const cuenta = {};
  for (const p of r.pasos) cuenta[p.arco.modo] = (cuenta[p.arco.modo] || 0) + 1;
  const zs = r.pasos.map(p => N[p.a].z).concat(N[o].z);
  box.innerHTML = `
    <div class="tot"><div><b>${fmt.s(r.tiempo)}</b><span class="muted">tiempo</span></div><div><b>${r.pasos.length}</b><span class="muted">tramos</span></div><div><b>${fmt.n(largo)} m</b><span class="muted">caminata</span></div><div><b>${fmt.n(Math.max(...zs) - Math.min(...zs))} m</b><span class="muted">desnivel</span></div></div>
    <div class="muted" style="margin-bottom:6px">${Object.entries(cuenta).map(([m, c]) => `${c}× ${NOMBRE_MODO[m]}`).join(' · ')}</div>
    <ol>${r.pasos.map(p => `<li><b>${esc(p.arco.info.tipo)}</b> → ${esc(N[p.a].nombre || N[p.a].etiqueta)} <span class="muted">(${fmt.s(p.arco.tiempo ?? 0)})</span></li>`).join('')}</ol>`;
}

function inspector(sel) {
  const panel = $('#inspector'), body = $('#insp-body');
  if (!sel || !estado.est) { panel.hidden = true; estado.visor?.resize(); return; }
  const est = estado.est;
  const N = Object.fromEntries(est.nodos.map(n => [n.id, n]));
  const nivelNom = id => est.niveles.find(l => l.id === id)?.nombre || id;
  const fila = (k, v) => (v == null || v === '' ? '' : `<tr><td>${k}</td><td>${v}</td></tr>`);
  const ATR = { acceso: 'Acceso asociado', via: 'Vía', orientacion: 'Orientación', extremo: 'Extremo', variante: 'Variante', elemento: 'Elemento físico', linea: 'Línea', numero: 'N°', posicion: 'Posición en andén', combinacion: 'Combinación', conecta: 'Conecta con' };
  const acciones = id => `<div class="acciones">
      <button class="btn" data-accion="ubicar">${icono('ubicar', 14)} Ubicar en el modelo</button>
      <button class="btn" data-accion="copiar" data-valor="${esc(id)}">${icono('copiar', 14)} Copiar ID</button></div>`;
  const obs = id => {
    const q = (est.calidad || []).filter(x => x.ref === id);
    return q.length ? `<details open><summary>Observaciones (${q.length})</summary><ul class="qa">${q.map(x => `<li class="${x.severidad}"><span class="sev">${x.severidad.toUpperCase()}</span> · ${esc(x.mensaje)}</li>`).join('')}</ul></details>` : '';
  };
  let html = '';
  if (sel.kind === 'nodo') {
    const n = N[sel.id];
    const arcs = est.arcos.filter(a => a.de === n.id || a.a === n.id);
    const wb = ['Sin información de accesibilidad', 'Accesible (wheelchair_boarding = 1)', 'No accesible (wheelchair_boarding = 2)'][n.wb] || '';
    html = `<div class="insp"><div class="insp-tipo" style="color:${COLOR_CAT[n.cat]}">${NOMBRE_CAT[n.cat] || n.cat}</div>
      <h2>${esc(n.nombre || n.etiqueta)}</h2><div class="id">${esc(n.id)}</div>
      <table>
        ${fila('Nivel', esc(nivelNom(n.nivel)))}
        ${fila('Cota', `${n.z.toFixed(1)} m`)}
        ${fila('Andén', n.anden ? esc(n.anden) : null)}
      </table>
      ${n.wb ? `<div class="estado ${n.wb === 1 ? 'ok' : 'no'}">${icono(n.wb === 1 ? 'ok' : 'no', 14)} ${wb}</div>` : ''}
      ${acciones(n.id)}
      ${obs(n.id)}
      <details open><summary>Arcos conectados (${arcs.length})</summary>
      <ul>${arcs.map(a => {
        const otro = a.de === n.id ? a.a : a.de;
        const flecha = a.bidir ? '↔' : a.de === n.id ? '→' : '←';
        return `<li data-k="arco" data-id="${esc(a.id)}"><span class="sw" style="background:${COLOR_MODO[a.modo]}"></span><span>${flecha} ${esc(N[otro]?.nombre || N[otro]?.etiqueta || otro)}<br><span class="muted">${esc(a.info.tipo)} · ${esc(a.id)}</span></span></li>`;
      }).join('')}</ul></details>
      <details><summary>Atributos GTFS y decodificación</summary>
      <table>
        ${fila('Etiqueta decodificada', esc(n.etiqueta))}
        ${fila('location_type', `${n.lt} · ${['Andén', 'Estación', 'Acceso', 'Nodo genérico', 'Zona de embarque'][n.lt]}`)}
        ${Object.entries(n.attrs).filter(([k]) => k !== 'codigo').map(([k, v]) => fila(ATR[k] || k, esc(v === true ? 'sí' : v))).join('')}
        ${fila('wheelchair_boarding', ['0 · sin info', '1 · accesible', '2 · no accesible'][n.wb])}
        ${fila('Coordenada', n.geo ? `${n.geo[0].toFixed(6)}, ${n.geo[1].toFixed(6)}` : '<span class="muted">sin coordenada (posición inferida)</span>')}
      </table></details></div>`;
  } else if (sel.kind === 'arco') {
    const a = est.arcos.find(x => x.id === sel.id);
    const nd = id => `<a data-k="nodo" data-id="${esc(id)}" style="color:var(--accent);cursor:pointer">${esc(N[id]?.nombre || N[id]?.etiqueta || id)}</a>`;
    html = `<div class="insp"><div class="insp-tipo" style="color:${COLOR_MODO[a.modo]}">${NOMBRE_MODO[a.modo]}</div>
      <h2>${esc(a.info.tipo)}</h2><div class="id">${esc(a.id)}</div>
      <table>
        ${fila('Desde', nd(a.de))}
        ${fila('Hasta', nd(a.a))}
        ${fila('Sentido', a.bidir ? 'Bidireccional ↔' : 'Unidireccional →')}
        ${fila('Tiempo', a.tiempo != null ? fmt.s(a.tiempo) : null)}
        ${fila('Largo', a.largo != null ? fmt.m(a.largo) : null)}
        ${fila('Desnivel', fmt.m(Math.abs(N[a.a].z - N[a.de].z)))}
      </table>
      ${acciones(a.id)}
      ${obs(a.id)}
      <details><summary>Atributos GTFS y decodificación</summary>
      <table>
        ${fila('pathway_mode', `${a.modo} · ${NOMBRE_MODO[a.modo]}`)}
        ${fila('is_bidirectional', a.bidir ? '1' : '0')}
        ${fila('length', a.largo != null ? fmt.m(a.largo) : null)}
        ${fila('traversal_time', a.tiempo != null ? `${a.tiempo} s` : null)}
        ${fila('stair_count', a.peldanos != null ? `${a.peldanos} ${a.peldanos > 0 ? '(sube)' : '(baja)'}` : null)}
        ${fila('max_slope', a.pendiente)}
        ${fila('min_width', a.ancho != null ? fmt.m(a.ancho) : null)}
        ${Object.entries(a.info).filter(([k]) => !['codigo', 'modo', 'tipo'].includes(k)).map(([k, v]) => fila(ATR[k] || k, esc(v))).join('')}
      </table></details></div>`;
  } else if (sel.kind === 'anden') {
    const an = est.andenes.find(x => x.id === sel.id);
    const bas = est.nodos.filter(n => n.anden === an.id);
    const fuente = { calle: 'según la avenida (trazados de bus)', trazado: 'según el trazado (shapes.txt)', manual: 'manual (ejes_manuales.csv)' }[an.eje_fuente] || 'shapes.txt';
    html = `<div class="insp"><div class="insp-tipo" style="color:${estado.red.lineas.find(l => l.id === an.linea)?.color}">Andén · ${an.linea}</div>
      <h2>${esc(an.nombre)}</h2><div class="id">${esc(an.id)}</div>
      <table>${fila('Línea', an.linea)}${fila('Vía', an.via)}${fila('Nivel', esc(nivelNom(an.nivel)))}${fila('Cota', `${an.z.toFixed(1)} m`)}</table>
      ${acciones(an.id)}
      ${obs(an.id)}
      <details open><summary>Zonas de embarque (${bas.length})</summary>
      <ul>${bas.map(b => `<li data-k="nodo" data-id="${esc(b.id)}"><span class="sw" style="background:${COLOR_CAT.embarque}"></span>${esc(b.nombre)}</li>`).join('')}</ul></details>
      <details><summary>Geometría</summary>
      <table>${fila('Orientación del eje', `${(Math.atan2(an.eje[0], an.eje[1]) * 180 / Math.PI).toFixed(0)}°`)}${fila('Fuente de la orientación', fuente)}${fila('Largo dibujado', fmt.m(an.largo))}</table></details></div>`;
  }
  body.innerHTML = html;
  const wasHidden = panel.hidden;
  panel.hidden = false;
  if (wasHidden) estado.visor?.resize();
}

// =================================================================== router
async function router() {
  const m = location.hash.match(/^#\/estacion\/(.+)$/);
  if (m) await abrirEstacion(decodeURIComponent(m[1]));
  else { mostrarVista('red'); estado.visor?.seleccionar(null, null); }
}

document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && estado.vista === 'est' && document.activeElement.tagName !== 'INPUT') irA(null);
});
document.addEventListener('click', e => { if (e.target.closest('[data-go="red"]')) irA(null); });

// =================================================================== preferencias de interfaz
function initInterfaz() {
  pintarIconos();
  const btnT = $('#btn-tema');
  const pintarBtnTema = () => {
    const t = document.documentElement.dataset.tema;
    btnT.innerHTML = icono(t === 'oscuro' ? 'sol' : 'luna', 18);
    btnT.title = t === 'oscuro' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro';
  };
  pintarBtnTema();
  btnT.onclick = () => {
    const t = document.documentElement.dataset.tema === 'oscuro' ? 'claro' : 'oscuro';
    document.documentElement.dataset.tema = t;
    try { localStorage.setItem('tema', t); } catch (e) { /* sin almacenamiento */ }
    pintarBtnTema();
    estado.mapa?.setTema(t);
    estado.visor?.setTema(t);
  };
  const btnP = $('#btn-panel');
  const aplicarPanel = oculto => {
    document.body.classList.toggle('panel-oculto', oculto);
    btnP.innerHTML = icono(oculto ? 'panel_abrir' : 'panel', 18);
    btnP.setAttribute('aria-pressed', String(oculto));
    setTimeout(() => { estado.mapa?.redimensionar(); estado.visor?.resize(); }, 0);
  };
  btnP.onclick = () => {
    const oculto = !document.body.classList.contains('panel-oculto');
    try { sessionStorage.setItem('panelOculto', oculto ? '1' : ''); } catch (e) { /* */ }
    aplicarPanel(oculto);
  };
  let oculto = false;
  try { oculto = sessionStorage.getItem('panelOculto') === '1'; } catch (e) { /* */ }
  aplicarPanel(oculto);
  // grupos de capas: recordar cuáles están abiertos
  let grupos = {};
  try { grupos = JSON.parse(localStorage.getItem('gruposCapas') || '{}'); } catch (e) { /* */ }
  $$('details.grupo').forEach(d => {
    if (d.dataset.grupo in grupos) d.open = grupos[d.dataset.grupo];
    d.addEventListener('toggle', () => {
      grupos[d.dataset.grupo] = d.open;
      try { localStorage.setItem('gruposCapas', JSON.stringify(grupos)); } catch (e) { /* */ }
    });
  });
}

(async function main() {
  initInterfaz();
  cargando(true);
  try {
    estado.red = await getJSON('data/red.json');
  } catch (e) {
    cargando(false);
    document.body.insertAdjacentHTML('beforeend', `<div class="loading"><div style="max-width:520px;text-align:center">
      <h2>No se encontraron los datos</h2><p class="muted">Ejecuta <code>python -m pipeline.build</code> en la carpeta del proyecto y abre el visor con <code>python serve.py</code> (no abras el archivo directamente con doble clic).</p></div></div>`);
    return;
  }
  initRed();
  initOD();
  mostrarVista('red');
  estado.mapa = await crearMapa('mapa', estado.red, { onSelect: id => irA(id), tiempoDe: id => estado.od?.tiempos?.[id] });
  cargando(false);
  window.addEventListener('hashchange', router);
  await router();
})();

// =================================================================== esquemas oficiales
const esq = { idx: null, cod: null, s: 1, x: 0, y: 0 };

async function cargarIndiceEsquemas() {
  if (esq.idx !== null) return esq.idx;
  try { esq.idx = await getJSON('data/esquemas/index.json'); } catch { esq.idx = {}; }
  return esq.idx;
}

async function panelEsquema() {
  const idx = await cargarIndiceEsquemas();
  const cods = estado.est.id.split('-').filter(c => idx[c]);
  $('#esq-vacio').hidden = cods.length > 0;
  $('#chk-esq').disabled = !cods.length;
  $('#esq-codigos').innerHTML = cods.map(c => `<button class="chip" data-c="${esc(c)}">${esc(c)}</button>`).join('');
  esq.cod = cods[0] || null;
  if (!cods.length) { $('#chk-esq').checked = false; mostrarEsquema(false); return; }
  if ($('#chk-esq').checked) mostrarEsquema(true);
  marcarChips();
}

function marcarChips() { $$('#esq-codigos .chip').forEach(b => b.classList.toggle('on', b.dataset.c === esq.cod)); }

function ajustarEsquema() {
  const v = $('#esq-view'), im = $('#esq-img');
  if (!im.naturalWidth) return;
  esq.s = Math.min(v.clientWidth / im.naturalWidth, v.clientHeight / im.naturalHeight);
  esq.x = (v.clientWidth - im.naturalWidth * esq.s) / 2; esq.y = (v.clientHeight - im.naturalHeight * esq.s) / 2;
  aplicarEsquema();
}
function aplicarEsquema() { $('#esq-img').style.transform = `translate(${esq.x}px,${esq.y}px) scale(${esq.s})`; }

function mostrarEsquema(on) {
  const p = $('#esq-panel');
  p.hidden = !on || !esq.cod;
  if (p.hidden) return;
  const info = esq.idx[esq.cod];
  $('#esq-titulo').textContent = `Esquema ${esq.cod} · ${estado.est.nombre}`;
  const im = $('#esq-img');
  im.onload = ajustarEsquema;
  im.src = `data/esquemas/${info.archivo}`;
  if (im.complete) ajustarEsquema();
}

(function initEsquema() {
  $('#esq-codigos').addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; esq.cod = b.dataset.c; marcarChips(); $('#chk-esq').checked = true; mostrarEsquema(true); });
  $('#chk-esq').onchange = e => mostrarEsquema(e.target.checked);
  $('#esq-x').onclick = () => { $('#chk-esq').checked = false; mostrarEsquema(false); };
  const v = $('#esq-view');
  v.addEventListener('wheel', e => {
    e.preventDefault();
    const r = v.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    const k = Math.exp(-e.deltaY * 0.0015), s2 = Math.min(Math.max(esq.s * k, 0.05), 4);
    esq.x = mx - (mx - esq.x) * (s2 / esq.s); esq.y = my - (my - esq.y) * (s2 / esq.s); esq.s = s2; aplicarEsquema();
  }, { passive: false });
  let drag = null;
  v.addEventListener('pointerdown', e => { drag = [e.clientX - esq.x, e.clientY - esq.y]; v.setPointerCapture(e.pointerId); });
  v.addEventListener('pointermove', e => { if (drag) { esq.x = e.clientX - drag[0]; esq.y = e.clientY - drag[1]; aplicarEsquema(); } });
  v.addEventListener('pointerup', () => (drag = null));
  v.addEventListener('dblclick', ajustarEsquema);
})();


// =================================================================== viaje (servicio)
const PERIODOS = { punta_manana: 'Punta mañana (7–9 h)', valle: 'Valle (10–17 h)', punta_tarde: 'Punta tarde (18–20 h)', noche: 'Noche (21–23 h)' };
const mmss = s => (s == null ? '—' : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`);
const minutos = s => (s == null ? '—' : s < 3600 ? `${Math.round(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`);

async function panelViaje() {
  const id = estado.est.id;
  if (!$('#v-periodo').options.length) $('#v-periodo').innerHTML = Object.entries(PERIODOS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
  estado.serv = null;
  ['#v-puerta', '#v-transb', '#v-buses'].forEach(s => ($(s).innerHTML = '<p class="muted">Cargando…</p>'));
  try {
    const sv = await getJSON(`data/servicio/${encodeURIComponent(id)}.json`);
    if (estado.est?.id !== id) return;
    estado.serv = sv;
    estado.visor?.setBuses(sv.buses);
    estado.visor?.setPeriodo($('#v-periodo').value);
    estado.visor?.setTrazados(sv.trazados_bus || []);
    pintarViaje();
  } catch (e) {
    ['#v-puerta', '#v-transb', '#v-buses'].forEach(s => ($(s).innerHTML = '<p class="muted">Sin datos de servicio. Ejecuta <code>python -m pipeline.servicio</code>.</p>'));
    estado.visor?.setBuses([]);
    estado.visor?.setTrazados([]);
  }
}

function pintarViaje() {
  const sv = estado.serv, est = estado.est; if (!sv) return;
  const per = $('#v-periodo').value, acc = $('#v-acc').checked;
  const nomAcc = Object.fromEntries(est.nodos.filter(n => n.cat === 'acceso').map(n => [n.id, n.nombre || n.etiqueta]));
  const nomAnd = id => { const a = est.andenes.find(x => x.id === id); return a ? `${a.linea} · ${a.nombre.replace(est.nombre, '').trim() || 'vía ' + a.via}` : id; };
  // tiempo hasta el tren: por andén, el mejor y peor acceso
  const filas = sv.puerta_tren.map(r => {
    const cam = acc ? r.caminata_sin_escaleras : r.caminata;
    const t = r.total[per];
    return { ...r, cam, esp: t?.espera, tot: t ? (acc ? t.sin_escaleras : t.normal) : null };
  });
  const porAnden = {};
  for (const f of filas) (porAnden[f.anden] ||= []).push(f);
  let h = '<table class="vt"><tr><th>Andén</th><th>Acceso</th><th class="n">Caminata</th><th class="n">Espera</th><th class="n">Total</th></tr>';
  for (const [and, fs] of Object.entries(porAnden)) {
    fs.sort((a, b) => (a.tot ?? 1e9) - (b.tot ?? 1e9));
    fs.forEach((f, i) => {
      h += `<tr>${i === 0 ? `<td rowspan="${fs.length}">${esc(nomAnd(and))}<div class="muted">cada ${mmss(sv.andenes[and]?.esperas?.[per]?.intervalo_s)}</div></td>` : ''}
        <td>${esc(nomAcc[f.acceso] || f.acceso)}</td><td class="n ${f.cam == null ? 'na' : ''}">${f.cam == null ? 'sin ruta' : mmss(f.cam)}</td>
        <td class="n">${mmss(f.esp)}</td><td class="n tot ${f.tot == null ? 'na' : ''}">${mmss(f.tot)}</td></tr>`;
    });
  }
  $('#v-puerta').innerHTML = h + '</table>';
  // combinaciones
  const lin = id => sv.andenes[id]?.linea;
  const tr = sv.transbordos.filter(t => lin(t.de) && lin(t.a) && lin(t.de) !== lin(t.a));
  $('#v-transb').innerHTML = tr.length ? `<table class="vt"><tr><th>Desde</th><th>Hacia</th><th class="n">Caminata</th><th class="n">♿</th></tr>${tr
    .sort((a, b) => (a.normal ?? 1e9) - (b.normal ?? 1e9))
    .map(t => `<tr><td>${esc(nomAnd(t.de))}</td><td>${esc(nomAnd(t.a))}</td><td class="n">${mmss(t.normal)}</td><td class="n ${t.sin_escaleras == null ? 'na' : ''}">${t.sin_escaleras == null ? 'sin ruta' : mmss(t.sin_escaleras)}</td></tr>`).join('')}</table>
    <p class="muted">Más la espera del tren de destino. Archivo GTFS simulado: <code>simulado/transfers.txt</code>.</p>`
    : '<p class="muted">No es estación de combinación.</p>';
  // buses
  const porAcc = {};
  for (const b of sv.buses) (porAcc[b.acceso] ||= []).push(b);
  $('#v-buses').innerHTML = sv.buses.length ? Object.entries(porAcc).map(([a, bs]) => `
    <div class="muted" style="margin:6px 0 4px">${esc(nomAcc[a] || a)}</div>
    ${bs.map(b => `<div class="bus-par"><div class="h"><b>${esc(b.nombre)}</b><span class="muted">${b.dist_m} m · ${mmss(b.caminata_s)}</span></div>
      <div class="rec">${b.recorridos.map(r => `<span class="bus-chip" style="background:${r.color}" title="${esc(r.destino)} · ${r.intervalo_s[per] ? 'cada ' + mmss(r.intervalo_s[per]) : 'sin servicio en el período'}">${esc(r.nombre)}</span>`).join('')}</div></div>`).join('')}`).join('')
    + `<p class="muted">${sv.buses_resumen.paraderos} paraderos · ${sv.buses_resumen.recorridos} recorridos. Pasa el cursor sobre un recorrido para ver destino y frecuencia.</p>`
    : '<p class="muted">No hay paraderos a menos de 150 m de los accesos.</p>';
}

// =================================================================== tiempos de viaje en la red (OD)
function initOD() {
  const sel = $('#od-origen');
  sel.innerHTML += [...estado.red.estaciones].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')).map(e => `<option value="${esc(e.id)}">${esc(e.nombre)}</option>`).join('');
  $('#od-periodo').innerHTML = ['punta_manana', 'valle'].map(k => `<option value="${k}">${PERIODOS[k]}</option>`).join('');
  sel.onchange = () => activarOD(sel.value || null);
  $('#od-periodo').onchange = () => activarOD(sel.value || null);
  $('#od-acc').onchange = () => activarOD(sel.value || null);
  $('#od-limpiar').onclick = () => { sel.value = ''; activarOD(null); };
}

async function activarOD(origen) {
  $('#od-origen').value = origen || '';
  $('#od-limpiar').hidden = !origen;
  if (!origen) { estado.od = null; estado.mapa?.isocronas(null); $('#od-res').innerHTML = ''; return; }
  if (!estado.odData) {
    try { estado.odData = await getJSON('data/od.json'); }
    catch (e) { $('#od-res').innerHTML = '<p class="muted">Falta <code>data/od.json</code>. Ejecuta <code>python -m pipeline.servicio</code>.</p>'; return; }
  }
  const D = estado.odData, per = $('#od-periodo').value, acc = $('#od-acc').checked;
  const i = D.ids.indexOf(origen);
  const fila = D.matrices[`${per}|${acc ? 'sin_escaleras' : 'normal'}`][i];
  const normal = D.matrices[`${per}|normal`][i];
  const tiempos = Object.fromEntries(D.ids.map((id, j) => [id, fila[j]]));
  estado.od = { origen, tiempos };
  estado.mapa?.isocronas(tiempos, origen);
  const v = fila.filter((x, j) => j !== i && x != null);
  const sinRuta = D.ids.filter((id, j) => j !== i && fila[j] == null && normal[j] != null);
  const nom = id => estado.red.estaciones.find(e => e.id === id)?.nombre || id;
  $('#od-res').innerHTML = `
    <div class="od-leyenda"></div><div class="od-esc"><span>0</span><span>15 min</span><span>30 min</span><span>60+ min</span></div>
    <div class="od-estados"><span><i style="background:var(--muted)"></i>Sin ruta${acc ? ' sin escaleras' : ''}</span><span><i style="border:2px solid var(--muted);background:transparent"></i>Sin datos</span><span><i style="background:var(--txt)"></i>Origen</span></div>
    <p style="margin:8px 0 2px"><b>${v.length}</b> de ${D.ids.length - 1} estaciones alcanzables${acc ? ' sin escaleras' : ''} · mediana <b>${minutos(v.sort((a, b) => a - b)[Math.floor(v.length / 2)])}</b> · máx. ${minutos(v[v.length - 1])}</p>
    ${acc && sinRuta.length ? `<p class="muted">Sin ruta sin escaleras (en gris en el mapa): ${sinRuta.map(nom).join(', ')}</p>` : ''}
    ${acc && !v.length ? '<p class="muted">La estación de origen no tiene ruta sin escaleras desde la calle hasta sus andenes.</p>' : ''}
    <p class="muted">Pasa el cursor por una estación para ver el tiempo. Viaje puerta a puerta: acceso → andén, espera, tren, combinaciones y andén → acceso.</p>`;
}
