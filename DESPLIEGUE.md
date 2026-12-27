# Publicar el visor en una página web

El visor es un sitio **estático**: todo lo que necesita está en la carpeta `web/`
(HTML, JavaScript, librerías en `web/vendor/` y datos ya calculados en `web/data/`).
No hay servidor ni base de datos, así que se puede publicar gratis en GitHub Pages.

## 0. Antes de publicar

1. Recalcular los datos: `python -m pipeline.build` (o la tarea de VS Code). Al final genera el
   catálogo (`pipeline.catalogo`): versiones, control del grafo, costo de entrar y salir y diccionario.
   Si solo cambió la demanda, `bip.bat` también lo regenera.
2. Descargar edificios y calles una sola vez: `edificios.bat` y `calles.bat`.
   Sin esos archivos el visor los pide en vivo a Overpass por cada visitante:
   funciona, pero es más lento y carga un servicio público y gratuito.
3. Probar en local: `iniciar.bat`.

## 1. Subir el proyecto a GitHub (GitHub Desktop)

0. Ejecutar una vez `publicar.bat`: copia `herramientas/github-pages.yml` a
   `.github/workflows/pages.yml`, que es donde GitHub busca el flujo de publicación.
1. *File → Add local repository* → elegir la carpeta `modelo gtfs` → como aún no es
   repositorio, ofrece **create a repository**: aceptar (rama `main`).
   El `.gitignore` ya deja fuera `.venv/` y `planos/`.
2. *Publish repository*. Para usar GitHub Pages gratis el repositorio debe ser
   **público** (con GitHub Pro/Team también puede ser privado).
3. `GTFS_20261114_v2/stop_times.txt` pesa ~49 MB: GitHub lo acepta (el límite es 100 MB),
   aunque puede mostrar una advertencia.

## 2. Activar GitHub Pages

1. En el repositorio: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. El flujo `.github/workflows/pages.yml` se ejecuta solo con cada cambio en `web/`
   (o a mano en *Actions → Publicar visor → Run workflow*).
3. En uno o dos minutos queda en `https://<tu-usuario>.github.io/<nombre-del-repo>/`.

Para actualizar: recalcular, *Commit to main* y *Push origin* en GitHub Desktop.

## 3. Qué se publica y qué no

| Contenido | ¿Se publica? |
|---|---|
| Visor, red, estaciones, servicio, OD, edificios, calles | Sí |
| Esquemas oficiales de Metro (`web/data/esquemas/`) | **No**, por defecto. Son imágenes de los planos de Metro; para incluirlos crear la variable del repositorio `PUBLICAR_ESQUEMAS = si` (*Settings → Secrets and variables → Actions → Variables*). |
| `planos/`, `revision/`, `docs/`, `pipeline/`, `simulado/` | No van al sitio (quedan en el repositorio si este es público). |

## 4. Servicios externos que usa el sitio

- Mapa base de la red: teselas vectoriales de **OpenFreeMap** (sin clave).
- Mapa en superficie del 3D: teselas de **OpenStreetMap** (`tile.openstreetmap.org`).
  Su política permite uso liviano con atribución; si el sitio llegara a tener mucho
  tráfico conviene cambiar a otro proveedor (anotado en `docs/pendientes.md`).
- Overpass: solo si faltan los archivos de edificios, árboles o calles de una estación.
- Paisaje «Realista» del 3D: imagen satelital **Esri World Imagery** (atribución obligatoria;
  para uso público Esri pide una cuenta ArcGIS gratuita; si tienes clave de ArcGIS Location
  Platform, ponla en `SATELITE.token` de `web/js/config.js`).
- Paisaje «Fotorrealista» del 3D: **Google Photorealistic 3D Tiles** (ver sección 5).

## 5. Vista fotorrealista (Google), opcional

Sin clave el resto del portal funciona igual; el botón «Fotorrealista» solo pide una clave.

1. Entra a <https://console.cloud.google.com/>, crea un proyecto y asocia una cuenta de facturación
   (Google da un tramo mensual gratuito por producto; se cobra por sesión de la malla 3D).
2. En «APIs y servicios → Biblioteca» habilita **Map Tiles API**.
3. En «Credenciales» crea una **clave de API** y restríngela:
   - Restricción de aplicación: *Sitios web*, con `https://benjajul.github.io/*` y `http://localhost:8765/*`.
   - Restricción de API: solo *Map Tiles API*.
4. Para probar: en el visor, «Paisaje → Fotorrealista», pega la clave (queda solo en ese navegador).
   Para publicarla para todos: escríbela en `GOOGLE_MAPS_API_KEY` de `web/js/config.js` y publica.
5. Logo: Google pide mostrar su logo «Google Maps». Descarga los recursos oficiales
   (<https://developers.google.com/static/maps/documentation/images/Google_Maps_Attribution_Assets.zip>)
   y copia la versión con contorno como `web/vendor/tiles3d/google-maps-logo.png`.
   Mientras no exista, el visor muestra el texto «Google Maps», que Google acepta cuando falta espacio.

Condiciones a respetar: no guardar ni descargar las teselas, mostrar el logo y las atribuciones
que trae cada tesela (el visor las muestra abajo a la izquierda) y dejar claro qué es dato de Google
y qué es del GTFS. El visor abre una «ventana» en la malla sobre la estación para ver el subterráneo.

## Alternativa sin Git: Netlify Drop

Entrar a <https://app.netlify.com/drop> y arrastrar la carpeta `web/` (quitando antes
`web/data/esquemas` si no se quieren publicar). Queda en línea al instante; para
actualizar se vuelve a arrastrar la carpeta.
