# Contexto del proyecto · Cururo (ex Pathways 3D) · Metro de Santiago

Documento para retomar el trabajo en cualquier sesión. Resume qué es el proyecto, dónde está,
cómo se trabaja, qué se decidió y qué falta. Actualizado: 27 de diciembre de 2026.

## Qué es

**Cururo** (Redes · Accesibilidad · Simulación) es la plataforma; **Pathways 3D** queda como nombre
del visor 3D de estaciones. Nombre elegido el 27-dic por el usuario: el cururo es un roedor endémico
de Chile central que vive en colonias con galerías subterráneas conectadas. Propósito (informe
estratégico, 27-dic): explicar cómo la infraestructura y la operación determinan el tiempo, la
accesibilidad y el movimiento de las personas en el Metro.

Plataforma web que convierte los *pathways* del GTFS del Metro de Santiago (`pathways.txt`, `stops.txt`,
`levels.txt`) en un **modelo 3D navegable de cada estación** y un **mapa de red**, con análisis de
rutas, accesibilidad sin escaleras, equipos críticos, calidad del feed, servicio (horarios, buses,
combinaciones) y tiempos de viaje puerta a puerta entre estaciones.

## Dónde está

| Qué | Dónde |
|---|---|
| Carpeta de trabajo | `C:\Users\benja\OneDrive\Documents\modelo gtfs` (Windows, VS Code, Python) |
| Repositorio | https://github.com/benjajul/visor-gtfs (público, rama `main`) |
| Sitio publicado | https://benjajul.github.io/visor-gtfs/ (GitHub Pages, flujo `.github/workflows/pages.yml`) |
| Feed | `GTFS_20261114_v2/` (V171.20261114, vigente 14-nov a 31-dic-2026) |
| Transacciones bip! | `C:\Users\benja\OneDrive\Documents\transacciones-bip` (tablas de viajes y etapas DTPM, abril 2026; zonas 777). No van al repositorio. |

Para publicar: `git add .` → `git commit -m "…"` → `git push`; Pages se actualiza en 1–2 minutos
(recargar con Ctrl+F5). Detalle en `DESPLIEGUE.md`.

## Instrucciones permanentes del usuario

- **Siempre trabajar en un entorno virtual** (`.venv`); nunca instalar librerías en el Python base.
- **El GTFS manda**: los pathways están mejor construidos que los esquemas oficiales; los esquemas
  sirven de orientación. Solo se marca como error lo que es inconsistente dentro del propio GTFS;
  lo que el esquema muestra distinto queda «a verificar».
- **Descansos**: escaleras o ascensores con ambos extremos en el mismo nivel son descansos
  intermedios (criterio de modelamiento), no errores. Se dibujan a su altura real.
- **Lo geolocalizado no se mueve**; la orientación de andenes sigue la avenida (L4/L4A Vespucio,
  L5 Vicuña Mackenna) cuando corresponde.
- **Datos simulados aparte y rotulados**: `simulado/transfers.txt` solo para cálculo de tiempos;
  el tránsito del 3D es ilustrativo.
- **Registro de stand-by**: toda sugerencia no incorporada se anota en `docs/pendientes.md`
  y se mantiene al día. No retomar un pendiente sin confirmación.
- **Privacidad bip!**: publicar solo agregados; nunca id de tarjeta ni viajes individuales.
- **Experiencia antes que tabla**: el usuario prefiere funciones exploratorias tipo *storymap*
  (hora, día, público) y menús enfocados que no saturen el visor central. Lo muy técnico
  (p. ej. tiempo observado vs modelado) queda fuera salvo que lo pida.
- Idioma: español de Chile.

## Arquitectura

