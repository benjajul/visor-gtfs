// Orquestación de la interfaz: datos, navegación (#/ y #/estacion/ID), espacios de trabajo y paneles.
// Los cálculos (grafo, rutas, accesibilidad, servicio) viven en sus módulos; aquí solo se presentan.
import { crearMapa } from './mapa.js';
import { Visor3D } from './estacion3d.js';
import { construirGrafo, rutaMasCorta } from './grafo.js';
import { COLOR_CAT, COLOR_MODO, NOMBRE_CAT, NOMBRE_MODO, ACC_TXT, lineBadge, fmt, esc } from './estilos.js';
import { icono, pintarIconos } from './iconos.js';
import { guardarClaveGoogle } from './paisaje.js';
import { crearExplorar } from './explorar.js';
import { crearAccesibilidad } from './accesibilidad.js';
import { curvaSVG, hhmm, miles } from './graficos.js';
import { crearAnalizar } from './analizar.js';
import { crearSimular } from './simular.js';
import { pintarRecursos, pintarInicio } from './recursos.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

// Estado de interfaz: fuente de verdad única para vista, estación, espacio, filtros y modo de análisis.
const estado = {
  red: null, mapa: null, visor: null, est: null, grafo: null, cache: new Map(),
  vista: null, tab: 'resumen', espacio: 'red', pendiente: null,
  filtroAcc: '', filtroLinea: '', orden: 'nombre',
  od: null, odData: null, serv: null,
  // Contexto compartido entre espacios (barra superior): período, perfil y escenario
  ctx: { periodo: 'punta_manana', perfil: 'general', escenario: null },
  versiones: null, sub: 'tiempos',
};
window.pathways = estado; // acceso desde la consola del navegador (depuración)

const ESPACIOS = { resumen: 'Resumen', capas: 'Infraestructura · Pathways 3D', ruta: 'Conectividad', acceso: 'Accesibilidad', viaje: 'Servicio', calidad: 'Calidad', escenarios: 'Escenarios' };
// Grupo de navegación (rail) de cada espacio interno
const GRUPO = { red: 'explorar', explorar: 'explorar', analizar: 'analizar', accesibilidad: 'analizar', simular: 'simular' };
const MOVIMIENTO_REDUCIDO = matchMedia('(prefers-reduced-motion: reduce)').matches;

function cargando(on) { $('#loading').hidden = !on; barra({ msg: on ? 'Cargando…' : '' }); }

async function getJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
}

// =================================================================== avisos y barra de estado
/** Mensaje breve y no bloqueante (reemplaza alert()). tipo: info | ok | aviso | error */
function aviso(msg, tipo = 'info', ms = 6000) {
  const d = document.createElement('div');
  d.className = `aviso ${tipo === 'aviso' ? 'aviso-w' : tipo}`;
  d.innerHTML = `${icono(tipo === 'error' ? 'no' : tipo === 'aviso' ? 'alerta' : tipo === 'ok' ? 'ok' : 'info', 16)}<span>${esc(msg)}</span><button aria-label="Cerrar aviso">${icono('cerrar', 14)}</button>`;
  d.querySelector('button').onclick = () => d.remove();
  $('#avisos').append(d);
  if (ms) setTimeout(() => d.remove(), ms);
}

function barra({ modo, msg, ayuda } = {}) {
  if (modo !== undefined) $('#sb-modo').textContent = modo;
  if (msg !== undefined) $('#sb-msg').textContent = msg;
  if (ayuda !== undefined) $('#sb-ayuda').textContent = ayuda;
}

function modoActual() {
  if (estado.vista === 'inicio') return 'Inicio';
  if (estado.vista === 'recursos') return 'Recursos · datos y metodología';
  if (estado.vista === 'est' && estado.est) return `Explorar · ${estado.est.nombre} · ${ESPACIOS[estado.tab]}`;
  if (estado.espacio === 'explorar') return 'Explorar · demanda en el tiempo';
  if (estado.espacio === 'accesibilidad') return 'Analizar · fallas de equipos';
  if (estado.espacio === 'simular') return 'Simular · laboratorio de escenarios';
  if (estado.espacio === 'analizar') {
    if (estado.sub === 'tiempos' && estado.od) {
      const nom = estado.red.estaciones.find(e => e.id === estado.od.origen)?.nombre;
      return `Analizar · tiempos desde ${nom} · ${PERIODOS[$('#od-periodo').value]}${$('#od-acc').checked ? ' · sin escaleras' : ''}`;
    }
    return `Analizar · ${({ tiempos: 'tiempos desde una estación', acumulada: 'accesibilidad acumulada', costos: 'costo de entrar y salir', matriz: 'matriz origen–destino' })[estado.sub] || ''}`;
  }
  return 'Explorar · red y estaciones';
}

// =================================================================== contexto compartido
/** Cambia período o perfil y los propaga a todos los controles y análisis que los usan. */
function setCtx(cambios, { silencioso = false } = {}) {
  Object.assign(estado.ctx, cambios);
  const { periodo, perfil } = estado.ctx;
  $('#ctx-periodo').value = periodo; $('#ctxm-periodo').value = periodo;
  $('#ctx-perfil').value = perfil; $('#ctxm-perfil').value = perfil;
  const sin = perfil === 'sin_escaleras';
  if ($('#v-periodo').options.length) $('#v-periodo').value = periodo;
  $('#v-acc').checked = sin;
  $('#od-acc').checked = sin;
  const odPer = ['punta_manana', 'valle'].includes(periodo) ? periodo : (periodo === 'punta_tarde' ? 'punta_manana' : 'valle');
  $('#od-periodo').value = odPer;
  const esc_ = estado.ctx.escenario;
  $('#ctx-escenario').innerHTML = `Escenario: <b>${esc_ ? esc(esc_) : 'Base'}</b>`;
  $('#ctx-escenario').classList.toggle('mod', !!esc_);
  if (silencioso) return;
  if (estado.serv) { estado.visor?.setPeriodo(periodo); pintarViaje(); }
  if (estado.od) activarOD(estado.od.origen);
  modulos.analizar?.contexto();
  modulos.simular?.contexto();
  barra({ modo: modoActual() });
}
function periodoOD() { return $('#od-periodo').value; }

function initContexto() {
  let guardado = {};
  try { guardado = JSON.parse(sessionStorage.getItem('ctx') || '{}'); } catch (e) { /* */ }
  if (guardado.periodo) estado.ctx.periodo = guardado.periodo;
  if (guardado.perfil) estado.ctx.perfil = guardado.perfil;
  const guardar = () => { try { sessionStorage.setItem('ctx', JSON.stringify({ periodo: estado.ctx.periodo, perfil: estado.ctx.perfil })); } catch (e) { /* */ } };
  for (const id of ['#ctx-periodo', '#ctxm-periodo']) $(id).onchange = e => { setCtx({ periodo: e.target.value }); guardar(); };
  for (const id of ['#ctx-perfil', '#ctxm-perfil']) $(id).onchange = e => { setCtx({ perfil: e.target.value }); guardar(); };
}

// =================================================================== RED
function kpisRed() {
  const E = estado.red.estaciones;
  const sum = k => E.reduce((s, e) => s + (e.metricas[k] || 0), 0);
  const acc = { completa: 0, parcial: 0, otra: 0 };
  for (const e of E) acc[e.metricas.accesibilidad in acc ? e.metricas.accesibilidad : 'otra']++;
  const obs = E.reduce((s, e) => s + (e.metricas.problemas.error + e.metricas.problemas.aviso), 0);
  const pc = v => ((v / E.length) * 100).toFixed(0);
  const f = estado.filtroAcc;
  $('#kpis-red').innerHTML = `
    <div class="kpi"><b>${E.length}</b><span>Estaciones</span></div>
    <div class="kpi"><b>${fmt.n(sum('nodos'))}</b><span>Nodos</span></div>
    <div class="kpi"><b>${fmt.n(sum('arcos'))}</b><span>Arcos</span></div>
    <div class="kpi"><b>${sum('ascensores')}</b><span>Ascensores</span></div>
    <div class="kpi"><b>${sum('mecanicas')}</b><span>Esc. mecánicas</span></div>
    <button class="kpi btnkpi ${f === 'problemas' ? 'on' : ''}" data-filtro="problemas" title="Filtrar estaciones con observaciones (errores y avisos)" aria-pressed="${f === 'problemas'}"><b>${obs}</b><span>Observaciones</span></button>
    <button class="kpi wide btnkpi ${f === 'completa' ? 'on' : ''}" data-filtro="completa" title="Ruta sin escaleras desde un acceso hasta todas las zonas de embarque, en ambos sentidos. Clic: filtrar las accesibles" aria-pressed="${f === 'completa'}">
      <span style="width:84px">Accesibilidad</span>
      <div class="bar" aria-hidden="true"><i style="width:${pc(acc.completa)}%;background:var(--ok)"></i><i style="width:${pc(acc.parcial)}%;background:var(--warn)"></i><i style="width:${pc(acc.otra)}%;background:var(--err)"></i></div>
      <b style="font-size:13px">${pc(acc.completa)}%</b><span class="sr">${acc.completa} completas, ${acc.parcial} parciales, ${acc.otra} sin ruta sin escaleras</span>
    </button>`;
}

function setFiltroAcc(v) {
  estado.filtroAcc = v;
  $$('#filtro-acc .chip').forEach(x => { const on = x.dataset.v === v; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); });
  kpisRed();
  listaEstaciones();
}

function limpiarFiltros() {
  estado.filtroLinea = ''; $('#filtro-linea').value = '';
  setFiltroAcc('');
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
  const selId = estado.est?.id;
  $('#lista-est').innerHTML = E.map(e => {
    const m = e.metricas;
    const acc = m.accesibilidad === 'completa' ? 'completa' : m.accesibilidad === 'parcial' ? 'parcial' : 'sin';
    const obs = m.problemas.error + m.problemas.aviso;
    return `<li data-id="${esc(e.id)}" tabindex="0" class="${e.id === selId ? 'sel' : ''}" aria-label="${esc(e.nombre)}, ${ACC_TXT[m.accesibilidad] || ''}">
      <span class="lineas">${e.lineas.map(l => lineBadge(l, red.lineas)).join('')}</span>
      <div><div class="nm">${esc(e.nombre)}</div>
        <div class="sub">${m.niveles} niveles · ${Math.abs(m.profundidad_m) < 0.5 && m.altura_m > 0 ? `+${fmt.m(m.altura_m)} (elevada)` : fmt.m(Math.abs(m.profundidad_m))} · ${m.nodos} nodos${m.criticos ? ` · ${m.criticos} críticos` : ''}${obs ? ` · ${obs} obs.` : ''}</div></div>
      <span class="est-acc ${acc}" title="${ACC_TXT[m.accesibilidad] || ''}">${icono(acc === 'completa' ? 'ok' : acc === 'parcial' ? 'parcial' : 'no', 17)}<span class="sr">${ACC_TXT[m.accesibilidad] || ''}</span></span></li>`;
  }).join('');
  const hayFiltro = !!(filtroAcc || filtroLinea);
  $('#cuenta-est').textContent = hayFiltro ? `${E.length} de ${red.estaciones.length}` : `${E.length}`;
  $('#lista-vacia').hidden = E.length > 0;
  if (!E.length) {
    const act = [filtroLinea && `línea ${red.lineas.find(l => l.id === filtroLinea)?.nombre || filtroLinea}`, filtroAcc && ({ completa: 'accesibles', parcial: 'parciales', problemas: 'con observaciones' })[filtroAcc]].filter(Boolean);
    $('#lista-vacia-filtros').textContent = `Filtros activos: ${act.join(' y ')}. Quita alguno o limpia todos para volver a ver las ${red.estaciones.length} estaciones.`;
  }
  $('#filtros-limpiar').hidden = !hayFiltro;
  estado.mapa?.filtrar(hayFiltro ? new Set(E.map(e => e.id)) : null);
}

