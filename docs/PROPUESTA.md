# Propuesta · Objetivo del visor y del menú

Pathways 3D · Metro de Santiago — 7 de diciembre de 2026

> **Actualización 27-dic-2026:** el proyecto se reconfiguró como **Cururo** según el *Informe estratégico
> de reconfiguración*. Propósito: transformar datos de transporte e infraestructura en evidencia
> reproducible sobre conectividad, accesibilidad, desempeño temporal y comportamiento de pasajeros.
> Cuatro preguntas: cómo está conectada la red; cuánto tarda realmente un desplazamiento; qué pasa
> cuando cambian la operación, la demanda o la infraestructura; qué intervenciones reducen más las
> fricciones. Menú: Inicio · Explorar · Analizar · Simular · Recursos (ver `docs/CONTEXTO.md`).
> Qué no es: planificador de viajes, gemelo digital operacional ni microsimulación. Lo que sigue es
> la propuesta del 7-dic, que se conserva como antecedente.

## Objetivo del visor

**Hacer visible cómo funcionan por dentro las estaciones de Metro y cómo las usan las personas**,
para apoyar decisiones de accesibilidad, operación y calidad de datos con evidencia abierta y
comprensible.

El visor une tres fuentes que normalmente se miran por separado:

| Fuente | Qué aporta | Etiqueta en el visor |
|---|---|---|
| GTFS (pathways, horarios, buses) | Cómo está construida cada estación y cómo se conecta | **GTFS** (oficial) |
| Modelos propios sobre el GTFS | Rutas, accesibilidad, equipos críticos, tiempos | **Modelado** / **Análisis** |
| Transacciones bip! (DTPM) | Cuánta gente entra, sale y se mueve, por hora y público | **Observado** |
| Simulaciones ilustrativas | Tránsito en superficie, combinaciones no oficiales | **Simulado** |

## Descripción

Un portal web de libre acceso con dos escalas:

- **Red**: mapa de Santiago con las siete líneas, donde se exploran la demanda, los flujos, las cuencas
  y la accesibilidad del conjunto.
- **Estación**: modelo 3D navegable de cada una de las 126 estaciones (niveles, pasillos, escaleras,
  ascensores, torniquetes), con su entorno de 300 m, rutas internas, servicio y calidad del dato.

La experiencia combina **contar** (recorrido guiado con capítulos generados desde los datos) y
**explorar** (filtros por hora, día y público; selección libre de estaciones y equipos).

### Para quién

| Público | Qué busca |
|---|---|
| Ciudadanía y medios | Entender cómo se mueve la ciudad y qué estaciones son accesibles. |
| Equipos de accesibilidad y operación | Priorizar ascensores y rutas sin escaleras según cuántas personas dependen de ellos. |
| Planificación y académicos | Flujos, cuencas, carga por tramo y su variación por hora y público. |
| Equipos de datos (GTFS) | Revisar y corregir la consistencia de los pathways. |

### Principios

1. **Un espacio, una pregunta**: cada ítem del menú responde a una pregunta concreta y no satura
   el lienzo central.
2. **El origen del dato siempre visible**: GTFS, Modelado, Observado o Simulado.
3. **La hora y el público como protagonistas**: la temporalidad (media hora, laboral, sábado,
   domingo) y el filtro por público (todos, adultos mayores, estudiantes) están en todas las
   vistas de demanda.
4. **De la red a la estación y de vuelta**: toda cifra de red lleva a su estación, y toda estación
   lleva a su contexto de red.
5. **Privacidad por diseño**: solo agregados (estación × media hora, pares con un mínimo de viajes,
   zonas con un mínimo de entradas). Nunca identificadores de tarjeta.

## El menú (rail de espacios)

El rail está siempre visible: arriba los espacios de **red**, abajo los de **estación** (se activan
al abrir una estación y recuerdan el último usado).

### Espacios de red

