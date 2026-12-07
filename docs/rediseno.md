# Rediseño de la interfaz · registro de implementación

Basado en dos documentos de análisis entregados el 5 de diciembre de 2026:

1. *Propuesta de rediseño Visor GTFS Pathways3D* (UX/UI, 10 págs.).
2. *Documento maestro de rediseño Pathways3D v2* (especificación funcional, 17 págs.).

Regla de preservación (ambos documentos): **no se modificó** el pipeline Python, los JSON
generados, el grafo, la reconstrucción geométrica ni los cálculos de rutas, accesibilidad,
calidad o servicio. Todo el trabajo está en `web/index.html`, `web/css/app.css`,
`web/js/app.js` y ajustes de presentación en `mapa.js` y `estacion3d.js`.

## Etapas

| Etapa | Contenido | Estado |
|---|---|---|
| 1 · Sistema visual | Tokens con tema claro y oscuro, Inter y Lucide locales, foco visible, etiquetas Oficial/Modelado/Simulado, estados con icono además de color. | ✅ 5 dic |
| 2 · Shell | Rail de espacios (Red · Resumen · Modelo 3D · Rutas · Servicio · Calidad · Esquema), barra de estado, avisos no bloqueantes en vez de `alert()`, diálogo de ayuda, panel ocultable, tema oscuro inicial con la paleta v2. | ✅ 5 dic |
| 3 · Red | Modo explícito «Analizar tiempos» / «Quitar análisis», KPIs clicables (Observaciones, Accesibilidad), contador y estado vacío con «Limpiar filtros», leyenda plegable, estación abierta resaltada en la lista, aviso si falla el mapa base. | ✅ 5 dic |
| 4 · Estación 3D | Espacio Resumen (KPIs, alertas con acceso directo), capas en Estructura · Elementos GTFS · Accesibilidad · Entorno · Movimiento · Geometría, separación vertical con restablecer y explicación, «Restablecer vista», animación apagada por defecto, inspector por secciones (Identificación · Conectividad · Accesibilidad · Geometría) con nombre GTFS original. | ✅ 5 dic |
| 5 · Rutas | Selectores con «Elige…», Calcular deshabilitado si falta un dato, origen = destino como recorrido nulo, «sin ruta» distinguiendo desconexión de restricción sin escaleras, matriz con icono + Sí/No, botón Localizar en equipos críticos. | ✅ 5 dic |
| 6 · Servicio / Calidad / Esquema | Período visible y fijo arriba, aviso de tránsito ilustrativo; Calidad con filtros y contadores por severidad, Localizar que muestra nivel y tipo de arco ocultos, «sin referencia espacial»; Esquema con encuadrar y zoom, estado vacío con ayuda avanzada. | ✅ 5 dic |
| 7 · Responsive y QA | ≥1280 completo; 768–1279 rail compacto e inspector superpuesto; <768 rail como barra inferior, paneles como hoja inferior, menos etiquetas 3D. `prefers-reduced-motion` apaga el tránsito. Pruebas automáticas en `herramientas/prueba_flujos.py`. | ✅ 5 dic |

## Documento maestro v3 (7 dic) · aplicado