function initRed() {
  const red = estado.red;
  const vig = `GTFS ${red.feed.version || ''} · vigente ${red.feed.inicio || ''}–${red.feed.fin || ''}`;
  barra({ ayuda: '' });
  $('#sb-feed').textContent = vig;
  const sel = $('#filtro-linea');
  for (const l of red.lineas) sel.insertAdjacentHTML('beforeend', `<option value="${l.id}">${l.nombre}</option>`);
  sel.onchange = () => { estado.filtroLinea = sel.value; listaEstaciones(); };
  $('#orden').onchange = e => { estado.orden = e.target.value; listaEstaciones(); };
  $$('#filtro-acc .chip').forEach(b => (b.onclick = () => setFiltroAcc(b.dataset.v)));
  $('#kpis-red').addEventListener('click', e => {
    const b = e.target.closest('[data-filtro]'); if (!b) return;
    setFiltroAcc(estado.filtroAcc === b.dataset.filtro ? '' : b.dataset.filtro);
  });
  $('#filtros-limpiar').onclick = limpiarFiltros;
  $('#vacio-limpiar').onclick = limpiarFiltros;
  const lista = $('#lista-est');
  lista.addEventListener('click', e => { const li = e.target.closest('li'); if (li) irA(li.dataset.id); });
  lista.addEventListener('keydown', e => { const li = e.target.closest('li'); if (li && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); irA(li.dataset.id); } });
  lista.addEventListener('mouseover', e => { const li = e.target.closest('li'); if (li && estado.vista === 'red') estado.mapa?.volarA(li.dataset.id); });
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
  const inp = $('#buscar'), ul = $('#buscar-res'), caja = $('.search');
  const norm = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  let idx = 0, res = [];
  const pintar = () => {
    ul.innerHTML = res.map((e, i) => `<li id="br-${i}" role="option" aria-selected="${i === idx}" data-id="${esc(e.id)}" class="${i === idx ? 'sel' : ''}"><span>${esc(e.nombre)} <span class="muted mono">${esc(e.id)}</span></span><span class="lineas">${e.lineas.map(l => lineBadge(l, estado.red.lineas)).join('')}</span></li>`).join('');
    ul.hidden = !res.length;
    caja.setAttribute('aria-expanded', String(!!res.length));
    inp.setAttribute('aria-activedescendant', res.length ? `br-${idx}` : '');
  };
  const elegir = id => { irA(id); inp.value = ''; res = []; pintar(); inp.blur(); };
  inp.addEventListener('input', () => {
    const q = norm(inp.value.trim());
    res = q ? estado.red.estaciones.filter(e => norm(e.nombre).includes(q) || norm(e.id).includes(q)).slice(0, 12) : [];
    idx = 0; pintar();
    $('#buscar-anuncio').textContent = q ? (res.length ? `${res.length} resultados` : 'Sin resultados') : '';
  });
  inp.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { idx = Math.min(idx + 1, res.length - 1); pintar(); e.preventDefault(); }
    if (e.key === 'ArrowUp') { idx = Math.max(idx - 1, 0); pintar(); e.preventDefault(); }
    if (e.key === 'Enter' && res[idx]) elegir(res[idx].id);
    if (e.key === 'Escape') { res = []; pintar(); inp.blur(); e.stopPropagation(); }
  });
  ul.addEventListener('mousedown', e => { const li = e.target.closest('li'); if (li) elegir(li.dataset.id); });
  inp.addEventListener('blur', () => setTimeout(() => { ul.hidden = true; caja.setAttribute('aria-expanded', 'false'); }, 150));
}

// =================================================================== navegación y espacios
function irA(id) { location.hash = id ? `#/estacion/${encodeURIComponent(id)}` : '#/explorar'; }

function activarTab(tab) {
  if (!ESPACIOS[tab]) tab = 'resumen';
  estado.tab = tab;
  $$('.rail-btn.tab').forEach(x => { const on = x.dataset.tab === tab && estado.vista === 'est'; x.classList.toggle('on', on); x.setAttribute('aria-selected', String(on)); });
  $$('.tabpane').forEach(p => (p.hidden = p.dataset.pane !== tab));
  if (document.body.classList.contains('panel-oculto') && estado.vista === 'est') aplicarPanel(false);
  barra({ modo: modoActual() });
}

function initRail() {
  $('#rail').addEventListener('click', e => {
    const b = e.target.closest('.rail-btn'); if (!b || b.disabled) return;
    if (b.dataset.ir) { location.hash = b.dataset.ir; return; }
    const tab = b.dataset.tab;
    if (estado.vista !== 'est' && estado.est) { estado.tab = tab; irA(estado.est.id); return; }
    activarTab(tab);
  });
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-ir-tab]'); if (b) { activarTab(b.dataset.irTab); return; }
    const x = e.target.closest('[data-ir-esp]'); if (x) { location.hash = ({ accesibilidad: '#/analizar/fallas', explorar: '#/explorar/demanda' })[x.dataset.irEsp] || `#/${x.dataset.irEsp}`; return; }
    const ex = e.target.closest('[data-explorar-est]'); if (ex) location.hash = `#/explorar/demanda?est=${encodeURIComponent(ex.dataset.explorarEst)}`;
    const sm = e.target.closest('[data-simular]'); if (sm) location.hash = `#/simular?${sm.dataset.simular}`;
  });
}

function pintarRail() {
  const hayEst = !!estado.est;
  document.body.classList.toggle('con-est', hayEst);
  const grupo = estado.vista === 'red' ? GRUPO[estado.espacio] : estado.vista === 'est' ? 'explorar' : estado.vista;
  $$('.rail-btn[data-grupo]').forEach(b => { const on = b.dataset.grupo === grupo; b.classList.toggle('on', on); b.toggleAttribute('aria-current', on); });
  $('#subnav-explorar').hidden = GRUPO[estado.espacio] !== 'explorar';
  $('#subnav-analizar').hidden = GRUPO[estado.espacio] !== 'analizar';
  const sub = estado.espacio === 'analizar' ? estado.sub : estado.espacio === 'accesibilidad' ? 'fallas' : estado.espacio;
  $$('.subnav-btn').forEach(a => { const on = a.dataset.sub === sub; a.classList.toggle('on', on); a.toggleAttribute('aria-current', on); });
  $$('.rail-btn.tab').forEach(b => {
    b.disabled = !hayEst;
    b.title = hayEst ? `${ESPACIOS[b.dataset.tab]} · ${estado.est.nombre}` : 'Abre una estación para usar este espacio';
    b.classList.toggle('on', estado.vista === 'est' && b.dataset.tab === estado.tab);
  });
}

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
      if (MOVIMIENTO_REDUCIDO) { $('#chk-transito').checked = false; estado.visor.opts.transito = false; }
      if (matchMedia('(max-width: 767px)').matches) { $('#chk-etiquetas').checked = false; estado.visor.opts.etiquetas = false; }   // pantallas chicas: menos etiquetas
      estado.visor.opts.flujo = $('#chk-flujo').checked;
      initControlesEstacion();
    }
    estado.visor.resize();
    estado.visor.cargar(est, estado.red.lineas);
    panelEstacion();
    panelEsquema();
    panelViaje();
    inspector(null);
    if (estado.pendiente) { estado.tab = estado.pendiente.tab || estado.tab; }
    activarTab(estado.tab);
    pintarRail();
    if (estado.pendiente?.kind) {
      const p = estado.pendiente;
      if (!estado.visor.opts.criticos) { $('#chk-criticos').checked = true; estado.visor.setOpt('criticos', true); }
      setTimeout(() => localizar(p.kind, p.id), 300);
    }
    estado.pendiente = null;
    $('#crumbs').innerHTML = `<a data-go="red" href="#/explorar">Metro de Santiago</a> <span>›</span> <span>${esc(est.nombre)}</span>`;
    pintarGrafoQA(est.id);
    pintarEscenariosEst();
    barra({ ayuda: 'Arrastrar: orbitar · Clic der.: desplazar · Rueda: zoom · Clic: inspeccionar · Esc: limpiar/volver' });
  } catch (e) {
    console.error(e);
    aviso(`No se pudo abrir la estación ${id}: ${e.message}`, 'error');
    irA(null);
  } finally { cargando(false); }
}

function mostrarVista(v) {
  estado.vista = v;
  $('#vista-red').hidden = v !== 'red';
  $('#vista-est').hidden = v !== 'est';
  $('#vista-inicio').hidden = v !== 'inicio';
  $('#vista-recursos').hidden = v !== 'recursos';
  if (v === 'inicio' || v === 'recursos') { $('#crumbs').innerHTML = ''; barra({ ayuda: '' }); }
  $('.skip').setAttribute('href', v === 'red' ? '#lienzo-red' : '#escena');
  $('.skip').textContent = v === 'red' ? 'Saltar al mapa' : 'Saltar al modelo';
  if (v === 'red') {
    $('#crumbs').innerHTML = '<span>Metro de Santiago</span>';
    barra({ ayuda: 'Clic en una estación para abrir su modelo · / para buscar' });
    setTimeout(() => estado.mapa?.redimensionar(), 0);
    if (estado.red) listaEstaciones();
  }
  pintarRail();
  barra({ modo: modoActual() });
}

// =================================================================== ESTACIÓN · cabecera y resumen
const iconoAcc = a => (a === 'completa' ? 'ok' : a === 'parcial' ? 'parcial' : 'no');
const claseAcc = a => (a === 'completa' ? 'completa' : a === 'parcial' ? 'parcial' : 'sin');