| Espacio | Objetivo | Preguntas que responde | Contenido |
|---|---|---|---|
| **Red** | Ubicar y elegir estaciones; comparar tiempos de viaje. | ¿Dónde está? ¿Qué tan accesible es? ¿Cuánto tardo desde aquí a cualquier estación? | KPIs de la red, filtros y orden, lista de estaciones, análisis de tiempos puerta a puerta (modo explícito), leyenda. |
| **Explorar** | Ver cómo se mueve la gente a lo largo del día, como un *storymap* interactivo. | ¿Cuándo y dónde se llena la red? ¿Cómo cambia para adultos mayores y estudiantes? ¿Hacia dónde van? ¿Qué tramos se cargan? ¿De dónde vienen? | **Recorrido guiado** (9 capítulos con cifras calculadas) y **exploración libre** con cuatro capas: demanda (mapa de calor), líneas de deseo, carga por tramo y cuencas. Barra de tiempo con reproducción, día y público. Ficha de estación con su curva diaria. |
| **Accesibilidad** | Analizar la ruta sin escaleras a escala de red, fuera del visor 3D. | ¿Qué equipos son críticos? ¿Cuántas personas dependen de cada uno? ¿Qué estaciones no tienen ruta completa? | Ranking de equipos críticos por personas expuestas (día y público), filtros por tipo y línea, estaciones sin ruta completa, acceso directo al equipo en el modelo 3D. |

### Espacios de estación

| Espacio | Objetivo | Contenido |
|---|---|---|
| **Resumen** | Entender la estación en un vistazo. | Cifras clave, alertas (equipos críticos, calidad, servicio) y **demanda observada**: curva laboral, sábado y domingo, proporción de adultos mayores y estudiantes, acceso a Explorar. |
| **Modelo 3D** | Recorrer la estación y su entorno. | Capas en seis grupos (estructura, elementos GTFS, accesibilidad, entorno, movimiento, geometría), vistas Iso, Planta, Corte, restablecer y PNG. |
| **Rutas** | Calcular recorridos y revisar la accesibilidad interna. | Ruta más rápida (con o sin escaleras), matriz de accesibilidad por zona de embarque, equipos críticos con las personas que dependen de cada uno. |
| **Servicio** | Saber cuánto se tarda en tomar el tren y con qué se conecta. | Tiempo hasta el tren por período, combinaciones (simuladas), buses a 150 m. |
| **Calidad** | Revisar la consistencia del GTFS. | Observaciones por severidad con *Localizar*. |
| **Esquema** | Comparar con el plano oficial. | Esquema de Metro junto al modelo, con zoom y encuadre. |

## Experiencia responsiva

| Ancho | Distribución |
|---|---|
| **≥ 1280 px** (escritorio) | Rail, panel contextual, lienzo e inspector a la vez; barra de estado. En Explorar, barra de tiempo flotante sobre el mapa. |
| **768–1279 px** (tablet) | Rail compacto; panel contextual más angosto; el inspector se superpone al lienzo; leyenda plegable. |
| **< 768 px** (móvil) | El rail pasa a una barra inferior con desplazamiento; el panel es una hoja inferior (≈ 45 % de alto); la barra de tiempo se compacta y sus controles se desplazan en una fila; menos etiquetas en el 3D; botones de al menos 36 px. |

Además: respeto a `prefers-reduced-motion` (sin animaciones automáticas), foco visible,
navegación por teclado (`/` buscar, `Esc` por pasos) y estados que no dependen solo del color.

## Datos de demanda (bip!)

- Fuente: tablas de viajes DTPM, abril 2026: laboral (promedio del 13 al 17), sábado 11 y domingo 12.
- Proceso: `python -m pipeline.bip --viajes <carpeta> --zonas <shp>` genera `web/data/bip/`.
- Público por tipo de tarjeta: adultos mayores (551, 552, 564), estudiantes (501, 505, 509, 511,
  519, 531, 539).
- Carga por tramo y exposición de equipos: asignación de cada par origen–destino por la ruta con
  menos tramos y combinaciones (estimación; no es la elección real de ruta).
- Exposición de un equipo crítico: personas que entran desde la calle a los andenes que dependen de
  él (en el sentido afectado) más las que salen a la calle desde ellos. No incluye combinaciones.

## Próximos pasos sugeridos

1. Validar el recorrido guiado y el espacio de Accesibilidad con dos o tres personas usuarias
   de cada público.
2. Incorporar más meses de bip! para mostrar estacionalidad (vacaciones, marzo).
3. Ajustar la asignación de carga con tiempos reales de viaje y combinación.
4. Llevar la exposición de equipos críticos al modelo 3D (grosor o color según personas).
