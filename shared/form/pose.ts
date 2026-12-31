// Pose de um vídeo: 33 pontos do corpo (MediaPipe) por quadro. Funções puras, usadas no app e nos testes.

export const P = {
  nose: 0,
  leftEar: 7,
  rightEar: 8,
  leftShoulder: 11,
  rightShoulder: 12,
  leftElbow: 13,
  rightElbow: 14,
  leftWrist: 15,
  rightWrist: 16,
  leftHip: 23,
  rightHip: 24,
  leftKnee: 25,
  rightKnee: 26,
  leftAnkle: 27,
  rightAnkle: 28,
  leftHeel: 29,
  rightHeel: 30,
  leftFoot: 31,
  rightFoot: 32,
} as const;

export const POINTS = 33;
/** Abaixo disso o ponto é tratado como não visto */
export const MIN_VISIBILITY = 0.5;

/** x e y de 0 a 1 em relação ao quadro em pé; v = visibilidade de 0 a 1 */
export interface Point {
  x: number;
  y: number;
  z: number;
  v: number;
}

export interface Frame {
  /** milissegundos desde o início do vídeo */
  t: number;
  /** null = ninguém detectado neste quadro */
  points: Point[] | null;
}

export interface PoseVideo {
  width: number;
  height: number;
  durationMs: number;
  frames: Frame[];
}

/** Traços do esqueleto (pares de pontos) */
export const BONES: [number, number][] = [
  [11, 12], [11, 23], [12, 24], [23, 24],
  [11, 13], [13, 15], [12, 14], [14, 16],
  [23, 25], [25, 27], [24, 26], [26, 28],
  [27, 31], [28, 32],
];

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const B64_INDEX = new Uint8Array(128);
for (let i = 0; i < B64.length; i++) B64_INDEX[B64.charCodeAt(i)] = i;

function base64ToBytes(s: string): Uint8Array {
  const pad = s.endsWith("==") ? 2 : s.endsWith("=") ? 1 : 0;
  const out = new Uint8Array((s.length / 4) * 3 - pad);
  let o = 0;
  for (let i = 0; i < s.length; i += 4) {
    const n =
      (B64_INDEX[s.charCodeAt(i)] << 18) |
      (B64_INDEX[s.charCodeAt(i + 1)] << 12) |
      (B64_INDEX[s.charCodeAt(i + 2)] << 6) |
      B64_INDEX[s.charCodeAt(i + 3)];
    if (o < out.length) out[o++] = n >> 16;
    if (o < out.length) out[o++] = (n >> 8) & 255;
    if (o < out.length) out[o++] = n & 255;
  }
  return out;
}

/** Converte a resposta do módulo nativo (base64 de Int16 LE, valores x 10000) em quadros. */
export function decodePoseVideo(raw: { width: number; height: number; durationMs: number; times: number[]; points: string }): PoseVideo {
  const bytes = base64ToBytes(raw.points);
  const view = new DataView(bytes.buffer);
  const stride = POINTS * 4 * 2;
  const frames = raw.times.map((t, i): Frame => {
    const points: Point[] = [];
    let seen = false;
    for (let k = 0; k < POINTS; k++) {
      const at = i * stride + k * 8;
      const p = {
        x: view.getInt16(at, true) / 10000,
        y: view.getInt16(at + 2, true) / 10000,
        z: view.getInt16(at + 4, true) / 10000,
        v: view.getInt16(at + 6, true) / 10000,
      };
      if (p.x !== 0 || p.y !== 0) seen = true;
      points.push(p);
    }
    return { t, points: seen ? points : null };
  });
  return { width: raw.width, height: raw.height, durationMs: raw.durationMs, frames };
}

/** Índice do quadro mais próximo do instante (busca binária). */
export function frameAt(frames: Frame[], ms: number): number {
  let lo = 0;
  let hi = frames.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].t < ms) lo = mid + 1;
    else hi = mid;
  }
  return lo > 0 && ms - frames[lo - 1].t < frames[lo].t - ms ? lo - 1 : lo;
}
