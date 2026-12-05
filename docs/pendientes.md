# Registro de pendientes (stand-by)

Ideas y correcciones que se conversaron pero que **no se han incorporado** por
decisión. Quedan aquí para retomarlas cuando haga falta. Cada línea indica de
dónde salió y qué habría que hacer.

Estado: 🟡 en stand-by · 🔵 en curso · ✅ hecho

## Correcciones al GTFS (pathways)

| Estado | Tema | Detalle | Origen |
|---|---|---|---|
| 🟡 | Corrector automático | Script `corregir.py` que aplique reglas al `pathways.txt`: invertir `_TOP/_BOT` según `level_index`, agregar la `-PMRE` que falta cuando existe la `-PMRS`, normalizar PRME/PRMS, `ESC_N01`→`ESCN_01`, separadores. Con registro de cambios para aceptar uno a uno. | Ideas de mejora, 2 dic |
| 🟡 | TOP/BOT invertidos | 13 estaciones (viaductos L5, PZ-PZA, PEG-PZE, NU-NUB…). Ver `revision/revision_esquemas.md`. | Revisión de esquemas |
| 🟡 | Puertas PMR en un solo sentido | Baterías con `-PMRS` sin `-PMRE` (o al revés). Prioridad alta para la ruta accesible. | Revisión de esquemas |
| 🟡 | Nomenclatura | `PATHWAY_xx`, PRME/PRMS, separadores mezclados, prefijos cruzados LC/LCI y PEG/PZE, `level_id` que no calza con su índice, modos que no calzan con el código (p. ej. `PDS_01` en modo 4 en ESN). | Revisión de esquemas |
| 🟡 | Grafos repetidos | MT = LP (33/33 arcos), MA ≈ RA, SI ≈ PB, PE ≈ CV: confirmar medidas propias. | Revisión L5 |
| 🟡 | Puntos 🔎 a confirmar en terreno | 85 discrepancias con esquemas (puertas PMR que dibuja el esquema, accesos a malls/intermodales, `PLAxx` vs ascensor, mecánicas de andén L4). | Revisión de esquemas |
| 🟡 | Editor visual de correcciones | Clic en un arco del 3D → cambiar TOP/BOT, modo o nombre → exportar `pathways.txt` corregido con registro. | Ideas de mejora |
| 🟡 | Validador oficial | Integrar el validador de MobilityData al pipeline. | Ideas de mejora |
| 🟡 | Instrucciones de navegación | Generar `signposted_as` / `instructions` a partir de la tipología de códigos. | Ideas de mejora |

## Datos del feed

| Estado | Tema | Detalle | Origen |
|---|---|---|---|
| 🟡 | `transfers.txt` oficial | El feed no trae `transfers.txt`. Se generó uno **simulado** en `simulado/` solo para cálculo de tiempos; publicarlo como oficial requiere validación. | Conexiones, 5 dic |
| 🟡 | Calidad del dato de buses | Solo 28 de ~12.200 paraderos tienen `wheelchair_boarding`; `trips.wheelchair_accessible` vacío en buses. Reportar a quien mantiene el feed. | Conexiones, 5 dic |
| 🟡 | Combinaciones muy cortas | Según `traversal_time`, en Los Héroes (22–43 s), Franklin (26–58 s), Vicuña Mackenna (23–83 s) y Ñuble/Santa Ana… la caminata entre andenes de distinta línea parece baja; revisar tiempos en terreno antes de usar `simulado/transfers.txt` para algo más que comparar. | Servicio, 5 dic |
| 🟡 | Rutas expresas | La espera en andén usa todos los trenes que paran; con Ruta Roja/Verde el tiempo real depende del destino. Refinar por patrón de detención. | Servicio, 5 dic |

## Geometría y visor

| Estado | Tema | Detalle | Origen |
|---|---|---|---|
| 🟡 | Orientación en curvas | Pudahuel (L5) quedó a 45° y Baquedano L5 hay que revisarlo: están justo en una curva del trazado. Corregir en `pipeline/ejes_manuales.csv`. | Orientación de andenes |
| 🟡 | Andenes en isla | El modelo dibuja siempre andenes laterales con la vía al medio. Marcar las estaciones con andén central. | Vías, 5 dic |
| 🟡 | Caché y precarga de edificios | Caché en el navegador, precarga de estaciones vecinas y compresión en `serve.py`. Menos urgente ahora que los edificios están descargados. | Edificios, 2 dic |
| 🟡 | Google Photorealistic 3D Tiles | Requiere API key con facturación. | Edificios |
| 🟡 | Calibrar con OpenStreetMap | Usar bocas de metro y ascensores de OSM como anclas. | Ideas de mejora |
| 🟡 | Esquema superpuesto en el 3D | Imagen semitransparente por nivel. | Ideas de mejora |
| 🟡 | Tránsito más realista | Hoy los autos siguen calles sin semáforos ni giros en intersecciones intermedias, y las micros no se detienen en paraderos. Se podría agregar detención en paraderos (stop_times) y giros con `turn:lanes`/restricciones de OSM. | Tránsito simulado, 5 dic |
| 🟡 | Proveedor de teselas del 3D | El mapa en superficie del 3D usa `tile.openstreetmap.org`; si el sitio público tiene mucho tráfico, cambiar a un proveedor con cuota propia (MapTiler, Stadia, OpenFreeMap raster). | Publicación web, 5 dic |
| 🟡 | Esquemas en el sitio público | No se publican por defecto (son planos de Metro). Decidir si se activan con `PUBLICAR_ESQUEMAS=si`. | Publicación web, 5 dic |
| 🟡 | Capa de hallazgos | Marcar en el mapa y en el 3D las estaciones y elementos con hallazgos de la revisión. | Fin de la revisión |

