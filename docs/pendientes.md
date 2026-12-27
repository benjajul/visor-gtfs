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

## Rediseño de interfaz

Aplicado el 5 dic (propuesta UX + documento maestro v2, etapas 1–7): ver `docs/rediseno.md`.
Quedan en espera:

| Estado | Tema | Detalle | Origen |
|---|---|---|---|
| 🟡 | Paneles redimensionables | Arrastrar el borde del panel y del inspector; recordar el ancho. | Propuesta §4 · Maestro §3 |
| 🟡 | Barra de estado completa | Agregar escala y coordenadas del cursor (hoy: feed, modo activo, mensajes y ayuda). | Maestro §3 |
| 🟡 | Persistencia de capas y cámara | Decidir si capas, separación y cámara se mantienen al cambiar de estación. | Maestro §15 (pendiente antes de programar) |
| 🟡 | Comportamiento del inspector al cambiar de espacio | Hoy se mantiene abierto; definir si se cierra en Servicio/Calidad. | Maestro §15 |
| 🟡 | Ancho mínimo útil del lienzo | Definir y aplicar un mínimo para mapa y 3D con ambos paneles abiertos. | Maestro §15 |
| 🟡 | Calidad a nivel red | Bandeja de observaciones de todas las estaciones con filtros por severidad, categoría y estación. | Propuesta §5 |
| 🟡 | Vínculo servicio ↔ 3D | Clic en una fila de "Tiempo hasta el tren" resalta el acceso y el andén en el modelo. | Propuesta §5 · Maestro §7 |
| 🟡 | Alternativa tabular del mapa OD | Tabla ordenable de tiempos por estación junto al mapa de colores. | Propuesta §6 · Maestro §9 |
| 🟡 | Matriz como fichas en móvil | En pantallas chicas, fichas por andén en vez de tabla con desplazamiento. | Maestro §9 |
| 🟡 | Hoja inferior arrastrable | Alturas fijas (cerrada/media/completa) con gesto en móvil. | Maestro §9 |
| 🟡 | Separar app.js en módulos | Navegación/estado, paneles, vista red, vista estación e inspector, sin cambiar lógica. | Maestro §10 |
| 🟡 | Pruebas con usuarios y lector de pantalla | Validar flujos críticos con personas usuarias, teclado y lector de pantalla reales. | Propuesta §8 · Maestro §15 |
| 🟡 | Exportar imagen en Explorar | Captura del mapa con día, público, hora y fuente al pie (el 3D ya la tiene). | Maestro v3 §10 |
| 🟡 | Filtro por sentido en Elementos GTFS | Mostrar solo arcos unidireccionales o bidireccionales. | Maestro v3 §7 |
| 🟡 | Medición de rendimiento | Carga inicial, apertura de estación, cambio de capas y fluidez de cámara contra la línea base. | Maestro §13 |

## Datos BIP (transacciones)

Implementado el 7 dic: espacios **Explorar** (demanda por hora, día y público; líneas de deseo;
carga por tramo; cuencas; recorrido guiado) y **Accesibilidad** (personas por equipo crítico),
más demanda en el Resumen de cada estación. Ver `docs/PROPUESTA.md`.

| Estado | Idea | Detalle | Origen |
|---|---|---|---|
| ⏸️ | Tiempo observado vs modelado | Comparar tiempos BIP con la matriz OD (8.501 pares, r = 0,88, BIP +3,4 min). El usuario lo considera muy técnico: no incorporar por ahora. | Ideas BIP, 6 dic |
| 🟡 | Exposición en el modelo 3D | Grosor o color de cada equipo crítico según las personas que dependen de él. | Propuesta, 7 dic |
| 🟡 | Más meses de bip! | Estacionalidad (vacaciones, marzo) en la barra de tiempo. | Propuesta, 7 dic |
| 🟡 | Asignación de carga más realista | Usar tiempos de viaje y combinación reales (hoy: ruta con menos tramos y combinaciones). | Propuesta, 7 dic |
| 🟡 | Uso de la tabla de etapas | Coordenadas UTM de subida para cuencas más finas que la zona 777 y transbordos bus→metro observados. | Datos, 7 dic |
| 🟡 | Validación con usuarios | Probar el recorrido guiado y Accesibilidad con 2–3 personas de cada público. | Propuesta, 7 dic |

## Tiempo de entrar y salir de las estaciones (comentario externo, 25 dic)

