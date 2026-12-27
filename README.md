# Cururo · Metro de Santiago

**Cururo** (Redes · Accesibilidad · Simulación) es una plataforma para entender cómo la infraestructura
y la operación del Metro determinan el tiempo, la accesibilidad y el movimiento de las personas.
Espacios: Inicio · Explorar · Analizar · Simular · Recursos. **Pathways 3D** es su visor de estaciones.
Contexto completo en `docs/CONTEXTO.md` y auditoría técnica en `docs/AUDITORIA.md`.

Sitio local que convierte el archivo `pathways.txt` del GTFS de Santiago en un
**modelo 3D navegable de cada estación** (pasillos, escaleras fijas y mecánicas,
ascensores, torniquetes, niveles y andenes) y un **mapa de red** desde el que se
abre cada estación.

```
modelo gtfs/
├── GTFS_20261114_v2/          ← feed GTFS original (no se modifica)
├── pipeline/                  ← Python: GTFS → grafo 3D por estación
│   ├── tipologia.py           ← decodificación de los códigos de nodos y arcos
│   ├── layout.py              ← cotas de niveles + layout horizontal (stress majorization)
│   └── build.py               ← orquestación, accesibilidad y control de calidad
├── web/                       ← visor (HTML + JS, sin compilación)
│   ├── index.html
│   ├── js/  app.js · mapa.js · estacion3d.js · grafo.js · estilos.js
│   ├── css/app.css
│   ├── vendor/                ← three.js 0.187 y MapLibre GL 6.20 (copias locales)
│   └── data/                  ← generado por el pipeline
│       ├── red.json
│       ├── estaciones/<ID>.json
│       ├── resumen_estaciones.csv   (abrir en Excel, separador ;)
│       └── calidad.csv
├── serve.py                   ← servidor local
└── herramientas/vscode-tasks.json  ← tareas para VS Code (copiar a .vscode/tasks.json)
```

## Puesta en marcha (VS Code, Windows)

Todo se instala en un **entorno virtual `.venv`** dentro de la carpeta; el Python
base del equipo no se modifica. Requisito: **Python 3.10+** (con "Add to PATH").

1. **Instalar** (una sola vez): doble clic en `instalar.bat`, o en la terminal de VS Code:
   ```powershell
   python -m venv .venv
   .venv\Scripts\python -m pip install -r requirements.txt
   ```
2. **Abrir el visor**: `iniciar.bat`, o `.venv\Scripts\python serve.py` → <http://localhost:8000>.
3. **Esquemas de Metro** (opcional, pestaña *Esquema*): `esquemas.bat` descarga los PDF
   a `planos/` y los convierte a `web/data/esquemas/`.
4. **Regenerar los datos** cuando llegue un GTFS nuevo:
   ```powershell
   .venv\Scripts\python -m pipeline.build --gtfs GTFS_20261114_v2 --out web/data
   .venv\Scripts\python -m pipeline.build --solo BA-BQ TB-TOB      # solo algunas estaciones
   ```

En VS Code, `.vscode/settings.json` selecciona el intérprete de `.venv` (la terminal lo
activa sola) y `.vscode/tasks.json` trae las tareas *0 · Instalar*, *1 · Generar datos*,
*2 · Abrir visor*, *3 · Esquemas* y *4 · Informe* (`Ctrl+Shift+P → Tasks: Run Task`).

> Si PowerShell bloquea la activación del entorno (`Activate.ps1 no se puede cargar`),
> no hace falta activarlo: los comandos de arriba llaman directo a `.venv\Scripts\python`.
> Para activarlo igual: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.

> Abre siempre el visor con `serve.py` (o Live Server). Si haces doble clic sobre
> `index.html` el navegador bloquea la lectura de los JSON (`file://`).
> El mapa base (OpenFreeMap) y el plano de calles bajo cada estación (OpenStreetMap) son gratuitos, sin API key, y
> requieren internet; sin conexión el visor funciona igual, con fondo liso.

## Interfaz

Rail de espacios a la izquierda: **Red** · **Explorar** · **Accesibilidad** · **Resumen** · **Modelo 3D** · **Rutas** · **Servicio** ·
**Calidad** · **Esquema**. El espacio elegido se mantiene al volver a la red y reabrir la estación.
Panel contextual, lienzo (mapa o modelo), inspector a la derecha y barra de estado abajo.
Tema oscuro por defecto, claro con el botón ☀/☾. Ayuda con el botón ⓘ; atajos: `/` busca,
`Esc` limpia la selección, cierra el esquema y luego vuelve a la red.
Detalle del rediseño en [docs/rediseno.md](docs/rediseno.md) y contexto general en
[docs/CONTEXTO.md](docs/CONTEXTO.md).

