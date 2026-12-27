// Espacio «Explorar»: recorrido guiado (storymap) y exploración libre de la demanda observada (bip!).
// Capas: demanda (mapa de calor), líneas de deseo, carga por tramo y cuencas. Temporalidad: día y media hora.
import { curvaSVG, hhmm, miles } from './graficos.js';
import { icono } from './iconos.js';
import { esc } from './estilos.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

const DIAS = { laboral: 'Laboral', sabado: 'Sábado', domingo: 'Domingo' };
const PUBLICOS = { todos: 'Todo público', mayor: 'Adultos mayores', estudiante: 'Estudiantes' };
const COLOR_PUB = { todos: '#4fc3f7', mayor: '#c084fc', estudiante: '#f59e0b' };
const CAPAS = {
  demanda: { nombre: 'Demanda', ico: 'movimiento', ayuda: 'Entradas o salidas por estación en cada media hora, como mapa de calor.' },
  flujos: { nombre: 'Líneas de deseo', ico: 'ruta', ayuda: 'Pares de estaciones con más viajes en la hora: de dónde a dónde se mueve la gente.' },
  carga: { nombre: 'Carga por tramo', ico: 'circulacion', ayuda: 'Personas que pasan por cada tramo entre estaciones, asignando cada viaje por la ruta más corta.' },
  cuencas: { nombre: 'Cuencas', ico: 'entorno', ayuda: 'Zonas donde empiezan los viajes de quienes entran a una estación (día laboral).' },
};

