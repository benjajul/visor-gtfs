// Paisaje 3D alrededor de la estación: vista realista (OSM con fachadas, árboles,
// sombras según la hora y suelo satelital) y vista fotorrealista (Google 3D Tiles).
import * as THREE from 'three';
import { SATELITE, GOOGLE_MAPS_API_KEY } from './config.js';

export const RADIO = 300;
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];

// ------------------------------------------------------------------ máscara de la estación
/**
 * Textura vista desde arriba con la huella de la estación (arcos y nodos ensanchados).
 * Sirve para abrir una «ventana» en el suelo y en la malla de Google sobre el subterráneo.
 */
export function mascaraEstacion(est, S = RADIO + 40, N = 512, ancho = 14) {
  const c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d');
  const px = (x, y) => [((x + S) / (2 * S)) * N, ((S - y) / (2 * S)) * N];
  const k = N / (2 * S);
  const nodos = Object.fromEntries(est.nodos.map(n => [n.id, n]));
  g.strokeStyle = g.fillStyle = '#fff'; g.lineCap = g.lineJoin = 'round'; g.lineWidth = ancho * 2 * k;
  for (const a of est.arcos) {
    const A = nodos[a.de], B = nodos[a.a]; if (!A || !B) continue;
    g.beginPath(); g.moveTo(...px(A.x, A.y)); g.lineTo(...px(B.x, B.y)); g.stroke();
  }
  for (const n of est.nodos) { g.beginPath(); g.arc(...px(n.x, n.y), ancho * k, 0, Math.PI * 2); g.fill(); }
  // borde suave
  const c2 = document.createElement('canvas'); c2.width = c2.height = N;
  const g2 = c2.getContext('2d'); g2.filter = `blur(${Math.round(4 * k * 2)}px)`; g2.drawImage(c, 0, 0);
  const datos = g2.getImageData(0, 0, N, N).data;
  const tex = new THREE.CanvasTexture(c2); tex.colorSpace = THREE.NoColorSpace;
  return {
    tex, S,
    /** valor 0–1 de la máscara en coordenadas del plano (x este, y norte) */
    en(x, y) {
      const [u, v] = px(x, y); const i = Math.floor(v) * N + Math.floor(u);
      if (u < 0 || v < 0 || u >= N || v >= N) return 0;
      return datos[i * 4] / 255;
    },
  };
}

/**
 * Inyecta en un material el recorte circular (radio R) y la ventana sobre la estación.
 * modo 'alfa': baja la opacidad dentro de la ventana (suelo). modo 'hueco': descarta (malla Google).
 */
export function aplicarVentana(mat, u, modo = 'alfa', fuerza = 0.6) {
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u, { uFuerza: { value: fuerza } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMundoV;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMundoV = (modelMatrix * vec4(position, 1.0)).xyz;');
    const comun = '#include <common>\nvarying vec3 vMundoV;\nuniform sampler2D uMask;\nuniform float uS;\nuniform float uRadio;\nuniform float uVentana;\nuniform float uFuerza;';
    let cuerpo = `
      float dR = length(vMundoV.xz);
      if (dR > uRadio) discard;
      vec2 uvM = vec2((vMundoV.x + uS) / (2.0 * uS), (-vMundoV.z + uS) / (2.0 * uS));
      float m = texture2D(uMask, uvM).r * uVentana;`;
    cuerpo += modo === 'hueco'
      ? `
      float ruido = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
      if (m > 0.25 + 0.5 * ruido) discard;
      if (dR > uRadio - 25.0 && ruido < smoothstep(uRadio - 25.0, uRadio, dR)) discard;`
      : `
      gl_FragColor.a *= (1.0 - smoothstep(uRadio - 30.0, uRadio, dR)) * (1.0 - uFuerza * m);`;
    const ancla = sh.fragmentShader.includes('#include <dithering_fragment>') ? '#include <dithering_fragment>' : '#include <premultiplied_alpha_fragment>';
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', comun)
      .replace(ancla, cuerpo + '\n' + ancla);
  };
  mat.customProgramCacheKey = () => 'ventana-' + modo + fuerza;
  mat.needsUpdate = true;
}