## Demanda observada (bip!)

Los espacios **Explorar** y **Accesibilidad** usan las tablas de viajes DTPM (transacciones bip!,
abril 2026: laboral promedio 13–17, sábado 11 y domingo 12). Se procesan con:

```powershell
bip.bat                       # rutas por defecto en Documents\transacciones-bip
.venv\Scripts\python -m pipeline.bip --viajes "<carpeta Tabla de Viajes>" --zonas "<Zonas777...shp>"
```

Genera `web/data/bip/` (≈ 1,7 MB, solo agregados): demanda por estación y media hora para todo
público, adultos mayores y estudiantes; líneas de deseo y carga por tramo por hora; cuencas por
zona 777; y personas que dependen de cada equipo crítico. Los archivos bip! originales no van al
repositorio. Objetivos del visor y de cada espacio: [docs/PROPUESTA.md](docs/PROPUESTA.md).

## Qué se ve

**Mapa de red**: líneas (desde `shapes.txt`), estaciones (nodos padre,
`location_type=1`) y accesos (`location_type=2`, visibles desde zoom 15).
Panel con KPIs de la red, filtros por línea / accesibilidad / observaciones y
orden por profundidad, tamaño, equipos críticos, etc. Clic en una estación → modelo 3D.
Al acercarse a una estación (zoom ≥ 15) aparecen los **edificios en 3D** en un
radio de 300 m (OpenStreetMap) y el círculo de referencia; inclina el mapa con
clic derecho + arrastrar.

**Modelo 3D de estación**
- Losas translúcidas por nivel y una regla de cotas lateral.
- Andenes y vías orientados según la **avenida** bajo o junto a la que corre la
  línea (tomada de los recorridos de bus del mismo feed, que siguen el eje de la
  calle con detalle), o según el trazado de la línea si no hay una avenida
  paralela clara. Se puede fijar a mano en `pipeline/ejes_manuales.csv`.
- **Descansos**: una escalera que llega a un descanso y sigue con otro tramo no
  crea un nivel nuevo (criterio de modelamiento). El visor ubica esos descansos a
  su altura real a partir de los peldaños, en vez de dejarlos planos en el nivel.
- **Vías**: a nivel de andén ningún pasillo cruza la vía. Cada nodo de ese nivel
  queda del lado de su andén; si el GTFS une ambos andenes al mismo nivel (el
  puente o paso bajo nivel no está modelado como nivel), el arco se dibuja como
  pasarela sobre la vía.
- **Plano de calles** recortado en un círculo de 300 m, igual que los edificios.
- **Edificios** en 300 m alrededor de la estación (OpenStreetMap, sin API key),
  translúcidos, a escala real (no se exageran con la separación vertical).
- Arcos con la forma de su `pathway_mode`: pasillos (cinta gris), escaleras
  (cinta con peldaños), mecánicas (cinta amarilla con flechas animadas en el
  sentido de marcha), ascensores (cajas de vidrio con cabina en movimiento),
  torniquetes de entrada (azul) y puertas de salida (rojo). Los arcos
  unidireccionales muestran el sentido con flechas animadas.
- Plano de calles (OpenStreetMap) a cota 0 bajo la estación.
- **Capas**: mostrar/ocultar niveles (doble clic = aislar), filtrar por tipo de
  arco, ajustar la separación vertical, vistas Iso / Planta / Corte, exportar PNG.
- **Rutas**: camino más rápido entre accesos y zonas de embarque según
  `traversal_time`, respetando `is_bidirectional`; opción *ruta accesible* (sin
  escaleras fijas ni mecánicas). Incluye matriz de accesibilidad entrada/salida.
- **Equipos críticos para la accesibilidad**: ascensores, plataformas, puertas
  PMR y rampas **sin respaldo**. Se retira cada equipo de la ruta accesible y se
  comprueba si algún andén pierde la entrada o la salida sin escaleras. La lista
  (pestaña Rutas) indica qué andenes y sentidos quedan afectados; en Capas se
  pueden resaltar en el modelo.
- **Calidad**: observaciones automáticas por estación (clic = ubicar el elemento).
- **Inspector**: clic en cualquier nodo, arco o andén muestra sus atributos GTFS
  y la decodificación de su código.
- `Esc` limpia la selección y luego vuelve al mapa. URL directa: `http://localhost:8000/#/estacion/BA-BQ`.

## Capa de servicio (horarios, buses y viajes)

`python -m pipeline.build` termina ejecutando `pipeline/servicio.py`, que cruza
los pathways con `stop_times`, `trips`, `frequencies`, `routes` y `stops`
(también se puede correr solo: `python -m pipeline.servicio`). Genera:

