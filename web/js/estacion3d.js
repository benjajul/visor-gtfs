// Visor 3D de una estación: niveles, andenes, nodos y arcos de pathways.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/CSS2DRenderer.js';
import { COLOR_CAT, COLOR_MODO, NOMBRE_CAT, NOMBRE_MODO, esc } from './estilos.js';
import { edificiosDe, RADIO_EDIFICIOS } from './edificios.js';
import { callesDe } from './calles.js';
import { Transito } from './transito.js';
import { RADIO, mascaraEstacion, aplicarVentana, edificiosRealistas, arbolesDe, arbolesMalla, cargarTeselaImagen, urlSatelite, direccionSol, Fotorrealista } from './paisaje.js';
import { SATELITE } from './config.js';

const COLOR_NIVEL = ['#4fc3f7', '#7e8cf7', '#b388ff', '#f78fb3', '#feca57', '#1dd1a1', '#ff9f43'];
// Teselas raster de OpenStreetMap (sin API key). Se oscurecen en el navegador para
// combinar con el tema del visor. Respetar la política de uso de OSM: uso liviano/local.
const TILE_URL = (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
const FILTRO_TESELA = {
  oscuro: 'invert(1) hue-rotate(180deg) brightness(0.85) contrast(0.85) saturate(0.35)',
  claro: 'saturate(0.45) brightness(1.04) contrast(0.92)',
};
const FONDO = { oscuro: '#0b0f14', claro: '#e8edf2' };

function cargarTesela(url, tema) {
  return new Promise((ok, fail) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      const g = c.getContext('2d');
      g.filter = FILTRO_TESELA[tema] || 'none';
      g.drawImage(img, 0, 0);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      ok(t);
    };
    img.onerror = fail;
    img.src = url;
  });
}

// ------------------------------------------------------------ texturas
function texChevron() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.globalAlpha = 0.18; g.fillRect(0, 0, 64, 64); g.globalAlpha = 1;
  g.strokeStyle = '#ffffff'; g.lineWidth = 9; g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath(); g.moveTo(14, 20); g.lineTo(32, 42); g.lineTo(50, 20); g.stroke(); // apunta hacia abajo (= hacia el destino)
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function texPeldanos() {
  const c = document.createElement('canvas'); c.width = 16; c.height = 32;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 16, 32);
  g.fillStyle = '#5a3a14'; g.fillRect(0, 26, 16, 6);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function escalarUV(geo, rv) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * rv);
  uv.needsUpdate = true;
}

function rectRedondeado(x0, y0, x1, y1, r) {
  const s = new THREE.Shape();
  s.moveTo(x0 + r, y0); s.lineTo(x1 - r, y0); s.quadraticCurveTo(x1, y0, x1, y0 + r);
  s.lineTo(x1, y1 - r); s.quadraticCurveTo(x1, y1, x1 - r, y1); s.lineTo(x0 + r, y1);
  s.quadraticCurveTo(x0, y1, x0, y1 - r); s.lineTo(x0, y0 + r); s.quadraticCurveTo(x0, y0, x0 + r, y0);
  return s;
}

function lon2tile(lon, z) { return ((lon + 180) / 360) * 2 ** z; }
function lat2tile(lat, z) { const r = (lat * Math.PI) / 180; return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z; }
function tile2lon(x, z) { return (x / 2 ** z) * 360 - 180; }
function tile2lat(y, z) { const n = Math.PI - (2 * Math.PI * y) / 2 ** z; return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))); }