Pregunta planteada: ¿cuánto tiempo adicional de viaje suma el diseño y la profundidad de las estaciones?
Cálculo preliminar (25 dic; `traversal_time` del GTFS, promedio simple entre accesos; pares OD bip! de un día laboral; matriz OD de punta mañana):

- Entrar y salir de las estaciones: 2,75 min por viaje, el **16,7 %** del tiempo puerta a puerta (22,1 min); unas 118.000 horas-persona por día laboral.
- Acceso → andén: mediana 72 s; máximos Los Libertadores (164 s), Plaza de Armas (163 s) y Plaza Egaña (156 s); mínimo Neptuno (31 s). Correlación con la profundidad: 0,62.
- Exceso sobre una estación «corta» (45 s, percentil 10): unas 54.000 horas-persona por día; Los Leones, Tobalaba, Plaza de Armas y Universidad de Chile suman cerca de 2.900 cada una.
- Ruta sin escaleras: +45 s de mediana en la entrada; máximo Grecia (+102 s).

Por tipo de elemento (cálculo preliminar del 25 dic, `traversal_time` del GTFS):

- Segundos por metro de desnivel (mediana): escalera fija 1,7 · escalera mecánica 1,8 · ascensor 7,2. En el feed la mecánica cuesta casi lo mismo que la escalera fija y el ascensor unas cuatro veces más.
- Entrada acceso → andén, ponderada por entradas: 83 s en total = pasillos 54 s (65 %), escaleras fijas 16 s (19 %), ascensores 6 s (7 %), torniquetes 4 s (5 %), mecánicas 4 s (4 %).
- Ruta sin escaleras: 130 s = pasillos 56 s y ascensores 70 s (54 %): +47 s, casi todo por ascensores.
- Más segundos en ascensor: Los Libertadores (64 s), Observatorio (56 s), Santiago Bueras y Gruta de Lourdes (54 s).
- Advertencia: como mecánica y escalera fija tienen tiempos casi iguales, el reparto entre ellas en la ruta normal es en parte arbitrario; validar con velocidades de referencia antes de publicar.

| Estado | Idea | Detalle |
|---|---|---|
| 🟡 | Espacio o capítulo «El costo de entrar y salir» | Ranking de estaciones por minutos y horas-persona, mapa por estación, separación entre desnivel y distancia horizontal, aporte de escalera fija, mecánica y ascensor, versión sin escaleras. |
| 🟡 | Validar `traversal_time` | Contrastar con mediciones en terreno o con velocidades de referencia (Weidmann, Fruin) por tipo de elemento. |
| 🟡 | Reparto por acceso | Ponderar los accesos con la cuenca (bus/pie) en vez de un promedio simple. |
| 🟡 | Combinaciones internas | Sumar el tiempo de transbordo dentro de la red (hoy no incluido). |

## Modelación peatonal y de red (recomendaciones externas, 11 dic)

Sugerencias de un especialista en transporte, ordenadas por escala. Ninguna se ha iniciado.

| Estado | Escala | Idea | Detalle | Referencias |
|---|---|---|---|---|
| 🟡 | Estación | Nivel de servicio peatonal | Flujo por metro de ancho en pasillos, escaleras y torniquetes en la media hora punta → nivel A–F (Fruin) en el 3D. Usa demanda bip! asignada a los pathways y `min_width` (32 % de los arcos lo tiene; el resto requiere supuesto o levantamiento). | Fruin (1971); TfL Station Planning Standards; Seriani et al. |
| 🟡 | Estación | Modelo macroscópico («hidrodinámico») | Discretizar los pathways en celdas y cargar pelotones de cada tren (frecuencias GTFS) con un diagrama fundamental peatonal: colas en escaleras y torniquetes por minuto. | Boyles et al., cap. 9 (modelo de transmisión de celdas, LWR); Weidmann (1992) |
| 🟡 | Estación | Microsimulación peatonal | Legion (comercial) u opciones abiertas (JuPedSim, Vadere) para 1–2 estaciones piloto con planos reales; el portal mostraría resultados (densidad, tiempos), no correría la simulación. | TfL, *Legion Best Practice Guide* |
| 🟡 | Red | Asignación con congestión | Reemplazar la ruta más corta por equilibrio de usuario o logit con funciones de demora tipo BPR / capacidad de trenes. Relacionado con «asignación de carga más realista». | Boyles et al., §1.5, cap. 4–6 y 8; Ortúzar y Willumsen |
| 🟡 | Evaluación | Costo social de fallas | Personas expuestas × tiempo adicional sin ruta sin escaleras × valor social del tiempo. | MESPIVU (MDSF/SECTRA), precios sociales vigentes |
| 🟡 | Estratégica | Contexto ESTRAUS / VIVALDI | No replicar: usar como marco y, si SECTRA comparte resultados, contrastar con la carga por tramo observada. | SECTRA |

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
| ✅ | Documento maestro v3 (paleta, capítulos con cifra, leyenda dinámica, fichas, Resumen con día y público, categorías de calidad) | 7 dic |
| ✅ | Demanda bip!: Explorar (storymap, hora/día/público, flujos, carga, cuencas) y Accesibilidad (personas por equipo crítico) | 7 dic |
| ✅ | Rediseño etapas 1–7: sistema visual, rail de espacios, barra de estado, Red con modo de análisis, Resumen, capas en 6 grupos, inspector por secciones, casos de borde de rutas, Calidad con filtros, responsive y pruebas | 5 dic |
| ✅ | Tránsito simulado (autos por sentido OSM, micros por trazado y frecuencia GTFS) y preparación para GitHub Pages | 5 dic |
| ✅ | Conexiones con buses (150 m), transfers simulados (`simulado/`), tiempo hasta el tren, accesibilidad punta a punta (matriz OD) | 5 dic |