- `web/data/servicio/<ID>.json`: por estación, **tiempo hasta el tren**
  (caminata acceso→andén + espera media del período), frecuencia por andén,
  combinaciones entre líneas y **paraderos de bus a ≤ 150 m** de cada acceso con
  sus recorridos y frecuencias.
- `web/data/od.json`: **matriz de viaje puerta a puerta** entre las 126
  estaciones, normal y **sin escaleras** (accesibilidad de punta a punta), en
  punta mañana y valle. Modelo de frecuencias con "líneas comunes": la espera
  considera todos los trenes que sirven el par de andenes (local, Ruta Roja,
  Ruta Verde, servicios cortos) y el tiempo a bordo incluye las detenciones.
- `simulado/transfers.txt` y `simulado/transbordos_detalle.csv`: **NO
  OFICIALES**, solo para cálculo de tiempos (ver `simulado/LEEME.md`).

Períodos (día laboral: servicio `LJ` para L1/L2/L4/L5, `L` para L3/L4A/L6 y
buses): punta mañana 7–9 h, valle 10–17 h, punta tarde 18–20 h, noche 21–23 h.

En el visor: pestaña **Viaje** de cada estación, paraderos de bus en el 3D
(capa *Paraderos de bus*) y, en el mapa de red, el bloque **Tiempos de viaje**:
eliges una estación de origen y el mapa colorea todas las demás según el tiempo
puerta a puerta; con *Sin escaleras* las que no tienen ruta accesible quedan en gris.

Los pendientes y sugerencias en stand-by están en `docs/pendientes.md`.

## Tipología de códigos (pipeline/tipologia.py)

| Código | Significado | Ejemplos |
|---|---|---|
| `ESCN_<g><n>_TOP/BOT` | Escalera fija, extremo superior/inferior | `ESCN_A1_TOP`, `ESCN_V2_BOT` |
| `ESC<n>[-N/-S]_TOP/BOT` | Escalera mecánica | `ESC01_TOP`, `ESC3-N_BOT` |
| `ASC<n>_TOP/BOT/INT` | Ascensor (INT = parada intermedia) | `ASC01_INT-2` |
| `PLA<n>`, `RAM_<g><n>` | Plataforma elevadora, rampa | `PLA01_BOT`, `RAM_B1_TOP` |
| `ZNP[N/S/O/P]_<n>` | Zona **no pagada** (antes de torniquetes) | `ZNP_03`, `ZNPS_01` |
| `ZP[N/S/O/P/C]_<n>` | Zona **pagada** | `ZP_02_N` |
| `PAS_*` | Pasillo | `PAS_ESCN_V1_BOT` |
| `BU/BS/BN/BO/BP…`, `BATERIA_*` | Batería de torniquetes (U = única, S/N/O/P = orientación) | `BU-PMRE_01` |
| `*-PMRE / *-PMRS` | Puerta PMR de entrada / salida | `BS-PMRS_01` |
| `PDS_*` | Puerta de salida (`pathway_mode` 7) | `PDS_03` |
| `<EST>_L<l>_V<v>` | Andén (línea, vía) | `BA_L1_V1` |
| `<EST>:L<l>-V<v>_BA_<n>` | Zona de embarque | `BQ:L5-V2_BA_03` |

Grupo `<g>`: `A,B,C…` = acceso asociado · `V1/V2` = vía · `N/S/O/P` = Norte,
Sur, Oriente, Poniente · `X` = combinación. El sufijo `_S` tras TOP/BOT
aparece en escaleras del sentido salida.

## Cómo se construye la geometría (supuestos)

Los nodos genéricos (`location_type=3`) **no tienen coordenadas** en el feed, así
que la geometría es una reconstrucción esquemática:

- **Cota (Z)** – el orden vertical lo define `level_index` (especificación GTFS:
  mayor = más arriba, 0 = superficie). La altura entre niveles se estima por
  mínimos cuadrados con los peldaños de cada escalera (`|stair_count| × 0,17 m`);
  sin peldaños se asumen 5 m. El nivel con accesos queda en 0 m. Por eso las
  estaciones del viaducto de L5 y L4 (índices positivos) aparecen elevadas.
- **Planta (XY)** – *stress majorization*: se buscan posiciones cuyas distancias
  respeten las del grafo (`length` de cada arco, o `traversal_time × 1,4 m/s`,
  y el recorrido horizontal de escaleras ≈ peldaños × 0,30 m). Anclas reales:
  andenes en su coordenada y orientados según `shapes.txt` (largo 130 m),
  zonas de embarque distribuidas sobre el andén (poniente/centro/oriente según
  su nombre) y accesos atraídos a su lat/lon. Los extremos de un ascensor se
  colapsan en una sola columna vertical.
