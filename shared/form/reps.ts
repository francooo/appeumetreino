// Encontra as repetições em um sinal que sobe do repouso ao esforço máximo e volta.
import { median, percentile, type Signal } from "./signals";

export interface RepSpan {
  /** Índices dos quadros: repouso antes, ponto máximo e repouso depois */
  from: number;
  peak: number;
  to: number;
  /** Instantes (ms): saída do repouso, chegada e saída do ponto máximo, volta ao repouso */
  start: number;
  peakStart: number;
  peakEnd: number;
  end: number;
  amplitude: number;
}

// Menor que esta parte do movimento típico é tremida ou ajuste, não repetição
const PROMINENCE = 0.35;
const EDGE = 0.08;
// Parte do tempo que fica fora dessa faixa, em média (entre ritmo constante e aceleração suave)
const EDGE_SHARE = 0.175;
const MIN_MS = 600;
const MAX_MS = 15_000;

/** Máximos e mínimos alternados, ignorando variações menores que `prominence`. */
function turningPoints(s: number[], prominence: number): { i: number; top: boolean }[] {
  const out: { i: number; top: boolean }[] = [];
  let lo = 0;
  let hi = 0;
  let dir = 0;
  for (let i = 1; i < s.length; i++) {
    if (s[i] > s[hi]) hi = i;
    if (s[i] < s[lo]) lo = i;
    if (dir >= 0 && s[hi] - s[i] >= prominence) {
      out.push({ i: hi, top: true });
      dir = -1;
      lo = i;
    } else if (dir <= 0 && s[i] - s[lo] >= prominence) {
      out.push({ i: lo, top: false });
      dir = 1;
      hi = i;
    }
  }
  if (dir < 0) out.push({ i: lo, top: false });
  return out; // subida sem volta no fim do vídeo não conta
}

export function findReps(times: number[], signal: Signal, minAmplitude: number): RepSpan[] {
  const lo = percentile(signal, 0.05);
  const hi = percentile(signal, 0.95);
  if (lo === null || hi === null || hi - lo < minAmplitude) return [];
  const prominence = Math.max(minAmplitude * 0.6, (hi - lo) * PROMINENCE);

  const spans: RepSpan[] = [];
  // Lacuna longa separa os trechos: não inventa o que aconteceu no meio
  for (let a = 0; a < signal.length; a++) {
    if (signal[a] === null) continue;
    let b = a;
    while (b + 1 < signal.length && signal[b + 1] !== null) b++;
    const s = signal.slice(a, b + 1) as number[];
    const turns = turningPoints(s, prominence);
    for (let k = 1; k + 1 < turns.length; k++) {
      if (!turns[k].top) continue;
      const [v0, p, v1] = [turns[k - 1].i, turns[k].i, turns[k + 1].i];
      const rise = s[p] - s[v0];
      const drop = s[p] - s[v1];
      // Vídeo (ou trecho) cortado no meio da volta
      if (k + 2 >= turns.length && drop < rise * 0.6) continue;
      spans.push(phases(times, s, a, v0, p, v1, rise, drop));
    }
    a = b;
  }

  const timed = spans.filter((r) => r.end - r.start >= MIN_MS && r.end - r.start <= MAX_MS);
  // Pegar ou guardar o peso: movimento bem menor que os outros, só no começo ou no fim
  const typical = median(timed.map((r) => r.amplitude)) ?? 0;
  while (timed.length > 2 && timed[0].amplitude < typical * 0.5) timed.shift();
  while (timed.length > 2 && timed[timed.length - 1].amplitude < typical * 0.5) timed.pop();
  return timed;
}

function phases(times: number[], s: number[], offset: number, v0: number, p: number, v1: number, rise: number, drop: number): RepSpan {
  // Instante em que o sinal cruza um nível, interpolado entre dois quadros
  const cross = (i: number, j: number, level: number) => {
    const d = s[j] - s[i];
    const f = d === 0 ? 0 : Math.min(1, Math.max(0, (level - s[i]) / d));
    return times[offset + i] + (times[offset + j] - times[offset + i]) * f;
  };
  let i = p;
  while (i > v0 && s[i] > s[v0] + rise * EDGE) i--;
  let start = cross(i, i + 1, s[v0] + rise * EDGE);
  i = p;
  while (i > v0 && s[i - 1] >= s[p] - rise * EDGE) i--;
  let peakStart = i > v0 ? cross(i - 1, i, s[p] - rise * EDGE) : times[offset + i];
  i = p;
  while (i < v1 && s[i + 1] >= s[p] - drop * EDGE) i++;
  let peakEnd = i < v1 ? cross(i, i + 1, s[p] - drop * EDGE) : times[offset + i];
  i = p;
  while (i < v1 && s[i] > s[v1] + drop * EDGE) i++;
  let end = cross(i - 1, i, s[v1] + drop * EDGE);

  // O começo e o fim de cada fase são lentos e ficam fora da faixa de 8% a 92%: devolve essa parte
  const up = (peakStart - start) * EDGE_SHARE;
  const down = (end - peakEnd) * EDGE_SHARE;
  const top = peakEnd - peakStart;
  const share = up + down > top ? top / (up + down) : 1;
  start = Math.max(times[offset + v0], start - up);
  end = Math.min(times[offset + v1], end + down);
  peakStart += up * share;
  peakEnd -= down * share;
  return { from: offset + v0, peak: offset + p, to: offset + v1, start, peakStart, peakEnd, end, amplitude: Math.max(rise, drop) };
}