function panelEstacion() {
  const est = estado.est, m = est.metricas, red = estado.red;
  const t = m.tiempo_acceso_anden_s;
  $('#est-head').innerHTML = `
    <div class="lineas">${est.lineas.map(l => lineBadge(l, red.lineas)).join('')}</div>
    <h2>${esc(est.nombre)}</h2>
    <div class="meta">ID <code>${esc(est.id)}</code> · <span class="estado-acc ${claseAcc(m.accesibilidad)}">${icono(iconoAcc(m.accesibilidad), 14)} ${ACC_TXT[m.accesibilidad] || m.accesibilidad}</span></div>`;

  // Resumen
  const q = est.calidad || [];
  const nErr = q.filter(x => x.severidad === 'error').length, nAv = q.filter(x => x.severidad === 'aviso').length;
  const crit = m.criticos ?? 0;
  const elevada = Math.abs(m.profundidad_m) < 0.5 && m.altura_m > 0;
  const kpi = (v, et, def) => `<div class="kpi" title="${esc(def)}"><b>${v}</b><span>${et}</span></div>`;
  const altura = elevada ? kpi(`+${fmt.n(m.altura_m)}`, 'Altura m', 'Altura del nivel más alto sobre la calle (estación elevada)') : kpi(fmt.n(Math.abs(m.profundidad_m)), 'Prof. m', 'Profundidad del nivel más bajo bajo la calle, estimada con level_index y stair_count');
  $('#est-resumen').innerHTML = `
    <div class="kpis est-kpis">
      ${kpi(m.niveles, 'Niveles', 'Niveles distintos (levels.txt) usados por los nodos de la estación')}
      ${altura}
      ${kpi(m.accesos, 'Accesos', 'Accesos desde la calle (location_type 2)')}
      ${kpi(`${m.nodos}<small>/${m.arcos}</small>`, 'Nodos / arcos', 'Nodos (stops) y arcos (pathways) del modelo')}
      ${kpi(m.ascensores, 'Ascensores', 'Arcos de ascensor (pathway_mode 5)')}
      ${kpi(m.mecanicas, 'Mecánicas', 'Arcos de escalera mecánica (pathway_mode 4)')}
      ${kpi(m.escaleras, 'Escaleras', 'Arcos de escalera fija (pathway_mode 2)')}
      ${kpi(crit, 'Críticos', 'Equipos sin respaldo: si fallan, algún andén pierde la ruta sin escaleras')}
      ${kpi(nErr + nAv, 'Observ.', 'Errores y avisos de consistencia del feed (sin contar información)')}
    </div>
    <details class="defs"><summary>¿Qué significa cada indicador?</summary>
      <dl><dt>Niveles</dt><dd>Niveles de levels.txt que usan los nodos.</dd><dt>${elevada ? 'Altura' : 'Profundidad'}</dt><dd>Cota estimada con level_index y peldaños; no es una medición topográfica.</dd><dt>Nodos / arcos</dt><dd>Puntos (stops) y conexiones (pathways) del modelo.</dd><dt>Críticos</dt><dd>Ascensores, puertas PMR, plataformas o rampas sin alternativa para la ruta sin escaleras.</dd><dt>Observaciones</dt><dd>Inconsistencias internas del GTFS (errores y avisos).</dd></dl>
    </details>
    <p class="ayuda">${t ? `Acceso → andén: <b>${fmt.s(t.min)}</b> a <b>${fmt.s(t.max)}</b> caminando (<code>traversal_time</code>). ` : ''}Feed GTFS ${esc(red.feed.version || '')}, vigente ${esc(red.feed.inicio || '')}–${esc(red.feed.fin || '')}.</p>
    <h3 class="sec">Alertas</h3>
    <div class="alertas">
      ${crit ? `<div class="alerta warn">${icono('alerta', 16)}<div><b>${crit} equipo${crit > 1 ? 's' : ''} crítico${crit > 1 ? 's' : ''} sin respaldo</b><small>Si uno falla, algún andén queda sin ruta sin escaleras: afecta a personas mayores, con movilidad reducida o con coches.</small><span class="cta-row"><button class="btn sm" data-ir-tab="acceso">Ver accesibilidad</button><button class="btn sm ghost" data-ir-tab="escenarios">Evaluar falla →</button></span></div></div>`
        : `<div class="alerta ${m.accesibilidad === 'completa' ? 'ok' : 'warn'}">${icono(m.accesibilidad === 'completa' ? 'ok' : 'alerta', 16)}<div><b>${m.accesibilidad === 'completa' ? 'Ruta sin escaleras con respaldo' : 'Sin ruta sin escaleras completa'}</b><small>${m.accesibilidad === 'completa' ? 'Todos los andenes tienen alternativa si falla un equipo.' : 'Algún andén no se puede alcanzar desde la calle sin escaleras.'}</small><span class="cta-row"><button class="btn sm" data-ir-tab="acceso">Ver accesibilidad</button></span></div></div>`}
      <div class="alerta ${nErr ? 'err' : nAv ? 'warn' : 'ok'}">${icono(nErr ? 'no' : nAv ? 'alerta' : 'ok', 16)}<div><b>${nErr || nAv ? `${nErr} errores y ${nAv} avisos en el feed` : 'Sin errores ni avisos en el feed'}</b><small>${nErr || nAv ? 'Pueden alterar rutas, cotas o accesibilidad calculadas para esta estación.' : 'Los pathways de la estación son consistentes con las reglas revisadas.'}</small>${nErr || nAv ? '<span class="cta-row"><button class="btn sm" data-ir-tab="calidad">Ver en Calidad</button></span>' : ''}</div></div>
    </div>
    <h3 class="sec">Demanda <span class="ev ev-obs" title="Agregados de transacciones bip!, DTPM abril 2026">Observado</span></h3>
    <div id="res-demanda"><div class="skeleton" style="height:110px"></div></div>
    <h3 class="sec">Ir a</h3>
    <div class="btnrow nav-est">
      <button class="btn sm" data-ir-tab="capas">${icono('capas', 13)} Ver en 3D</button>
      <button class="btn sm" data-ir-tab="ruta">${icono('ruta', 13)} Ver ruta interna</button>
      <button class="btn sm" data-ir-tab="viaje">${icono('viaje', 13)} Servicio</button>
      <button class="btn sm" data-analizar-est="${esc(est.id)}">${icono('analizar', 13)} Analizar tiempos desde aquí</button>
      <button class="btn sm" data-explorar-est="${esc(est.id)}">${icono('movimiento', 13)} Demanda en el tiempo</button>
    </div>`;
  pintarDemandaEstacion(est.id);
  marcarExposicion(est.id);

  // niveles
  const v = estado.visor;
  $('#niveles').innerHTML = est.niveles.map(l => `
    <li data-id="${esc(l.id)}" tabindex="0" title="Clic: mostrar u ocultar · Doble clic: aislar nivel">
      <span class="sw" style="background:${v.colorNivel[l.id]}"></span>
      <span>${esc(l.nombre)}<br><span class="z">${esc(l.id)} · level_index ${l.index} · ${l.nodos} nodos</span></span>
      <span class="z" title="Cota estimada">${l.z > 0 ? '+' : ''}${l.z.toFixed(1)} m</span></li>`).join('');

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

  // rutas: selectores agrupados
  const nodo = id => est.nodos.find(n => n.id === id);
  const accesos = est.nodos.filter(n => n.lt === 2);
  const destinos = est.nodos.filter(n => n.lt === 4);
  const opt = n => `<option value="${esc(n.id)}">${esc(n.nombre || n.etiqueta)} — ${esc(n.id)}</option>`;
  const grupoAnden = {};
  for (const d of destinos) (grupoAnden[d.anden] ||= []).push(d);
  const optsDest = Object.entries(grupoAnden).map(([p, ds]) => {
    const a = est.andenes.find(x => x.id === p);
    return `<option value="@${esc(p)}">▸ Cualquier zona de embarque — ${esc(a?.nombre || p)}</option>` + ds.map(opt).join('');
  }).join('');
  $('#ruta-o').innerHTML = `<option value="">Elige el origen…</option><optgroup label="Accesos">${accesos.map(opt).join('')}</optgroup><optgroup label="Andenes">${destinos.map(opt).join('')}</optgroup>`;
  $('#ruta-d').innerHTML = `<option value="">Elige el destino…</option><optgroup label="Andenes">${optsDest}</optgroup><optgroup label="Accesos">${accesos.map(opt).join('')}<option value="@@acc">▸ Cualquier acceso (salida)</option></optgroup>`;
  if (accesos[0]) $('#ruta-o').value = accesos[0].id;
  const primerAnden = Object.keys(grupoAnden)[0];
  if (primerAnden) $('#ruta-d').value = `@${primerAnden}`;
  $('#ruta-res').innerHTML = '';
  validarRuta();

  // matriz de accesibilidad: icono + texto
  const acc = est.accesibilidad;
  const filas = Object.entries(acc);
  const ic = b => (b ? `<span class="si">${icono('ok', 13)}Sí</span>` : `<span class="nd">${icono('no', 13)}No</span>`);
  $('#acc-matriz').innerHTML = filas.length ? `<table class="matriz"><caption class="sr">Accesibilidad por zona de embarque</caption>
    <thead><tr><th scope="col">Zona de embarque</th><th scope="col">Entrar</th><th scope="col">Salir</th><th scope="col">Entrar sin escaleras</th><th scope="col">Salir sin escaleras</th></tr></thead><tbody>` +
    filas.map(([id, x]) => `<tr><th scope="row" title="${esc(id)}" style="font-weight:500;color:var(--txt)">${esc((nodo(id)?.nombre || id).replace(/^Punto |^Zona de embarque /, ''))}</th><td class="c">${ic(x.entrada)}</td><td class="c">${ic(x.salida)}</td><td class="c">${ic(x.entrada_sin_escaleras)}</td><td class="c">${ic(x.salida_sin_escaleras)}</td></tr>`).join('') + '</tbody></table>'
    : '<div class="vacio"><p>Esta estación no tiene zonas de embarque (location_type 4).</p></div>';

  // equipos críticos
  const lista = est.criticos || [];
  const nomAnden = id => { const a = est.andenes.find(x => x.id === id); return a ? `${a.linea} vía ${a.via ?? ''}` : id; };
  const sentidoTxt = s => (s.includes('entrada') && s.includes('salida') ? 'entrada y salida' : s.join(' y '));
  $('#acc-criticos').innerHTML = lista.length ? lista.map(c => `
    <li data-arco="${esc(c.arcos[0])}" title="${esc(c.arcos.join(', '))}">
      <b>${esc(c.equipo)}</b> <span class="muted">${esc(c.tipo)}</span> <span class="tag sinresp">Sin respaldo</span> <button class="btn sm ghost" data-simular="est=${encodeURIComponent(est.id)}&amp;quitar=${encodeURIComponent(c.arcos.join(','))}" title="Evaluar en el laboratorio qué pasa si falla">Evaluar falla →</button>
      <span class="cnt">${c.andenes_afectados}/${c.total_andenes} andenes</span>
      <div class="muted">${c.afecta.map(x => `${esc(nomAnden(x.anden))}: ${esc(sentidoTxt(x.sentido))}`).join(' · ')}</div>
      <button class="btn sm loc">${icono('localizar', 13)} Localizar</button>
    </li>`).join('')
    : `<div class="vacio"><p>${m.accesibilidad === 'completa' ? 'Todos los andenes tienen ruta sin escaleras alternativa: ningún equipo es único.' : 'La estación no tiene ruta sin escaleras completa: no se evalúa respaldo.'}</p></div>`;

  // calidad
  pintarCalidad();
}

const CATEGORIAS_QA = [
  [/invertidos respecto de los niveles/, 'Sentido de escaleras', 'Los extremos superior e inferior no coinciden con el orden de los niveles; afecta cotas y peldaños.'],
  [/no termina en/, 'Nomenclatura', 'El código del extremo no sigue la convención TOP/BOT/MED; dificulta la lectura automática.'],
  [/sin puerta|no tiene puerta|fuera de la batería/, 'Puertas PMR', 'Faltan o están mal ubicadas puertas de acceso preferente; afecta la ruta sin escaleras.'],
  [/sin length ni traversal_time/, 'Atributos faltantes', 'Sin largo ni tiempo el arco no aporta al cálculo de tiempos.'],
  [/level_index|level_id|nivel de acceso|Niveles sobre la calle/, 'Niveles', 'Revisar la definición de niveles respecto de la guía GTFS.'],
  [/pathway_id/, 'Identificadores', 'Identificadores con formato no estándar.'],
];
const categoriaQA = msg => (CATEGORIAS_QA.find(([re]) => re.test(msg)) || [null, 'Otros', ''])

