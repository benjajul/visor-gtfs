// Tránsito simulado en superficie (solo ilustrativo) dentro del círculo de 300 m del visor 3D.
//  · Autos: recorren las calles de OpenStreetMap respetando su sentido (oneway) y
//    circulando por la derecha en las de doble sentido.
//  · Micros: recorren el trazado real (shapes.txt) de los recorridos que pasan por
//    la estación, con llegadas proporcionales a su frecuencia (frequencies.txt).
// La cantidad de vehículos se limita para no saturar la vista: es una ilustración
// del movimiento, no un conteo de tránsito.
import * as THREE from 'three';

const R = 300;                 // radio del círculo (igual que mapa y edificios)
const MAX_AUTOS = 40;
const MAX_MICROS = 14;
const VEL_MICRO = 7;           // m/s (≈ 25 km/h)
const CLASE = {                // peso en la elección de calle · velocidad m/s · pistas por defecto
  motorway: [7, 18, 3], trunk: [6, 15, 3], primary: [5, 12, 3], secondary: [3.5, 10, 2], tertiary: [2, 9, 1],
  unclassified: [1, 7, 1], residential: [0.7, 7, 1], living_street: [0.15, 4, 1],
};
const COLORES_AUTO = ['#e8edf2', '#c7ced6', '#9aa5b1', '#5f6b78', '#2f3a46', '#b3261e', '#1f5fa8', '#d9d4c7', '#3d6b4f'];
const NOMBRE_CLASE = {
  motorway: 'autopista', trunk: 'vía troncal', primary: 'avenida principal', secondary: 'avenida', tertiary: 'calle colectora',
  unclassified: 'calle', residential: 'calle local', living_street: 'calle de convivencia',
};

// ------------------------------------------------------------------ geometría
function recortar(xy) {
  const dentro = p => p[0] * p[0] + p[1] * p[1] <= R * R;
  const cortes = (a, b) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], A = dx * dx + dy * dy;
    if (!A) return [];
    const B = 2 * (a[0] * dx + a[1] * dy), C = a[0] * a[0] + a[1] * a[1] - R * R, D = B * B - 4 * A * C;
    if (D < 0) return [];
    const r = Math.sqrt(D);
    return [(-B - r) / (2 * A), (-B + r) / (2 * A)].filter(t => t > 0 && t < 1).sort((x, y) => x - y);
  };
  const tramos = []; let cur = [];
  for (let i = 0; i < xy.length - 1; i++) {
    const a = xy[i], b = xy[i + 1];
    if (dentro(a) && !cur.length) cur = [a];
    for (const t of cortes(a, b)) {
      const q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      if (cur.length) { cur.push(q); tramos.push(cur); cur = []; } else cur = [q];
    }
    if (cur.length) cur.push(b);
  }
  if (cur.length) tramos.push(cur);
  return tramos.filter(t => t.length >= 2);
}

class Camino {
  constructor(pts, props) {
    this.p = pts; Object.assign(this, props);
    this.cum = [0];
    for (let i = 1; i < pts.length; i++) this.cum.push(this.cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    this.L = this.cum[this.cum.length - 1];
  }
  get inicio() { return this.p[0]; }
  get fin() { return this.p[this.p.length - 1]; }
  /** posición (x, y) y dirección unitaria en la distancia s, desplazada `off` metros a la derecha. */
  en(s, off, out) {
    const c = this.cum; let i = out.i ?? 1;
    if (i >= c.length || c[i - 1] > s) i = 1;
    while (i < c.length - 1 && c[i] < s) i++;
    out.i = i;
    const a = this.p[i - 1], b = this.p[i], L = c[i] - c[i - 1] || 1, t = Math.min(1, Math.max(0, (s - c[i - 1]) / L));
    const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
    out.x = a[0] + (b[0] - a[0]) * t + uy * off;
    out.y = a[1] + (b[1] - a[1]) * t - ux * off;
    out.ux = ux; out.uy = uy;
    return out;
  }
}

const clave = (p, k = 4) => `${Math.round(p[0] / k)},${Math.round(p[1] / k)}`;
function elegir(lista, peso) {
  let tot = 0; for (const x of lista) tot += peso(x);
  let r = Math.random() * tot;
  for (const x of lista) { r -= peso(x); if (r <= 0) return x; }
  return lista[lista.length - 1];
}
function exponencial(media) { return -Math.log(1 - Math.random()) * media; }

// ------------------------------------------------------------------ simulador
export class Transito {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'transito';
    this.periodo = 'valle';
    this.caminos = []; this.vias = []; this.autos = []; this.micros = []; this.trazados = [];