```
pipeline/            Python (numpy, pymupdf) — GTFS → JSON por estación
  tipologia.py       decodifica los códigos de nodos y arcos (ESCN, ESC, ASC, PLA, ZP/ZNP, BU/BS, PMRE/PMRS, PDS…)
  layout.py          cotas por mínimos cuadrados (stair_count), planta por stress majorization,
                     lado de vía, descansos, eje de calle desde trazados de bus
  build.py           orquesta, accesibilidad, equipos críticos, calidad (QA) → web/data
  servicio.py        horarios (LJ/L), esperas, buses a 150 m, trazados de bus, transfers simulados, matriz OD
  bip.py             transacciones bip! → demanda, flujos, carga por tramo, cuencas, exposición de equipos (solo agregados)
  catalogo.py        versiones (sha256), reglas del grafo (qa_grafo.json), costo de entrar y salir (costos.json), diccionario
  ejes_manuales.csv  orientación manual de andenes
web/                 sitio estático, JS modular sin compilación
  js/app.js          orquestación de interfaz y estado (fuente de verdad única)
  js/mapa.js         MapLibre (OpenFreeMap), isócronas, edificios, tema del mapa base
  js/estacion3d.js   three.js: modelo, capas, selección, cámara, PNG, tema
  js/transito.js     autos (OSM oneway) y micros (shapes + frequencies) simulados
  js/explorar.js     espacio Explorar: recorrido guiado y capas de demanda (bip!)
  js/accesibilidad.js Analizar · fallas de equipos por personas expuestas
  js/analizar.js     Analizar: tiempos desglosados, accesibilidad acumulada, costo de entrar y salir, matriz OD, CSV trazable
  js/simular.js      Simular: laboratorio de escenarios (fallas y cierres) base vs escenario
  js/recursos.js     Inicio (estado de datos) y Recursos (versiones, evidencia, diccionario, métodos, calidad)
  js/graficos.js     curvas SVG por media hora
  js/grafo.js        Dijkstra de rutas
  js/estilos.js      catálogo semántico (colores y nombres de categorías y modos)
  js/edificios.js · js/calles.js · js/iconos.js (Lucide local)
  js/paisaje.js      paisaje 3D: realista (fachadas, árboles, sombras por hora, satélite) y fotorrealista (Google 3D Tiles)
  js/config.js       claves opcionales (Google Maps Platform, satélite)
  vendor/tiles3d/    3d-tiles-renderer 0.5.5 empaquetado (three externo) + decodificador Draco
  vendor/            three.js, MapLibre, Inter (todo local, sin CDN)
  data/              generado: red.json, estaciones/, servicio/, od.json, edificios/, arboles/, calles/, esquemas/
herramientas/        descargas OSM (edificios, calles), esquemas, prueba_flujos.py, vscode-tasks.json, github-pages.yml
revision/            informe de revisión contra esquemas oficiales (hallazgos)
simulado/            transfers.txt y detalle (no oficiales)
docs/                CONTEXTO.md (este), pendientes.md, rediseno.md
```

Scripts de Windows: `instalar.bat`, `iniciar.bat`, `esquemas.bat`, `edificios.bat`, `calles.bat`,
`publicar.bat` (copia el flujo de Pages a `.github/workflows`).

Comandos clave:

```powershell
.venv\Scripts\python -m pipeline.build              # todo (incluye servicio)
.venv\Scripts\python -m pipeline.servicio           # solo capa de servicio
.venv\Scripts\python serve.py                       # visor en http://localhost:8000
.venv\Scripts\python herramientas\prueba_flujos.py  # regresión de interfaz (requiere playwright)
```

## Convenciones del dato

- `location_type` 0–4; `pathway_mode` 1 pasillo · 2 escalera · 3 pasillo móvil · 4 mecánica ·
  5 ascensor · 6 torniquete · 7 puerta de salida.
- `stair_count` positivo = sube de *from* a *to*; cotas por `level_index` + peldaños.
- Ruta sin escaleras = excluye modos 2 y 4.
- Servicio de Metro en día laboral: `LJ` para L1, L2, L4, L5 y `L` para L3, L4A, L6; buses `L` con
  `frequencies.txt`. Espera media = E[g²] / 2E[g]. Matriz OD con modelo de líneas comunes
  (Ruta Roja/Verde) y tiempos de viaje con detención.

## Interfaz (reconfiguración Cururo, 27 dic)