document.addEventListener('click', e => {
  const b = e.target.closest('#qa-grafo .loc'); if (!b) return;
  const id = b.closest('li').dataset.ref;
  localizar(estado.est.arcos.some(a => a.id === id) ? 'arco' : 'nodo', id);
});

function pintarCalidad(filtro = '') {
  const q = estado.est.calidad || [];
  const ord = { error: 0, aviso: 1, info: 2 };
  const n = s => q.filter(x => x.severidad === s).length;
  $('#qa-badge').textContent = n('error') + n('aviso') || '';
  $('#qa-filtro').innerHTML = [['', 'Todas', q.length], ['error', 'Errores', n('error')], ['aviso', 'Avisos', n('aviso')], ['info', 'Información', n('info')]]
    .map(([v, t, c]) => `<button class="chip ${v === filtro ? 'on' : ''}" data-v="${v}" aria-pressed="${v === filtro}">${t} · ${c}</button>`).join('');
  const sel = q.filter(x => !filtro || x.severidad === filtro).sort((a, b) => ord[a.severidad] - ord[b.severidad]);
  $('#qa-lista').innerHTML = sel.length ? sel.map(x => `
    <li class="${x.severidad}" data-sev="${x.severidad}" data-ref="${esc(x.ref || '')}">
      <div><span class="sev">${icono(x.severidad === 'error' ? 'no' : x.severidad === 'aviso' ? 'alerta' : 'info', 13)} ${x.severidad === 'info' ? 'INFORMACIÓN' : x.severidad.toUpperCase()}</span> · <span class="cat-qa">${categoriaQA(x.mensaje)[1]}</span><br>${esc(x.mensaje)}
      ${categoriaQA(x.mensaje)[2] ? `<div class="muted" style="font-size:11px;margin-top:2px">${categoriaQA(x.mensaje)[2]}</div>` : ''}
      ${x.ref ? `<div class="muted mono" style="font-size:10.5px;margin-top:2px">${esc(x.ref)}</div>` : ''}</div>
      ${x.ref ? `<button class="btn sm loc">${icono('localizar', 13)} Localizar</button>` : '<span class="sinref" title="La observación no apunta a un nodo o arco">sin referencia espacial</span>'}
    </li>`).join('')
    : `<div class="vacio"><p>${q.length ? 'No hay observaciones de esta severidad.' : 'Sin observaciones para esta estación.'}</p></div>`;
}

// Reglas topológicas del grafo (pipeline/catalogo.py → qa_grafo.json), por estación
let _qaGrafo = null;
const REGLAS_GRAFO = {
  tiempo_faltante: 'Arco sin traversal_time (se estima con su largo a 1,2 m/s)',
  velocidad_implausible: 'Velocidad implícita fuera de rango para el tipo de arco',
  arco_huerfano: 'Arco que apunta a un nodo inexistente',
  tiempo_no_positivo: 'traversal_time cero o negativo',
  largo_cero: 'Arco con largo cero',
  nodo_aislado: 'Nodo sin arcos',
  componente_desconectado: 'Parte del grafo sin conexión con el resto',
  sin_entrada: 'Zona de embarque sin ruta desde la calle',
  sin_salida: 'Zona de embarque sin ruta hacia la calle',
};
async function pintarGrafoQA(id) {
  const el = $('#qa-grafo');
  if (_qaGrafo === null) { try { _qaGrafo = await getJSON('data/qa_grafo.json'); } catch (e) { _qaGrafo = false; } }
  if (estado.est?.id !== id) return;
  if (!_qaGrafo) { el.innerHTML = '<div class="vacio"><p>Sin datos del control del grafo. Ejecuta <code>python -m pipeline.catalogo</code>.</p></div>'; return; }
  const hs = _qaGrafo.hallazgos.filter(h => h.estacion === id);
  el.innerHTML = hs.length ? `<p class="ayuda">${hs.length} observaciones · versión del grafo <code>${esc(_qaGrafo.version_grafo)}</code>. Estado: nuevas, pendientes de revisión.</p>
    <ul class="qa">${hs.map(h => `<li class="${h.severidad}" data-ref="${esc(h.elemento)}"><div><span class="sev">${icono(h.severidad === 'error' ? 'no' : 'alerta', 13)} ${h.severidad.toUpperCase()}</span> · <span class="cat-qa">${esc(REGLAS_GRAFO[h.regla] || h.regla)}</span><br>${esc(h.detalle)}<div class="muted mono" style="font-size:10.5px;margin-top:2px">${esc(h.id)} · ${esc(h.elemento)}</div></div><button class="btn sm loc">${icono('localizar', 13)} Localizar</button></li>`).join('')}</ul>`
    : '<div class="vacio"><p>El grafo de esta estación cumple todas las reglas revisadas: sin arcos huérfanos, nodos aislados ni partes desconectadas.</p></div>';
}

/** Pestaña Escenarios: atajos al laboratorio con esta estación. */
function pintarEscenariosEst() {
  const est = estado.est;
  const crit = est.criticos || [];
  const accs = est.nodos.filter(n => n.lt === 2);
  const q = x => `est=${encodeURIComponent(est.id)}&amp;${x}`;
  $('#est-escenarios').innerHTML = `
    <h3 class="sec">Fallas de equipos críticos <span class="ev ev-mod">Modelado</span></h3>
    ${crit.length ? `<ul class="crit">${crit.map(c => `<li><b>${esc(c.equipo)}</b> <span class="muted">${esc(c.tipo)}</span><span class="cnt">${c.andenes_afectados}/${c.total_andenes} andenes</span><button class="btn sm" data-simular="${q('quitar=' + encodeURIComponent(c.arcos.join(',')))}">Evaluar falla →</button></li>`).join('')}</ul>`
      : '<div class="vacio"><p>No hay equipos únicos: si falla uno, existe alternativa sin escaleras (o la estación no tiene ruta sin escaleras completa).</p></div>'}
    <h3 class="sec">Cierre de un acceso</h3>
    <ul class="crit">${accs.map(a => `<li><b>${esc(a.nombre || a.etiqueta)}</b><button class="btn sm ghost" data-simular="${q('cerrar=' + encodeURIComponent(a.id))}">Evaluar cierre →</button></li>`).join('')}</ul>
    <button class="btn" data-simular="${q('')}">${icono('simular', 14)} Armar otro escenario en el laboratorio →</button>`;
}

/** Antes de enfocar un elemento: muestra su nivel y su tipo de arco si estaban ocultos. */
function asegurarVisible(kind, id) {
  const v = estado.visor, est = estado.est;
  const niveles = [];
  if (kind === 'nodo') { const n = est.nodos.find(x => x.id === id); if (n) niveles.push(n.nivel); }
  if (kind === 'arco') {
    const a = est.arcos.find(x => x.id === id);
    if (a) {
      const N = v.N; niveles.push(N[a.de]?.nivel, N[a.a]?.nivel);
      if (!v.modosVisibles.has(a.modo)) { v.setModo(a.modo, true); const c = $(`#toggles-modo input[data-modo="${a.modo}"]`); if (c) c.checked = true; }
    }
  }
  if (kind === 'anden') { const an = est.andenes.find(x => x.id === id); if (an) niveles.push(an.nivel); }
  let cambio = false;
  for (const l of niveles.filter(Boolean)) {
    if (v.nivelSolo && v.nivelSolo !== l) { v.nivelSolo = null; cambio = true; }
    if (v.nivelesOcultos.has(l)) { v.nivelesOcultos.delete(l); cambio = true; }
  }
  if (cambio) { v._visibilidad(); pintarNiveles(); }
}

function localizar(kind, id) {
  const est = estado.est;
  const existe = kind === 'arco' ? est.arcos.some(a => a.id === id) : kind === 'nodo' ? est.nodos.some(n => n.id === id) : est.andenes.some(a => a.id === id);
  if (!existe) { aviso(`${id} no tiene geometría en el modelo 3D (no aparece en los pathways dibujados). Se mantiene en la lista como referencia.`, 'aviso'); return; }
  asegurarVisible(kind, id);
  estado.visor.seleccionar(kind, id, { enfocar: true });
}

function restablecerVista() {
  const v = estado.visor;
  v.nivelesOcultos.clear(); v.nivelSolo = null;
  for (const m of [1, 2, 3, 4, 5, 6, 7]) v.modosVisibles.add(m);
  $$('#toggles-modo input').forEach(c => (c.checked = true));
  $('#vexag').value = 4; $('#vexag-o').textContent = '4×';
  if (v.vex !== 4) v.setVex(4); else v._visibilidad();
  pintarNiveles();
  v.seleccionar(null, null);
  v.encuadrar('iso');
  barra({ msg: 'Vista restablecida' });
  setTimeout(() => barra({ msg: '' }), 2000);
}