// ------------------------------------------------------------ recorte circular
/** Material de tesela que solo se dibuja dentro de un círculo de radio R (con borde difuminado). */
function materialCircular(R) {
  const mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.0, depthWrite: false, toneMapped: false });
  mat.onBeforeCompile = sh => {
    sh.uniforms.uRadio = { value: R };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vPlano;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlano = (modelMatrix * vec4(position, 1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vPlano;\nuniform float uRadio;')
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\nfloat dR = length(vPlano);\nif (dR > uRadio) discard;\ngl_FragColor.a *= 1.0 - smoothstep(uRadio - 30.0, uRadio, dR);');
  };
  return mat;
}

// ------------------------------------------------------------ visor
export class Visor3D {
  constructor(contenedor, tip) {
    this.el = contenedor;
    this.tip = tip;
    this.vex = 4;
    this.opts = { etiquetas: true, flujo: true, mapa: true, losas: true, criticos: false, edificios: true, buses: true, transito: true, paisaje: 'esquema', hora: 11 };
    try { const pz = localStorage.getItem('pw3d.paisaje'); if (['esquema', 'realista', 'foto'].includes(pz)) this.opts.paisaje = pz; } catch (e) { /* sin almacenamiento */ }
    this.onPaisaje = () => {};
    this.modosVisibles = new Set([1, 2, 3, 4, 5, 6, 7]);
    this.nivelesOcultos = new Set();
    this.nivelSolo = null;
    this.ruta = null;
    this.sel = null;
    this.onSelect = () => {};

    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }));
    r.setPixelRatio(Math.min(devicePixelRatio, 2));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    contenedor.appendChild(r.domElement);
    const at = (this.atribEl = document.createElement('div'));
    at.className = 'atrib-3d';
    contenedor.appendChild(at);
    const l = (this.labels = new CSS2DRenderer());
    l.domElement.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:1;';
    contenedor.appendChild(l.domElement);

    this.scene = new THREE.Scene();
    this.tema = document.documentElement.dataset.tema === 'oscuro' ? 'oscuro' : 'claro';
    this.scene.background = new THREE.Color(FONDO[this.tema]);
    this.scene.fog = new THREE.Fog(FONDO[this.tema], 400, 1400);
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.5, 5000);
    this.controls = new OrbitControls(this.camera, r.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.screenSpacePanning = true;
    this.controls.maxPolarAngle = Math.PI * 0.98;

    this.scene.add(new THREE.HemisphereLight('#cfe8ff', '#1a1f26', 1.4));
    this.hemi = this.scene.children[this.scene.children.length - 1];
    const sun = (this.sun = new THREE.DirectionalLight('#ffffff', 1.6));
    sun.position.set(120, 260, 80);
    const sc = sun.shadow.camera;
    sc.left = sc.bottom = -RADIO - 30; sc.right = sc.top = RADIO + 30; sc.near = 10; sc.far = 2500;
    sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.6;
    this.scene.add(sun, sun.target);

    // Ventana sobre la estación (suelo y malla fotorrealista) y vista de Google
    this.uVent = { uMask: { value: null }, uS: { value: RADIO + 40 }, uRadio: { value: RADIO }, uVentana: { value: 1 } };
    this.foto = new Fotorrealista(r, this.camera, this.uVent);
    this.foto.grupo.visible = false;
    this.foto.onCambio = () => { this._atribucion(); this.onPaisaje(this.paisajeEstado()); };
    this.scene.add(this.foto.grupo);

    this.tex = { chevron: texChevron(), peldanos: texPeldanos() };
    this.ray = new THREE.Raycaster();
    this.ptr = new THREE.Vector2();
    this._t0 = performance.now(); this._tl = this._t0;
    this.tilesCache = new Map();
    this.edifCache = new Map();

    this.transito = new Transito();
    this.scene.add(this.transito.group);

    this._bindEvents();
    new ResizeObserver(() => this.resize()).observe(contenedor);
    this.resize();
    this.renderer.setAnimationLoop(() => this._tick());
  }

  // ---------------------------------------------------------- API
  cargar(est, lineas) {
    this.est = est;
    this.buses = [];
    this.lineas = lineas;
    this.N = Object.fromEntries(est.nodos.map(n => [n.id, n]));
    this.colorLinea = Object.fromEntries(lineas.map(l => [l.id, l.color]));
    this.nivelesOcultos.clear();
    this.nivelSolo = null;
    this.ruta = null;
    this.sel = null;
    this.transito.reset(est.proyeccion);
    if (this.uVent.uMask.value) this.uVent.uMask.value.dispose();
    this.mascara = mascaraEstacion(est);
    this.uVent.uMask.value = this.mascara.tex;
    this.construir();
    this.encuadrar('iso', false);
    if (est.proyeccion) {
      callesDe(est.id, est.proyeccion.lat0, est.proyeccion.lon0).then(c => { if (this.est === est && c) { this.transito.setCalles(c); this._visibilidad(); } });
    }
  }

  setVex(v) { this.vex = v; this.construir(); }
  /** Tema claro/oscuro: fondo, niebla y teselas del mapa en superficie. */
  setTema(t) {
    if (t === this.tema) return;
    this.tema = t;
    this.scene.background.set(FONDO[t]); this.scene.fog.color.set(FONDO[t]);
    if (this.est) this.construir();
  }
  /** Paisaje: 'esquema' (actual), 'realista' (OSM con fachadas, árboles, sombras y satélite) o 'foto' (Google 3D Tiles). */
  setPaisaje(m) {
    if (m === this.opts.paisaje) return;
    this.opts.paisaje = m;
    try { localStorage.setItem('pw3d.paisaje', m); } catch (e) { /* sin almacenamiento */ }
    if (this.est) this.construir();
    this.onPaisaje(this.paisajeEstado());
  }
  setHora(h) { this.opts.hora = h; this._sol(); }
  paisajeEstado() { return { modo: this.opts.paisaje, foto: this.foto.estado, mensaje: this.foto.mensaje || '', hora: this.opts.hora }; }
  reintentarFoto() { this.foto.reiniciar(); if (this.est) this.construir(); }
  _sol() {
    const pr = this.est?.proyeccion, sun = this.sun;
    const real = this.opts.paisaje !== 'esquema' && pr;
    if (!real) {
      sun.position.set(120, 260, 80); sun.target.position.set(0, 0, 0); sun.intensity = 1.6; sun.castShadow = false; sun.color.set('#ffffff');
      if (this.hemi) this.hemi.intensity = 1.4;
      return;
    }
    const { v, altura } = direccionSol(this.opts.hora, pr.lat0, pr.lon0);
    const alto = Math.max(altura, 2) * Math.PI / 180;
    const d = v.clone(); d.y = Math.sin(alto); d.normalize();
    sun.position.copy(d.multiplyScalar(900)); sun.target.position.set(0, 0, 0);
    const k = THREE.MathUtils.clamp(altura / 35, 0, 1);
    sun.intensity = altura > 0 ? 0.6 + 2.2 * k : 0.12;
    sun.color.set(altura < 12 ? '#ffc98a' : '#fff6e8');
    sun.castShadow = this.opts.paisaje === 'realista' && altura > 0;
    if (this.hemi) this.hemi.intensity = altura > 0 ? 0.9 + 0.5 * k : 0.55;
    // ventanas encendidas de noche, al atardecer o con el tema oscuro
    const luces = this.tema === 'oscuro' ? 0.9 : THREE.MathUtils.clamp((6 - altura) / 8, 0, 0.9);
    this.grpEdif?.traverse(o => { if (o.userData.ventanas) o.material.emissiveIntensity = luces; });
  }
  _atribucion() {
    const fuentes = [];
    const m = this.opts.paisaje;
    if (m === 'foto') {
      const a = this.foto.atribuciones();
      fuentes.push(`<span class="g-logo" role="img" aria-label="Google Maps"><img src="vendor/tiles3d/google-maps-logo.png" alt="Google Maps" onerror="this.replaceWith('Google Maps')"></span>${a ? ' ' + esc(a) : ''}`);
    } else {
      if (this.opts.edificios) fuentes.push('Edificios © OpenStreetMap');
      if (m === 'realista' && this.opts.mapa) fuentes.push(esc(SATELITE.atribucion));
      if (m === 'realista') fuentes.push('Árboles © OpenStreetMap');
      else if (this.opts.mapa) fuentes.push('Mapa © OpenStreetMap');
    }
    this.atribEl.innerHTML = fuentes.join(' · ');
    const fm = document.getElementById('fuente-mapa'); if (fm) fm.textContent = m === 'realista' ? 'Satélite Esri' : m === 'foto' ? 'Google' : 'OpenStreetMap';
    this.atribEl.hidden = !fuentes.length;
  }
  setOpt(k, v) {
    this.opts[k] = v;
    if (k === 'mapa' || k === 'edificios') this._atribucion();
    if (k === 'criticos') this._resaltar(this.sel);
    this._visibilidad();
  }
  setModo(m, on) { on ? this.modosVisibles.add(m) : this.modosVisibles.delete(m); this._visibilidad(); }
  toggleNivel(id) { this.nivelesOcultos.has(id) ? this.nivelesOcultos.delete(id) : this.nivelesOcultos.add(id); this._visibilidad(); }
  soloNivel(id) { this.nivelSolo = this.nivelSolo === id ? null : id; this._visibilidad(); }

  P(x, y, z) { return new THREE.Vector3(x, z * this.vex, -y); }

  // ---------------------------------------------------------- construcción
  construir() {
    if (this.root) {
      this.root.traverse(o => { if (o.isCSS2DObject) o.element.remove(); });
      this.scene.remove(this.root); this._dispose(this.root);
    }
    const root = (this.root = new THREE.Group());
    this.scene.add(root);
    this.objs = [];       // {obj, kind, id, niveles:Set, modo}
    this.anim = { flujo: [], ascensores: [] };
    this.pickables = [];
    const est = this.est;
    const N = this.N;

    this.colorNivel = {};
    est.niveles.slice().reverse().forEach((l, i) => (this.colorNivel[l.id] = COLOR_NIVEL[i % COLOR_NIVEL.length]));

    // -------- losas de nivel
    const losas = new THREE.Group(); root.add(losas); this.grpLosas = losas;
    for (const lv of est.niveles) {
      const xs = [], ys = [];
      for (const n of est.nodos) if (n.nivel === lv.id) { xs.push(n.x); ys.push(n.y); }
      for (const a of est.andenes) if (a.nivel === lv.id) {
        for (const s of [-0.5, 0.5]) { xs.push(a.centro[0] + a.eje[0] * a.largo * s); ys.push(a.centro[1] + a.eje[1] * a.largo * s); }
      }
      if (!xs.length) continue;
      const pad = 8;
      const x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, y0 = Math.min(...ys) - pad, y1 = Math.max(...ys) + pad;
      const shape = rectRedondeado(x0, y0, x1, y1, 5);
      const col = new THREE.Color(this.colorNivel[lv.id]);
      const geo = new THREE.ShapeGeometry(shape);
      geo.rotateX(-Math.PI / 2);
      const esCalle = Math.abs(lv.z) < 0.01;
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: esCalle ? 0.05 : 0.09, depthWrite: false, side: THREE.DoubleSide }));
      mesh.position.y = lv.z * this.vex - 0.25;
      mesh.renderOrder = -1;
      const pts = shape.getPoints(8).map(p => new THREE.Vector3(p.x, 0, -p.y));
      const borde = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.55 }));
      borde.position.y = lv.z * this.vex - 0.24;
      const g = new THREE.Group(); g.add(mesh, borde);
      losas.add(g);
      this.objs.push({ obj: g, kind: 'losa', niveles: new Set([lv.id]) });
    }

    // -------- regla de cotas (corte vertical)
    {
      const xs = est.nodos.map(n => n.x), ys = est.nodos.map(n => n.y);
      for (const a of est.andenes) for (const s of [-0.5, 0.5]) { xs.push(a.centro[0] + a.eje[0] * a.largo * s); ys.push(a.centro[1] + a.eje[1] * a.largo * s); }
      const rx = Math.min(...xs) - 18, ry = Math.max(...ys) + 18;
      const zs = est.niveles.map(l => l.z * this.vex);
      const g = new THREE.Group();
      const top = Math.max(...zs, 0) + 2, bot = Math.min(...zs) - 2;
      g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(rx, bot, -ry), new THREE.Vector3(rx, top, -ry)]), new THREE.LineBasicMaterial({ color: '#5b6b7f' })));
      let prevY = -1e9, stag = 0;
      for (const lv of est.niveles) {
        const y = lv.z * this.vex, col = this.colorNivel[lv.id];
        stag = Math.abs(y - prevY) < 7 ? (stag + 1) % 3 : 0; prevY = y;
        g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(rx - 3, y, -ry), new THREE.Vector3(rx + 3, y, -ry)]), new THREE.LineBasicMaterial({ color: col })));
        const lbl = this._label(`<span style="color:${col}">■</span> ${esc(lv.nombre)} <span style="opacity:.6">${lv.z > 0 ? '+' : ''}${lv.z.toFixed(1)} m</span>`, 'lvl');
        lbl.center.set(1, 0.5);
        lbl.position.set(rx - 4 - stag * 38, y, -ry);
        g.add(lbl);
      }
      root.add(g);
      this.grpRegla = g;
    }

    // -------- andenes y vías
    const porLinea = {};
    for (const a of est.andenes) (porLinea[a.linea] ||= []).push(a);
    for (const [linea, ands] of Object.entries(porLinea)) {
      const color = new THREE.Color(this.colorLinea[linea] || '#888');
      const zz = ands[0].z * this.vex;
      const ax = ands[0].eje;
      const ang = Math.atan2(ax[1], ax[0]);
      // vía (entre andenes)
      const cx = ands.reduce((s, a) => s + a.centro[0], 0) / ands.length;
      const cy = ands.reduce((s, a) => s + a.centro[1], 0) / ands.length;
      const via = new THREE.Mesh(new THREE.BoxGeometry(ands[0].largo + 40, 0.2, 7), new THREE.MeshStandardMaterial({ color: '#141a21', roughness: 1 }));
      via.position.set(cx, zz - 1.1, -cy); via.rotation.y = ang;
      const gv = new THREE.Group(); gv.add(via);
      for (const off of [-2.4, -1.0, 1.0, 2.4]) {
        const riel = new THREE.Mesh(new THREE.BoxGeometry(ands[0].largo + 40, 0.12, 0.12), new THREE.MeshStandardMaterial({ color: '#56606b', metalness: 0.8, roughness: 0.3 }));
        riel.position.set(cx - Math.sin(ang) * off, zz - 0.95, -(cy + Math.cos(ang) * off));
        riel.rotation.y = ang; gv.add(riel);
      }
      root.add(gv);
      this.objs.push({ obj: gv, kind: 'via', niveles: new Set([ands[0].nivel]) });
      for (const a of ands) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(a.largo, 0.9, 3.6), new THREE.MeshStandardMaterial({ color, roughness: 0.6, emissive: color, emissiveIntensity: 0.15, transparent: true, opacity: 0.92 }));
        const lado = a.lado > 0 ? 1 : -1;
        // desplazar el andén hacia afuera de la vía
        const nx = -a.eje[1], ny = a.eje[0];
        const px = a.centro[0] + nx * lado * 0.5, py = a.centro[1] + ny * lado * 0.5;
        m.position.set(px, a.z * this.vex - 0.7, -py); m.rotation.y = ang;
        m.userData = { kind: 'anden', id: a.id };
        root.add(m);
        this.pickables.push(m);
        const lbl = this._label(`${linea} · Vía ${a.via ?? ''}  ${esc(a.nombre.replace(est.nombre, '').trim())}`, 'and');
        lbl.element.style.background = this.colorLinea[linea]; lbl.element.style.borderColor = '#ffffff55';
        lbl.element.style.color = (this.lineas.find(l => l.id === linea) || {}).texto || '#fff';
        const lblPos = this.P(px + a.eje[0] * a.largo * 0.5, py + a.eje[1] * a.largo * 0.5, a.z);
        lbl.position.copy(lblPos).add(new THREE.Vector3(0, 1.2, 0));
        m.parent.add(lbl);
        this.objs.push({ obj: m, kind: 'anden', id: a.id, niveles: new Set([a.nivel]) });
        this.objs.push({ obj: lbl, kind: 'etiqueta', niveles: new Set([a.nivel]) });
      }
    }

    // -------- arcos
    for (const a of est.arcos) {
      const na = N[a.de], nb = N[a.a];
      if (!na || !nb) continue;
      const A = this.P(na.x, na.y, na.z), B = this.P(nb.x, nb.y, nb.z);
      const obj = a.modo === 5 ? this._ascensor(a, A, B) : a.cruza_via ? this._pasarela(a, na, nb) : this._cinta(a, A, B);
      obj.userData = { kind: 'arco', id: a.id };
      root.add(obj);
      this.pickables.push(obj);
      this.objs.push({ obj, kind: 'arco', id: a.id, modo: a.modo, niveles: new Set([na.nivel, nb.nivel]) });
    }

    // -------- nodos
    const geos = {
      acceso: new THREE.CylinderGeometry(0.9, 0.9, 3.2, 20).translate(0, 1.6, 0),
      embarque: new THREE.CylinderGeometry(1.7, 1.7, 0.25, 28).translate(0, 0.15, 0),
      anden: new THREE.OctahedronGeometry(1.2),
      zona: new THREE.SphereGeometry(0.95, 20, 14),
      extremo: new THREE.BoxGeometry(1.0, 1.0, 1.0),
      torniquete: new THREE.BoxGeometry(1.6, 1.2, 0.5),
      otro: new THREE.SphereGeometry(0.7, 14, 10),
    };
    this._geosNodo = geos;
    for (const n of est.nodos) {
      const cat = n.cat;
      const g = cat === 'acceso' ? geos.acceso : cat === 'embarque' ? geos.embarque : cat === 'anden' ? geos.anden
        : cat === 'znp' || cat === 'zp' ? geos.zona : ['escalera', 'mecanica', 'ascensor', 'plataforma', 'rampa'].includes(cat) ? geos.extremo
          : cat === 'torniquete' ? geos.torniquete : geos.otro;
      let color = COLOR_CAT[cat] || '#ccc';
      if (cat === 'anden') color = this.colorLinea[n.attrs?.linea] || color;
      const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.1, emissive: color, emissiveIntensity: 0.25 });
      const m = new THREE.Mesh(g, mat);
      m.position.copy(this.P(n.x, n.y, n.z));
      if (cat === 'anden') m.position.y += 2.5;
      m.userData = { kind: 'nodo', id: n.id };
      root.add(m);
      this.pickables.push(m);
      this.objs.push({ obj: m, kind: 'nodo', id: n.id, cat, niveles: new Set([n.nivel]) });
      if (cat === 'acceso') {
        const lbl = this._label(n.nombre || n.etiqueta, 'acc');
        lbl.position.copy(m.position).add(new THREE.Vector3(0, 3.6, 0));
        root.add(lbl);
        this.objs.push({ obj: lbl, kind: 'etiqueta', niveles: new Set([n.nivel]) });
      }
    }

    this._mapaSuperficie(root);
    this._criticos(root);
    this._edificios(root);
    this._fotorrealista();
    this._sol();
    this._atribucion();
    this._paraderos(root);
    this.pickables.push(...this.transito.pickables);
    this._visibilidad();
    if (this.ruta) this.marcarRuta(this.ruta);
    if (this.sel) this._resaltar(this.sel);
  }

  _ancho(a) {
    const base = a.ancho ?? (a.modo === 1 ? 3 : a.modo === 4 ? 1.2 : 2);
    return THREE.MathUtils.clamp(base * 0.45, 0.6, 2.4);
  }

  _cinta(a, A, B) {
    const len = Math.max(A.distanceTo(B), 0.3);
    const w = this._ancho(a);
    const t = a.modo === 2 || a.modo === 4 ? 0.35 : 0.22;
    const geo = new THREE.BoxGeometry(w, t, len);
    const color = new THREE.Color(COLOR_MODO[a.modo] || '#999');
    const base = new THREE.MeshStandardMaterial({ color, roughness: 0.55, emissive: color, emissiveIntensity: 0.18 });
    let top = base;
    const dirigido = !a.bidir || a.modo === 4;
    if (a.modo === 2) {
      const n = Math.abs(a.peldanos || 0) || Math.max(4, Math.round(len / 0.6));
      escalarUV(geo, n / 2);
      top = new THREE.MeshStandardMaterial({ color, map: this.tex.peldanos, roughness: 0.6, emissive: color, emissiveIntensity: 0.12 });
    } else if (dirigido) {
      escalarUV(geo, len / 2.2);
      top = new THREE.MeshStandardMaterial({ color, map: this.tex.chevron, roughness: 0.5, emissive: color, emissiveIntensity: 0.3 });
      this.anim.flujo.push(top);
    }
    const mats = [base, base, top, base, base, base];
    const m = new THREE.Mesh(geo, mats);
    m.position.copy(A).add(B).multiplyScalar(0.5);
    m.lookAt(B);
    m.userData.mats = mats;
    return m;
  }

  /** Arco que une los dos andenes al mismo nivel: no puede cruzar la vía, así que
   *  se dibuja como pasarela sobre ella (el nivel del puente no está modelado). */
  _pasarela(a, na, nb) {
    const g = new THREE.Group();
    const alto = 6 / this.vex;   // altura fija en pantalla, independiente de la separación vertical
    const A = this.P(na.x, na.y, na.z), B = this.P(nb.x, nb.y, nb.z);
    const A2 = this.P(na.x, na.y, na.z + alto), B2 = this.P(nb.x, nb.y, nb.z + alto);
    const tramo = { ...a, bidir: true };
    for (const [p, q] of [[A, A2], [A2, B2], [B2, B]]) g.add(this._cinta(tramo, p, q));
    g.userData.mats = g.children.flatMap(c => c.userData.mats || []);
    return g;
  }

  _ascensor(a, A, B) {
    const g = new THREE.Group();
    const h = Math.max(Math.abs(A.y - B.y), 0.5);
    const mid = A.clone().add(B).multiplyScalar(0.5);
    const color = new THREE.Color(COLOR_MODO[5]);
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(2.2, h, 2.2), new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.22, roughness: 0.1, metalness: 0.2, emissive: color, emissiveIntensity: 0.25, depthWrite: false }));
    shaft.position.copy(mid);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(shaft.geometry), new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.8 }));
    edges.position.copy(mid);
    const car = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.6, 1.6), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.6 }));
    car.position.copy(mid);
    g.add(shaft, edges, car);
    // si los extremos no están alineados (p. ej. plataforma salvaescaleras) añadimos una cinta
    if (Math.hypot(A.x - B.x, A.z - B.z) > 1.5) g.add(this._cinta({ ...a, modo: 5, bidir: true }, A, B));
    this.anim.ascensores.push({ car, y0: Math.min(A.y, B.y) + 0.8, y1: Math.max(A.y, B.y) - 0.8, ph: Math.random() * 6 });
    g.userData.mats = [shaft.material, car.material];
    return g;
  }

  _label(txt, cls) {
    const d = document.createElement('div');
    d.className = `lbl3d ${cls || ''}`;
    d.innerHTML = txt;
    const o = new CSS2DObject(d);
    o.center.set(0.5, 1);
    return o;
  }

  _mapaSuperficie(root) {
    const g = new THREE.Group();
    g.visible = this.opts.mapa;
    root.add(g);
    this.grpMapa = g;
    const pr = this.est.proyeccion;
    if (!pr) return;
    if (this.opts.paisaje === 'foto') { g.userData.foto = true; return; }
    if (this.opts.paisaje === 'realista') { this._sueloSatelital(g, pr); return; }
    // Mapa recortado en círculo, igual que los edificios (300 m desde el centro de la estación)
    const R = RADIO_EDIFICIOS;
    const xs = [-R, R], ys = [-R, R];
    const pad = 0;
    const toLon = x => pr.lon0 + x / pr.metros_por_grado_lon, toLat = y => pr.lat0 + y / pr.metros_por_grado_lat;
    const z = 17;
    const tx0 = Math.floor(lon2tile(toLon(Math.min(...xs) - pad), z)), tx1 = Math.floor(lon2tile(toLon(Math.max(...xs) + pad), z));
    const ty0 = Math.floor(lat2tile(toLat(Math.max(...ys) + pad), z)), ty1 = Math.floor(lat2tile(toLat(Math.min(...ys) - pad), z));
    for (let tx = tx0; tx <= tx1; tx++) {
      for (let ty = ty0; ty <= ty1; ty++) {
        const west = tile2lon(tx, z), east = tile2lon(tx + 1, z), north = tile2lat(ty, z), south = tile2lat(ty + 1, z);
        const x0 = (west - pr.lon0) * pr.metros_por_grado_lon, x1 = (east - pr.lon0) * pr.metros_por_grado_lon;
        const y0 = (south - pr.lat0) * pr.metros_por_grado_lat, y1 = (north - pr.lat0) * pr.metros_por_grado_lat;
        const geo = new THREE.PlaneGeometry(x1 - x0, y1 - y0);
        geo.rotateX(-Math.PI / 2);
        const mat = materialCircular(R);
        const m = new THREE.Mesh(geo, mat);
        m.position.set((x0 + x1) / 2, -0.4, -(y0 + y1) / 2);
        m.renderOrder = -2;
        g.add(m);
        const url = TILE_URL(z, tx, ty);
        const clave = `${this.tema}|${url}`;
        const cached = this.tilesCache.get(clave);
        const apply = t => { mat.map = t; mat.opacity = 0.75; mat.needsUpdate = true; };
        if (cached) apply(cached);
        else cargarTesela(url, this.tema).then(t => { t.anisotropy = 8; this.tilesCache.set(clave, t); apply(t); }).catch(() => {});
      }
    }
  }

  /** Suelo con imagen satelital (más opaco), ventana translúcida sobre la estación y sombras. */
  _sueloSatelital(g, pr) {
    const R = RADIO, z = SATELITE.zoom;
    const toLon = x => pr.lon0 + x / pr.metros_por_grado_lon, toLat = y => pr.lat0 + y / pr.metros_por_grado_lat;
    const tx0 = Math.floor(lon2tile(toLon(-R), z)), tx1 = Math.floor(lon2tile(toLon(R), z));
    const ty0 = Math.floor(lat2tile(toLat(R), z)), ty1 = Math.floor(lat2tile(toLat(-R), z));
    const tinte = this.tema === 'oscuro' ? '#9aa1a8' : '#ffffff';
    for (let tx = tx0; tx <= tx1; tx++) {
      for (let ty = ty0; ty <= ty1; ty++) {
        const x0 = (tile2lon(tx, z) - pr.lon0) * pr.metros_por_grado_lon, x1 = (tile2lon(tx + 1, z) - pr.lon0) * pr.metros_por_grado_lon;
        const y0 = (tile2lat(ty + 1, z) - pr.lat0) * pr.metros_por_grado_lat, y1 = (tile2lat(ty, z) - pr.lat0) * pr.metros_por_grado_lat;
        const geo = new THREE.PlaneGeometry(x1 - x0, y1 - y0); geo.rotateX(-Math.PI / 2);
        const mat = new THREE.MeshBasicMaterial({ color: tinte, transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
        aplicarVentana(mat, this.uVent, 'alfa');
        const m = new THREE.Mesh(geo, mat);
        m.position.set((x0 + x1) / 2, -0.4, -(y0 + y1) / 2); m.renderOrder = -2;
        g.add(m);
        const url = urlSatelite(z, tx, ty);
        const cached = this.tilesCache.get(url);
        const apply = t => { mat.map = t; mat.opacity = 0.96; mat.needsUpdate = true; };
        if (cached) apply(cached);
        else cargarTeselaImagen(url).then(t => { this.tilesCache.set(url, t); apply(t); }).catch(() => { if (!this._avisoSat) { this._avisoSat = true; this.onPaisaje({ ...this.paisajeEstado(), aviso: 'No se pudo cargar la imagen satelital; se muestra el suelo sin foto.' }); } });
      }
    }
    // sombras proyectadas por edificios y árboles
    const sombra = new THREE.Mesh(new THREE.CircleGeometry(R, 96), new THREE.ShadowMaterial({ opacity: this.tema === 'oscuro' ? 0.45 : 0.32, depthWrite: false }));
    aplicarVentana(sombra.material, this.uVent, 'alfa', 1);
    sombra.rotateX(-Math.PI / 2); sombra.position.y = -0.3; sombra.receiveShadow = true; sombra.renderOrder = -1;
    g.add(sombra);
  }

  /** Vista fotorrealista: muestra la malla de Google y la calibra a la calle de esta estación. */
  _fotorrealista() {
    const on = this.opts.paisaje === 'foto' && !!this.est.proyeccion;
    this.foto.grupo.visible = on;
    if (!on) return;
    const pr = this.est.proyeccion;
    const acc = this.est.nodos.filter(n => n.lt === 2 || Math.abs(n.z) < 0.5).slice(0, 12).map(n => [n.x, -n.y]);
    this.foto.iniciar(pr.lat0, pr.lon0, acc.length ? acc : [[0, 0]]);
  }

  // ---------------------------------------------------------- accesibilidad: equipos críticos
  _criticos(root) {
    const g = new THREE.Group(); g.userData.halos = [];
    root.add(g); this.grpCrit = g;
    const lista = this.est.criticos || [];
    this.idsCriticos = new Set(lista.flatMap(c => c.arcos));
    const arcos = Object.fromEntries(this.est.arcos.map(a => [a.id, a]));
    for (const c of lista) {
      let etiquetado = false;
      for (const id of c.arcos) {
        const a = arcos[id]; if (!a) continue;
        const na = this.N[a.de], nb = this.N[a.a]; if (!na || !nb) continue;
        const A = this.P(na.x, na.y, na.z), B = this.P(nb.x, nb.y, nb.z);
        const p = A.clone().lerp(B, 0.5);
        const halo = new THREE.Mesh(new THREE.SphereGeometry(2.6, 20, 14),
          new THREE.MeshBasicMaterial({ color: '#ff5252', transparent: true, opacity: 0.35, depthWrite: false }));
        halo.position.copy(p); g.add(halo); g.userData.halos.push(halo);
        if (!etiquetado) {
          const total = c.total_andenes ? `${c.andenes_afectados}/${c.total_andenes}` : c.andenes_afectados;
          const lbl = this._label(`⚠ ${esc(c.equipo)} <span style="opacity:.75">· ${total} andenes</span>`, 'crit');
          lbl.position.copy(p).add(new THREE.Vector3(0, 4, 0));
          g.add(lbl); etiquetado = true;
        }
      }
    }
  }

  // ---------------------------------------------------------- paraderos de bus
  /** Trazados de buses (servicio/<ID>.json → trazados_bus) para las micros simuladas. */
  setTrazados(lista) { this.transito.setTrazados(lista); }
  setPeriodo(p) { this.transito.setPeriodo(p); }

  setBuses(lista) {
    this.buses = lista || [];
    if (this.root) { this._paraderos(this.root); this._visibilidad(); }
  }

  _paraderos(root) {
    if (this.grpBus) {
      this.grpBus.traverse(o => { if (o.isCSS2DObject) o.element.remove(); });
      root.remove(this.grpBus); this._dispose(this.grpBus);
    }
    const g = new THREE.Group(); root.add(g); this.grpBus = g;
    const pr = this.est?.proyeccion; if (!pr || !this.buses?.length) return;
    const mat = new THREE.MeshStandardMaterial({ color: '#f9a825', emissive: '#f9a825', emissiveIntensity: 0.35 });
    const poste = new THREE.CylinderGeometry(0.35, 0.35, 5, 10).translate(0, 2.5, 0);
    const placa = new THREE.BoxGeometry(2.6, 1.4, 0.3).translate(0, 5.2, 0);
    const accesos = Object.fromEntries(this.est.nodos.filter(n => n.cat === 'acceso').map(n => [n.id, n]));
    for (const b of this.buses) {
      const x = (b.geo[1] - pr.lon0) * pr.metros_por_grado_lon, y = (b.geo[0] - pr.lat0) * pr.metros_por_grado_lat;
      const p = this.P(x, y, 0);
      const m = new THREE.Group();
      m.add(new THREE.Mesh(poste, mat), new THREE.Mesh(placa, mat));
      m.position.copy(p);
      g.add(m);
      const a = accesos[b.acceso];
      if (a) {   // línea punteada al acceso
        const A = this.P(a.x, a.y, 0.2), B = p.clone().setY(p.y + 0.2);
        const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([A, B]), new THREE.LineDashedMaterial({ color: '#f9a825', dashSize: 2, gapSize: 1.5, transparent: true, opacity: 0.7 }));
        l.computeLineDistances(); g.add(l);
      }
      const nombres = b.recorridos.map(r => r.nombre);
      const lbl = this._label(`🚌 ${nombres.slice(0, 6).map(esc).join(' · ')}${nombres.length > 6 ? ` +${nombres.length - 6}` : ''}`, 'bus');
      lbl.position.copy(p).add(new THREE.Vector3(0, 7.5, 0));
      g.add(lbl);
    }
  }

  // ---------------------------------------------------------- edificios (OSM, 300 m)
  async _edificios(root) {
    const g = new THREE.Group(); root.add(g); this.grpEdif = g;
    g.visible = this.opts.edificios;
    const est = this.est, pr = est.proyeccion;
    if (!pr) return;
    if (this.opts.paisaje === 'foto') return;
    if (this.opts.paisaje === 'realista') {
      const tema = this.tema;
      arbolesDe(est.id, pr.lat0, pr.lon0).then(lista => {
        if (!lista || this.est !== est || this.grpEdif !== g) return;
        g.add(arbolesMalla(lista, pr, tema));
      });
    }
    const datos = await edificiosDe(est.id, pr.lat0, pr.lon0);
    if (!datos) return;
    if (this.est !== est || this.grpEdif !== g) return;   // cambió de estación mientras cargaba
    if (this.opts.paisaje === 'realista') {
      g.add(edificiosRealistas(datos, pr, this.mascara, this.tema));
      this._sol();
      const ring = new THREE.Mesh(new THREE.RingGeometry(RADIO - 1, RADIO + 1.5, 128), new THREE.MeshBasicMaterial({ color: '#4fc3f7', transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
      ring.rotateX(-Math.PI / 2); ring.position.y = -0.25; g.add(ring);
      this._visibilidad();
      return;
    }
    const pos = [], nor = [];
    for (const b of datos) {
      const pts = b.c.map(([lat, lon]) => new THREE.Vector2((lon - pr.lon0) * pr.metros_por_grado_lon, (lat - pr.lat0) * pr.metros_por_grado_lat));
      if (pts.length < 3) continue;
      const shape = new THREE.Shape(pts);
      const geo = new THREE.ExtrudeGeometry(shape, { depth: Math.max(3, b.h - (b.m || 0)), bevelEnabled: false });
      geo.rotateX(-Math.PI / 2);
      geo.translate(0, b.m || 0, 0);
      const ng = geo.toNonIndexed ? (geo.index ? geo.toNonIndexed() : geo) : geo;
      pos.push(...ng.attributes.position.array); nor.push(...ng.attributes.normal.array);
      geo.dispose();
    }
    if (!pos.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    const mat = new THREE.MeshStandardMaterial({ color: '#9fb3c8', roughness: 0.9, metalness: 0, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide });
    const m = new THREE.Mesh(geo, mat); m.renderOrder = 2;
    g.add(m);
    const aristas = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 35), new THREE.LineBasicMaterial({ color: this.tema === 'oscuro' ? '#cfe0f0' : '#64748b', transparent: true, opacity: this.tema === 'oscuro' ? 0.22 : 0.3 }));
    g.add(aristas);
    // círculo de 300 m
    const ring = new THREE.Mesh(new THREE.RingGeometry(299, 301.5, 128), new THREE.MeshBasicMaterial({ color: '#4fc3f7', transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotateX(-Math.PI / 2); ring.position.y = -0.3; g.add(ring);
    this._visibilidad();
  }

  // ---------------------------------------------------------- visibilidad / resaltado
  _nivelVisible(id) {
    if (this.nivelSolo) return id === this.nivelSolo;
    return !this.nivelesOcultos.has(id);
  }

  _visibilidad() {
    for (const o of this.objs) {
      let v = [...o.niveles].some(l => this._nivelVisible(l));
      if (o.kind === 'arco') v = v && this.modosVisibles.has(o.modo) && [...o.niveles].every(l => this._nivelVisible(l) || !this.nivelSolo);
      if (o.kind === 'losa') v = v && this.opts.losas;
      if (o.kind === 'etiqueta') v = v && this.opts.etiquetas;
      o.obj.visible = v;
      if (o.obj.isCSS2DObject) o.obj.element.style.display = v ? '' : 'none';
    }
    const calleVisible = this._nivelVisible(this.est.niveles.find(l => Math.abs(l.z) < 0.01)?.id ?? '');
    if (this.grpMapa) this.grpMapa.visible = this.opts.mapa && calleVisible;
    if (this.grpEdif) this.grpEdif.visible = this.opts.edificios && calleVisible;
    if (this.grpBus) {
      const vb = this.opts.buses && calleVisible;
      this.grpBus.visible = vb;
      this.grpBus.traverse(o => { if (o.isCSS2DObject) { const on = vb && this.opts.etiquetas; o.visible = on; o.element.style.display = on ? '' : 'none'; } });
    }
    this.transito.group.visible = this.opts.transito && calleVisible;
    this.foto.grupo.visible = this.opts.paisaje === 'foto' && !!this.est.proyeccion && calleVisible;
    if (this.grpCrit) {
      this.grpCrit.visible = this.opts.criticos;
      this.grpCrit.traverse(o => { if (o.isCSS2DObject) o.element.style.display = this.opts.criticos ? '' : 'none'; });
    }
  }

  _matsDe(obj) {
    if (obj.userData.mats) return obj.userData.mats;
    if (obj.material) return Array.isArray(obj.material) ? obj.material : [obj.material];
    return [];
  }

  _setDim(obj, dim) {
    obj.traverse(o => {
      const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const m of mats) {
        if (m.userData.op0 === undefined) { m.userData.op0 = m.opacity; m.userData.tr0 = m.transparent; }
        m.transparent = dim ? true : m.userData.tr0;
        m.opacity = dim ? Math.min(m.userData.op0, 0.12) : m.userData.op0;
        m.needsUpdate = true;
      }
    });
  }

  _glow(obj, on, color = '#ffffff') {
    obj.traverse(o => {
      const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const m of mats) {
        if (!m.emissive) continue;
        if (m.userData.em0 === undefined) { m.userData.em0 = m.emissive.getHex(); m.userData.ei0 = m.emissiveIntensity; }
        if (on) { m.emissive.set(color); m.emissiveIntensity = 0.9; } else { m.emissive.setHex(m.userData.em0); m.emissiveIntensity = m.userData.ei0; }
      }
    });
  }

  _resaltar(sel) {
    for (const o of this.objs) if (o.kind === 'nodo' || o.kind === 'arco' || o.kind === 'anden') this._glow(o.obj, false);
    if (this.opts.criticos && this.idsCriticos) {
      for (const o of this.objs) if (o.kind === 'arco' && this.idsCriticos.has(o.id)) this._glow(o.obj, true, '#ff5252');
    }
    if (this.ruta) this._glowRuta();
    if (!sel) return;
    const o = this.objs.find(x => x.id === sel.id && (x.kind === sel.kind || (sel.kind === 'anden' && x.kind === 'anden')));
    if (o) this._glow(o.obj, true, '#ffffff');
  }

  seleccionar(kind, id, { enfocar = false } = {}) {
    this.sel = id ? { kind, id } : null;
    this._resaltar(this.sel);
    if (id && enfocar) this.enfocar(kind, id);
    this.onSelect(this.sel);
  }

  posicionDe(kind, id) {
    const o = this.objs.find(x => x.id === id && x.kind === kind) || this.objs.find(x => x.id === id);
    if (!o) return null;
    const b = new THREE.Box3().setFromObject(o.obj);
    return b.getCenter(new THREE.Vector3());
  }

  enfocar(kind, id) {
    const p = this.posicionDe(kind, id);
    if (!p) return;
    const off = this.camera.position.clone().sub(this.controls.target).setLength(70);
    this._tween(p, p.clone().add(off));
  }

  // ---------------------------------------------------------- rutas
  marcarRuta(ruta) {
    this.ruta = ruta;
    if (this.walker) { this.root.remove(this.walker); this.walker = null; }
    const enRuta = new Set();
    if (ruta) {
      for (const p of ruta.pasos) { enRuta.add(p.arco.id); enRuta.add(p.de); enRuta.add(p.a); }
    }
    for (const o of this.objs) {
      if (o.kind === 'nodo' || o.kind === 'arco') this._setDim(o.obj, ruta ? !enRuta.has(o.id) : false);
    }
    this._glowRuta();
    if (ruta && ruta.pasos.length) {
      const pts = [this.P(...this._xyz(ruta.pasos[0].de))];
      for (const p of ruta.pasos) pts.push(this.P(...this._xyz(p.a)));
      pts.forEach(p => (p.y += 1.2));
      this.walkPath = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.1);
      const w = new THREE.Mesh(new THREE.SphereGeometry(1.1, 20, 14), new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 1.2 }));
      const halo = new THREE.Mesh(new THREE.SphereGeometry(2.2, 20, 14), new THREE.MeshBasicMaterial({ color: '#4fc3f7', transparent: true, opacity: 0.25, depthWrite: false }));
      w.add(halo);
      this.walker = w; this.walkT = 0; this.walkDur = Math.max(4, Math.min(14, ruta.tiempo / 12));
      this.root.add(w);
    }
  }

  _glowRuta() {
    if (!this.ruta) return;
    const ids = new Set(this.ruta.pasos.map(p => p.arco.id));
    for (const o of this.objs) if (o.kind === 'arco' && ids.has(o.id)) this._glow(o.obj, true, '#4fc3f7');
  }

  _xyz(id) { const n = this.N[id]; return [n.x, n.y, n.z]; }

  // ---------------------------------------------------------- cámara
  _bbox() {
    const b = new THREE.Box3();
    for (const o of this.objs) if (o.kind === 'nodo' || o.kind === 'anden') b.expandByObject(o.obj);
    if (b.isEmpty()) b.set(new THREE.Vector3(-50, -20, -50), new THREE.Vector3(50, 5, 50));
    return b;
  }

  encuadrar(modo = 'iso', animar = true) {
    const b = this._bbox();
    const c = b.getCenter(new THREE.Vector3());
    const s = b.getSize(new THREE.Vector3());
    const r = Math.max(s.x, s.z, s.y * 1.5, 40) * 0.5;
    const d = (r / Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))) * 1.05;
    let pos;
    if (modo === 'planta') pos = c.clone().add(new THREE.Vector3(0.001, d, 0.001));
    else if (modo === 'corte') {
      const a = this.est.andenes[0];
      const n = a ? new THREE.Vector3(-a.eje[1], 0, -a.eje[0]) : new THREE.Vector3(0, 0, 1);
      pos = c.clone().add(n.multiplyScalar(d)).add(new THREE.Vector3(0, d * 0.05, 0));
    } else pos = c.clone().add(new THREE.Vector3(d * 0.55, d * 0.6, d * 0.7));
    if (animar) this._tween(c, pos); else { this.controls.target.copy(c); this.camera.position.copy(pos); this.controls.update(); }
  }

  _tween(target, pos, ms = 700) {
    const t0 = performance.now(), a0 = this.controls.target.clone(), p0 = this.camera.position.clone();
    this._tw = now => {
      const k = Math.min((now - t0) / ms, 1), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      this.controls.target.lerpVectors(a0, target, e);
      this.camera.position.lerpVectors(p0, pos, e);
      if (k >= 1) this._tw = null;
    };
  }

  png(nombre, pie = []) {
    this.renderer.render(this.scene, this.camera);
    const src = this.renderer.domElement;
    // copia con una franja al pie que identifica estación, fuente y fecha
    const alto = pie.length ? 18 * pie.length + 16 : 0;
    const c = document.createElement('canvas');
    c.width = src.width; c.height = src.height + alto;
    const g = c.getContext('2d');
    g.drawImage(src, 0, 0);
    if (alto) {
      g.fillStyle = '#0b0f14'; g.fillRect(0, src.height, c.width, alto);
      g.fillStyle = '#e8eef4'; g.font = '600 13px Inter, Segoe UI, sans-serif';
      pie.forEach((t, i) => { g.font = `${i ? 400 : 600} ${i ? 12 : 13}px Inter, Segoe UI, sans-serif`; g.fillStyle = i ? '#9aaabd' : '#e8eef4'; g.fillText(t, 12, src.height + 20 + i * 18); });
    }
    const a = document.createElement('a');
    a.href = c.toDataURL('image/png');
    a.download = `${nombre}.png`;
    a.click();
  }

  // ---------------------------------------------------------- eventos
  _bindEvents() {
    const dom = this.renderer.domElement;
    let down = null;
    dom.addEventListener('pointerdown', e => (down = [e.clientX, e.clientY]));
    dom.addEventListener('pointerup', e => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return;
      const h = this._pick(e);
      if (h && (h.kind === 'auto' || h.kind === 'micro')) return;
      if (h) this.seleccionar(h.kind, h.id);
      else this.seleccionar(null, null);
    });
    dom.addEventListener('pointermove', e => {
      if (e.buttons) { this.tip.hidden = true; return; }
      const h = this._pick(e);
      dom.style.cursor = h ? 'pointer' : '';
      if (!h) { this.tip.hidden = true; return; }
      this.tip.innerHTML = this._tipHtml(h);
      const r = this.el.getBoundingClientRect();
      this.tip.style.left = `${e.clientX - r.left + 14}px`;
      this.tip.style.top = `${e.clientY - r.top + 14}px`;
      this.tip.hidden = false;
    });
    dom.addEventListener('pointerleave', () => (this.tip.hidden = true));
  }

  _pick(e) {
    if (!this.pickables) return null;
    const r = this.renderer.domElement.getBoundingClientRect();
    this.ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(this.ptr, this.camera);
    const vis = this.pickables.filter(o => o.visible);
    const hits = this.ray.intersectObjects(vis, true);
    for (const h of hits) {
      let o = h.object;
      while (o && !o.userData.kind) o = o.parent;
      if (o && (o.userData.kind === 'auto' || o.userData.kind === 'micro')) return { kind: o.userData.kind, id: h.instanceId };
      if (o) return o.userData;
    }
    return null;
  }

  _tipHtml(h) {
    if (h.kind === 'nodo') {
      const n = this.N[h.id];
      return `<b>${esc(n.nombre || n.etiqueta)}</b><div class="k">${NOMBRE_CAT[n.cat] || n.cat} · ${esc(n.id)}</div>`;
    }
    if (h.kind === 'arco') {
      const a = this.est.arcos.find(x => x.id === h.id);
      return `<b>${esc(a.info.tipo)}</b><div class="k">${NOMBRE_MODO[a.modo]} · ${esc(a.id)}${a.tiempo != null ? ` · ${a.tiempo} s` : ''}</div>`;
    }
    if (h.kind === 'auto' || h.kind === 'micro') {
      const i = this.transito.info(h.kind, h.id);
      return i ? `<b>${esc(i.titulo)}</b><div class="k">${esc(i.detalle)}</div>` : '';
    }
    if (h.kind === 'anden') {
      const a = this.est.andenes.find(x => x.id === h.id);
      const fuente = { calle: 'orientado según la avenida', trazado: 'orientado según el trazado', manual: 'orientación manual' }[a.eje_fuente] || '';
      return `<b>${esc(a.nombre)}</b><div class="k">Andén ${a.linea} · vía ${a.via}${fuente ? ` · ${fuente}` : ''}</div>`;
    }
    return '';
  }

  // ---------------------------------------------------------- loop
  resize() {
    const w = this.el.clientWidth, h = this.el.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.labels.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  _tick() {
    if (!this.el.offsetParent) return; // vista oculta
    const now = performance.now();
    const dt = Math.min((now - this._tl) / 1000, 0.1); this._tl = now;
    const t = (now - this._t0) / 1000;
    if (this._tw) this._tw(performance.now());
    this.controls.update();
    if (this.anim && this.opts.flujo) {
      this.tex.chevron.offset.y = (this.tex.chevron.offset.y + dt * 0.9) % 1;
      for (const a of this.anim.ascensores) {
        const k = (Math.sin(t * 0.6 + a.ph) + 1) / 2;
        a.car.position.y = a.y0 + (a.y1 - a.y0) * k;
      }
    }
    if (this.grpCrit && this.grpCrit.visible) {
      const k = 1 + 0.35 * Math.sin(t * 4);
      for (const h of this.grpCrit.userData.halos || []) { h.scale.setScalar(k); h.material.opacity = 0.45 - 0.25 * Math.sin(t * 4); }
    }
    if (this.walker && this.walkPath) {
      this.walkT = (this.walkT + dt / this.walkDur) % 1.15;
      this.walker.position.copy(this.walkPath.getPointAt(Math.min(this.walkT, 1)));
    }
    if (this.transito.group.visible) this.transito.update(dt);
    if (this.foto.grupo.visible) { this.foto.update(); if ((this._tAtrib = (this._tAtrib || 0) + dt) > 1.5) { this._tAtrib = 0; this._atribucion(); } }
    this.renderer.render(this.scene, this.camera);
    this.labels.render(this.scene, this.camera);
  }

  _dispose(root) {
    root.traverse(o => {
      if (o.geometry && !Object.values(this._geosNodo || {}).includes(o.geometry)) o.geometry.dispose();
      const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const m of mats) m.dispose();
    });
  }
}