Rail: **Inicio** (`#/`) · **Explorar** (`#/explorar`, `#/explorar/demanda`) · **Analizar**
(`#/analizar/tiempos|acumulada|costos|fallas|matriz`) · **Simular** (`#/simular?est=&quitar=&cerrar=`) ·
**Recursos** (`#/recursos`). Ficha de estación (`#/estacion/ID`): Resumen · Infraestructura (Pathways 3D) ·
Conectividad · Accesibilidad · Servicio · Calidad (incluye reglas del grafo y esquema oficial) · Escenarios.
Las rutas antiguas (`#/accesibilidad`, `#/explorar?est=`) siguen funcionando.

Barra de contexto compartida: período, perfil (general / sin escaleras), escenario y versión de datos.
Evidencia en cinco categorías: Observado · Publicado · Modelado · Estimado · Simulado. Tema oscuro por
defecto con la paleta v3; tema claro con la paleta del informe (#142B3B, #147D78, #55B8B0, #E3A43B,
#F3F6F5, #24343D, #60727B, #B95752). En el 3D, «Capas avanzadas» y «Visualización técnica» parten
plegadas. Simular es un laboratorio determinístico (no microsimulación). Auditoría técnica en
`docs/AUDITORIA.md`; rediseños anteriores en `docs/rediseno.md`.

## Historia resumida

| Fecha | Hito |
|---|---|
| nov–2 dic | Pipeline, visor 3D, mapa de red, revisión de toda la red contra esquemas (L1–L6) e informe. |
| 2 dic | Despliegue local con `.venv`; descansos; equipos críticos; edificios OSM 300 m; orientación por avenida. |
| 5 dic | Mapa circular; pasillos sin cruzar vías; capa de servicio (buses, transfers simulados, tiempo hasta el tren, matriz OD). |
| 5 dic | Tránsito simulado; publicación en GitHub Pages. |
| 5 dic | Rediseño de interfaz etapa 1 (propuesta UX) y etapas 2–7 (documento maestro v2). |
| 7 dic | Documento maestro v3: paleta, capítulos con pregunta y cifra, leyenda dinámica, fichas de accesibilidad, Resumen con selector de día y público, categorías de calidad. |
| 7 dic | Demanda bip!: espacios Explorar (recorrido guiado, hora/día/público, flujos, carga, cuencas) y Accesibilidad (personas por equipo crítico); demanda en Resumen; propuesta de objetivos (`docs/PROPUESTA.md`). |
| 27 dic | Informe estratégico incorporado (fases 0–4): marca Cururo; Inicio, Explorar, Analizar, Simular y Recursos; ficha unificada; contexto compartido; evidencia en 5 categorías; matriz OD con componentes (`od_componentes.json`); `pipeline/catalogo.py` (versiones, QA del grafo, costos, diccionario); accesibilidad acumulada y brechas; costo de entrar y salir; laboratorio de escenarios; exportaciones CSV trazables; regla única para arcos sin tiempo; 53 pruebas. |
| 25–26 dic | Tiempo de entrar y salir de las estaciones y aporte por tipo de elemento (preliminar, en pendientes). Paisaje 3D en tres modos: Esquemático, Realista (fachadas, árboles, sombras según la hora, satélite Esri) y Fotorrealista (Google 3D Tiles con clave). |

## Cómo trabaja el asistente con esta carpeta (notas técnicas)

- Los archivos se editan en una copia de trabajo y se copian a la carpeta del usuario; los existentes
  se re-leen antes de sobrescribir para no pisar cambios del usuario.
- Las carpetas `.github` y `.vscode` no se pueden escribir de forma remota: por eso existen
  `publicar.bat` y `herramientas/vscode-tasks.json`.
- El entorno del asistente no tiene internet para OSM/Overpass/OpenFreeMap: lo que dependa de
  esos servicios se verifica en el sitio publicado o en el equipo del usuario.
- Antes de cerrar un cambio de interfaz se corre `herramientas/prueba_flujos.py`.