## Paisaje 3D (26 dic)

Implementado: selector «Paisaje» en Modelo 3D → Entorno con tres modos (Esquemático por defecto, Realista y Fotorrealista).

| Estado | Idea | Detalle |
|---|---|---|
| 🟡 | Logo oficial de Google Maps | Copiar `google-maps-logo.png` desde los recursos oficiales (ver DESPLIEGUE §5). Hoy se muestra el texto «Google Maps». |
| 🟡 | Clave de Google publicada | Decidir si se publica una clave restringida en `config.js` o si la vista queda solo para quien pegue su clave. |
| 🟡 | Cuenta ArcGIS para el satélite | Esri pide cuenta (gratuita) para uso público; alternativa: Mapbox Satellite o una ortofoto propia. |
| 🟡 | Descargar árboles | Correr `edificios.bat` (ahora también baja árboles a `web/data/arboles/`). Sin archivo se consultan en vivo a Overpass. |
| 🟡 | Alturas de edificios | Muchos edificios de OSM no tienen pisos y quedan en 7 m; se podría completar con otra fuente (catastro SII, Microsoft/Google Open Buildings). |
| 🟡 | Calibración fina con Google | La altura se ajusta sola con los accesos; si alguna estación queda desfasada en planta, agregar un corrimiento por estación. |


## Informe estratégico de reconfiguración (27 dic)

Incorporado: fases 0 a 4 (ver `docs/AUDITORIA.md`). Queda en espera, sin empezar hasta confirmar:

| Estado | Idea | Detalle |
|---|---|---|
| 🟡 | Microsimulación piloto (P3) | Agentes, demanda, capacidad, colas, réplicas y semillas en una estación; requiere aforos y elegir la estación (candidatas: Los Héroes, Baquedano). Conecta con Legion, JuPedSim y Vadere (recomendaciones externas del 11 dic). |
| 🟡 | Perfiles de movilidad configurables | Velocidad de caminata por perfil, con respaldo técnico y análisis de sensibilidad. Hoy: general y sin escaleras. |
| 🟡 | Etiquetas de confianza (§8.6) | Alta, media o exploratoria por reglas publicadas (cobertura, calibración, antigüedad). |
| 🟡 | Centralidad temporal | Importancia de cada estación según su efecto sobre los costos de la red. |
| 🟡 | Validador de MobilityData | Correr el validador canónico de GTFS y sumar sus hallazgos al registro de calidad. |
| 🟡 | Flujo de revisión del registro de calidad | Estados nueva / en revisión / confirmada / descartada / resuelta, con responsable y comentario. Hoy todo queda en «nueva». |
| 🟡 | Matriz de red para punta tarde y noche | Hoy se usa la más cercana (punta mañana o valle). |
| 🟡 | Ponderar accesos por uso | En el costo de entrar y salir, con la cuenca a pie o en bus. |
| 🟡 | Exportar GeoJSON y ficha PDF | Hoy se exporta CSV con metadatos y JSON de escenario. |
| 🟡 | Oportunidades externas | Empleo, educación o salud como destinos en la accesibilidad acumulada. |

Decisiones que siguen abiertas (§13.2 del informe):

- Si el modelo será solo Metro o multimodal desde el inicio.
- Si se monetiza el tiempo o se mantiene en minutos.
- Qué estaciones serán piloto de calibración y con qué aforos.
