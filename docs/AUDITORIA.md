# Auditoría técnica (fase 0) · Cururo

27 de diciembre de 2026. Responde a la fase 0 del *Informe estratégico de reconfiguración* (sección 11): conocer la base real antes de reorganizar. A diferencia de ese informe, que revisó solo la página publicada, esta auditoría parte del código, los datos y las pruebas.

## 1. Arquitectura actual

| Capa del informe (§7.1) | Implementación | Estado |
|---|---|---|
| Fuentes | `GTFS_20261114_v2/` (V171), tablas bip! DTPM abril 2026 (fuera del repositorio), OSM, OpenFreeMap | ✅ |
| Ingesta y QA | `pipeline/build.py` (parseo, cotas, planta, calidad del feed) · `pipeline/catalogo.py` (versiones, reglas del grafo) | ✅ |
| Modelo canónico | JSON por estación (`web/data/estaciones/<ID>.json`: nodos, arcos, niveles, andenes, accesibilidad, críticos) y `red.json`. Identificadores GTFS originales conservados. | 🟡 implícito (sin esquema formal) |
| Motor de red | `pipeline/servicio.py` (esperas, líneas comunes, matriz OD con componentes) · `web/js/grafo.js` (Dijkstra en el navegador) | ✅ |
| Motor de escenarios | `web/js/simular.js`: camino más corto determinístico sin los elementos retirados | 🟡 sin capacidad ni agentes |
| API / servicios | No hay: sitio estático. Los cálculos pesados se hacen en el pipeline y se publican como JSON. | Decisión: sitio estático |
| Presentación | `web/` sin compilación: ES modules, MapLibre, three.js, Inter y Lucide locales | ✅ |

Tamaños: 7.459 líneas de JS y Python; `web/data` 13 MB (estaciones 3,8 MB, servicio 3,2 MB, esquemas 2,6 MB, bip! 1,7 MB, matriz con componentes 1,4 MB); `web/vendor` 4,9 MB.

Dependencias de Python: numpy, pandas, pyshp, pymupdf (solo herramientas), todas en `.venv`. En la web no hay CDN: todo está en `web/vendor/`, incluido `3d-tiles-renderer` 0.5.5 (paisaje fotorrealista opcional).

## 2. Hallazgos

| # | Hallazgo | Severidad | Acción |
|---|---|---|---|
| A1 | **Regla distinta para arcos sin `traversal_time`** (245 arcos): el navegador estimaba a 1,4 m/s con 5 s por defecto y el pipeline a 1,2 m/s con 8 m. La ruta interna y la matriz de red daban resultados distintos para el mismo arco. | Alta | ✅ Regla única (largo / 1,2 m/s, 8 m si falta, mínimo 1 s) en `grafo.js`, `servicio.py` y `catalogo.py` |
| A2 | La matriz OD solo guardaba el total: no se podía descomponer el tiempo (TIME-01). | Alta | ✅ `od_componentes.json`: acceso, espera, viaje, transbordo, salida y n.º de transbordos; la suma coincide con el total en los 15.876 pares |
| A3 | Sin versiones ni huellas de los datos: un resultado no se podía reproducir (QA-01). | Alta | ✅ `versiones.json` con sha256 del feed, del grafo, del servicio, de la demanda y del código |
| A4 | Sin reglas topológicas del grafo (NET-01). | Media | ✅ `qa_grafo.json`: 0 arcos huérfanos, 0 partes desconectadas, 0 tiempos no positivos; 245 arcos sin tiempo y 11 velocidades fuera de rango, todos «nueva» |
| A5 | Al abrir la primera estación, Servicio partía en punta mañana aunque el contexto dijera otra cosa. | Media | ✅ Corregido (prueba UX-03) |
| A6 | Etiquetas de evidencia en tres categorías (GTFS, Modelado, Simulado): horarios del GTFS rotulados como «oficial» sin distinguir programado de observado. | Media | ✅ Cinco categorías: Observado, Publicado, Modelado, Estimado, Simulado |
| A7 | Navegación en dos sistemas paralelos (Red/Explorar/Accesibilidad + seis espacios de estación). | Media | ✅ Inicio · Explorar · Analizar · Simular · Recursos + ficha de estación |
| A8 | El estado «ninguna estación cumple los filtros» que vio el informe en el sitio público: el bloque existía pero no decía qué filtros estaban activos. | Baja | ✅ El estado vacío nombra los filtros y ofrece limpiar |
| A9 | La matriz de red solo existe para punta mañana y valle. | Baja | 🟡 Se avisa y se usa la más cercana; ampliar en `servicio.py` si hace falta |
| A10 | `app.js` concentra mucha lógica (≈1.200 líneas). | Baja | 🟡 Deuda técnica: ya se separaron Analizar, Simular y Recursos en módulos propios |

## 3. Pruebas

`herramientas/prueba_flujos.py` (Playwright, navegador sin conexión externa): 53 comprobaciones en cinco grupos. Pasan las 53.

- Flujos críticos: 11.
- Criterios del rediseño v2: 11.
- Explorar y Accesibilidad: 9.
- Paisaje 3D: 5.
- Criterios del informe estratégico: 17. Cubren UX-01 a UX-04, NET-01, TIME-01 a TIME-03, QA-01, SIM-01, SIM-03, A11Y-01 y EXP-01.

No se prueban en este entorno, porque no tiene internet: el mapa base, las teselas satelitales, Overpass y Google 3D Tiles.

## 4. Backlog priorizado (correspondencia con §11.1 del informe)

| Prioridad | Ítem | Estado |
|---|---|---|
| P0 | Auditoría del código, documentación de datos, estados iniciales y filtros, separar módulos, evidencia y metadatos, modelo de red único | ✅ |
| P1 | Ficha de estación unificada, motor de rutas, tiempo puerta a puerta descompuesto, QA del grafo, matriz OD y exportaciones | ✅ |
| P2 | Accesibilidad acumulada, brechas por perfil, vulnerabilidad (fallas de equipos), comparación base/escenario | ✅ (perfiles: general y sin escaleras) |
| P2 | Perfiles de movilidad con velocidad configurable, etiquetas de confianza (§8.6), centralidad temporal | 🟡 pendiente |
| P3 | Microsimulación de una estación piloto, calibración y validación | ⏸ en espera de aforos y de decidir la estación piloto |
| P4 | Escenarios multiestación, colaboración, enlaces persistentes con servidor | ⏸ |