| Tema | Cambio |
|---|---|
| Paleta | Tokens oscuros v3 (fondo #0B0F14, superficie #121A23, elevada #1B2733, borde #2A3948, acción #4FC3F7, accesible #36B37E, aviso #E7A93B, error #E06464). |
| Explorar | Capítulos como **pregunta + cifra principal + contexto (día · público · hora · procedencia)** y botón *Explorar en el mapa* que conserva capa, día, público y hora. Leyenda dinámica junto al mapa con unidades y escala fija. Ventanas con valor, franja, día y público al pasar por tramos y líneas de deseo, y al hacer clic en una zona de cuenca. El mapa reserva margen inferior para que la barra de tiempo no tape estaciones. *Restablecer exploración* explícito. Tabla alternativa de la curva de la estación. Nota de que los públicos vienen del tipo de tarjeta. |
| Accesibilidad | Ranking ordenable (personas, % de la estación, andenes, estación), día y público junto al ranking, rótulo «personas expuestas (estimadas)», proporción respecto de quienes entran o salen de la estación, ficha del equipo (andenes y sentido, método) con *Abrir en Modelo 3D* y *Resumen de la estación*; acceso directo desde estaciones sin ruta completa. |
| Resumen | Indicadores con definición (incluye críticos y observaciones), alertas con qué ocurre, por qué importa y dónde revisar; curva de demanda con selector de día y público (una serie y el total como referencia), volumen, unidad, día y fuente, tabla alternativa; accesos a Modelo 3D, Rutas, Servicio y Explorar. |
| Modelo 3D | Botón *Encuadrar* además de Iso / Planta / Corte; el PNG lleva al pie estación, fuente GTFS, «geometría reconstruida», separación vertical y fecha. |
| Rutas | Etiqueta «Sin respaldo» en equipos críticos; *Localizar* avisa si el elemento no tiene geometría en el modelo. |
| Calidad | Cada hallazgo muestra categoría (sentido de escaleras, nomenclatura, puertas PMR, atributos faltantes, niveles, identificadores) y por qué importa. |
| Ayuda | Procedencias, qué es real y qué es reconstruido en el 3D, públicos y privacidad. |
| Estados | Esqueleto de carga en la demanda del Resumen. |

Decisión: los capítulos del recorrido fijan su propio público para que la cifra principal sea coherente con el mapa; en la exploración libre el público elegido se mantiene al cambiar de capa.

## Matriz de preservación (antes → después)

| Función | Antes | Después | Prueba |
|---|---|---|---|
| Búsqueda nombre/ID | Barra superior | Barra superior, con lista accesible, anuncio de resultados y atajo `/` | flujo 1, «atajo /» |
| Filtros y orden | Panel Red | Panel Red; chips con `aria-pressed`, KPIs que filtran, limpiar filtros | flujo 2, «KPI filtra + vacío» |
| KPIs de red | Panel Red | Igual, dos de ellos clicables | visual |
| Tiempos OD | Bloque siempre abierto | Modo «Analizar tiempos» con «Quitar análisis»; estado en barra inferior | flujo 3, «OD modo + quitar» |
| Mapa | Lienzo | Lienzo con leyenda plegable; tema del mapa base | visual |
| Niveles y modos | Pestaña Capas | Modelo 3D → Estructura / Elementos GTFS (teclado: Enter alterna, Mayús+Enter aísla) | «restablecer» |
| Entorno | Pestaña Capas | Modelo 3D → Entorno, con fuente de cada capa | visual |
| Cámara / PNG | Botones en el panel → barra sobre el modelo | Barra sobre el modelo + «Restablecer» | flujo 11 |
| Rutas | Pestaña Rutas | Espacio Rutas, con casos de borde | flujo 6, «origen=destino», «calcular deshabilitado» |
| Matriz / equipos | Pestaña Rutas | Espacio Rutas; Sí/No con icono; Localizar | flujos 4 y 5 |
| Servicio | Pestaña Viaje | Espacio Servicio; período fijo arriba | flujo 8 |
| Calidad | Pestaña Calidad | Espacio Calidad; filtros con contador; Localizar | flujo 9 |
| Esquema | Pestaña Esquema | Espacio Esquema; encuadrar, zoom; vacío con ayuda | flujo 10, «esquema ausente» |
| Inspector | Panel derecho | Panel derecho por secciones; Centrar, Copiar ID, Limpiar | flujo 7 |
| URL `#/` y `#/estacion/ID` | ✓ | ✓ sin cambios | flujo 1 |
| Esc | Volvía a la red | Por pasos: limpia la selección → cierra el esquema → vuelve a la red; no actúa mientras se escribe | «Esc por pasos» |

## Decisiones tomadas donde los documentos difieren

| Tema | Propuesta v1 | Documento maestro v2 | Decisión |
|---|---|---|---|
| Tema inicial | Claro | Oscuro, claro a futuro | **Oscuro** por defecto; el claro queda disponible con el botón ☀/☾ y se recuerda. |
| Espacios | Cinco (Red, Estación 3D, Rutas, Servicio, Calidad) | Red + seis espacios de estación | **v2**: rail con Red y Resumen · Modelo 3D · Rutas · Servicio · Calidad · Esquema. |
| Animación de circulación | — | Apagada por defecto | Apagada; se activa en Modelo 3D → Movimiento. |
| Paleta | Clara | Oscura v2 | Ambas como tokens de un mismo sistema. |

## Limitaciones conocidas

- El cambio de mapa base al cambiar de tema (OpenFreeMap *positron* ↔ *dark*) no se pudo
  probar en el entorno de desarrollo (sin internet); revisar en el sitio publicado.
- No se probó con lector de pantalla real ni en dispositivos táctiles físicos (solo emulación).
- Paneles redimensionables, barra de estado con coordenadas y la persistencia de capas y
  cámara entre estaciones quedaron pendientes (ver `docs/pendientes.md`).
- La matriz de accesibilidad en pantallas chicas usa desplazamiento horizontal, no fichas por andén.

## Cómo probar

```powershell
.venv\Scripts\python -m pip install playwright
.venv\Scripts\python -m playwright install chromium
.venv\Scripts\python serve.py --port 8765 --no-browser     # en otra terminal
.venv\Scripts\python herramientas\prueba_flujos.py
```
