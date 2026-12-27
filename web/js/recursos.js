// Inicio (estado del conjunto de datos) y Recursos (datos, versiones, evidencia, diccionario, metodología, calidad).
import { esc } from './estilos.js';
import { icono } from './iconos.js';
import { miles } from './graficos.js';

const $ = s => document.querySelector(s);
let QA = null, DIC = null;
const cargar = async (u) => { try { const r = await fetch(u); return r.ok ? r.json() : null; } catch (e) { return null; } };
const fecha = s => (s && /^\d{8}$/.test(s) ? `${s.slice(6, 8)}-${s.slice(4, 6)}-${s.slice(0, 4)}` : s || '—');

export async function pintarInicio(estado) {
  const v = estado.versiones, red = estado.red;
  QA ??= await cargar('data/qa_grafo.json');
  const E = red.estaciones;
  const acc = E.filter(e => e.metricas.accesibilidad === 'completa').length;
  const nQA = QA ? QA.hallazgos.length : null;
  $('#inicio-datos').innerHTML = `
    <div class="dato"><b>${esc(v?.feed.version || red.feed.version || '—')}</b><span>Feed GTFS · vigente ${esc(fecha(v?.feed.vigencia?.[0] || red.feed.inicio))} a ${esc(fecha(v?.feed.vigencia?.[1] || red.feed.fin))}</span></div>
    <div class="dato"><b>${E.length} estaciones</b><span>${miles(E.reduce((s, e) => s + e.metricas.nodos, 0))} nodos · ${miles(E.reduce((s, e) => s + e.metricas.arcos, 0))} arcos</span></div>
    <div class="dato"><b>${Math.round((100 * acc) / E.length)} %</b><span>con ruta sin escaleras completa</span></div>
    <div class="dato"><b>${nQA ?? '—'}</b><span>observaciones del grafo pendientes de revisión</span></div>
    <div class="dato"><b>Abril 2026</b><span>demanda bip! agregada (5 días laborales, sábado y domingo)</span></div>
    <div class="dato"><b>${esc(v ? new Date(v.generado).toLocaleDateString('es-CL') : '—')}</b><span>última generación de los datos</span></div>`;
}