    // Autos: carrocería + cabina (la cabina va hacia atrás, así se lee hacia dónde van)
    const cuerpo = new THREE.BoxGeometry(4.3, 0.9, 1.8).translate(0, 0.75, 0);
    const cabina = new THREE.BoxGeometry(2.1, 0.7, 1.6).translate(-0.35, 1.55, 0);
    const luces = new THREE.BoxGeometry(0.12, 0.25, 1.5).translate(2.16, 0.85, 0);
    const matA = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.3 });
    this.mA = new THREE.InstancedMesh(cuerpo, matA, MAX_AUTOS);
    this.mA2 = new THREE.InstancedMesh(cabina, new THREE.MeshStandardMaterial({ color: '#1b2836', roughness: 0.2, metalness: 0.6 }), MAX_AUTOS);
    this.mA3 = new THREE.InstancedMesh(luces, new THREE.MeshBasicMaterial({ color: '#fff4c2' }), MAX_AUTOS);
    // Micros: carrocería del color del recorrido + techo blanco + parabrisas
    const mc = new THREE.BoxGeometry(12, 2.6, 2.55).translate(0, 1.7, 0);
    const techo = new THREE.BoxGeometry(9, 0.2, 0.9).translate(-0.6, 3.1, 0);   // franja angosta: desde arriba se ve el color del recorrido
    const vidrio = new THREE.BoxGeometry(0.15, 1.2, 2.3).translate(6.02, 2.2, 0);
    this.mB = new THREE.InstancedMesh(mc, new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.15 }), MAX_MICROS);
    this.mB2 = new THREE.InstancedMesh(techo, new THREE.MeshStandardMaterial({ color: '#f3f6f9', roughness: 0.6 }), MAX_MICROS);
    this.mB3 = new THREE.InstancedMesh(vidrio, new THREE.MeshBasicMaterial({ color: '#9fd3ff' }), MAX_MICROS);
    for (const m of [this.mA, this.mA2, this.mA3, this.mB, this.mB2, this.mB3]) {
      m.count = 0; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(m);
    }
    this.mA.userData = { kind: 'auto' }; this.mB.userData = { kind: 'micro' };
    for (let i = 0; i < MAX_AUTOS; i++) this.mA.setColorAt(i, new THREE.Color(COLORES_AUTO[i % COLORES_AUTO.length]));
    for (let i = 0; i < MAX_MICROS; i++) this.mB.setColorAt(i, new THREE.Color('#e53935'));

    // Flechas de sentido en las calles de un solo sentido
    const tri = new THREE.Shape([new THREE.Vector2(2.4, 0), new THREE.Vector2(-1.4, 1.5), new THREE.Vector2(-0.6, 0), new THREE.Vector2(-1.4, -1.5)]);
    const geoF = new THREE.ShapeGeometry(tri).rotateX(-Math.PI / 2);
    this.mF = new THREE.InstancedMesh(geoF, new THREE.MeshBasicMaterial({ color: '#80deea', transparent: true, opacity: 0.55, depthWrite: false }), 600);
    this.mF.count = 0; this.mF.renderOrder = 1; this.mF.frustumCulled = false;
    this.group.add(this.mF);

    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._v = new THREE.Vector3(); this._s = new THREE.Vector3();
    this._eje = new THREE.Vector3(0, 1, 0);
  }

  get pickables() { return [this.mA, this.mB]; }

  reset(pr) {
    this.pr = pr;
    this.caminos = []; this.autos = []; this.micros = []; this.trazados = []; this.vias = [];
    for (const m of [this.mA, this.mA2, this.mA3, this.mB, this.mB2, this.mB3, this.mF]) m.count = 0;
  }

  _local(lat, lon) { return [(lon - this.pr.lon0) * this.pr.metros_por_grado_lon, (lat - this.pr.lat0) * this.pr.metros_por_grado_lat]; }

  // ---------------------------------------------------------------- calles → caminos dirigidos
  setCalles(calles) {
    if (!this.pr) return;
    this.caminos = []; this.autos = [];
    let idVia = 0;
    for (const c of calles || []) {
      const cl = CLASE[c.k]; if (!cl) continue;
      const xy = c.c.map(([la, lo]) => this._local(la, lo));
      for (const tramo of recortar(xy)) {
        const via = idVia++;
        const base = { via, clase: c.k, peso: cl[0], vel: cl[1], nombre: c.nom, sentido: c.o };
        const pistas = c.n || (c.o ? cl[2] : cl[2] * 2);
        if (c.o === 1 || c.o === -1) {
          const pts = c.o === 1 ? tramo : tramo.slice().reverse();
          this.caminos.push(new Camino(pts, { ...base, pistas: Math.max(1, pistas), doble: false }));
        } else {
          const porLado = Math.max(1, Math.floor(pistas / 2));
          this.caminos.push(new Camino(tramo, { ...base, pistas: porLado, doble: true }));
          this.caminos.push(new Camino(tramo.slice().reverse(), { ...base, pistas: porLado, doble: true }));
        }
      }
    }
    this.caminos = this.caminos.filter(k => k.L > 8);
    // índice de inicios para seguir de una calle a la siguiente
    this.porInicio = new Map();
    for (const k of this.caminos) {
      const key = clave(k.inicio);
      if (!this.porInicio.has(key)) this.porInicio.set(key, []);
      this.porInicio.get(key).push(k);
    }
    this.bordes = this.caminos.filter(k => Math.hypot(...k.inicio) > R - 6);
    // cuántos autos: según el largo y la jerarquía de las calles
    const carga = this.caminos.reduce((s, k) => s + k.L * k.peso, 0);
    this.nAutos = Math.round(Math.min(MAX_AUTOS, Math.max(this.caminos.length ? 6 : 0, carga / 260)));
    for (let i = 0; i < this.nAutos; i++) this.autos.push(this._nuevoAuto(i, true));
    this._flechas();
  }

  _flechas() {
    let n = 0;
    const o = {};
    for (const k of this.caminos) {
      if (k.doble) continue;
      for (let s = 12; s < k.L - 6 && n < 600; s += 28) {
        k.en(s, 0, o);
        this._q.setFromAxisAngle(this._eje, Math.atan2(o.uy, o.ux));
        this._m.compose(this._v.set(o.x, 0.12, -o.y), this._q, this._s.set(1, 1, 1));
        this.mF.setMatrixAt(n++, this._m);
      }
    }
    this.mF.count = n; this.mF.instanceMatrix.needsUpdate = true;
  }

  _pista(k) { return Math.floor(Math.random() * k.pistas); }
  _offset(k, pista) {
    // doble sentido: por la derecha del eje; un sentido: pistas repartidas en torno al eje
    return k.doble ? 1.8 + pista * 3.2 : (pista - (k.pistas - 1) / 2) * 3.2;
  }

  _nuevoAuto(i, inicial) {
    let k, s = 0;
    if (!inicial && this.bordes.length && Math.random() < 0.8) k = elegir(this.bordes, c => c.peso);
    else { k = elegir(this.caminos, c => c.L * c.peso); s = Math.random() * k.L * 0.9; }
    const pista = Math.min(this._pista(k), k.pistas - 1);
    return { i, k, s, pista, v: k.vel * (0.85 + Math.random() * 0.3), edad: 0, sig: this._siguiente(k), o: {} };
  }

  _siguiente(k) {
    const [ex, ey] = k.fin;
    const cands = [];
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const key = `${Math.round(ex / 4) + dx},${Math.round(ey / 4) + dy}`;
      for (const c of this.porInicio?.get(key) || []) if (c.via !== k.via && Math.hypot(c.inicio[0] - ex, c.inicio[1] - ey) < 5) cands.push(c);
    }
    return cands.length ? elegir(cands, c => c.peso) : null;
  }

  // ---------------------------------------------------------------- micros
  setTrazados(lista) {
    if (!this.pr) return;
    this.trazados = (lista || []).map(t => {
      const cam = new Camino(t.c.map(([la, lo]) => this._local(la, lo)), {});
      return { ...t, cam, prox: 0 };
    }).filter(t => t.cam.L > 30);
    this.micros = [];
    this._recalcularFrecuencia(true);
  }

  setPeriodo(p) { if (p && p !== this.periodo) { this.periodo = p; this._recalcularFrecuencia(false); } }

  _intervalo(t) { return t.h?.[this.periodo] ?? t.h?.valle ?? Object.values(t.h || {})[0] ?? 1200; }

  _recalcularFrecuencia(poblar) {
    // proporciones reales entre recorridos; la cantidad total se ajusta para ilustrar sin saturar
    const visibles = this.trazados.reduce((s, t) => s + t.cam.L / (VEL_MICRO * this._intervalo(t)), 0);
    this.escalaMicros = visibles <= 0 ? 1 : visibles < 2 ? 2 / visibles : visibles > MAX_MICROS - 2 ? (MAX_MICROS - 2) / visibles : 1;
    for (const t of this.trazados) {
      const h = this._intervalo(t) / this.escalaMicros;
      t.hEf = h; t.prox = exponencial(h);
      if (poblar) {
        const media = t.cam.L / (VEL_MICRO * h);
        let n = Math.floor(media + Math.random());
        while (n-- > 0 && this.micros.length < MAX_MICROS) this.micros.push(this._nuevoMicro(t, Math.random() * t.cam.L));
      }
    }
  }

  _nuevoMicro(t, s = 0) { return { t, s, v: VEL_MICRO * (0.85 + Math.random() * 0.3), o: {}, edad: s ? 1 : 0 }; }

  // ---------------------------------------------------------------- simulación
  update(dt) {
    if (!this.pr) return;
    // autos
    for (const a of this.autos) {
      let v = a.v;
      for (const b of this.autos) {         // seguimiento simple: no adelantar al de adelante en la misma pista
        if (b === a || b.k !== a.k || b.pista !== a.pista) continue;
        const gap = b.s - a.s;
        if (gap > 0 && gap < 9) v = Math.min(v, b.v * (gap - 6) / 3);
      }
      a.s += Math.max(0, v) * dt; a.edad += dt;
      if (a.s >= a.k.L) {
        if (a.sig) {
          const k = a.sig; a.s -= a.k.L; a.k = k; a.pista = Math.min(a.pista, k.pistas - 1);
          a.v = k.vel * (0.85 + Math.random() * 0.3); a.sig = this._siguiente(k); a.o = {};
        } else Object.assign(a, this._nuevoAuto(a.i, false));
      }
    }
    // micros: llegadas por recorrido
    for (const t of this.trazados) {
      t.prox -= dt;
      if (t.prox <= 0) {
        t.prox = t.hEf * (0.7 + Math.random() * 0.6);
        if (this.micros.length < MAX_MICROS) this.micros.push(this._nuevoMicro(t));
      }
    }
    for (const m of this.micros) { m.s += m.v * dt; m.edad += dt; }
    this.micros = this.micros.filter(m => m.s < m.t.cam.L);
    this._dibujar();
  }

  _poner(meshes, idx, o, escala, alto = 0) {
    this._q.setFromAxisAngle(this._eje, Math.atan2(o.uy, o.ux));
    this._m.compose(this._v.set(o.x, alto, -o.y), this._q, this._s.setScalar(escala));
    for (const m of meshes) m.setMatrixAt(idx, this._m);
  }

  _dibujar() {
    const A = [this.mA, this.mA2, this.mA3];
    this.autos.forEach((a, n) => {
      a.k.en(a.s, this._offset(a.k, a.pista), a.o);
      const fin = a.sig ? 1 : Math.min(1, (a.k.L - a.s) / 10);
      this._poner(A, n, a.o, Math.max(0.01, Math.min(1, a.edad / 0.8, fin)));
    });
    for (const m of A) { m.count = this.autos.length; m.instanceMatrix.needsUpdate = true; }
    const B = [this.mB, this.mB2, this.mB3];
    const col = new THREE.Color();
    this.micros.forEach((m, n) => {
      m.t.cam.en(m.s, 2.2, m.o);
      const esc = Math.max(0.01, Math.min(1, m.edad / 1, (m.t.cam.L - m.s) / 12));
      this._poner(B, n, m.o, esc);
      this.mB.setColorAt(n, col.set(m.t.col && m.t.col !== '#888888' ? m.t.col : '#e53935'));
    });
    for (const m of B) { m.count = this.micros.length; m.instanceMatrix.needsUpdate = true; }
    if (this.mB.instanceColor) this.mB.instanceColor.needsUpdate = true;
  }

  // ---------------------------------------------------------------- información para el tooltip
  info(kind, i) {
    if (kind === 'micro') {
      const m = this.micros[i]; if (!m) return null;
      const h = this._intervalo(m.t);
      return { titulo: `🚌 ${m.t.r} → ${m.t.d || ''}`, detalle: `Micro simulada · trazado GTFS · cada ${Math.round(h / 60)} min (${this.periodo.replace('_', ' ')})` };
    }
    const a = this.autos[i]; if (!a) return null;
    const k = a.k;
    return { titulo: `🚗 ${k.nombre || NOMBRE_CLASE[k.clase] || 'calle'}`,
      detalle: `Auto simulado · ${NOMBRE_CLASE[k.clase] || k.clase} · ${k.doble ? 'doble sentido' : 'un solo sentido'}` };
  }

  resumen() {
    return { autos: this.autos.length, micros: this.micros.length, calles: new Set(this.caminos.map(k => k.via)).size,
      unSentido: new Set(this.caminos.filter(k => !k.doble).map(k => k.via)).size, recorridos: this.trazados.length, escala: this.escalaMicros };
  }
}