function initControlesEstacion() {
  const v = estado.visor;
  let clickT = null;
  const nivelLi = e => e.target.closest('#niveles li');
  $('#niveles').addEventListener('click', e => {
    const li = nivelLi(e); if (!li) return;
    clearTimeout(clickT);
    clickT = setTimeout(() => { v.toggleNivel(li.dataset.id); pintarNiveles(); }, 220);
  });
  $('#niveles').addEventListener('dblclick', e => {
    const li = nivelLi(e); if (!li) return;
    clearTimeout(clickT); v.soloNivel(li.dataset.id); pintarNiveles();
  });
  $('#niveles').addEventListener('keydown', e => {
    const li = nivelLi(e); if (!li) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); (e.shiftKey ? v.soloNivel(li.dataset.id) : v.toggleNivel(li.dataset.id)); pintarNiveles(); }
  });
  $('#toggles-modo').addEventListener('change', e => { const m = +e.target.dataset.modo; if (m) v.setModo(m, e.target.checked); });
  $('#vexag').oninput = e => { $('#vexag-o').textContent = `${e.target.value}×`; v.setVex(+e.target.value); };
  $('#vexag-reset').onclick = () => { $('#vexag').value = 4; $('#vexag-o').textContent = '4×'; v.setVex(4); };
  $('#chk-etiquetas').onchange = e => v.setOpt('etiquetas', e.target.checked);
  $('#chk-flujo').onchange = e => v.setOpt('flujo', e.target.checked);
  $('#chk-mapa').onchange = e => v.setOpt('mapa', e.target.checked);
  $('#chk-losas').onchange = e => v.setOpt('losas', e.target.checked);
  $('#chk-criticos').onchange = e => v.setOpt('criticos', e.target.checked);
  $('#chk-edificios').onchange = e => v.setOpt('edificios', e.target.checked);
  $('#chk-buses').onchange = e => v.setOpt('buses', e.target.checked);
  $('#chk-transito').onchange = e => v.setOpt('transito', e.target.checked);
  // Paisaje: esquemático / realista / fotorrealista, hora del sol
  const hhmmSol = h => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;
  const ahora = new Date(); const hIni = Math.min(19, Math.max(8, ahora.getHours() + Math.round(ahora.getMinutes() / 15) / 4));
  $('#sol-hora').value = hIni; $('#sol-hora-o').textContent = hhmmSol(hIni); v.opts.hora = hIni;
  const pintarPaisaje = st => {
    $$('#paisaje button').forEach(b => { b.classList.toggle('on', b.dataset.v === st.modo); b.setAttribute('aria-pressed', b.dataset.v === st.modo); });
    $('#paisaje-hora').hidden = st.modo !== 'realista';
    $('#paisaje-clave').hidden = !(st.modo === 'foto' && (st.foto === 'sin-clave' || st.foto === 'error'));
    const msg = st.aviso || (st.modo === 'foto' ? ({ cargando: 'Cargando el modelo 3D de Google…', error: st.mensaje || 'No se pudo cargar el modelo de Google.', 'sin-clave': '' }[st.foto] ?? 'Modelo fotográfico © Google. La estación se ve a través de una ventana en la malla.') : '');
    $('#paisaje-msg').hidden = !msg; $('#paisaje-msg').textContent = msg;
  };
  v.onPaisaje = pintarPaisaje;
  pintarPaisaje(v.paisajeEstado());
  $('#paisaje').addEventListener('click', e => { const b = e.target.closest('button'); if (b) v.setPaisaje(b.dataset.v); });
  $('#sol-hora').oninput = e => { const h = +e.target.value; $('#sol-hora-o').textContent = hhmmSol(h); v.setHora(h); };
  $('#form-clave').onsubmit = e => {
    e.preventDefault();
    const k = $('#clave-google').value.trim(); if (!k) return;
    guardarClaveGoogle(k); $('#clave-google').value = '';
    v.reintentarFoto();
  };
  $('#v-periodo').onchange = () => setCtx({ periodo: $('#v-periodo').value });
  $('#v-acc').onchange = () => setCtx({ perfil: $('#v-acc').checked ? 'sin_escaleras' : 'general' });
  $('#v-ver-mapa').onclick = () => { location.hash = `#/analizar/tiempos?o=${encodeURIComponent(estado.est.id)}`; };
  $('#acc-criticos').addEventListener('click', e => {
    if (e.target.closest('[data-simular]')) return;   // «Evaluar falla» abre el laboratorio
    const li = e.target.closest('li'); if (!li) return;
    if (!v.opts.criticos) { $('#chk-criticos').checked = true; v.setOpt('criticos', true); }
    localizar('arco', li.dataset.arco);
  });
  let ultimaVista = 'iso';
  $('#btn-encuadrar').onclick = () => v.encuadrar(ultimaVista);
  $('#btn-encuadre').onclick = () => v.encuadrar((ultimaVista = 'iso'));
  $('#btn-planta').onclick = () => v.encuadrar((ultimaVista = 'planta'));
  $('#btn-corte').onclick = () => v.encuadrar((ultimaVista = 'corte'));
  $('#btn-reset').onclick = restablecerVista;
  $('#btn-png').onclick = () => {
    const r = estado.red;
    v.png(`cururo_${estado.est.id}`, [`${estado.est.nombre} (${estado.est.id}) · Cururo · Pathways 3D`, `Fuente: GTFS Metro de Santiago ${r.feed.version || ''} · geometría reconstruida (Modelado) · separación vertical ${$('#vexag').value}× · ${new Date().toLocaleDateString('es-CL')}`]);
    aviso('Imagen PNG exportada con su fuente al pie.', 'ok', 2500);
  };
  $('#btn-ruta').onclick = calcularRuta;
  $('#ruta-o').onchange = validarRuta;
  $('#ruta-d').onchange = validarRuta;
  $('#btn-ruta-inv').onclick = () => {
    const o = $('#ruta-o'), d = $('#ruta-d');
    const ov = o.value, dv = d.value;
    if (dv.startsWith('@')) { aviso('No se puede invertir: el destino es un grupo ("cualquier zona" o "cualquier acceso"). Elige un punto concreto.', 'aviso'); return; }
    if (![...o.options].some(x => x.value === dv)) { aviso('El destino elegido no puede usarse como origen.', 'aviso'); return; }
    o.value = dv; if ([...d.options].some(x => x.value === ov)) d.value = ov;
    validarRuta(); calcularRuta();
  };
  $('#btn-ruta-x').onclick = () => { v.marcarRuta(null); $('#ruta-res').innerHTML = ''; };
  $('#ruta-acc').onchange = () => { if ($('#ruta-res').innerHTML) calcularRuta(); };
  $('#qa-filtro').addEventListener('click', e => { const b = e.target.closest('.chip'); if (b) pintarCalidad(b.dataset.v); });
  $('#qa-lista').addEventListener('click', e => {
    const li = e.target.closest('li'); if (!li || !li.dataset.ref) return;
    const ref = li.dataset.ref;
    const kind = estado.est.arcos.some(a => a.id === ref) ? 'arco' : estado.est.andenes.some(a => a.id === ref) ? 'anden' : estado.est.nodos.some(n => n.id === ref) ? 'nodo' : null;
    if (!kind) { aviso(`El elemento ${ref} no tiene representación en el modelo.`, 'aviso'); return; }
    localizar(kind, ref);
  });
  $('#insp-x').onclick = () => v.seleccionar(null, null);
  $('#inspector').addEventListener('click', e => {
    const accion = e.target.closest('[data-accion]');
    if (accion) {
      const { accion: a, valor } = accion.dataset;
      if (a === 'copiar') {
        (navigator.clipboard?.writeText(valor) || Promise.reject()).then(() => aviso(`ID copiado: ${valor}`, 'ok', 2000)).catch(() => aviso('No se pudo copiar al portapapeles.', 'aviso'));
      }
      if (a === 'ubicar' && v.sel) localizar(v.sel.kind, v.sel.id);
      if (a === 'limpiar') v.seleccionar(null, null);
      return;
    }
    const it = e.target.closest('[data-k]'); if (!it) return;
    localizar(it.dataset.k, it.dataset.id);
  });
}

function pintarNiveles() {
  const v = estado.visor;
  $$('#niveles li').forEach(li => {
    li.classList.toggle('off', !v._nivelVisible(li.dataset.id));
    li.classList.toggle('solo', v.nivelSolo === li.dataset.id);
  });
}

// =================================================================== rutas
function validarRuta() {
  const o = $('#ruta-o').value, d = $('#ruta-d').value;
  const b = $('#btn-ruta');
  b.disabled = !o || !d;
  b.title = !o && !d ? 'Falta elegir origen y destino' : !o ? 'Falta elegir el origen' : !d ? 'Falta elegir el destino' : 'Calcular la ruta';
}

function calcularRuta() {
  const est = estado.est;
  const o = $('#ruta-o').value, d = $('#ruta-d').value;
  const box = $('#ruta-res');
  if (!o || !d) { box.innerHTML = `<p class="err">${!o ? 'Elige un origen.' : 'Elige un destino.'}</p>`; return; }
  let dest;
  if (d === '@@acc') dest = new Set(est.nodos.filter(n => n.lt === 2).map(n => n.id));
  else if (d.startsWith('@')) dest = new Set(est.nodos.filter(n => n.anden === d.slice(1)).map(n => n.id));
  else dest = d;
  const evitar = $('#ruta-acc').checked ? new Set([2, 4]) : new Set();
  const r = rutaMasCorta(estado.grafo, o, dest, evitar);
  const N = Object.fromEntries(est.nodos.map(n => [n.id, n]));
  if (!r) {
    estado.visor.marcarRuta(null);
    const sinRestr = evitar.size ? rutaMasCorta(estado.grafo, o, dest) : null;
    box.innerHTML = evitar.size && sinRestr
      ? `<p class="err">No hay ruta <b>sin escaleras</b> entre estos puntos.</p><p class="ayuda">Sí existe una ruta usando escaleras (${fmt.s(sinRestr.tiempo)}). Desmarca la opción para verla.</p>`
      : `<p class="err">No hay conexión entre estos puntos respetando el sentido de los arcos.</p><p class="ayuda">Puede deberse a arcos unidireccionales (por ejemplo, torniquetes o puertas de salida) o a una desconexión en el feed.</p>`;
    return;
  }
  if (!r.pasos.length) {
    estado.visor.marcarRuta(null);
    box.innerHTML = '<p class="ayuda">Origen y destino son el mismo punto: recorrido nulo (0 s).</p>';
    return;
  }
  estado.visor.marcarRuta(r);
  const largo = r.pasos.reduce((s, p) => s + (p.arco.largo || 0), 0);
  const cuenta = {};
  for (const p of r.pasos) cuenta[p.arco.modo] = (cuenta[p.arco.modo] || 0) + 1;
  const zs = r.pasos.map(p => N[p.a].z).concat(N[o].z);
  box.innerHTML = `
    <div class="tot"><div><b>${fmt.s(r.tiempo)}</b><span class="muted">tiempo</span></div><div><b>${r.pasos.length}</b><span class="muted">tramos</span></div><div><b>${largo ? fmt.n(largo) + ' m' : '—'}</b><span class="muted">caminata</span></div><div><b>${fmt.n(Math.max(...zs) - Math.min(...zs))} m</b><span class="muted">desnivel</span></div></div>
    <div class="muted" style="margin-bottom:6px">${Object.entries(cuenta).map(([m, c]) => `${c}× ${NOMBRE_MODO[m]}`).join(' · ')}${evitar.size ? ' · <b>sin escaleras</b>' : ''}</div>
    <ol>${r.pasos.map(p => `<li><b>${esc(p.arco.info.tipo)}</b>${p.arco.bidir ? '' : ' <span title="Arco de un solo sentido">→</span>'} hasta ${esc(N[p.a].nombre || N[p.a].etiqueta)} <span class="muted">(${fmt.s(p.arco.tiempo ?? 0)})</span></li>`).join('')}</ol>`;
}

