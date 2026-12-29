// Do esqueleto para sinais no tempo: pontos em pixels, ângulos, suavização e lacunas.
import { MIN_VISIBILITY, type Frame, type PoseVideo } from "./pose";

export interface XY {
  x: number;
  y: number;
}
/** Valor por quadro; null = não deu para medir. */
export type Signal = (number | null)[];

/** Ponto em pixels (x e y na mesma escala), ou null se não foi visto ou saiu da imagem. */
export function pointAt(video: PoseVideo, frame: Frame, index: number): XY | null {
  const p = frame.points?.[index];
  if (!p || p.v < MIN_VISIBILITY || p.x < -0.02 || p.x > 1.02 || p.y < -0.02 || p.y > 1.02) return null;
  return { x: p.x * video.width, y: p.y * video.height };
}

export const dist = (a: XY, b: XY) => Math.hypot(a.x - b.x, a.y - b.y);
export const mid = (a: XY, b: XY): XY => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** Ângulo em b, de 0 a 180 graus. */
export function angle(a: XY, b: XY, c: XY): number {
  const d = Math.abs(Math.atan2(a.y - b.y, a.x - b.x) - Math.atan2(c.y - b.y, c.x - b.x)) * (180 / Math.PI);
  return d > 180 ? 360 - d : d;
}

/** Inclinação do segmento base -> topo em relação à vertical, com sinal (graus). */
export const lean = (base: XY, top: XY) => Math.atan2(top.x - base.x, base.y - top.y) * (180 / Math.PI);

export function percentile(values: Signal, q: number): number | null {
  const v = values.filter((x): x is number => x !== null).sort((a, b) => a - b);
  return v.length ? v[Math.min(v.length - 1, Math.max(0, Math.round(q * (v.length - 1))))] : null;
}
export const median = (values: Signal) => percentile(values, 0.5);
export const known = (s: Signal) => (s.length ? s.filter((v) => v !== null).length / s.length : 0);

const MAX_GAP_MS = 500;
const SIGMA_MS = 70;

/** Tira picos isolados, preenche lacunas curtas (até 0,5 s) e suaviza no tempo, sem depender dos quadros por segundo. */
export function smooth(times: number[], raw: Signal): Signal {
  const clean = raw.map((v, i) => {
    const a = raw[i - 1];
    const b = raw[i + 1];
    return v === null || a == null || b == null ? v : [a, v, b].sort((p, q) => p - q)[1];
  });
  const filled = [...clean];
  let last = -1;
  for (let i = 0; i < clean.length; i++) {
    if (clean[i] === null) continue;
    if (last >= 0 && i - last > 1 && times[i] - times[last] <= MAX_GAP_MS) {
      for (let k = last + 1; k < i; k++) {
        const f = (times[k] - times[last]) / (times[i] - times[last]);
        filled[k] = clean[last]! + (clean[i]! - clean[last]!) * f;
      }
    }
    last = i;
  }
  return filled.map((v, i) => {
    if (v === null) return null;
    let sum = 0;
    let weight = 0;
    const add = (k: number) => {
      const w = Math.exp(-((times[k] - times[i]) ** 2) / (2 * SIGMA_MS ** 2));
      sum += filled[k]! * w;
      weight += w;
    };
    add(i);
    for (let k = i - 1; k >= 0 && filled[k] !== null && times[i] - times[k] <= 3 * SIGMA_MS; k--) add(k);
    for (let k = i + 1; k < filled.length && filled[k] !== null && times[k] - times[i] <= 3 * SIGMA_MS; k++) add(k);
    return sum / weight;
  });
}