## Rediseño de interfaz (propuesta del 5 dic)

Primera etapa aplicada (sin cambios estructurales): tokens y tema claro/oscuro, Inter e iconos Lucide locales,
capas agrupadas y plegables, barra compacta de vistas, inspector progresivo (resumen → atributos GTFS),
etiquetas Oficial/Modelado/Simulado, estados sin solo color, filtro de severidad en Calidad, panel ocultable,
reorganización básica para tablet y móvil, y prueba de flujos `herramientas/prueba_flujos.py`.

| Estado | Tema | Detalle | Origen |
|---|---|---|---|
| 🟡 | Cinco espacios de trabajo | Red · Estación 3D · Rutas y accesibilidad · Servicio · Calidad GTFS con navegación lateral (hoy: vista Red + pestañas de estación). Cambio estructural. | Propuesta, §4 |
| 🟡 | Contexto persistente entre espacios | Estación activa, selección, filtros y capas compartidos al cambiar de espacio; recordar capas por sesión. | Propuesta, §4 |
| 🟡 | Paneles redimensionables | Arrastrar el borde del panel y del inspector; recordar el ancho. | Propuesta, §4 |
| 🟡 | Barra de estado | Escala, coordenadas, estado de carga y leyenda en una franja inferior. | Propuesta, §4 |
| 🟡 | Calidad a nivel red | Lista de observaciones de todas las estaciones con filtros por severidad, categoría y estación. | Propuesta, §5 |
| 🟡 | Vínculo servicio ↔ 3D | Clic en una fila de "Tiempo hasta el tren" resalta el acceso y el andén en el modelo. | Propuesta, §5 |
| 🟡 | Alternativa tabular del mapa OD | Tabla ordenable de tiempos por estación junto al mapa de colores. | Propuesta, §6 |
| 🟡 | Móvil avanzado | Bottom sheet arrastrable con alturas fijas y navegación inferior; menos etiquetas 3D en pantallas chicas. | Propuesta, §6 |
| 🟡 | Auditoría con usuarios | Validar flujos críticos con personas usuarias antes de la reorganización estructural. | Propuesta, §8 |

## Análisis

| Estado | Tema | Detalle | Origen |
|---|---|---|---|
| 🟡 | Simulador de fallas a nivel red | Qué viajes accesibles se pierden si falla un ascensor; ranking de ascensores. | Ideas de mejora |
| 🟡 | Cruce con censo | Población a 300/500 m de accesos con y sin ascensor. | Ideas de mejora |
| 🟡 | Evacuación (NFPA 130) | Requiere anchos (`min_width`). | Ideas de mejora |
| 🟡 | Congestión en punta | Requiere validaciones bip!. | Ideas de mejora |
| 🟡 | Ficha por estación exportable | PDF con 3D, tiempos, buses, críticos y hallazgos. | Ideas de mejora |
| 🟡 | Comparar versiones del feed | Qué cambió entre dos GTFS y qué hallazgos se cerraron. | Ideas de mejora |

## Hecho (referencia)

| Estado | Tema | Fecha |
|---|---|---|
| ✅ | Revisión de toda la red contra esquemas | 2 dic |
| ✅ | Orientación de andenes según avenida | 2 dic |
| ✅ | Descansos intermedios a su altura | 2 dic |
| ✅ | Equipos críticos para la accesibilidad | 2 dic |
| ✅ | Edificios OSM 300 m | 2 dic |
| ✅ | Mapa circular, pasillos sin cruzar vías | 5 dic |
| ✅ | Rediseño etapa 1 (estética sin cambios estructurales) | 5 dic |
| ✅ | Tránsito simulado (autos por sentido OSM, micros por trazado y frecuencia GTFS) y preparación para GitHub Pages | 5 dic |
| ✅ | Conexiones con buses (150 m), transfers simulados (`simulado/`), tiempo hasta el tren, accesibilidad punta a punta (matriz OD) | 5 dic |