// =================================================================== inspector
function inspector(sel) {
  const panel = $('#inspector'), body = $('#insp-body');
  if (!sel || !estado.est) { panel.hidden = true; estado.visor?.resize(); return; }
  const est = estado.est;
  const N = Object.fromEntries(est.nodos.map(n => [n.id, n]));
  const nivelNom = id => est.niveles.find(l => l.id === id)?.nombre || id;
  // fila con etiqueta humana y, si corresponde, el nombre original del atributo GTFS
  const fila = (k, v, gtfs) => (v == null || v === '' ? '' : `<tr><td class="attr-k">${k}${gtfs ? `<br><code>${gtfs}</code>` : ''}</td><td>${v}</td></tr>`);
  const tabla = filas => { const h = filas.join(''); return h ? `<table>${h}</table>` : ''; };
  const seccion = (t, contenido, abierta = true) => (contenido ? `<details class="grupo-i" ${abierta ? 'open' : ''}><summary>${t}</summary>${contenido}</details>` : '');
  const ATR = { acceso: 'Acceso asociado', via: 'Vía', orientacion: 'Orientación', extremo: 'Extremo', variante: 'Variante', elemento: 'Elemento físico', linea: 'Línea', numero: 'N°', posicion: 'Posición en andén', combinacion: 'Combinación', conecta: 'Conecta con' };
  const acciones = id => `<div class="acciones">
      <button class="btn" data-accion="ubicar">${icono('ubicar', 14)} Centrar</button>
      <button class="btn" data-accion="copiar" data-valor="${esc(id)}">${icono('copiar', 14)} Copiar ID</button>
      <button class="btn ghost" data-accion="limpiar">Limpiar</button></div>`;
  const obs = id => {
    const q = (est.calidad || []).filter(x => x.ref === id);
    return q.length ? seccion(`Observaciones (${q.length})`, `<ul class="qa">${q.map(x => `<li class="${x.severidad}"><span class="sev">${x.severidad.toUpperCase()}</span> · ${esc(x.mensaje)}</li>`).join('')}</ul>`) : '';
  };
  let html = '';
  if (sel.kind === 'nodo') {
    const n = N[sel.id];
    const arcs = est.arcos.filter(a => a.de === n.id || a.a === n.id);
    const wb = ['Sin información', 'Accesible', 'No accesible'][n.wb];
    html = `<div class="insp"><div class="insp-tipo" style="color:${COLOR_CAT[n.cat]}">${NOMBRE_CAT[n.cat] || n.cat}</div>
      <h2>${esc(n.nombre || n.etiqueta)}</h2><div class="id">${esc(n.id)}</div>
      ${acciones(n.id)}
      ${obs(n.id)}
      ${seccion('Identificación', tabla([
        fila('Nombre', esc(n.nombre || '—'), 'stop_name'),
        fila('Etiqueta decodificada', esc(n.etiqueta)),
        fila('Tipo de ubicación', `${n.lt} · ${['Andén', 'Estación', 'Acceso', 'Nodo genérico', 'Zona de embarque'][n.lt]}`, 'location_type'),
        ...Object.entries(n.attrs).filter(([k]) => k !== 'codigo').map(([k, v]) => fila(ATR[k] || k, esc(v === true ? 'sí' : v))),
        fila('Andén', n.anden ? esc(n.anden) : null),
      ]))}
      ${seccion(`Conectividad (${arcs.length} arcos)`, `<ul>${arcs.map(a => {
        const otro = a.de === n.id ? a.a : a.de;
        const flecha = a.bidir ? '↔' : a.de === n.id ? '→' : '←';
        return `<li data-k="arco" data-id="${esc(a.id)}" tabindex="0"><span class="sw" style="background:${COLOR_MODO[a.modo]}"></span><span>${flecha} ${esc(N[otro]?.nombre || N[otro]?.etiqueta || otro)}<br><span class="muted">${esc(a.info.tipo)} · ${esc(a.id)}</span></span></li>`;
      }).join('')}</ul>`)}
      ${seccion('Accesibilidad', tabla([fila('Silla de ruedas', `${n.wb} · ${wb}`, 'wheelchair_boarding')]), false)}
      ${seccion('Geometría', tabla([
        fila('Nivel', esc(nivelNom(n.nivel)), 'level_id'),
        fila('Cota estimada', `${n.z.toFixed(1)} m`),
        fila('Coordenada', n.geo ? `${n.geo[0].toFixed(6)}, ${n.geo[1].toFixed(6)}` : '<span class="muted">sin coordenada: posición reconstruida</span>', 'stop_lat, stop_lon'),
      ]), false)}</div>`;
  } else if (sel.kind === 'arco') {
    const a = est.arcos.find(x => x.id === sel.id);
    const nd = id => `<a data-k="nodo" data-id="${esc(id)}" style="color:var(--accent);cursor:pointer">${esc(N[id]?.nombre || N[id]?.etiqueta || id)}</a>`;
    const sinEsc = ![2, 4].includes(a.modo);
    html = `<div class="insp"><div class="insp-tipo" style="color:${COLOR_MODO[a.modo]}">${NOMBRE_MODO[a.modo]}</div>
      <h2>${esc(a.info.tipo)}</h2><div class="id">${esc(a.id)}</div>
      ${acciones(a.id)}
      ${obs(a.id)}
      ${seccion('Identificación', tabla([
        fila('Tipo de arco', `${a.modo} · ${NOMBRE_MODO[a.modo]}`, 'pathway_mode'),
        ...Object.entries(a.info).filter(([k]) => !['codigo', 'modo', 'tipo'].includes(k)).map(([k, v]) => fila(ATR[k] || k, esc(v))),
      ]))}
      ${seccion('Conectividad', tabla([
        fila('Desde', nd(a.de), 'from_stop_id'),
        fila('Hasta', nd(a.a), 'to_stop_id'),
        fila('Sentido', a.bidir ? 'Bidireccional ↔' : 'Solo en un sentido →', 'is_bidirectional'),
        fila('Tiempo', a.tiempo != null ? fmt.s(a.tiempo) : null, 'traversal_time'),
      ]))}
      ${seccion('Accesibilidad', tabla([
        fila('Ruta sin escaleras', sinEsc ? `<span class="ok">${icono('ok', 13)} Utilizable</span>` : `<span class="no">${icono('no', 13)} Excluido (escalera)</span>`),
        fila('Peldaños', a.peldanos != null ? `${a.peldanos} ${a.peldanos > 0 ? '(sube)' : '(baja)'}` : null, 'stair_count'),
        fila('Pendiente máxima', a.pendiente, 'max_slope'),
        fila('Ancho mínimo', a.ancho != null ? fmt.m(a.ancho) : null, 'min_width'),
      ]), false)}
      ${seccion('Geometría', tabla([
        fila('Largo', a.largo != null ? fmt.m(a.largo) : null, 'length'),
        fila('Desnivel estimado', fmt.m(Math.abs(N[a.a].z - N[a.de].z))),
      ]), false)}</div>`;
  } else if (sel.kind === 'anden') {
    const an = est.andenes.find(x => x.id === sel.id);
    const bas = est.nodos.filter(n => n.anden === an.id);
    const fuente = { calle: 'según la avenida (trazados de bus)', trazado: 'según el trazado (shapes.txt)', manual: 'manual (ejes_manuales.csv)' }[an.eje_fuente] || 'shapes.txt';
    const accAnd = bas.map(b => est.accesibilidad?.[b.id]).filter(Boolean);
    const todo = k => accAnd.length && accAnd.every(x => x[k]);
    html = `<div class="insp"><div class="insp-tipo" style="color:${estado.red.lineas.find(l => l.id === an.linea)?.color}">Andén · ${an.linea}</div>
      <h2>${esc(an.nombre)}</h2><div class="id">${esc(an.id)}</div>
      ${acciones(an.id)}
      ${obs(an.id)}
      ${seccion('Identificación', tabla([fila('Línea', an.linea), fila('Vía', an.via), fila('Nivel', esc(nivelNom(an.nivel)), 'level_id')]))}
      ${seccion(`Conectividad (${bas.length} zonas de embarque)`, `<ul>${bas.map(b => `<li data-k="nodo" data-id="${esc(b.id)}" tabindex="0"><span class="sw" style="background:${COLOR_CAT.embarque}"></span>${esc(b.nombre)}</li>`).join('')}</ul>`)}
      ${seccion('Accesibilidad', tabla([
        fila('Entrar sin escaleras', accAnd.length ? (todo('entrada_sin_escaleras') ? `<span class="ok">${icono('ok', 13)} Sí</span>` : `<span class="no">${icono('no', 13)} No en todas las zonas</span>`) : null),
        fila('Salir sin escaleras', accAnd.length ? (todo('salida_sin_escaleras') ? `<span class="ok">${icono('ok', 13)} Sí</span>` : `<span class="no">${icono('no', 13)} No en todas las zonas</span>`) : null),
      ]), false)}
      ${seccion('Geometría', tabla([
        fila('Cota estimada', `${an.z.toFixed(1)} m`),
        fila('Orientación del eje', `${(Math.atan2(an.eje[0], an.eje[1]) * 180 / Math.PI).toFixed(0)}°`),
        fila('Fuente de la orientación', fuente),
        fila('Largo dibujado', fmt.m(an.largo)),
      ]), false)}</div>`;
  }
  body.innerHTML = html;
  const wasHidden = panel.hidden;
  panel.hidden = false;
  if (wasHidden) estado.visor?.resize();
}

// =================================================================== router y teclado
/** Rutas: #/ inicio · #/explorar · #/explorar/demanda · #/estacion/ID · #/analizar[/herramienta] · #/simular · #/recursos.
 *  Se aceptan las antiguas (#/accesibilidad, #/explorar?est=) para no romper enlaces guardados. */
async function router() {
  const h = location.hash || '#/';
  const [ruta, qs] = h.slice(1).split('?');
  const q = new URLSearchParams(qs || '');
  const m = ruta.match(/^\/estacion\/(.+)$/);
  if (m) { await activarEspacio(null); await abrirEstacion(decodeURIComponent(m[1])); return; }
  estado.visor?.seleccionar(null, null);
  if (ruta === '/' || ruta === '') { await activarEspacio(null); mostrarVista('inicio'); pintarInicio(estado); return; }
  if (ruta === '/recursos') { await activarEspacio(null); mostrarVista('recursos'); pintarRecursos(estado); return; }
  mostrarVista('red');
  if (ruta === '/explorar' && q.get('est')) { await activarEspacio('explorar', q.get('est')); return; }   // enlace antiguo
  if (ruta === '/explorar') { await activarEspacio('red'); return; }
  if (ruta === '/explorar/demanda') { await activarEspacio('explorar', q.get('est')); return; }
  if (ruta === '/accesibilidad' || ruta === '/analizar/fallas') { await activarEspacio('accesibilidad'); return; }
  const an = ruta.match(/^\/analizar(?:\/(tiempos|acumulada|costos|matriz))?$/);
  if (an) { estado.sub = an[1] || estado.sub || 'tiempos'; await activarEspacio('analizar', q); return; }
  if (ruta === '/simular') { await activarEspacio('simular', q); return; }
  location.hash = '#/';
}

/** Espacios de la vista de red: red (estaciones y tiempos) · explorar (demanda) · accesibilidad. */
async function activarEspacio(esp, estacion = null) {
  const antes = estado.espacio;
  if (esp === null) {
    if (antes !== 'red') { modulos.explorar?.activar(false); modulos.acc?.activar(false); modulos.analizar?.activar(false); modulos.simular?.activar(false); }
    estado.espacio = 'red'; estado.mapa?.isocronas(null, null, false); return;
  }
  estado.espacio = esp;
  $$('.espacio-panel').forEach(p => (p.hidden = p.dataset.espacioPanel !== esp));
  $('#linea-tiempo').hidden = esp !== 'explorar';
  $('#leyenda-red').hidden = esp !== 'red';
  document.body.dataset.espacio = esp;
  if (antes === 'explorar' && esp !== 'explorar') modulos.explorar.activar(false);
  if (antes === 'accesibilidad' && esp !== 'accesibilidad') modulos.acc.activar(false);
  if (antes === 'analizar' && esp !== 'analizar') modulos.analizar.activar(false);
  if (antes === 'simular' && esp !== 'simular') modulos.simular.activar(false);
  if (esp !== 'analizar' || estado.sub !== 'tiempos') { if (estado.od && !(esp === 'analizar' && estado.sub === 'tiempos')) estado.mapa?.isocronas(null, null, false); }
  if (esp !== 'red' && document.body.classList.contains('panel-oculto')) aplicarPanel(false);
  pintarRail();
  barra({ modo: modoActual() });
  if (esp === 'explorar') await modulos.explorar.activar(true, { estacion });
  if (esp === 'accesibilidad') await modulos.acc.activar(true);
  if (esp === 'analizar') await modulos.analizar.activar(true, { herramienta: estado.sub, q: estacion });
  if (esp === 'simular') await modulos.simular.activar(true, { q: estacion });
  if (esp === 'red') { estado.mapa?.bip.mostrar(null); estado.mapa?.isocronas(null, null, false); }
  barra({ ayuda: { red: 'Clic en una estación para abrir su ficha · / para buscar', analizar: 'Clic en una estación para analizarla · las cifras indican su origen', simular: 'Clic en una estación para elegirla como área del escenario', explorar: 'Elige hora, día y público en la barra inferior', accesibilidad: 'Clic en un equipo para ver su detalle' }[esp] || '' });
  setTimeout(() => estado.mapa?.redimensionar(), 0);
}
const modulos = {};