- **Orientación de andenes** – los trazados de Metro en `shapes.txt` son gruesos
  (≈ un vértice por estación), así que se densifican y, si a ≤ 40 m del andén hay
  una avenida que difiere ≤ 25° del trazado (recorridos de bus del feed), el
  andén toma la dirección de la avenida. Lo geolocalizado no se mueve.
  Correcciones manuales: `pipeline/ejes_manuales.csv` (`estacion;linea;angulo`,
  grados desde el oriente en sentido antihorario).
- **Accesibilidad** – una estación es *accesible* si desde algún acceso se llega
  a todas sus zonas de embarque **y** se puede salir, sin usar `pathway_mode` 2
  ni 4, respetando el sentido de los arcos.

## Control de calidad (`web/data/calidad.csv`)

| Severidad | Qué detecta |
|---|---|
| error | zona de embarque inalcanzable desde los accesos o sin salida, puertas de salida bidireccionales |
| aviso | sufijos TOP/BOT contradictorios con los niveles, `stair_count` que no respeta BOT→TOP positivo, baterías sin puerta PMR de entrada/salida, nodos aislados o inalcanzables |
| info | `stair_count` con signo opuesto al sentido vertical, arcos sin `length` ni `traversal_time`, estaciones con niveles sobre la calle |

Las escaleras o ascensores con ambos extremos en el mismo nivel **no** se
informan: corresponden a descansos intermedios (criterio de modelamiento).

## Esquemas oficiales de Metro

```powershell
python herramientas/descargar_esquemas.py LH-HE AG     # o --todas
pip install pymupdf
python herramientas/preparar_esquemas.py               # PDF → web/data/esquemas/*.png
```

En la vista 3D, la pestaña **Esquema** muestra el afiche oficial junto al modelo
(en combinaciones, uno por línea: LH y HE). La revisión de toda la red está en
`revision/revision_esquemas.md` (y `hallazgos.csv`). El GTFS se toma como
referencia: solo se marcan para corregir las inconsistencias internas del GTFS;
lo que el esquema muestra distinto queda como punto a verificar.

## Edificios 3D

Funcionan sin configuración: al abrir una estación se consultan en vivo a
Overpass (OpenStreetMap). Para que carguen al instante y sin conexión, descárgalos
una vez:

```powershell
.venv\Scripts\python herramientas\descargar_edificios.py      # o edificios.bat
```

Quedan en `web/data/edificios/<ID>.json`. La altura sale de `height` o
`building:levels × 3,2 m` (7 m si no hay dato). Alternativa de mayor detalle:
*Google Photorealistic 3D Tiles* (requiere API key de Google Maps Platform con
facturación); se puede agregar más adelante.

## Tránsito simulado (autos y micros)

Al abrir una estación, dentro del círculo de 300 m circulan vehículos **ilustrativos**
(capa *Tránsito simulado* en Capas; al pasar el cursor por uno se ve su calle o recorrido):

- **Autos**: siguen las calles de OpenStreetMap respetando `oneway` (y rotondas),
  por la derecha en las de doble sentido, más densos en avenidas que en calles locales.
  Las calles de un solo sentido llevan flechas celestes en el piso.
- **Micros**: recorren el trazado real (`shapes.txt`) de cada recorrido que pasa por
  la estación, con el color del recorrido. Las llegadas son proporcionales a la
  frecuencia (`frequencies.txt`) del período elegido en la pestaña *Viaje*; el total
  se ajusta para que haya entre 2 y 12 micros a la vista.

No es un conteo ni una simulación de tráfico: no hay semáforos ni giros reales.
Las calles se descargan una vez con `calles.bat` (`web/data/calles/<ID>.json`);
sin ese archivo se consultan en vivo a Overpass.

## Publicar en la web

Ver [DESPLIEGUE.md](DESPLIEGUE.md): GitHub Pages (`publicar.bat` instala el flujo `.github/workflows/pages.yml`).

## Próximos pasos para escalar

- **Coordenadas reales**: si Metro entrega planos o un levantamiento, basta con
  agregar `stop_lat/stop_lon` a los nodos genéricos; el layout los tomará como
  anclas fijas (ver `soft`/`fixed` en `build_station`).
- **Exportar glTF/IFC** por estación para BIM o gemelos digitales.
- **Base de grafos** (Neo4j / NetworkX) para análisis de toda la red: centralidad
  de pasillos, tiempos de transbordo.
- **Simulación** de flujos con capacidades (`min_width`) y demanda por estación.
- **Publicación web**: la carpeta `web/` es estática; se puede subir tal cual a
  cualquier hosting cuando quieras pasar de local a web.