export async function pintarRecursos(estado) {
  const el = $('#recursos-cuerpo');
  const v = estado.versiones;
  QA ??= await cargar('data/qa_grafo.json');
  DIC ??= await cargar('data/diccionario.json');
  const reglas = QA ? Object.entries(QA.reglas) : [];
  const NOM_REGLA = { tiempo_faltante: 'Arcos sin traversal_time (se estima con el largo a 1,2 m/s)', velocidad_implausible: 'Velocidad implícita fuera de rango (pasillo 0,3–2,5 m/s)', arco_huerfano: 'Arcos con nodo inexistente', tiempo_no_positivo: 'traversal_time cero o negativo', largo_cero: 'Largo cero', nodo_aislado: 'Nodos sin arcos (excepto andenes, que se unen por parent_station)', componente_desconectado: 'Partes del grafo desconectadas', sin_entrada: 'Zonas de embarque sin entrada desde la calle', sin_salida: 'Zonas de embarque sin salida a la calle' };
  el.innerHTML = `<div class="rec">
    <p class="eyebrow">Recursos</p>
    <h2>Datos y metodología</h2>
    <p class="lead">De dónde viene cada cifra de Cururo, con qué versión se calculó, qué supuestos usa y qué límites tiene.</p>
    <nav class="indice" aria-label="Secciones">${['Versiones', 'Evidencia', 'Fuentes', 'Diccionario', 'Métodos', 'Calidad del grafo', 'Limitaciones', 'Cambios'].map((t, i) => `<a class="subnav-btn" href="#/recursos" data-ir-sec="rec-${i}">${t}</a>`).join('')}</nav>

    <h3 id="rec-0">Versiones de datos</h3>
    ${v ? `<table><thead><tr><th>Componente</th><th>Identificador</th><th>Detalle</th><th>Evidencia</th></tr></thead><tbody>
      <tr><td>Feed GTFS</td><td><code>${esc(v.feed.id)}</code></td><td>${esc(v.feed.publicador || '')} · vigente ${esc(fecha(v.feed.vigencia?.[0]))} a ${esc(fecha(v.feed.vigencia?.[1]))} · sha256 <code>${esc(v.feed.sha256 || '')}</code></td><td><span class="ev ev-pub">Publicado</span></td></tr>
      <tr><td>Grafo de estaciones</td><td><code>${esc(v.grafo.id)}</code></td><td>${v.grafo.estaciones} estaciones, cotas y planta reconstruidas</td><td><span class="ev ev-mod">Modelado</span></td></tr>
      <tr><td>Servicio y matriz OD</td><td><code>${esc(v.servicio.id)}</code></td><td>esperas, tiempos por componente, buses cercanos</td><td><span class="ev ev-mod">Modelado</span></td></tr>
      <tr><td>Demanda</td><td><code>${esc(v.demanda.id || '—')}</code></td><td>${esc(v.demanda.fuente || 'bip!')} · solo agregados</td><td><span class="ev ev-obs">Observado</span></td></tr>
      <tr><td>Código</td><td><code>${esc(v.codigo.id)}</code></td><td>huella del pipeline y la aplicación</td><td>—</td></tr>
    </tbody></table><p class="ayuda">Generado el ${esc(new Date(v.generado).toLocaleString('es-CL'))}. Cada archivo exportado incluye estos identificadores para poder reproducirlo.</p>` : '<p class="muted">Sin archivo de versiones (ejecuta <code>python -m pipeline.catalogo</code>).</p>'}

    <h3 id="rec-1">Clasificación de la evidencia</h3>
    <table><thead><tr><th>Etiqueta</th><th>Qué significa</th><th>Ejemplos en Cururo</th></tr></thead><tbody>
      <tr><td><span class="ev ev-obs">Observado</span></td><td>Medición directa o registro operacional.</td><td>Entradas y salidas bip! por media hora (agregadas).</td></tr>
      <tr><td><span class="ev ev-pub">Publicado</span></td><td>Dato oficial de horario o infraestructura. Programado: no equivale a la operación real.</td><td>Pathways, horarios y frecuencias del GTFS, paraderos.</td></tr>
      <tr><td><span class="ev ev-mod">Modelado</span></td><td>Resultado de un algoritmo con supuestos declarados.</td><td>Rutas internas, tiempos puerta a puerta, accesibilidad, costo de entrar y salir, escenarios.</td></tr>
      <tr><td><span class="ev ev-est">Estimado</span></td><td>Aproximación ante falta de medición directa.</td><td>Cotas de niveles, carga por tramo, personas expuestas a fallas, tiempos de arcos sin traversal_time.</td></tr>
      <tr><td><span class="ev ev-sim">Simulado</span></td><td>Generado por el proyecto o ilustrativo.</td><td>Tránsito del 3D, archivo de combinaciones <code>transfers.txt</code>.</td></tr>
    </tbody></table>

    <h3 id="rec-2">Fuentes</h3>
    <table><thead><tr><th>Fuente</th><th>Uso</th><th>Licencia / condición</th></tr></thead><tbody>
      <tr><td>GTFS Metro de Santiago (DTPM)</td><td>Red, pathways, horarios</td><td>Datos abiertos del Directorio de Transporte Público Metropolitano</td></tr>
      <tr><td>Tablas de viajes bip! (DTPM, abril 2026)</td><td>Demanda agregada</td><td>Solo se publican agregados; nunca tarjetas ni viajes individuales</td></tr>
      <tr><td>OpenStreetMap</td><td>Calles, edificios, árboles del 3D</td><td>ODbL, © colaboradores de OpenStreetMap</td></tr>
      <tr><td>OpenFreeMap</td><td>Mapa base</td><td>Teselas abiertas, sin clave</td></tr>
      <tr><td>Esri World Imagery · Google 3D Tiles</td><td>Paisaje realista y fotorrealista (opcional)</td><td>Atribución obligatoria; Google requiere clave propia</td></tr>
      <tr><td>Esquemas de estación de Metro</td><td>Comparación visual</td><td>Material de Metro; no se publican por defecto</td></tr>
    </tbody></table>
    <p class="ayuda">Referencias de especificación: <a href="https://gtfs.org/documentation/schedule/reference/" target="_blank" rel="noopener">GTFS Reference</a> · <a href="https://gtfs.org/documentation/schedule/schedule-best-practices/" target="_blank" rel="noopener">buenas prácticas GTFS</a> · <a href="https://gtfs.org/getting-started/validate/" target="_blank" rel="noopener">validador de MobilityData</a>.</p>

    <h3 id="rec-3">Diccionario de variables</h3>
    ${DIC ? `<table><thead><tr><th>Variable</th><th>Descripción</th><th>Unidad</th><th>Fuente</th><th>Evidencia</th><th>Método</th></tr></thead><tbody>${DIC.map(d => `<tr><td><code>${esc(d.variable)}</code></td><td>${esc(d.descripcion)}</td><td>${esc(d.unidad)}</td><td>${esc(d.fuente)}</td><td><span class="ev ev-${({ OBSERVADO: 'obs', PUBLICADO: 'pub', MODELADO: 'mod', ESTIMADO: 'est', SIMULADO: 'sim' })[d.evidencia] || 'mod'}">${esc(d.evidencia.toLowerCase())}</span></td><td>${esc(d.metodo)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">Sin diccionario.</p>'}

    <h3 id="rec-4">Métodos</h3>
    <table><tbody>
      <tr><th>Tiempo generalizado</th><td>Tg = acceso + espera + viaje + transbordo + salida. Sin penalizaciones por incomodidad: solo componentes físicos medibles. Si se agregan, irán separadas y con fuente.</td></tr>
      <tr><th>Rutas internas</th><td>Dijkstra sobre el grafo dirigido de pathways (<code>is_bidirectional</code>). Sin escaleras = excluye escaleras fijas (modo 2) y mecánicas (modo 4). Arcos sin <code>traversal_time</code>: largo / 1,2 m/s (8 m si falta el largo), mínimo 1 s; la misma regla en el navegador y en el pipeline.</td></tr>
      <tr><th>Espera</th><td>E[g²] / 2E[g] sobre los intervalos programados de cada andén y período (día laboral). Supone llegada aleatoria.</td></tr>
      <tr><th>Red puerta a puerta</th><td>Modelo de frecuencias con líneas comunes: entre dos andenes sirven todos los patrones de detención que paran en ambos (incluidas Ruta Roja y Verde).</td></tr>
      <tr><th>Accesibilidad acumulada</th><td>Porcentaje de las personas que llegan a una estación (salidas bip!) o de las estaciones, alcanzable bajo un umbral de tiempo. Brecha = general − sin escaleras, en puntos.</td></tr>
      <tr><th>Costo de entrar y salir</th><td>Promedio entre accesos del mejor recorrido acceso → andén; horas-persona = (entradas + salidas diarias) × tiempo; exceso sobre una estación de referencia (percentil 10).</td></tr>
      <tr><th>Fallas de equipos y escenarios</th><td>Se retiran elementos del grafo y se recalcula. Determinístico; no modela capacidad, colas ni densidad. No es una microsimulación.</td></tr>
    </tbody></table>

    <h3 id="rec-5">Calidad del grafo</h3>
    ${QA ? `<p class="ayuda">Versión <code>${esc(QA.version_grafo)}</code> · ${QA.hallazgos.length} observaciones, todas en estado «nueva» hasta revisarlas. Cada una se puede localizar en la ficha de la estación (pestaña Calidad).</p>
      <table><thead><tr><th>Regla</th><th class="n">Casos</th></tr></thead><tbody>${reglas.map(([k, n]) => `<tr><td>${esc(NOM_REGLA[k] || k)}</td><td>${n}</td></tr>`).join('')}
      ${Object.keys(NOM_REGLA).filter(k => !QA.reglas[k]).map(k => `<tr><td>${esc(NOM_REGLA[k])}</td><td>0 ${icono('ok', 12)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">Sin control del grafo.</p>'}

    <h3 id="rec-6">Limitaciones conocidas</h3>
    <ul class="ayuda">
      <li>Los tiempos son <b>programados y modelados</b>, no observados: no hay validación en terreno de las velocidades del feed.</li>
      <li>La matriz de red cubre punta mañana y valle; punta tarde y noche usan la más cercana.</li>
      <li>En el feed la escalera mecánica cuesta casi lo mismo que la fija: el reparto entre ambas es poco confiable.</li>
      <li>Accesos con igual peso en el costo de entrar y salir; sin combinaciones internas.</li>
      <li>El 3D reconstruye la planta a partir de largos y algunos puntos con coordenada: fiel a la conectividad, no es un plano.</li>
      <li>No hay microsimulación ni datos de capacidad o aforos; los escenarios no predicen congestión.</li>
    </ul>

    <h3 id="rec-7">Registro de cambios</h3>
    <ul class="ayuda">
      <li><b>27-dic-2026</b> · Cururo: Inicio, Explorar, Analizar, Simular y Recursos; ficha de estación unificada; evidencia en cinco categorías; tiempos desglosados por componente; accesibilidad acumulada; costo de entrar y salir; matriz OD exportable; laboratorio de escenarios; versiones y control del grafo; regla única para arcos sin tiempo.</li>
      <li><b>26-dic-2026</b> · Paisaje 3D realista y fotorrealista.</li>
      <li><b>7-dic-2026</b> · Demanda bip! (Explorar) y accesibilidad de red.</li>
      <li><b>5-dic-2026</b> · Rediseño de interfaz, servicio, tránsito ilustrativo, publicación en GitHub Pages.</li>
    </ul>
  </div>`;
  el.querySelectorAll('[data-ir-sec]').forEach(a => (a.onclick = e => { e.preventDefault(); document.getElementById(a.dataset.irSec)?.scrollIntoView({ behavior: 'smooth' }); }));
}