// ------------------------------------------------------------------ fachadas
function texturasFachada() {
  // 4 × 4 vanos: 12 m de ancho × 12,8 m de alto (pisos de 3,2 m)
  const W = 512, H = 512, cols = 4, filas = 4;
  const base = document.createElement('canvas'); base.width = W; base.height = H;
  const luz = document.createElement('canvas'); luz.width = W; luz.height = H;
  const g = base.getContext('2d'), e = luz.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
  e.fillStyle = '#000'; e.fillRect(0, 0, W, H);
  let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const cw = W / cols, ch = H / filas;
  for (let i = 0; i < cols; i++) for (let j = 0; j < filas; j++) {
    const x = i * cw + cw * 0.2, y = j * ch + ch * 0.22, w = cw * 0.6, h = ch * 0.5;
    // losa entre pisos
    g.fillStyle = '#d9d9d9'; g.fillRect(i * cw, j * ch + ch - 6, cw, 6);
    // ventana
    const gr = g.createLinearGradient(x, y, x, y + h); gr.addColorStop(0, '#5b6d80'); gr.addColorStop(1, '#2c3846');
    g.fillStyle = gr; g.fillRect(x, y, w, h);
    g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(x, y, w, 3);
    g.fillStyle = '#e9e9e9'; g.fillRect(x + w / 2 - 1.5, y, 3, h);
    if (rnd() < 0.42) { e.fillStyle = `rgb(255,${200 + Math.floor(rnd() * 40)},${120 + Math.floor(rnd() * 60)})`; e.fillRect(x, y, w, h); }
  }
  const mk = c => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / 12, 1 / 12.8); t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace; return t; };
  return { mapa: mk(base), luz: mk(luz) };
}
let _fachada = null;
const fachada = () => (_fachada ??= texturasFachada());

const TINTES = ['#ece6da', '#ddd8cf', '#d3d9de', '#e8dfcf', '#c9cfd4', '#dcd2c5', '#e4e4e0', '#cdbfae'];

/**
 * Edificios OSM «realistas»: muros con ventanas, techos, colores variados y sombras.
 * Los edificios encima de la estación (según la máscara) quedan translúcidos para no tapar el subterráneo.
 */
export function edificiosRealistas(datos, pr, mascara, tema) {
  const grupo = new THREE.Group();
  const capas = { lejos: { muro: [], techo: [] }, cerca: { muro: [], techo: [] } };
  const col = new THREE.Color();
  datos.forEach((b, i) => {
    const pts = b.c.map(([lat, lon]) => new THREE.Vector2((lon - pr.lon0) * pr.metros_por_grado_lon, (lat - pr.lat0) * pr.metros_por_grado_lat));
    if (pts.length < 3) return;
    const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length, cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
    if (Math.hypot(cx, cy) > RADIO + 20) return;
    const cerca = pts.some(p => mascara.en(p.x, p.y) > 0.3) || mascara.en(cx, cy) > 0.3;
    const alto = Math.max(3, b.h - (b.m || 0));
    const geo = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: alto, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2); geo.translate(0, b.m || 0, 0);
    col.set(TINTES[(i * 2654435761 >>> 0) % TINTES.length]);
    const P = geo.attributes.position.array, Nn = geo.attributes.normal.array, U = geo.attributes.uv.array;
    for (const gr of geo.groups) {
      const dest = capas[cerca ? 'cerca' : 'lejos'][gr.materialIndex === 0 ? 'techo' : 'muro'];
      for (let v = gr.start; v < gr.start + gr.count; v++) {
        dest.push([P[v * 3], P[v * 3 + 1], P[v * 3 + 2], Nn[v * 3], Nn[v * 3 + 1], Nn[v * 3 + 2], U[v * 2], U[v * 2 + 1], col.r, col.g, col.b]);
      }
    }
    geo.dispose();
  });
  const armar = lista => {
    const n = lista.length; if (!n) return null;
    const p = new Float32Array(n * 3), no = new Float32Array(n * 3), uv = new Float32Array(n * 2), c = new Float32Array(n * 3);
    lista.forEach((r, k) => { p.set(r.slice(0, 3), k * 3); no.set(r.slice(3, 6), k * 3); uv.set(r.slice(6, 8), k * 2); c.set(r.slice(8, 11), k * 3); });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(no, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
    return geo;
  };
  const noche = tema === 'oscuro';
  const f = fachada();
  const matMuro = (op) => new THREE.MeshStandardMaterial({
    map: f.mapa, vertexColors: true, roughness: 0.85, metalness: 0.05,
    emissive: '#ffd9a0', emissiveMap: f.luz, emissiveIntensity: noche ? 0.9 : 0,
    transparent: op < 1, opacity: op, depthWrite: op >= 1,
  });
  const matTecho = (op) => new THREE.MeshStandardMaterial({ color: noche ? '#6b7178' : '#b9b5ad', vertexColors: true, roughness: 0.95, transparent: op < 1, opacity: op, depthWrite: op >= 1 });
  for (const [k, op] of [['lejos', 1], ['cerca', 0.22]]) {
    const gm = armar(capas[k].muro), gt = armar(capas[k].techo);
    if (gm) { const m = new THREE.Mesh(gm, matMuro(op)); m.userData.ventanas = true; m.castShadow = op >= 1; m.receiveShadow = op >= 1; m.renderOrder = op < 1 ? 3 : 0; grupo.add(m); }
    if (gt) { const m = new THREE.Mesh(gt, matTecho(op)); m.castShadow = op >= 1; m.receiveShadow = op >= 1; m.renderOrder = op < 1 ? 3 : 0; grupo.add(m); }
    if (op < 1 && gm) {
      const ar = new THREE.LineSegments(new THREE.EdgesGeometry(gm, 35), new THREE.LineBasicMaterial({ color: noche ? '#cfe0f0' : '#64748b', transparent: true, opacity: 0.35 }));
      grupo.add(ar);
    }
  }
  return grupo;
}