export function crearExplorar(ctx) {
  const { estado, irA, aviso, barra } = ctx;
  const st = { dia: 'laboral', publico: 'todos', metrica: 'ent', t: 15, capa: 'demanda', modo: 'historia', cap: 0, sel: null, acceso: 'todos', play: null };
  const D = { meta: null, dem: null, flu: null, car: null, zonas: null, cuencas: new Map(), maxes: new Map() };
  const red = () => estado.red;
  const mapa = () => estado.mapa;
  const nombre = id => red().estaciones.find(e => e.id === id)?.nombre || id;

  async function cargar(nombreArchivo) {
    const r = await fetch(`data/bip/${nombreArchivo}`);
    if (!r.ok) throw new Error(`${nombreArchivo}: ${r.status}`);
    return r.json();
  }
  async function asegurar(capa) {
    if (!D.meta) { D.meta = await cargar('meta.json'); D.dem = await cargar('demanda.json'); }
    if (capa === 'flujos' && !D.flu) D.flu = await cargar('flujos.json');
    if (capa === 'carga' && !D.car) D.car = await cargar('carga.json');
    if (capa === 'cuencas' && !D.zonas) D.zonas = await cargar('zonas777.json');
  }
  async function cuencaDe(id) {
    if (!D.cuencas.has(id)) D.cuencas.set(id, await cargar(`cuencas/${encodeURIComponent(id)}.json`).catch(() => ({ id, zonas: {} })));
    return D.cuencas.get(id);
  }

  // ---------------------------------------------------------------- datos derivados
  const serie = (dia = st.dia, pub = st.publico, met = st.metrica) => D.dem.dias[dia]?.[pub]?.[met];
  function maxDe(clave, f) { if (!D.maxes.has(clave)) D.maxes.set(clave, f()); return D.maxes.get(clave); }
  const curvaRed = () => { const s = serie(); const v = new Array(48).fill(0); s.forEach(f => f.forEach((x, i) => (v[i] += x))); return v; };
  function valoresDemanda() {
    const s = serie(), ids = D.dem.ids, out = {};
    ids.forEach((id, i) => (out[id] = s[i][st.t]));
    const max = maxDe(`d|${st.dia}|${st.publico}|${st.metrica}`, () => Math.max(...s.flat()));
    return { out, max };
  }

  // ---------------------------------------------------------------- pintar mapa
  async function pintar() {
    if (!mapa()) return;
    try { await asegurar(st.capa); } catch (e) { aviso('No se encontraron los datos de demanda (web/data/bip). Ejecuta python -m pipeline.bip.', 'error', 0); return; }
    if (!D.dem.dias[st.dia]) st.dia = D.meta.dias_disponibles[0];
    const b = mapa().bip;
    b.mostrar(st.capa);
    const { out, max } = valoresDemanda();
    if (st.capa === 'demanda') b.estaciones(out, max, st.sel);
    if (st.capa === 'flujos') {
      const h = st.t >> 1, horas = D.flu.dias[st.dia][st.publico];
      const m = maxDe(`f|${st.dia}|${st.publico}`, () => Math.max(1, ...horas.flat().map(p => p[2])));
      b.flujos(horas[h].map(([i, j, n]) => [D.flu.ids[i], D.flu.ids[j], n]), m, COLOR_PUB[st.publico]);
      b.estaciones(out, max, st.sel);
    }
    if (st.capa === 'carga') {
      const h = st.t >> 1, horas = D.car.dias[st.dia][st.publico];
      const col = Object.fromEntries(red().lineas.map(l => [l.id, l.color]));
      const m = maxDe(`c|${st.dia}|${st.publico}`, () => Math.max(1, ...horas.flat()));
      b.carga(D.car.tramos.map(([l, a, bb], k) => [l, a, bb, horas[h][k], col[l]]), m);
    }
    if (st.capa === 'cuencas') {
      if (!st.sel) st.sel = 'PM';
      const c = await cuencaDe(st.sel);
      const val = z => { const v = c.zonas[z]; if (!v) return 0; return st.acceso === 'pie' ? v[0] : st.acceso === 'bus' ? v[1] : v[0] + v[1] + v[2]; };
      const m = Math.max(1, ...Object.keys(c.zonas).map(val));
      b.cuenca(D.zonas.features.filter(f => val(f.properties.z) > 0).map(f => ({ ...f, properties: { ...f.properties, v: val(f.properties.z), r: Math.sqrt(val(f.properties.z) / m) } })));
      b.estaciones({ [st.sel]: 1 }, 1, st.sel);
    }
    pintarTiempo();
    pintarLeyenda();
    pintarPanel();
    barra({ modo: st.capa === 'cuencas' ? `Explorar · Cuencas · día laboral · ${nombre(st.sel)}` : `Explorar · ${CAPAS[st.capa].nombre} · ${DIAS[st.dia]} · ${PUBLICOS[st.publico]} · ${hhmm(st.t)}` });
  }

  // ---------------------------------------------------------------- leyenda dinámica junto al mapa
  function pintarLeyenda() {
    const el = $('#exp-leyenda'); if (!el) return;
    const franja = `${String(st.t >> 1).padStart(2, '0')}:00–${String((st.t >> 1) + 1).padStart(2, '0')}:00`;
    const ctx = st.capa === 'cuencas' ? `Día laboral · ${esc(nombre(st.sel))}` : `${DIAS[st.dia]} · ${PUBLICOS[st.publico]} · ${st.capa === 'demanda' ? `${hhmm(st.t)}–${hhmm(Math.min(47, st.t + 1))}` : franja}`;
    let cuerpo = '';
    if (st.capa === 'demanda') {
      const { max } = valoresDemanda();
      cuerpo = `<div class="ley-t">${st.metrica === 'ent' ? 'Entradas' : 'Salidas'} por estación en media hora</div>
        <div class="ley-rampa" style="background:linear-gradient(90deg,#2c7fb8,#41b6c4,#fdd835,#fb8c00,#e53935)"></div>
        <div class="ley-esc"><span>0</span><span>${miles(max / 2)}</span><span>${miles(max)}</span></div>
        <p class="ley-n">Escala fija para todo el día: los cambios de color son cambios reales de demanda.</p>`;
    } else if (st.capa === 'flujos') {
      const m = maxDe(`f|${st.dia}|${st.publico}`, () => 1);
      cuerpo = `<div class="ley-t">Viajes por hora entre dos estaciones</div>
        <div class="ley-anchos">${[0.15, 0.5, 1].map(r => `<span><i style="height:${0.5 + r * 8.5}px;background:${COLOR_PUB[st.publico]}"></i>${miles(m * r)}</span>`).join('')}</div>
        <p class="ley-n">Solo pares con ${D.flu.minimo} o más viajes por hora; se muestran los 150 mayores. La curva se dobla hacia la derecha del sentido de viaje.</p>`;
    } else if (st.capa === 'carga') {
      const m = maxDe(`c|${st.dia}|${st.publico}`, () => 1);
      cuerpo = `<div class="ley-t">Personas por hora y sentido en cada tramo</div>
        <div class="ley-anchos">${[0.15, 0.5, 1].map(r => `<span><i style="height:${0.6 + r * 13.4}px;background:var(--muted)"></i>${miles(m * r)}</span>`).join('')}</div>
        <p class="ley-n">Color de la línea de Metro. Cada sentido se dibuja a su derecha. <span class="ev ev-est" title="Asignación por ruta más corta: estimación">Estimado</span></p>`;
    } else if (st.capa === 'cuencas') {
      cuerpo = `<div class="ley-t">Entradas a la estación según zona 777 de origen</div>
        <div class="ley-rampa" style="background:linear-gradient(90deg,rgba(254,196,79,.35),#fb8c00,#e53935,#8e0000)"></div>
        <div class="ley-esc"><span>pocas</span><span>muchas</span></div>
        <p class="ley-n">Promedio de un día laboral. Solo zonas con 3 o más entradas. Clic en una zona para ver su valor.</p>`;
    }
    el.innerHTML = `<div class="ley-ctx">${ctx}</div>${cuerpo}<div class="ley-f"><span class="ev ev-obs">Observado</span> DTPM, abril 2026</div>`;
    el.hidden = false;
  }

  const margenBarra = () => (matchMedia('(max-width: 767px)').matches ? 105 : 140);

  /** Texto para las ventanas emergentes de tramos, líneas de deseo y zonas. */
  function popupCapa(capa, p) {
    const franja = `${String(st.t >> 1).padStart(2, '0')}:00–${String((st.t >> 1) + 1).padStart(2, '0')}:00`;
    if (capa === 'carga') return `<div class="pop"><h4>${esc(p.l)} · ${esc(nombre(p.a))} → ${esc(nombre(p.b))}</h4><div class="grid"><span>Personas</span><b>${miles(p.n)}</b><span>Franja</span><b>${franja}</b><span>Día · público</span><b>${DIAS[st.dia]} · ${PUBLICOS[st.publico]}</b></div><div class="cta">Estimación por asignación a la ruta más corta</div></div>`;
    if (capa === 'flujos') return `<div class="pop"><h4>${esc(nombre(p.a))} → ${esc(nombre(p.b))}</h4><div class="grid"><span>Viajes</span><b>${miles(p.n)}</b><span>Franja</span><b>${franja}</b><span>Día · público</span><b>${DIAS[st.dia]} · ${PUBLICOS[st.publico]}</b></div></div>`;
    if (capa === 'cuenca') return `<div class="pop"><h4>Zona 777 n° ${esc(p.z)}</h4><div class="grid"><span>Comuna</span><b>${esc(p.c)}</b><span>Entradas a ${esc(nombre(st.sel))}</span><b>${miles(p.v)}</b><span>Día</span><b>Laboral (promedio)</b></div></div>`;
    return '';
  }

  // ---------------------------------------------------------------- barra de tiempo
  function pintarTiempo() {
    const sinHora = st.capa === 'cuencas';
    $('#lt-hora').textContent = sinHora ? 'Día laboral' : hhmm(st.t);
    $('#lt-slider').value = st.t;
    $('#lt-slider').disabled = sinHora;
    $('#lt-play').disabled = sinHora;
    $('#lt-slider').setAttribute('aria-valuetext', hhmm(st.t));
    $('#lt-curva').innerHTML = curvaSVG([{ v: curvaRed(), color: COLOR_PUB[st.publico], nombre: 'Red', relleno: true }], { marca: sinHora ? null : st.t, alto: 46, etiqueta: false, ancho: 400 });
    $$('#lt-dia button').forEach(b => { const on = b.dataset.v === st.dia; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); b.disabled = !D.dem.dias[b.dataset.v] || (sinHora && b.dataset.v !== 'laboral'); });
    $$('#lt-pub button').forEach(b => { const on = b.dataset.v === (sinHora ? 'todos' : st.publico); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); b.disabled = sinHora && b.dataset.v !== 'todos'; });
    $('#lt-met').hidden = st.capa !== 'demanda';
    $$('#lt-met button').forEach(b => { const on = b.dataset.v === st.metrica; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  }

  function reproducir(on) {
    clearInterval(st.play); st.play = null;
    const b = $('#lt-play');
    if (on) {
      if (st.t >= 47) st.t = 10;
      st.play = setInterval(() => { st.t = st.t >= 47 ? 10 : st.t + 1; pintar(); if (st.t === 47) reproducir(false); }, 650);
    }
    b.innerHTML = on ? `${icono('pausa', 16)}<span class="sr">Pausar</span>` : `${icono('reproducir', 16)}<span class="sr">Reproducir</span>`;
    b.setAttribute('aria-pressed', String(on));
  }

  // ---------------------------------------------------------------- panel lateral
  function pintarPanel() {
    $$('#exp-modo button').forEach(b => { const on = b.dataset.v === st.modo; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    $('#exp-historia').hidden = st.modo !== 'historia';
    $('#exp-libre').hidden = st.modo !== 'libre';
    if (st.modo === 'historia') pintarCapitulo(); else pintarLibre();
    $('#exp-pie').innerHTML = D.meta ? `<button class="btn ghost sm" data-restablecer>${icono('reiniciar', 13)} Restablecer exploración</button><br>Públicos según tipo de tarjeta (clasificación operacional de DTPM). Fuente: ${esc(D.meta.fuente)}. Laboral: promedio ${D.meta.fechas.laboral.length} días (${D.meta.fechas.laboral[0]?.slice(5)} a ${D.meta.fechas.laboral.at(-1)?.slice(5)}); sábado ${D.meta.fechas.sabado[0]?.slice(5) || '—'}; domingo ${D.meta.fechas.domingo[0]?.slice(5) || '—'}. ${esc(D.meta.privacidad)}` : '';
  }

  function pintarCapitulo() {
    const caps = D.meta.capitulos.filter(c => c.texto);
    const c = caps[st.cap];
    $('#exp-historia').innerHTML = `
      <div class="cap-prog" aria-hidden="true">${caps.map((_, i) => `<i class="${i === st.cap ? 'on' : i < st.cap ? 'ok' : ''}"></i>`).join('')}</div>
      <p class="cap-n">Capítulo ${st.cap + 1} de ${caps.length} · ${CAPAS[c.capa].nombre}</p>
      <h3 class="cap-t">${esc(c.titulo)}</h3>
      ${c.cifra ? `<div class="cap-cifra"><b>${esc(c.cifra)}</b><span>${esc(c.unidad || '')}</span></div>` : ''}
      <p class="cap-x">${esc(c.texto)}</p>
      <p class="cap-ctx">${DIAS[c.dia] || ''} · ${PUBLICOS[c.publico || 'todos']}${c.capa === 'cuencas' ? '' : ` · ${hhmm(c.t)}`} <span class="ev ev-obs">Observado</span>${c.capa === 'carga' || c.capa === 'flujos' ? ' <span class="ev ev-est" title="Asignación por ruta más corta: estimación">Estimado</span>' : ''}</p>
      <div class="btnrow">
        <button class="btn" data-cap="-1" ${st.cap === 0 ? 'disabled' : ''}>← Anterior</button>
        ${st.cap < caps.length - 1 ? '<button class="btn primary" data-cap="1">Siguiente →</button>' : ''}
        <button class="btn ghost" data-ir-libre>${icono('localizar', 14)} Explorar en el mapa</button>
      </div>
      <p class="ayuda">Al pasar a explorar se mantienen la capa, el día, el público y la hora del capítulo.</p>`;
  }

  function aplicarCapitulo(i) {
    const caps = D.meta.capitulos.filter(c => c.texto);
    st.cap = Math.max(0, Math.min(caps.length - 1, i));
    const c = caps[st.cap];
    Object.assign(st, { dia: D.dem.dias[c.dia] ? c.dia : 'laboral', publico: c.publico || 'todos', capa: c.capa, t: c.t, metrica: 'ent' });
    if (c.estacion) { st.sel = c.estacion; mapa()?.bip.volarA(c.estacion, 11.2); } else mapa()?.bip.encuadrarRed(margenBarra() + 20);
    reproducir(false);
    pintar();
  }

  function pintarLibre() {
    const capas = Object.entries(CAPAS).map(([k, c]) => `<button class="capa-op ${k === st.capa ? 'on' : ''}" data-capa="${k}" aria-pressed="${k === st.capa}">${icono(c.ico, 18)}<span><b>${c.nombre}</b><small>${c.ayuda}</small></span></button>`).join('');
    let det = '';
    if (st.capa === 'demanda' || st.capa === 'flujos') {
      const { out } = valoresDemanda();
      const top = Object.entries(out).sort((a, b) => b[1] - a[1]).slice(0, 8);
      const max = top[0]?.[1] || 1;
      det = `<h3 class="sec">Más ${st.metrica === 'ent' ? 'entradas' : 'salidas'} a las ${hhmm(st.t)}</h3><ol class="ranking">${top.map(([id, v]) => `<li data-est="${esc(id)}" tabindex="0" class="${id === st.sel ? 'sel' : ''}"><span>${esc(nombre(id))}</span><b>${miles(v)}</b><i style="width:${(v / max) * 100}%;background:${COLOR_PUB[st.publico]}"></i></li>`).join('')}</ol>`;
      if (st.capa === 'flujos') {
        const pares = D.flu.dias[st.dia][st.publico][st.t >> 1].slice(0, 6);
        det += `<h3 class="sec">Pares con más viajes (${String(st.t >> 1).padStart(2, '0')}–${String((st.t >> 1) + 1).padStart(2, '0')} h)</h3><ol class="ranking">${pares.map(([i, j, n]) => `<li><span>${esc(nombre(D.flu.ids[i]))} → ${esc(nombre(D.flu.ids[j]))}</span><b>${miles(n)}</b></li>`).join('')}</ol>`;
      }
    }
    if (st.capa === 'carga') {
      const h = D.car.dias[st.dia][st.publico][st.t >> 1];
      const top = D.car.tramos.map((t, k) => [t, h[k]]).sort((a, b) => b[1] - a[1]).slice(0, 8);
      det = `<h3 class="sec">Tramos más cargados (${String(st.t >> 1).padStart(2, '0')}–${String((st.t >> 1) + 1).padStart(2, '0')} h)</h3><ol class="ranking">${top.map(([[l, a, b], n]) => `<li><span><b class="lt">${esc(l)}</b> ${esc(nombre(a))} → ${esc(nombre(b))}</span><b>${miles(n)}</b></li>`).join('')}</ol>
        <p class="ayuda">Personas por hora y sentido. Estimación: cada viaje observado se asigna por la ruta con menos tramos y combinaciones; no considera la elección real de ruta.</p>`;
    }
    if (st.capa === 'cuencas') {
      det = `<label class="field">Estación <select id="exp-est">${[...red().estaciones].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')).map(e => `<option value="${esc(e.id)}" ${e.id === st.sel ? 'selected' : ''}>${esc(e.nombre)}</option>`).join('')}</select></label>
        <div class="chips" id="exp-acceso" role="group" aria-label="Cómo llegan">${[['todos', 'Todos'], ['pie', 'A pie'], ['bus', 'En bus']].map(([v, t]) => `<button class="chip ${v === st.acceso ? 'on' : ''}" data-v="${v}" aria-pressed="${v === st.acceso}">${t}</button>`).join('')}</div>
        <div id="exp-cuenca"></div>`;
    }
    $('#exp-libre').innerHTML = `<div class="capas-op">${capas}</div>${det}<div id="exp-sel"></div>`;
    if (st.capa === 'cuencas') resumenCuenca();
    if (st.sel && st.capa !== 'cuencas') detalleEstacion();
  }

  async function resumenCuenca() {
    const c = await cuencaDe(st.sel);
    const tot = Object.values(c.zonas).reduce((s, v) => [s[0] + v[0], s[1] + v[1], s[2] + v[2]], [0, 0, 0]);
    const T = tot[0] + tot[1] + tot[2] || 1;
    const props = Object.fromEntries((D.zonas?.features || []).map(f => [f.properties.z, f.properties.c]));
    const porComuna = {};
    for (const [z, v] of Object.entries(c.zonas)) { const k = props[z] || 'Otra'; porComuna[k] = (porComuna[k] || 0) + (st.acceso === 'pie' ? v[0] : st.acceso === 'bus' ? v[1] : v[0] + v[1] + v[2]); }
    const top = Object.entries(porComuna).sort((a, b) => b[1] - a[1]).slice(0, 6);
    const el = $('#exp-cuenca'); if (!el) return;
    el.innerHTML = `<div class="reparto" aria-label="Cómo llegan a la estación"><i style="width:${(tot[0] / T) * 100}%;background:#2cb67d"></i><i style="width:${(tot[1] / T) * 100}%;background:#e7a93b"></i><i style="width:${(tot[2] / T) * 100}%;background:#8ba3bd"></i></div>
      <p class="ayuda"><b style="color:#2cb67d">${Math.round((tot[0] / T) * 100)} % a pie</b> · <b style="color:#e7a93b">${Math.round((tot[1] / T) * 100)} % en bus</b> · ${Math.round((tot[2] / T) * 100)} % otro (tren u otra etapa). ${miles(T)} entradas en un día laboral con zona de origen conocida.</p>
      <h3 class="sec">Comunas de origen</h3><ol class="ranking">${top.map(([k, v]) => `<li><span>${esc(k)}</span><b>${miles(v)}</b><i style="width:${(v / top[0][1]) * 100}%;background:#fb8c00"></i></li>`).join('')}</ol>
      <div class="btnrow"><button class="btn" data-abrir="${esc(st.sel)}">${icono('capas', 14)} Abrir modelo 3D</button></div>`;
  }

  function detalleEstacion() {
    const i = D.dem.ids.indexOf(st.sel); if (i < 0) return;
    const ser = p => D.dem.dias[st.dia][p][st.metrica][i];
    const tot = ser(st.publico).reduce((a, b) => a + b, 0);
    const pico = ser(st.publico).indexOf(Math.max(...ser(st.publico)));
    const series = [{ v: ser('todos'), color: COLOR_PUB.todos, nombre: 'Todo público', relleno: st.publico === 'todos' }];
    if (st.publico !== 'todos') series.push({ v: ser(st.publico), color: COLOR_PUB[st.publico], nombre: PUBLICOS[st.publico], relleno: true });
    $('#exp-sel').innerHTML = `<div class="tarjeta-est">
      <div class="block-h"><h3 class="sec" style="margin:0">${esc(nombre(st.sel))}</h3><button class="close-sm" data-cerrar-sel aria-label="Quitar selección">${icono('cerrar', 14)}</button></div>
      ${curvaSVG(series, { marca: st.t })}
      <p class="ayuda">${DIAS[st.dia]} · ${PUBLICOS[st.publico]}: <b>${miles(tot)}</b> ${st.metrica === 'ent' ? 'entradas' : 'salidas'} en el día; máximo a las <b>${hhmm(pico)}</b>.${st.publico !== 'todos' ? ` Son el ${Math.round((tot / Math.max(1, ser('todos').reduce((a, b) => a + b, 0))) * 100)} % del total.` : ''}</p>
      <details class="tabla-alt"><summary>Ver como tabla</summary>${tablaHoras(ser(st.publico), st.metrica === 'ent' ? 'Entradas' : 'Salidas')}</details>
      <div class="btnrow"><button class="btn sm" data-ver-cuenca="${esc(st.sel)}">${icono('entorno', 13)} Ver cuenca</button><button class="btn sm" data-abrir="${esc(st.sel)}">${icono('capas', 13)} Modelo 3D</button></div></div>`;
  }

  function tablaHoras(v, titulo) {
    const filas = [];
    for (let h = 5; h < 24; h++) filas.push(`<tr><td>${String(h).padStart(2, '0')}:00</td><td class="n">${miles((v[h * 2] || 0) + (v[h * 2 + 1] || 0))}</td></tr>`);
    return `<table class="vt"><thead><tr><th scope="col">Hora</th><th class="n" scope="col">${titulo}</th></tr></thead><tbody>${filas.join('')}</tbody></table>`;
  }

  function seleccionar(id) {
    st.sel = id;
    if (st.modo === 'historia') st.modo = 'libre';
    pintar();
    setTimeout(() => $('#exp-sel')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 50);
  }

  // ---------------------------------------------------------------- eventos
  function init() {
    $('#lt-slider').addEventListener('input', e => { st.t = +e.target.value; reproducir(false); pintar(); });
    $('#lt-play').onclick = () => reproducir(!st.play);
    $('#lt-dia').addEventListener('click', e => { const b = e.target.closest('button'); if (b && !b.disabled) { st.dia = b.dataset.v; pintar(); } });
    $('#lt-pub').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { st.publico = b.dataset.v; pintar(); } });
    $('#lt-met').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { st.metrica = b.dataset.v; pintar(); } });
    $('#exp-modo').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      st.modo = b.dataset.v;
      if (st.modo === 'historia') aplicarCapitulo(st.cap); else pintar();
    });
    $('#vista-red').addEventListener('click', e => {
      if (estado.espacio !== 'explorar') return;
      const c = e.target.closest('[data-cap]'); if (c) { aplicarCapitulo(st.cap + +c.dataset.cap); return; }
      if (e.target.closest('[data-ir-libre]')) { st.modo = 'libre'; pintar(); return; }
      if (e.target.closest('[data-restablecer]')) {
        Object.assign(st, { dia: 'laboral', publico: 'todos', metrica: 'ent', t: 15, capa: 'demanda', sel: null, acceso: 'todos' });
        reproducir(false); mapa()?.bip.encuadrarRed(margenBarra() + 20); pintar(); return;
      }
      const k = e.target.closest('[data-capa]'); if (k) { st.capa = k.dataset.capa; pintar(); return; }
      const li = e.target.closest('[data-est]'); if (li) { seleccionar(li.dataset.est); mapa()?.bip.volarA(li.dataset.est, 11.5); return; }
      const vc = e.target.closest('[data-ver-cuenca]'); if (vc) { st.capa = 'cuencas'; st.sel = vc.dataset.verCuenca; pintar(); return; }
      const ab = e.target.closest('[data-abrir]'); if (ab) { estado.tab = 'resumen'; irA(ab.dataset.abrir); return; }
      if (e.target.closest('[data-cerrar-sel]')) { st.sel = null; pintar(); return; }
      const ac = e.target.closest('#exp-acceso .chip'); if (ac) { st.acceso = ac.dataset.v; pintar(); }
    });
    $('#vista-red').addEventListener('change', e => { if (e.target.id === 'exp-est') { st.sel = e.target.value; mapa()?.bip.volarA(st.sel, 11); pintar(); } });
    $('#vista-red').addEventListener('keydown', e => { const li = e.target.closest('[data-est]'); if (li && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); seleccionar(li.dataset.est); } });
  }

  return {
    init,
    async activar(on, { estacion } = {}) {
      if (!on) { reproducir(false); mapa()?.bip.mostrar(null); mapa()?.bip.margen(0); $('#exp-leyenda').hidden = true; return; }
      mapa()?.bip.margen(margenBarra());
      try { await asegurar(st.capa); } catch (e) { aviso('No se encontraron los datos de demanda (web/data/bip). Ejecuta python -m pipeline.bip.', 'error', 0); return; }
      if (estacion) { st.sel = estacion; st.modo = 'libre'; st.capa = 'demanda'; mapa()?.bip.volarA(estacion, 11.2); }
      if (st.modo === 'historia' && !estacion) aplicarCapitulo(st.cap); else pintar();
    },
    seleccionar,
    popupCapa,
    tablaHoras,
    popup(id) {
      if (!D.dem) return '';
      const i = D.dem.ids.indexOf(id); if (i < 0) return '';
      const v = D.dem.dias[st.dia][st.publico][st.metrica][i][st.t];
      return `<div class="cta">${miles(v)} ${st.metrica === 'ent' ? 'entradas' : 'salidas'} a las ${hhmm(st.t)} · ${PUBLICOS[st.publico].toLowerCase()}<br>Clic para ver el detalle →</div>`;
    },
    /** Perfil diario de una estación para el Resumen (laboral, sábado y domingo). */
    async perfil(id) {
      await asegurar('demanda');
      const i = D.dem.ids.indexOf(id); if (i < 0) return null;
      const out = {};
      for (const [k, d] of Object.entries(D.dem.dias)) out[k] = { todos: d.todos.ent[i], mayor: d.mayor.ent[i], estudiante: d.estudiante.ent[i] };
      return out;
    },
  };
}
