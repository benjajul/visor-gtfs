# Publicar el visor en una página web

El visor es un sitio **estático**: todo lo que necesita está en la carpeta `web/`
(HTML, JavaScript, librerías en `web/vendor/` y datos ya calculados en `web/data/`).
No hay servidor ni base de datos, así que se puede publicar gratis en GitHub Pages.

## 0. Antes de publicar

1. Recalcular los datos: `python -m pipeline.build` (o la tarea de VS Code).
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
- Overpass: solo si faltan los archivos de edificios o calles de una estación.

## Alternativa sin Git: Netlify Drop

Entrar a <https://app.netlify.com/drop> y arrastrar la carpeta `web/` (quitando antes
`web/data/esquemas` si no se quieren publicar). Queda en línea al instante; para
actualizar se vuelve a arrastrar la carpeta.
