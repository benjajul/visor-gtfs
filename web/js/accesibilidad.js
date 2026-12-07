// Espacio «Accesibilidad»: análisis de red enfocado en la ruta sin escaleras, fuera del visor 3D.
// Cruza los equipos críticos (pathways) con las personas que usan los andenes que dependen de ellos (bip!).
import { icono } from './iconos.js';
import { esc, lineBadge } from './estilos.js';
import { miles } from './graficos.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const DIAS = { laboral: 'Laboral', sabado: 'Sábado', domingo: 'Domingo' };
const PUB = { todos: 0, mayor: 1, estudiante: 2 };
const PUB_TXT = { todos: 'personas', mayor: 'adultos mayores', estudiante: 'estudiantes' };

export function crearAccesibilidad(ctx) {
  const { estado, irA, aviso, barra } = ctx;
  const st = { dia: 'laboral', publico: 'todos', tipo: '', linea: '', sel: null, cargado: false };
  let A = null;
  const red = () => estado.red;
  const E = id => red().estaciones.find(e => e.id === id);

  async function cargar() {
    if (A) return A;
    const r = await fetch('data/bip/accesibilidad.json');
    if (!r.ok) throw new Error(r.status);
    A = await r.json();
    return A;
  }
  const personas = eq => eq.personas?.[st.dia]?.[PUB[st.publico]] ?? 0;
  const filtrados = () => A.equipos.filter(e => (!st.tipo || e.tipo === st.tipo) && (!st.linea || E(e.est)?.lineas.includes(st.linea)));

  function pintar() {
    const lista = filtrados().slice().sort((a, b) => personas(b) - personas(a));
    const max = Math.max(1, ...lista.map(personas));
    const tipos = [...new Set(A.equipos.map(e => e.tipo))].sort();
    const estCrit = new Set(A.equipos.map(e => e.est));
    const top = lista[0];
    $('#acc-panel').innerHTML = `
      <section class="kpis">
        <div class="kpi"><b>${A.equipos.length}</b><span>Equipos críticos</span></div>
        <div class="kpi"><b>${estCrit.size}</b><span>Estaciones con alguno</span></div>
        <div class="kpi"><b>${A.sin_ruta.length}</b><span>Sin ruta completa</span></div>
      </section>
      <p class="ayuda">Un equipo es <b>crítico</b> cuando, si falla, algún andén queda sin ruta sin escaleras (entrada, salida o ambas). Aquí se cruza con cuántas ${PUB_TXT[st.publico]} usan esos andenes en un día ${DIAS[st.dia].toLowerCase()}: entran por ellos en el sentido afectado o bajan ahí. <span class="tag mod">Análisis</span> <span class="tag of">Observado bip!</span></p>
      ${top ? `<div class="destacado">${icono('alerta', 18)}<div>Mayor exposición: <b>${esc(top.equipo)}</b> (${esc(top.tipo)}) en <b>${esc(E(top.est)?.nombre)}</b>: ${miles(personas(top))} ${PUB_TXT[st.publico]} al día usan andenes que dependen solo de él.</div></div>` : ''}
      <div class="filtros">
        <label class="field inline">Tipo <select id="acc-tipo"><option value="">Todos</option>${tipos.map(t => `<option ${t === st.tipo ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
        <label class="field inline">Línea <select id="acc-linea"><option value="">Todas</option>${red().lineas.map(l => `<option value="${l.id}" ${l.id === st.linea ? 'selected' : ''}>${l.nombre}</option>`).join('')}</select></label>
      </div>
      <div class="seg" id="acc-dia" role="group" aria-label="Día">${Object.entries(DIAS).map(([k, t]) => `<button data-v="${k}" class="${k === st.dia ? 'on' : ''}" aria-pressed="${k === st.dia}">${t}</button>`).join('')}</div>
      <div class="chips" id="acc-pub" role="group" aria-label="Público">${[['todos', 'Todo público'], ['mayor', 'Adultos mayores'], ['estudiante', 'Estudiantes']].map(([k, t]) => `<button class="chip ${k === st.publico ? 'on' : ''}" data-v="${k}" aria-pressed="${k === st.publico}">${t}</button>`).join('')}</div>
      <h3 class="sec">Equipos críticos por personas expuestas <span class="muted">(${lista.length})</span></h3>
      <ol class="ranking eq">${lista.slice(0, 60).map(e => {
        const es = E(e.est);
        const and = e.afecta.map(x => `${x.anden.split('_').slice(1).join(' ')}: ${x.sentido.join(' y ')}`).join(' · ');
        return `<li data-eq="${esc(e.est)}|${esc(e.equipo)}" tabindex="0" class="${st.sel === `${e.est}|${e.equipo}` ? 'sel' : ''}">
          <span><span class="lineas">${es.lineas.map(l => lineBadge(l, red().lineas)).join('')}</span> <b>${esc(es.nombre)}</b> · ${esc(e.equipo)} <span class="muted">${esc(e.tipo)}</span>
            <small class="muted">${e.andenes}/${e.total_andenes} andenes · ${esc(and)}</small></span>
          <b>${miles(personas(e))}</b><i style="width:${(personas(e) / max) * 100}%"></i>
          <span class="acc-acciones"><button class="btn sm" data-ver3d="${esc(e.est)}|${esc(e.arco)}">${icono('capas', 13)} Ver en 3D</button></span>
        </li>`;
      }).join('')}</ol>
      ${lista.length > 60 ? `<p class="ayuda">Se muestran los 60 con más personas expuestas.</p>` : ''}
      <h3 class="sec">Estaciones sin ruta sin escaleras completa</h3>
      <ol class="ranking">${A.sin_ruta.slice().sort((a, b) => (b.personas[st.dia]?.[PUB[st.publico]] || 0) - (a.personas[st.dia]?.[PUB[st.publico]] || 0)).map(s => `<li data-est-acc="${esc(s.est)}" tabindex="0"><span><b>${esc(E(s.est)?.nombre)}</b> <small class="muted">entradas + salidas en el día</small></span><b>${miles(s.personas[st.dia]?.[PUB[st.publico]] || 0)}</b></li>`).join('')}</ol>
      <p class="ayuda">Método: viajes bip! de abril 2026 asignados a andén y sentido por la ruta más corta en la red. No es el estado operacional de los equipos ni considera evasión.</p>`;
    // mapa: por estación, el equipo con más exposición
    const porEst = {};
    for (const e of lista) porEst[e.est] = Math.max(porEst[e.est] || 0, personas(e));
    estado.mapa?.bip.mostrar('acc');
    estado.mapa?.bip.estaciones(porEst, max, st.sel?.split('|')[0]);
    barra({ modo: `Accesibilidad · ${DIAS[st.dia]} · ${PUB_TXT[st.publico]}${st.tipo ? ` · ${st.tipo}` : ''}${st.linea ? ` · ${st.linea}` : ''}` });
  }

  function init() {
    const raiz = $('#acc-panel');
    raiz.addEventListener('click', e => {
      const v3 = e.target.closest('[data-ver3d]');
      if (v3) { const [est, arco] = v3.dataset.ver3d.split('|'); estado.pendiente = { tab: 'ruta', kind: 'arco', id: arco }; irA(est); return; }
      const d = e.target.closest('#acc-dia button'); if (d) { st.dia = d.dataset.v; pintar(); return; }
      const p = e.target.closest('#acc-pub .chip'); if (p) { st.publico = p.dataset.v; pintar(); return; }
      const li = e.target.closest('[data-eq]'); if (li) { st.sel = li.dataset.eq; estado.mapa?.bip.volarA(st.sel.split('|')[0], 12.5); pintar(); return; }
      const s = e.target.closest('[data-est-acc]'); if (s) { estado.mapa?.bip.volarA(s.dataset.estAcc, 12.5); }
    });
    raiz.addEventListener('change', e => {
      if (e.target.id === 'acc-tipo') { st.tipo = e.target.value; pintar(); }
      if (e.target.id === 'acc-linea') { st.linea = e.target.value; pintar(); }
    });
    raiz.addEventListener('keydown', e => { const li = e.target.closest('[data-eq]'); if (li && e.key === 'Enter') { li.click(); } });
  }

  return {
    init,
    async activar(on) {
      if (!on) { estado.mapa?.bip.mostrar(null); return; }
      try { await cargar(); } catch (e) { $('#acc-panel').innerHTML = '<div class="vacio"><p>No se encontraron los datos de accesibilidad y demanda.</p><details><summary>Ayuda avanzada</summary><p class="ayuda">Ejecuta <code>python -m pipeline.bip</code> con las tablas de viajes DTPM.</p></details></div>'; return; }
      pintar();
    },
    /** Exposición de los equipos críticos de una estación (para la pestaña Rutas). */
    async deEstacion(id) {
      try { await cargar(); } catch { return null; }
      return Object.fromEntries(A.equipos.filter(e => e.est === id).map(e => [e.equipo, e.personas]));
    },
    popup(id) {
      if (!A) return '';
      const eqs = A.equipos.filter(e => e.est === id);
      if (!eqs.length) return '<div class="cta">Sin equipos críticos</div>';
      const m = eqs.reduce((a, b) => (personas(b) > personas(a) ? b : a));
      return `<div class="cta">${eqs.length} equipo${eqs.length > 1 ? 's' : ''} crítico${eqs.length > 1 ? 's' : ''} · mayor exposición ${esc(m.equipo)}: ${miles(personas(m))} ${PUB_TXT[st.publico]}/día</div>`;
    },
    seleccionarEstacion(id) {
      const eq = filtrados().filter(e => e.est === id).sort((a, b) => personas(b) - personas(a))[0];
      st.sel = eq ? `${eq.est}|${eq.equipo}` : null; pintar();
      setTimeout(() => $('#acc-panel li.sel')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 50);
    },
  };
}