// ------------------------------------------------------------------ árboles
export function parsearArboles(json) {
  const out = [];
  for (const el of json.elements || []) {
    if (el.type === 'node') out.push([el.lat, el.lon, parseFloat(el.tags?.height) || 0]);
    if (el.type === 'way' && el.geometry) {
      // hilera de árboles: uno cada ~9 m
      const g = el.geometry;
      for (let i = 0; i < g.length - 1; i++) {
        const a = g[i], b = g[i + 1];
        const d = Math.hypot((b.lat - a.lat) * 111000, (b.lon - a.lon) * 93000);
        const n = Math.max(1, Math.round(d / 9));
        for (let k = 0; k < n; k++) out.push([a.lat + (b.lat - a.lat) * k / n, a.lon + (b.lon - a.lon) * k / n, 0]);
      }
    }
  }
  return out;
}
async function cargarArboles(id, lat, lon) {
  try { const r = await fetch(`data/arboles/${encodeURIComponent(id)}.json`); if (r.ok) return await r.json(); } catch (e) { /* sin archivo */ }
  const q = `[out:json][timeout:25];(node["natural"="tree"](around:${RADIO},${lat},${lon});way["natural"="tree_row"](around:${RADIO},${lat},${lon}););out geom;`;
  for (const url of OVERPASS) {
    try {
      const r = await fetch(url, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
      if (r.ok) return parsearArboles(await r.json());
    } catch (e) { /* siguiente */ }
  }
  return null;
}
const memArboles = new Map();
export function arbolesDe(id, lat, lon) {
  if (!memArboles.has(id)) memArboles.set(id, cargarArboles(id, lat, lon).catch(() => null));
  return memArboles.get(id);
}

export function arbolesMalla(lista, pr, tema) {
  const g = new THREE.Group();
  const pts = lista.map(([la, lo, h]) => [(lo - pr.lon0) * pr.metros_por_grado_lon, (la - pr.lat0) * pr.metros_por_grado_lat, h])
    .filter(([x, y]) => Math.hypot(x, y) < RADIO - 5);
  if (!pts.length) return g;
  const copa = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }), pts.length);
  const tronco = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.25, 1, 6), new THREE.MeshStandardMaterial({ color: '#6b5236', roughness: 1 }), pts.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color();
  const verdes = tema === 'oscuro' ? ['#2f5a3a', '#355f3c', '#2a4f36'] : ['#5f8f4e', '#6d9a55', '#4f8046', '#7aa35e'];
  pts.forEach(([x, y, h], i) => {
    let semilla = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
    const alto = h > 2 ? h : 6 + semilla * 6, r = alto * (0.32 + semilla * 0.12);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), semilla * 6.28);
    m.compose(p.set(x, alto - r * 0.8, -y), q, s.set(r, r * 0.85, r)); copa.setMatrixAt(i, m);
    copa.setColorAt(i, c.set(verdes[i % verdes.length]));
    m.compose(p.set(x, (alto - r) / 2, -y), q, s.set(1, alto - r, 1)); tronco.setMatrixAt(i, m);
  });
  copa.castShadow = tronco.castShadow = true;
  g.add(copa, tronco);
  return g;
}

