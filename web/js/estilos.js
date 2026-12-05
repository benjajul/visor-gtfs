// Paleta y nomenclatura compartida entre el mapa y el visor 3D.

export const COLOR_CAT = {
  acceso: '#2ecc71',
  anden: '#e6edf3',
  embarque: '#b388ff',
  znp: '#9aa5b1',
  zp: '#4fc3f7',
  escalera: '#ff9f43',
  mecanica: '#feca57',
  ascensor: '#00d2d3',
  plataforma: '#48dbfb',
  rampa: '#1dd1a1',
  torniquete: '#5f7cff',
  otro: '#c8d6e5',
};

export const NOMBRE_CAT = {
  acceso: 'Acceso', anden: 'Andén', embarque: 'Zona de embarque', znp: 'Zona no pagada',
  zp: 'Zona pagada', escalera: 'Escalera fija', mecanica: 'Escalera mecánica', ascensor: 'Ascensor',
  plataforma: 'Plataforma elevadora', rampa: 'Rampa', torniquete: 'Torniquete / PMR', otro: 'Nodo auxiliar',
};

export const COLOR_MODO = {
  1: '#7f8fa3', 2: '#ff9f43', 3: '#10ac84', 4: '#feca57', 5: '#00d2d3', 6: '#5f7cff', 7: '#ff6b6b',
};

export const NOMBRE_MODO = {
  1: 'Pasillo', 2: 'Escalera', 3: 'Pasillo móvil', 4: 'Escalera mecánica', 5: 'Ascensor',
  6: 'Torniquete (entrada)', 7: 'Puerta de salida',
};

export const ACC_TXT = { completa: 'Accesible', parcial: 'Accesibilidad parcial', 'sin ruta accesible': 'Sin ruta accesible', 'sin datos': 'Sin datos' };

export function lineBadge(linea, lineas) {
  const l = lineas.find(x => x.id === linea);
  const bg = l ? l.color : '#555';
  const fg = l ? l.texto : '#fff';
  return `<span class="lbadge" style="background:${bg};color:${fg}">${linea}</span>`;
}

export const fmt = {
  n: v => (v == null ? '—' : Number(v).toLocaleString('es-CL', { maximumFractionDigits: 1 })),
  s: v => {
    if (v == null) return '—';
    const m = Math.floor(v / 60), s = Math.round(v % 60);
    return m ? `${m} min ${s.toString().padStart(2, '0')} s` : `${s} s`;
  },
  m: v => (v == null ? '—' : `${Number(v).toLocaleString('es-CL', { maximumFractionDigits: 1 })} m`),
};

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