const escribiendo = el => el && (['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName) || el.isContentEditable);
document.addEventListener('keydown', e => {
  if ($('#dlg-ayuda').open) return;
  if (e.key === '/' && !escribiendo(document.activeElement)) { e.preventDefault(); $('#buscar').focus(); return; }
  if (e.key !== 'Escape' || escribiendo(document.activeElement)) return;
  if (estado.vista !== 'est') return;
  // Esc es reversible por pasos: primero la selección, luego el esquema, luego volver a la red
  if (!$('#inspector').hidden) { estado.visor?.seleccionar(null, null); return; }
  if (!$('#esq-panel').hidden) { $('#chk-esq').checked = false; mostrarEsquema(false); return; }
  irA(null);
});
document.addEventListener('click', e => { const a = e.target.closest('[data-go="red"]'); if (a) { e.preventDefault(); irA(null); } });

// =================================================================== preferencias de interfaz
function aplicarPanel(oculto) {
  document.body.classList.toggle('panel-oculto', oculto);
  const b = $('#btn-panel');
  b.innerHTML = icono(oculto ? 'panel_abrir' : 'panel', 18);
  b.setAttribute('aria-pressed', String(oculto));
  try { sessionStorage.setItem('panelOculto', oculto ? '1' : ''); } catch (e) { /* sin almacenamiento */ }
  setTimeout(() => { estado.mapa?.redimensionar(); estado.visor?.resize(); }, 0);
}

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
  $('#btn-panel').onclick = () => aplicarPanel(!document.body.classList.contains('panel-oculto'));
  let oculto = false;
  try { oculto = sessionStorage.getItem('panelOculto') === '1'; } catch (e) { /* */ }
  aplicarPanel(oculto);
  $('#btn-ayuda').onclick = () => $('#dlg-ayuda').showModal();
  // grupos plegables: recordar cuáles están abiertos
  let grupos = {};
  try { grupos = JSON.parse(localStorage.getItem('gruposCapas2') || '{}'); } catch (e) { /* */ }   // v2: capas avanzadas y técnicas parten plegadas
  $$('details.grupo').forEach(d => {
    if (d.dataset.grupo in grupos) d.open = grupos[d.dataset.grupo];
    d.addEventListener('toggle', () => {
      grupos[d.dataset.grupo] = d.open;
      try { localStorage.setItem('gruposCapas2', JSON.stringify(grupos)); } catch (e) { /* */ }
    });
  });
  if (matchMedia('(max-width: 767px)').matches) { $('#leyenda-red').open = false; $('#leyenda-3d').open = false; }
  initRail();
  pintarRail();
}

window.addEventListener('error', e => aviso(`Error inesperado: ${e.message}`, 'error'));
window.addEventListener('unhandledrejection', e => aviso(`Error inesperado: ${e.reason?.message || e.reason}`, 'error'));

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
  try { estado.versiones = await getJSON('data/versiones.json'); } catch (e) { estado.versiones = null; }
  const vv = estado.versiones;
  $('#ctx-datos').textContent = `Datos ${(vv?.feed.version || estado.red.feed.version || '').split('.')[0]}`;
  $('#ctx-datos').title = vv ? `Feed ${vv.feed.id} · ${vv.grafo.id} · ${vv.servicio.id} · ${vv.demanda.id} · ${vv.codigo.id}. Ver Recursos.` : 'Versión de los datos';
  initRed();
  initOD();
  initContexto();
  const ctx = { estado, irA, aviso, barra, getJSON, activarOD, setCtx, PERIODOS };
  modulos.explorar = crearExplorar(ctx); modulos.explorar.init();
  modulos.acc = crearAccesibilidad(ctx); modulos.acc.init();
  modulos.analizar = crearAnalizar(ctx); modulos.analizar.init();
  modulos.simular = crearSimular(ctx); modulos.simular.init();
  setCtx({}, { silencioso: true });
  document.addEventListener('click', e => { const b = e.target.closest('[data-analizar-est]'); if (b) location.hash = `#/analizar/tiempos?o=${encodeURIComponent(b.dataset.analizarEst)}`; });
  mostrarVista('red');
  try {
    estado.mapa = await crearMapa('mapa', estado.red, {
      onSelect: id => (estado.espacio === 'explorar' ? modulos.explorar.seleccionar(id) : estado.espacio === 'accesibilidad' ? modulos.acc.seleccionarEstacion(id) : estado.espacio === 'analizar' ? modulos.analizar.seleccionar(id) : estado.espacio === 'simular' ? modulos.simular.seleccionar(id) : irA(id)),
      tiempoDe: id => (estado.espacio === 'analizar' && estado.sub === 'tiempos' ? estado.od?.tiempos?.[id] : undefined),
      bipPopup: (capa, props) => modulos.explorar.popupCapa(capa, props),
      popupExtra: id => (estado.espacio === 'explorar' ? modulos.explorar.popup(id) : estado.espacio === 'accesibilidad' ? modulos.acc.popup(id) : estado.espacio === 'analizar' ? modulos.analizar.popup(id) : estado.espacio === 'simular' ? '<div class="cta">Clic para elegir esta estación →</div>' : '<div class="cta">Clic para abrir la ficha de la estación →</div>'),
    });
    if (estado.mapa.sinBase) aviso('Mapa base no disponible (sin conexión). La red y los modelos siguen funcionando.', 'aviso');
  } catch (e) {
    console.error(e);
    aviso('No se pudo iniciar el mapa. La lista de estaciones y los modelos 3D siguen disponibles.', 'error', 0);
  }
  listaEstaciones();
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
  $('#esq-ctrl').hidden = !cods.length;
  $('#chk-esq').disabled = !cods.length;
  $('#chk-esq').parentElement.hidden = !cods.length;
  $('#esq-codigos').innerHTML = cods.map(c => `<button class="chip" data-c="${esc(c)}">${esc(c)}${idx[c].linea ? ` · ${esc(idx[c].linea)}` : ''}</button>`).join('');
  esq.cod = cods[0] || null;
  if (!cods.length) { $('#chk-esq').checked = false; mostrarEsquema(false); return; }
  if ($('#chk-esq').checked) mostrarEsquema(true);
  marcarChips();
}

function marcarChips() { $$('#esq-codigos .chip').forEach(b => { const on = b.dataset.c === esq.cod; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }); }

function ajustarEsquema() {
  const v = $('#esq-view'), im = $('#esq-img');
  if (!im.naturalWidth) return;
  esq.s = Math.min(v.clientWidth / im.naturalWidth, v.clientHeight / im.naturalHeight);
  esq.x = (v.clientWidth - im.naturalWidth * esq.s) / 2; esq.y = (v.clientHeight - im.naturalHeight * esq.s) / 2;
  aplicarEsquema();
}
function aplicarEsquema() { $('#esq-img').style.transform = `translate(${esq.x}px,${esq.y}px) scale(${esq.s})`; }
function zoomEsquema(k) {
  const v = $('#esq-view'), cx = v.clientWidth / 2, cy = v.clientHeight / 2;
  const s2 = Math.min(Math.max(esq.s * k, 0.05), 4);
  esq.x = cx - (cx - esq.x) * (s2 / esq.s); esq.y = cy - (cy - esq.y) * (s2 / esq.s); esq.s = s2; aplicarEsquema();
}

function mostrarEsquema(on) {
  const p = $('#esq-panel');
  p.hidden = !on || !esq.cod;
  if (p.hidden) return;
  const info = esq.idx[esq.cod];
  $('#esq-titulo').textContent = `Esquema ${esq.cod} · ${estado.est.nombre}`;
  const im = $('#esq-img');
  im.onload = ajustarEsquema;
  im.onerror = () => { aviso(`No se pudo cargar el esquema ${esq.cod}.`, 'aviso'); $('#chk-esq').checked = false; p.hidden = true; };
  im.src = `data/esquemas/${info.archivo}`;
  if (im.complete && im.naturalWidth) ajustarEsquema();
}

(function initEsquema() {
  $('#esq-codigos').addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; esq.cod = b.dataset.c; marcarChips(); $('#chk-esq').checked = true; mostrarEsquema(true); });
  $('#chk-esq').onchange = e => mostrarEsquema(e.target.checked);
  $('#esq-x').onclick = () => { $('#chk-esq').checked = false; mostrarEsquema(false); };
  $('#esq-ajustar').onclick = () => { if ($('#esq-panel').hidden) { $('#chk-esq').checked = true; mostrarEsquema(true); } else ajustarEsquema(); };
  $('#esq-mas').onclick = () => zoomEsquema(1.25);
  $('#esq-menos').onclick = () => zoomEsquema(0.8);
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

