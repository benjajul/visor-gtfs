// Espacio «Simular»: laboratorio de escenarios en una estación.
// Compara la situación base con fallas de equipos o cierres de accesos recalculando rutas en el grafo.
// Es un modelo determinístico de tiempos (MODELADO): no representa agentes, congestión ni colas.
import { esc } from './estilos.js';
import { icono } from './iconos.js';
import { construirGrafo, rutaMasCorta } from './grafo.js';
import { descargarCSV } from './analizar.js';
import { miles } from './graficos.js';

const $ = s => document.querySelector(s);
const mmss = s => (s == null ? '—' : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`);
const TIPO = { 5: 'Ascensores', 4: 'Escaleras mecánicas', 2: 'Escaleras fijas', 6: 'Torniquetes', 7: 'Puertas de salida', 3: 'Pasillos móviles' };
const SIN_ESC = new Set([2, 4]);

export function crearSimular(ctx) {
  const { estado, getJSON, setCtx } = ctx;
  const st = { est: null, objetivo: 'falla', quitar: new Set(), cerrar: new Set(), res: null };
  let activo = false, costos = null;
  const red = () => estado.red;
  const nomEst = id => red().estaciones.find(e => e.id === id)?.nombre || id;

  async function cargarEst(id) {
    let e = estado.cache.get(id);
    if (!e) { e = await getJSON(`data/estaciones/${encodeURIComponent(id)}.json`); estado.cache.set(id, e); }
    return e;
  }

  /** Tiempos acceso → andén (mejor zona de embarque) y andén → acceso, con elementos retirados. */
  function evaluar(est, quitar, cerrar) {
    const arcos = est.arcos.filter(a => !quitar.has(a.id) && !cerrar.has(a.de) && !cerrar.has(a.a));
    const G = construirGrafo({ ...est, arcos });
    const accs = est.nodos.filter(n => n.lt === 2 && !cerrar.has(n.id));
    const accSet = new Set(accs.map(a => a.id));
    const zonas = {};
    for (const n of est.nodos) if (n.lt === 4 && n.anden) (zonas[n.anden] ||= new Set()).add(n.id);
    const out = {};
    for (const [anden, zs] of Object.entries(zonas)) {
      const r = { entrada: {}, salida: {} };
      for (const perfil of ['general', 'sin_escaleras']) {
        const ev = perfil === 'sin_escaleras' ? SIN_ESC : new Set();
        let mejor = null;
        const porAcc = {};
        for (const a of accs) {
          const x = rutaMasCorta(G, a.id, zs, ev);
          porAcc[a.id] = x ? x.tiempo : null;
          if (x && (mejor == null || x.tiempo < mejor)) mejor = x.tiempo;
        }
        // salida: desde cualquier zona del andén hasta cualquier acceso abierto
        let sal = null;
        for (const z of zs) { const x = rutaMasCorta(G, z, accSet, ev); if (x && (sal == null || x.tiempo < sal)) sal = x.tiempo; }
        r.entrada[perfil] = { mejor, porAcc };
        r.salida[perfil] = sal;
      }
      out[anden] = r;
    }
    return out;
  }

  function pintar() {
    const el = $('#sim-panel');
    const est = st.est;
    const ests = [...red().estaciones].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    let equipos = '';
    if (est) {
      const porTipo = {};
      for (const a of est.arcos) if (TIPO[a.modo]) (porTipo[a.modo] ||= []).push(a);
      const crit = new Set((est.criticos || []).flatMap(c => c.arcos));
      const multi = new Set(est.arcos.map(a => a.id.split(':')[0])).size > 1;   // estaciones de combinación: prefijo de línea
      const nombre = a => (multi ? a.id.split(':')[0] + ' · ' : '') + (a.info?.codigo || a.id.split(':').pop());
      equipos = Object.entries(porTipo).sort((a, b) => (+a[0] === 5 ? -1 : +b[0] === 5 ? 1 : 0)).map(([m, as]) => `
        <details ${+m === 5 || [...st.quitar].some(id => as.some(a => a.id === id)) ? 'open' : ''}><summary>${TIPO[m]} <span class="muted">(${as.length})</span></summary>
          <div class="lista-sel">${as.map(a => `<label><input type="checkbox" data-quitar="${esc(a.id)}" ${st.quitar.has(a.id) ? 'checked' : ''}> <span>${esc(nombre(a))}${crit.has(a.id) ? ' <span class="tag sinresp">crítico</span>' : ''}</span></label>`).join('')}</div></details>`).join('');
    }
    const accs = est ? est.nodos.filter(n => n.lt === 2) : [];
    el.innerHTML = `
      <div class="paso"><h4><span class="num">1</span> Objetivo</h4>
        <div class="seg" id="sim-obj" role="group" aria-label="Objetivo">
          <button data-v="falla" class="${st.objetivo === 'falla' ? 'on' : ''}" aria-pressed="${st.objetivo === 'falla'}">Falla de equipos</button>
          <button data-v="cierre" class="${st.objetivo === 'cierre' ? 'on' : ''}" aria-pressed="${st.objetivo === 'cierre'}">Cierre de accesos</button>
          <button data-v="ambos" class="${st.objetivo === 'ambos' ? 'on' : ''}" aria-pressed="${st.objetivo === 'ambos'}">Ambos</button>
        </div>
        <p class="ayuda">Evacuación y congestión quedan fuera: requieren un modelo de agentes calibrado con aforos.</p></div>
      <div class="paso"><h4><span class="num">2</span> Estación</h4>
        <label class="field"><select id="sim-est"><option value="">Elige una estación (o haz clic en el mapa)…</option>${ests.map(e => `<option value="${esc(e.id)}" ${est?.id === e.id ? 'selected' : ''}>${esc(e.nombre)}</option>`).join('')}</select></label></div>
      ${est ? `
      <div class="paso"><h4><span class="num">3</span> Condición de la infraestructura</h4>
        ${st.objetivo !== 'cierre' ? `<p class="ayuda">Equipos fuera de servicio:</p>${equipos || '<p class="muted">Sin equipos.</p>'}` : ''}
        ${st.objetivo !== 'falla' ? `<p class="ayuda" style="margin-top:8px">Accesos cerrados:</p><div class="lista-sel">${accs.map(a => `<label><input type="checkbox" data-cerrar="${esc(a.id)}" ${st.cerrar.has(a.id) ? 'checked' : ''}> ${esc(a.nombre || a.etiqueta)}</label>`).join('')}</div>` : ''}
      </div>
      <div class="paso"><h4><span class="num">4</span> Ejecución</h4>
        <p class="ayuda">Perfil y período de la barra de contexto. Cálculo determinístico: una sola ejecución, sin semilla aleatoria.</p>
        <div class="btnrow"><button class="btn primary" id="sim-run" ${st.quitar.size || st.cerrar.size ? '' : 'disabled'}>${icono('simular', 14)} Ejecutar escenario</button><button class="btn ghost" id="sim-reset">Volver a la base</button></div>
        ${st.quitar.size || st.cerrar.size ? '' : '<p class="ayuda">Marca al menos un equipo o un acceso.</p>'}
      </div>
      <div id="sim-res" aria-live="polite"></div>` : '<div class="vacio"><p>Elige una estación para configurar el escenario.</p></div>'}`;
    el.querySelector('#sim-obj').onclick = e => { const b = e.target.closest('button'); if (b) { st.objetivo = b.dataset.v; if (st.objetivo === 'falla') st.cerrar.clear(); if (st.objetivo === 'cierre') st.quitar.clear(); st.res = null; pintar(); } };
    el.querySelector('#sim-est').onchange = e => elegir(e.target.value || null);
    el.querySelectorAll('[data-quitar]').forEach(c => (c.onchange = () => { c.checked ? st.quitar.add(c.dataset.quitar) : st.quitar.delete(c.dataset.quitar); st.res = null; pintar(); }));
    el.querySelectorAll('[data-cerrar]').forEach(c => (c.onchange = () => { c.checked ? st.cerrar.add(c.dataset.cerrar) : st.cerrar.delete(c.dataset.cerrar); st.res = null; pintar(); }));
    el.querySelector('#sim-run')?.addEventListener('click', ejecutar);
    el.querySelector('#sim-reset')?.addEventListener('click', () => { st.quitar.clear(); st.cerrar.clear(); st.res = null; setCtx({ escenario: null }); pintar(); });
    if (st.res) resultados();
  }

  async function elegir(id) {
    st.quitar.clear(); st.cerrar.clear(); st.res = null;
    st.est = id ? await cargarEst(id) : null;
    if (id) estado.mapa?.bip.volarA(id, 14);
    setCtx({ escenario: null });
    pintar();
  }

  async function ejecutar() {
    const est = st.est;
    if (!costos) { try { costos = await getJSON('data/costos.json'); } catch (e) { costos = { estaciones: [] }; } }
    const base = evaluar(est, new Set(), new Set());
    const esc_ = evaluar(est, st.quitar, st.cerrar);
    st.res = { base, esc: esc_, fecha: new Date().toISOString() };
    const partes = [];
    if (st.quitar.size) partes.push(`${st.quitar.size} equipo${st.quitar.size > 1 ? 's' : ''} fuera de servicio`);
    if (st.cerrar.size) partes.push(`${st.cerrar.size} acceso${st.cerrar.size > 1 ? 's' : ''} cerrado${st.cerrar.size > 1 ? 's' : ''}`);
    setCtx({ escenario: `${est.nombre}: ${partes.join(' y ')}` });
    resultados();
  }

  function resultados() {
    const box = $('#sim-res'); if (!box || !st.res) return;
    const est = st.est, perfil = estado.ctx.perfil;
    const { base, esc: E } = st.res;
    const nomAnden = id => { const a = est.andenes.find(x => x.id === id); return a ? `${a.linea} · ${a.nombre.replace(est.nombre, '').trim() || 'vía ' + a.via}` : id; };
    const filas = Object.keys(base).map(an => {
      const b = base[an], e = E[an];
      return {
        an, be: b.entrada[perfil].mejor, ee: e.entrada[perfil].mejor, bs: b.salida[perfil], es: e.salida[perfil],
        perdidaSin: (b.entrada.sin_escaleras.mejor != null && e.entrada.sin_escaleras.mejor == null) || (b.salida.sin_escaleras != null && e.salida.sin_escaleras == null),
      };
    });
    const perdidos = filas.filter(f => (f.be != null && f.ee == null) || (f.bs != null && f.es == null));
    const perdSin = filas.filter(f => f.perdidaSin);
    const deltas = filas.filter(f => f.be != null && f.ee != null).map(f => f.ee - f.be);
    const dMed = deltas.length ? deltas.reduce((a, b) => a + b, 0) / deltas.length : 0;
    const c = costos?.estaciones.find(x => x.id === est.id);
    const personas = c ? c.entradas_dia + c.salidas_dia : null;
    const horas = personas != null ? (personas * Math.max(0, dMed)) / 3600 : null;
    const d = (a, b) => (a == null || b == null ? (b == null && a != null ? '<span class="delta peor">sin ruta</span>' : '—') : b - a === 0 ? '0:00' : `<span class="delta ${b > a ? 'peor' : 'mejor'}">${b > a ? '+' : '−'}${mmss(Math.abs(b - a))}</span>`);
    box.innerHTML = `
      <div class="paso"><h4><span class="num">5</span> Resultados · base vs escenario <span class="ev ev-mod">Modelado</span></h4>
        <div class="an-kpis">
          <div class="an-kpi"><b>${perdidos.length}</b><span>andenes sin ruta (perfil ${perfil === 'sin_escaleras' ? 'sin escaleras' : 'general'})</span></div>
          <div class="an-kpi"><b>${perdSin.length}</b><span>andenes que pierden la ruta sin escaleras</span></div>
          <div class="an-kpi"><b>${dMed >= 0 ? '+' : '−'}${mmss(Math.abs(dMed))}</b><span>cambio medio acceso → andén</span></div>
          <div class="an-kpi"><b>${horas != null ? miles(Math.round(horas)) : '—'}</b><span>horas-persona extra al día (si todos usaran la peor ruta)</span></div>
        </div>
        <table class="tabla-an"><thead><tr><th>Andén</th><th class="n">Entrar base</th><th class="n">Δ</th><th class="n">Salir base</th><th class="n">Δ</th></tr></thead><tbody>
          ${filas.map(f => `<tr><td>${esc(nomAnden(f.an))}${f.perdidaSin ? ' <span class="tag sinresp" title="Pierde la ruta sin escaleras">sin escaleras ✕</span>' : ''}</td><td class="n">${mmss(f.be)}</td><td class="n">${d(f.be, f.ee)}</td><td class="n">${mmss(f.bs)}</td><td class="n">${d(f.bs, f.es)}</td></tr>`).join('')}</tbody></table>
        ${personas != null ? `<p class="ayuda">Contexto: ${miles(personas)} entradas y salidas por esta estación en un día laboral <span class="ev ev-obs">Observado</span>. Las horas-persona suponen que todas usan el andén con el cambio medio: es una cota gruesa, no una predicción.</p>` : ''}
        <div class="btnrow">
          <button class="btn sm" id="sim-csv">${icono('descargar', 13)} Resultados (CSV)</button>
          <button class="btn sm" id="sim-json">${icono('descargar', 13)} Configuración (JSON)</button>
          <button class="btn sm ghost" id="sim-3d">${icono('capas', 13)} Ver en 3D</button>
        </div>
        <details class="metodo"><summary>Advertencias</summary><ul>
          <li>Determinístico: recalcula el camino más corto en el grafo sin los elementos retirados. No hay réplicas ni semillas.</li>
          <li>No modela capacidad, colas ni densidad: un equipo retirado no desvía personas hacia otros ni produce congestión.</li>
          <li>Sin calibración con aforos: úsalo para comparar escenarios, no para predecir tiempos reales.</li></ul></details>
      </div>`;
    const cfg = () => ({ herramienta: 'Cururo · laboratorio de escenarios', fecha: st.res.fecha, estacion: est.id, objetivo: st.objetivo, equipos_retirados: [...st.quitar], accesos_cerrados: [...st.cerrar], perfil, periodo: estado.ctx.periodo, replicas: 1, semilla: null, modelo: 'camino más corto determinístico (grafo de pathways)', versiones: estado.versiones ? { feed: estado.versiones.feed.id, grafo: estado.versiones.grafo.id, codigo: estado.versiones.codigo?.id } : null });
    box.querySelector('#sim-csv').onclick = () => descargarCSV(`escenario_${est.id}.csv`, ['anden', 'entrar_base_s', 'entrar_escenario_s', 'salir_base_s', 'salir_escenario_s', 'pierde_ruta_sin_escaleras'],
      filas.map(f => [f.an, f.be?.toFixed(0), f.ee?.toFixed(0), f.bs?.toFixed(0), f.es?.toFixed(0), f.perdidaSin ? 'sí' : 'no']),
      { titulo: `Escenario en ${est.nombre}`, config: JSON.stringify(cfg()).replace(/,/g, ';'), unidades: 'segundos', evidencia: 'MODELADO', limites: ['No modela congestión ni colas', 'Vacío = sin ruta'] }, estado);
    box.querySelector('#sim-json').onclick = () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(cfg(), null, 2)], { type: 'application/json' }));
      a.download = `escenario_${est.id}.json`; document.body.append(a); a.click(); a.remove();
    };
    box.querySelector('#sim-3d').onclick = () => {
      const primero = [...st.quitar][0];
      estado.pendiente = primero ? { tab: 'capas', kind: 'arco', id: primero } : { tab: 'capas' };
      location.hash = `#/estacion/${encodeURIComponent(est.id)}`;
    };
  }

  return {
    init() {},
    async activar(on, { q } = {}) {
      activo = on;
      if (!on) { setCtx({ escenario: null }, { silencioso: true }); return; }
      const id = q?.get?.('est');
      if (id && id !== st.est?.id) await elegir(id);
      if (id) {
        const quitar = q.get('quitar'), cerrar = q.get('cerrar');
        st.quitar = new Set(quitar ? quitar.split(',') : []); st.cerrar = new Set(cerrar ? cerrar.split(',') : []);
        st.objetivo = st.quitar.size && st.cerrar.size ? 'ambos' : st.cerrar.size ? 'cierre' : 'falla';
        st.res = null;
        pintar();
        if (st.quitar.size || st.cerrar.size) await ejecutar();
        return;
      }
      pintar();
    },
    contexto() { if (activo && st.res) resultados(); },
    seleccionar(id) { elegir(id); },
  };
}
