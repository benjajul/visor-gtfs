// Gráficos SVG livianos (sin dependencias) para perfiles por media hora.

/**
 * Curvas por media hora (48 valores) con eje de horas y marca opcional.
 * series: [{ v: number[48], color, nombre, relleno? }]
 */
export function curvaSVG(series, { marca = null, ancho = 300, alto = 90, desde = 10, hasta = 48, etiqueta = true } = {}) {
  const max = Math.max(1, ...series.flatMap(s => s.v.slice(desde, hasta)));
  const x = i => ((i - desde) / (hasta - desde - 1)) * (ancho - 8) + 4;
  const y = v => alto - 16 - (v / max) * (alto - 24);
  let h = `<svg class="curva" viewBox="0 0 ${ancho} ${alto}" width="100%" role="img" aria-label="${series.map(s => s.nombre).join(', ')} por media hora">`;
  for (const hh of [6, 9, 12, 15, 18, 21]) {
    const i = hh * 2; if (i < desde || i >= hasta) continue;
    h += `<line x1="${x(i)}" x2="${x(i)}" y1="4" y2="${alto - 16}" class="eje"/>` + (etiqueta ? `<text x="${x(i)}" y="${alto - 3}" class="eje-t">${hh}h</text>` : '');
  }
  for (const s of series) {
    const pts = s.v.slice(desde, hasta).map((v, k) => `${x(k + desde).toFixed(1)},${y(v).toFixed(1)}`);
    if (s.relleno) h += `<path d="M${x(desde)},${alto - 16} L${pts.join(' L')} L${x(hasta - 1)},${alto - 16} Z" fill="${s.color}" opacity="0.18"/>`;
    h += `<polyline points="${pts.join(' ')}" fill="none" stroke="${s.color}" stroke-width="${s.ancho || 2}" stroke-linejoin="round"/>`;
  }
  if (marca != null && marca >= desde && marca < hasta) h += `<line x1="${x(marca)}" x2="${x(marca)}" y1="2" y2="${alto - 16}" class="marca"/>`;
  return h + '</svg>';
}

export const hhmm = i => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`;
export const miles = n => Math.round(n).toLocaleString('es-CL');