// =================================================================== servicio
const PERIODOS = { punta_manana: 'Punta mañana (7–9 h)', valle: 'Valle (10–17 h)', punta_tarde: 'Punta tarde (18–20 h)', noche: 'Noche (21–23 h)' };
const mmss = s => (s == null ? '—' : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`);
const minutos = s => (s == null ? '—' : s < 3600 ? `${Math.round(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`);

async function panelViaje() {
  const id = estado.est.id;
  if (!$('#v-periodo').options.length) $('#v-periodo').innerHTML = Object.entries(PERIODOS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
  $('#v-periodo').value = estado.ctx.periodo;            // el período viene del contexto compartido
  $('#v-acc').checked = estado.ctx.perfil === 'sin_escaleras';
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
    ['#v-puerta', '#v-transb', '#v-buses'].forEach(s => ($(s).innerHTML = '<div class="vacio"><p>Sin datos de servicio para esta estación.</p><details><summary>Ayuda avanzada</summary><p class="ayuda">Ejecuta <code>python -m pipeline.servicio</code>.</p></details></div>'));
    estado.visor?.setBuses([]);
    estado.visor?.setTrazados([]);
  }
}

function pintarViaje() {
  const sv = estado.serv, est = estado.est; if (!sv) return;
  const per = $('#v-periodo').value, acc = $('#v-acc').checked;
  const nomAcc = Object.fromEntries(est.nodos.filter(n => n.cat === 'acceso').map(n => [n.id, n.nombre || n.etiqueta]));
  const nomAnd = id => { const a = est.andenes.find(x => x.id === id); return a ? `${a.linea} · ${a.nombre.replace(est.nombre, '').trim() || 'vía ' + a.via}` : id; };
  // tiempo hasta el tren: por andén, del mejor al peor acceso
  const filas = sv.puerta_tren.map(r => {
    const cam = acc ? r.caminata_sin_escaleras : r.caminata;
    const t = r.total[per];
    return { ...r, cam, esp: t?.espera, tot: t ? (acc ? t.sin_escaleras : t.normal) : null };
  });
  const porAnden = {};
  for (const f of filas) (porAnden[f.anden] ||= []).push(f);
  let h = `<table class="vt"><caption class="sr">Tiempo hasta el tren, ${esc(PERIODOS[per])}</caption><thead><tr><th scope="col">Andén</th><th scope="col">Acceso</th><th class="n" scope="col">Caminata</th><th class="n" scope="col">Espera</th><th class="n" scope="col">Total</th></tr></thead><tbody>`;
  for (const [and, fs] of Object.entries(porAnden)) {
    fs.sort((a, b) => (a.tot ?? 1e9) - (b.tot ?? 1e9));
    fs.forEach((f, i) => {
      h += `<tr>${i === 0 ? `<td rowspan="${fs.length}">${esc(nomAnd(and))}<div class="muted">cada ${mmss(sv.andenes[and]?.esperas?.[per]?.intervalo_s)}</div></td>` : ''}
        <td>${esc(nomAcc[f.acceso] || f.acceso)}</td><td class="n ${f.cam == null ? 'na' : ''}">${f.cam == null ? 'sin ruta' : mmss(f.cam)}</td>
        <td class="n">${mmss(f.esp)}</td><td class="n tot ${f.tot == null ? 'na' : ''}">${mmss(f.tot)}</td></tr>`;
    });
  }
  $('#v-puerta').innerHTML = h + `</tbody></table><p class="ayuda">Período: <b>${esc(PERIODOS[per])}</b>${acc ? ' · sin escaleras' : ''}.</p>`;
  // combinaciones
  const lin = id => sv.andenes[id]?.linea;
  const tr = sv.transbordos.filter(t => lin(t.de) && lin(t.a) && lin(t.de) !== lin(t.a));
  $('#v-transb').innerHTML = tr.length ? `<table class="vt"><thead><tr><th scope="col">Desde</th><th scope="col">Hacia</th><th class="n" scope="col">Caminata</th><th class="n" scope="col">Sin escaleras</th></tr></thead><tbody>${tr
    .sort((a, b) => (a.normal ?? 1e9) - (b.normal ?? 1e9))
    .map(t => `<tr><td>${esc(nomAnd(t.de))}</td><td>${esc(nomAnd(t.a))}</td><td class="n">${mmss(t.normal)}</td><td class="n ${t.sin_escaleras == null ? 'na' : ''}">${t.sin_escaleras == null ? 'sin ruta' : mmss(t.sin_escaleras)}</td></tr>`).join('')}</tbody></table>
    <p class="ayuda">Caminata entre andenes según <code>traversal_time</code>, más la espera del tren de destino. Archivo GTFS simulado, no oficial: <code>simulado/transfers.txt</code>.</p>`
    : '<div class="vacio"><p>No es estación de combinación.</p></div>';
  // buses
  const porAcc = {};
  for (const b of sv.buses) (porAcc[b.acceso] ||= []).push(b);
  $('#v-buses').innerHTML = sv.buses.length ? Object.entries(porAcc).map(([a, bs]) => `
    <div class="muted" style="margin:6px 0 4px">${esc(nomAcc[a] || a)}</div>
    ${bs.map(b => `<div class="bus-par"><div class="h"><b>${esc(b.nombre)}</b><span class="muted">${b.dist_m} m · ${mmss(b.caminata_s)}</span></div>
      <div class="rec">${b.recorridos.map(r => `<span class="bus-chip" style="background:${r.color}" title="${esc(r.destino)} · ${r.intervalo_s[per] ? 'cada ' + mmss(r.intervalo_s[per]) : 'sin servicio en el período'}">${esc(r.nombre)}</span>`).join('')}</div></div>`).join('')}`).join('')
    + `<p class="ayuda">${sv.buses_resumen.paraderos} paraderos · ${sv.buses_resumen.recorridos} recorridos. Pasa el cursor sobre un recorrido para ver destino y frecuencia en el período.</p>`
    : '<div class="vacio"><p>No hay paraderos a menos de 150 m de los accesos.</p></div>';
}

// =================================================================== tiempos de viaje en la red (OD)
function initOD() {
  const sel = $('#od-origen');
  sel.innerHTML += [...estado.red.estaciones].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')).map(e => `<option value="${esc(e.id)}">${esc(e.nombre)}</option>`).join('');
  $('#od-periodo').innerHTML = ['punta_manana', 'valle'].map(k => `<option value="${k}">${PERIODOS[k]}</option>`).join('');
  sel.onchange = () => activarOD(sel.value || null);
  $('#od-activar').onclick = () => { modoOD(true); $('#od-origen').focus(); };
  $('#od-limpiar').onclick = () => { sel.value = ''; activarOD(null); };
}

function modoOD() { /* el análisis de tiempos vive ahora en Analizar: los controles siempre visibles */ }

async function activarOD(origen) {
  if (origen) modoOD(true);
  $('#od-origen').value = origen || '';
  if (!origen) { estado.od = null; estado.mapa?.isocronas(null); $('#od-res').innerHTML = '<div class="vacio"><p>Elige una estación de origen en la lista o haz clic en el mapa.</p></div>'; modulos.analizar?.tiempos(null); barra({ modo: modoActual() }); return; }
  if (!estado.odData) {
    try { estado.odData = await getJSON('data/od.json'); }
    catch (e) { $('#od-res').innerHTML = '<div class="vacio"><p><b>Error de datos:</b> el análisis de tiempos no está disponible. El mapa y la lista siguen operativos.</p><details><summary>Ayuda avanzada</summary><p class="ayuda">Falta <code>data/od.json</code>: ejecuta <code>python -m pipeline.servicio</code>.</p></details></div>'; return; }
  }
  const D = estado.odData, per = periodoOD(), acc = $('#od-acc').checked;
  const notaPer = per !== estado.ctx.periodo ? `<p class="nota">La matriz de tiempos de red se calcula para punta mañana y valle; para «${esc(PERIODOS[estado.ctx.periodo])}» se usa <b>${esc(PERIODOS[per])}</b>.</p>` : '';
  const i = D.ids.indexOf(origen);
  const fila = D.matrices[`${per}|${acc ? 'sin_escaleras' : 'normal'}`][i];
  const normal = D.matrices[`${per}|normal`][i];
  const tiempos = Object.fromEntries(D.ids.map((id, j) => [id, fila[j]]));
  estado.od = { origen, tiempos, per, acc };
  if (estado.espacio === 'analizar' && estado.sub === 'tiempos') estado.mapa?.isocronas(tiempos, origen);
  const v = fila.filter((x, j) => j !== i && x != null);
  const sinRuta = D.ids.filter((id, j) => j !== i && fila[j] == null && normal[j] != null);
  const nom = id => estado.red.estaciones.find(e => e.id === id)?.nombre || id;
  $('#od-res').innerHTML = `${notaPer}
    <div class="od-leyenda" aria-hidden="true"></div><div class="od-esc"><span>0</span><span>15 min</span><span>30 min</span><span>60+ min</span></div>
    <div class="od-estados"><span><i style="background:var(--muted)"></i>Sin ruta${acc ? ' sin escaleras' : ''}</span><span><i style="border:2px solid var(--muted);background:transparent"></i>Sin datos</span><span><i style="background:var(--txt)"></i>Origen</span></div>
    <p style="margin:8px 0 2px"><b>${v.length}</b> de ${D.ids.length - 1} estaciones alcanzables${acc ? ' sin escaleras' : ''} · mediana <b>${minutos(v.sort((a, b) => a - b)[Math.floor(v.length / 2)])}</b> · máx. ${minutos(v[v.length - 1])}</p>
    ${acc && sinRuta.length ? `<p class="ayuda">Sin ruta sin escaleras (gris en el mapa): ${sinRuta.map(nom).join(', ')}</p>` : ''}
    ${acc && !v.length ? '<p class="ayuda">La estación de origen no tiene ruta sin escaleras desde la calle hasta sus andenes.</p>' : ''}
    <p class="ayuda">Pasa el cursor por una estación para ver su tiempo; haz clic para ver el desglose.</p>
    <div id="od-desglose"></div>`;
  modulos.analizar?.tiempos(origen);
  barra({ modo: modoActual() });
}

// =================================================================== demanda observada en la estación
const resDem = { dia: 'laboral', publico: 'todos' };
const DIAS_TXT = { laboral: 'Laboral', sabado: 'Sábado', domingo: 'Domingo' };
const PUB_TXT = { todos: 'Todo público', mayor: 'Adultos mayores', estudiante: 'Estudiantes' };
const COLOR_PUB = { todos: '#4fc3f7', mayor: '#c084fc', estudiante: '#f59e0b' };

async function pintarDemandaEstacion(id) {
  const el = $('#res-demanda');
  let p = null;
  try { p = await modulos.explorar.perfil(id); } catch { /* sin datos */ }
  if (estado.est?.id !== id) return;
  if (!p) { el.innerHTML = '<div class="vacio"><p>No hay datos de demanda para esta estación.</p></div>'; return; }
  const sum = v => (v ? v.reduce((a, b) => a + b, 0) : 0);
  const serie = p[resDem.dia]?.[resDem.publico];
  const total = p[resDem.dia]?.todos;
  if (!serie) { el.innerHTML = '<div class="vacio"><p>No hay datos para ese día.</p></div>'; return; }
  const pico = serie.indexOf(Math.max(...serie));
  const series = [{ v: serie, color: COLOR_PUB[resDem.publico], nombre: PUB_TXT[resDem.publico], relleno: true }];
  if (resDem.publico !== 'todos') series.unshift({ v: total, color: '#9aaabd', nombre: 'Todo público', ancho: 1 });
  el.innerHTML = `
    <div class="seg" role="group" aria-label="Día">${Object.entries(DIAS_TXT).map(([k, t]) => `<button data-res-dia="${k}" class="${k === resDem.dia ? 'on' : ''}" aria-pressed="${k === resDem.dia}" ${p[k] ? '' : 'disabled'}>${t}</button>`).join('')}</div>
    <div class="chips" role="group" aria-label="Público">${Object.entries(PUB_TXT).map(([k, t]) => `<button class="chip ${k === resDem.publico ? 'on' : ''}" data-res-pub="${k}" aria-pressed="${k === resDem.publico}">${t}</button>`).join('')}</div>
    ${curvaSVG(series)}
    <p class="ayuda"><b>${miles(sum(serie))}</b> entradas · ${DIAS_TXT[resDem.dia].toLowerCase()} · ${PUB_TXT[resDem.publico].toLowerCase()}${resDem.publico !== 'todos' ? ` (${Math.round((100 * sum(serie)) / Math.max(1, sum(total)))} % del total, línea gris)` : ''} · máximo a las <b>${hhmm(pico)}</b>. Fuente: tablas de viajes DTPM, abril 2026${resDem.dia === 'laboral' ? ' (promedio de 5 días)' : ''}.</p>
    <details class="tabla-alt"><summary>Ver como tabla</summary>${modulos.explorar.tablaHoras(serie, 'Entradas')}</details>`;
  el.onclick = e => {
    const d = e.target.closest('[data-res-dia]'); if (d && !d.disabled) { resDem.dia = d.dataset.resDia; pintarDemandaEstacion(id); }
    const q = e.target.closest('[data-res-pub]'); if (q) { resDem.publico = q.dataset.resPub; pintarDemandaEstacion(id); }
  };
}

async function marcarExposicion(id) {
  const ex = await modulos.acc.deEstacion(id);
  if (!ex || estado.est?.id !== id) return;
  $$('#acc-criticos li').forEach(li => {
    const eq = li.querySelector('b')?.textContent;
    const p = ex[eq]?.laboral;
    if (p && !li.querySelector('.expo')) li.querySelector('.cnt').insertAdjacentHTML('afterend', `<div class="expo">${icono('personas', 13)} ${miles(p[0])} personas/día laboral usan los andenes que dependen de él (${miles(p[1])} adultos mayores)</div>`);
  });
}