// ------------------------------------------------------------------ suelo satelital
export function cargarTeselaImagen(url) {
  return new Promise((ok, fail) => {
    const img = new Image(); img.crossOrigin = 'anonymous';
    img.onload = () => { const t = new THREE.Texture(img); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.needsUpdate = true; ok(t); };
    img.onerror = fail; img.src = url;
  });
}
export const urlSatelite = (z, x, y) => SATELITE.url(z, x, y, SATELITE.token);

// ------------------------------------------------------------------ sol
function desfaseSantiago(fecha) {
  try {
    const t = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Santiago', timeZoneName: 'shortOffset' }).formatToParts(fecha).find(p => p.type === 'timeZoneName').value;
    const m = t.match(/GMT([+-]\d+)/); return m ? +m[1] : -3;
  } catch (e) { return -3; }
}
/** Dirección hacia el sol (x este, y arriba, z sur) para una hora local de Santiago. */
export function direccionSol(hora, lat, lon, fecha = new Date()) {
  const ini = new Date(fecha.getFullYear(), 0, 0); const dia = Math.floor((fecha - ini) / 864e5);
  const gam = (2 * Math.PI / 365) * (dia - 1);
  const eot = 229.18 * (0.000075 + 0.001868 * Math.cos(gam) - 0.032077 * Math.sin(gam) - 0.014615 * Math.cos(2 * gam) - 0.040849 * Math.sin(2 * gam));
  const decl = 0.006918 - 0.399912 * Math.cos(gam) + 0.070257 * Math.sin(gam) - 0.006758 * Math.cos(2 * gam) + 0.000907 * Math.sin(2 * gam) - 0.002697 * Math.cos(3 * gam) + 0.00148 * Math.sin(3 * gam);
  const tz = desfaseSantiago(fecha);
  const solar = hora * 60 + eot + 4 * lon - 60 * tz;
  const H = THREE.MathUtils.degToRad(solar / 4 - 180), phi = THREE.MathUtils.degToRad(lat);
  const alt = Math.asin(Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(H));
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(decl) * Math.cos(phi)) + Math.PI; // desde el norte, horario
  const este = Math.sin(az) * Math.cos(alt), norte = Math.cos(az) * Math.cos(alt);
  return { v: new THREE.Vector3(este, Math.sin(alt), -norte), altura: THREE.MathUtils.radToDeg(alt) };
}

// ------------------------------------------------------------------ Google Photorealistic 3D Tiles
export function claveGoogle() {
  if (GOOGLE_MAPS_API_KEY) return GOOGLE_MAPS_API_KEY;
  try { return localStorage.getItem('pw3d.claveGoogle') || ''; } catch (e) { return ''; }
}
export function guardarClaveGoogle(k) { try { k ? localStorage.setItem('pw3d.claveGoogle', k) : localStorage.removeItem('pw3d.claveGoogle'); } catch (e) { /* sin almacenamiento */ } }

export class Fotorrealista {
  constructor(renderer, camera, uniforms) {
    this.renderer = renderer; this.camera = camera; this.u = uniforms;
    this.grupo = new THREE.Group(); this.grupo.rotation.y = Math.PI; // el plugin deja X al oeste y Z al norte
    this.tiles = null; this.estado = 'inactivo'; this.onCambio = () => {};
    this._calibrado = false;
  }
  async iniciar(lat, lon, puntosCalle) {
    this.lat = lat; this.lon = lon; this.puntos = puntosCalle; this._calibrado = false;
    if (this.tiles) { this.reorient.transformLatLonHeightToOrigin(THREE.MathUtils.degToRad(lat), THREE.MathUtils.degToRad(lon), 0); this.grupo.position.y = 0; this._calibrar(); return; }
    const clave = claveGoogle();
    if (!clave) { this._estado('sin-clave'); return; }
    this._estado('cargando');
    let mod;
    try { mod = await import('../vendor/tiles3d/tiles3d.js'); } catch (e) { this._estado('error', 'No se pudo cargar el renderizador de teselas 3D.'); return; }
    const { TilesRenderer, GoogleCloudAuthPlugin, ReorientationPlugin, GLTFExtensionsPlugin, TileCompressionPlugin, TilesFadePlugin, DRACOLoader } = mod;
    const t = (this.tiles = new TilesRenderer());
    t.registerPlugin(new GoogleCloudAuthPlugin({ apiToken: clave, autoRefreshToken: true }));
    const draco = new DRACOLoader().setDecoderPath(new URL('../vendor/tiles3d/draco/', import.meta.url).href);
    t.registerPlugin(new GLTFExtensionsPlugin({ dracoLoader: draco }));
    t.registerPlugin(new TileCompressionPlugin());
    t.registerPlugin(new TilesFadePlugin());
    this.reorient = new ReorientationPlugin({ lat: THREE.MathUtils.degToRad(lat), lon: THREE.MathUtils.degToRad(lon), height: 0 });
    t.registerPlugin(this.reorient);
    t.errorTarget = 4;
    t.setCamera(this.camera);
    t.setResolutionFromRenderer(this.camera, this.renderer);
    t.addEventListener('load-model', ({ scene }) => {
      scene.traverse(o => {
        if (!o.material) return;
        o.castShadow = false; o.receiveShadow = false;
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) aplicarVentana(m, this.u, 'hueco');
      });
    });
    t.addEventListener('load-error', e => {
      if (this.estado !== 'cargando') return;
      const st = String(e?.error?.message || e?.error || '');
      this._estado('error', /40[13]/.test(st)
        ? 'Google rechazó la clave: revisa que la Map Tiles API esté habilitada y que este dominio esté permitido.'
        : 'No se pudo conectar con Google. Revisa la conexión o la clave.');
    });
    clearTimeout(this._espera);
    this._espera = setTimeout(() => { if (this.estado === 'cargando') this._estado('error', 'Google no respondió a tiempo. Revisa la conexión o la clave.'); }, 25000);
    t.addEventListener('tiles-load-end', () => { if (this.estado === 'cargando') this._estado('listo'); this._calibrar(); });
    this.grupo.add(t.group);
  }
  /** Ajusta la altura de la malla para que la calle (accesos) quede en y = 0. */
  _calibrar() {
    if (this._calibrado || !this.tiles) return;
    const ray = new THREE.Raycaster(); const abajo = new THREE.Vector3(0, -1, 0); const hs = [];
    this.grupo.updateMatrixWorld(true);
    for (const [x, z] of this.puntos) {
      ray.set(new THREE.Vector3(x, 3000, z), abajo);
      const hit = ray.intersectObject(this.tiles.group, true)[0];
      if (hit) hs.push(hit.point.y);
    }
    if (hs.length < Math.min(2, this.puntos.length)) return;
    hs.sort((a, b) => a - b);
    this.grupo.position.y -= hs[Math.floor(hs.length / 2)];
    this._calibrado = true;
  }
  _estado(e, msg = '') { this.estado = e; this.mensaje = msg; this.onCambio(e, msg); }
  update() {
    if (!this.tiles || !this.grupo.visible) return;
    this.camera.updateMatrixWorld();
    this.tiles.setResolutionFromRenderer(this.camera, this.renderer);
    this.tiles.update();
  }
  atribuciones() {
    if (!this.tiles) return '';
    const out = []; this.tiles.getAttributions(out);
    return out.filter(a => a.type === 'string').map(a => a.value).join('; ');
  }
  reiniciar() { clearTimeout(this._espera); if (this.tiles) { this.tiles.dispose(); this.grupo.remove(this.tiles.group); this.tiles = null; } this._estado('inactivo'); }
}
