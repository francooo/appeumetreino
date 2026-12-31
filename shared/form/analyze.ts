// Vídeo com esqueleto -> repetições, medidas, nota e uma dica. Quando a gravação não serve,
// devolve o motivo em vez de inventar uma nota.
import type { FormExercise } from "../exercises";
import { P, type PoseVideo } from "./pose";
import { findReps, type RepSpan } from "./reps";
import { EXERCISE_RULES, RULES_VERSION, type CheckId, type Rule, type Unit } from "./rules";
import { angle, dist, known, lean, median, mid, pointAt, smooth, type Signal, type XY } from "./signals";

export type CheckStatus = "bom" | "atencao" | "corrigir" | "nao_medido";

export interface Check {
  id: CheckId;
  label: string;
  status: CheckStatus;
  value: number | null;
  limit: number;
  kind: "min" | "max";
  unit: Unit;
}

export interface Rep {
  /** ms no vídeo */
  start: number;
  peakStart: number;
  peakEnd: number;
  end: number;
  upS: number;
  holdS: number;
  downS: number;
  /** Nota de 0 a 100; null se quase nada pôde ser medido */
  score: number | null;
  checks: Check[];
  /** Estimativas pela altura da pessoa (não entram na nota) */
  rangeCm: number | null;
  speedMs: number | null;
}

export type RefusalReason = "sem_pessoa" | "sem_repeticoes" | "corpo_cortado" | "angulo_errado";

export type FormAnalysis =
  | { ok: false; exercise: FormExercise; reason: RefusalReason; message: string }
  | {
      ok: true;
      version: number;
      exercise: FormExercise;
      side: "esquerdo" | "direito" | "ambos";
      reps: Rep[];
      score: number | null;
      /** Uma dica só; `check` null = elogio */
      tip: { check: CheckId | null; text: string };
      /** Gravação na diagonal: medidas menos precisas */
      diagonal: boolean;
      usable: number;
      /** Movimento principal para o gráfico: ângulo em graus ou, na barra, altura em % do tronco */
      series: { unit: "graus" | "%"; times: number[]; values: Signal };
    };

const MIN_USABLE = 0.8;
const MIN_CHECK_USABLE = 0.6;
// Largura dos ombros / tronco: perto de 0 de lado, acima de 0,6 de frente ou de costas
const SIDE_MAX = 0.6;
const SIDE_DIAGONAL = 0.42;
const BACK_MIN = 0.42;
// Tronco (ombro ao quadril) como parte da altura: proporção média de tabelas antropométricas
const TRUNK_OF_HEIGHT = 0.288;

const MESSAGES: Record<RefusalReason, string> = {
  sem_pessoa: "Não encontrei uma pessoa na maior parte do vídeo. Grave em um lugar claro, com o corpo inteiro na imagem.",
  sem_repeticoes: "Não encontrei repetições completas deste exercício. Confira o exercício escolhido e grave do início ao fim da série.",
  corpo_cortado: "Parte do corpo ficou fora da imagem ou escondida. Afaste o celular e deixe aparecer tudo, dos pés à cabeça.",
  angulo_errado: "",
};

const round = (v: number, digits = 0) => Math.round(v * 10 ** digits) / 10 ** digits;

export function analyzeForm(video: PoseVideo, exercise: FormExercise, heightCm?: number | null): FormAnalysis {
  const config = EXERCISE_RULES[exercise];
  const refuse = (reason: RefusalReason, message = MESSAGES[reason]): FormAnalysis => ({ ok: false, exercise, reason, message });
  const frames = video.frames;
  const times = frames.map((f) => f.t);
  if (frames.length < 10 || frames.filter((f) => f.points).length / frames.length < 0.5) return refuse("sem_pessoa");

  const track = (index: number) => frames.map((f) => pointAt(video, f, index));
  const signal = (tracks: (XY | null)[][], fn: (...p: XY[]) => number | null): Signal =>
    times.map((_, i) => {
      const p = tracks.map((t) => t[i]);
      return p.every((x) => x !== null) ? fn(...(p as XY[])) : null;
    });
  const limb = (s: "left" | "right") => ({
    shoulder: track(P[`${s}Shoulder`]),
    elbow: track(P[`${s}Elbow`]),
    wrist: track(P[`${s}Wrist`]),
    hip: track(P[`${s}Hip`]),
    knee: track(P[`${s}Knee`]),
    ankle: track(P[`${s}Ankle`]),
    heel: track(P[`${s}Heel`]),
    foot: track(P[`${s}Foot`]),
  });
  const left = limb("left");
  const right = limb("right");
  const midTrack = (a: (XY | null)[], b: (XY | null)[]) => a.map((p, i) => (p && b[i] ? mid(p, b[i]!) : null));
  const back = config.view === "costas";

  // Movimento principal: sobe do repouso (0) ao esforço máximo
  const elbowFlex = (l: typeof left) => signal([l.shoulder, l.elbow, l.wrist], (s, e, w) => 180 - angle(s, e, w));
  const kneeFlex = (l: typeof left) => signal([l.hip, l.knee, l.ankle], (h, k, a) => 180 - angle(h, k, a));
  let main: Signal;
  let body = left;
  let side: "esquerdo" | "direito" | "ambos" = "ambos";
  if (back) {
    body = {
      ...left,
      shoulder: midTrack(left.shoulder, right.shoulder),
      wrist: midTrack(left.wrist, right.wrist),
      hip: midTrack(left.hip, right.hip),
    };
    const trunk = median(signal([body.shoulder, body.hip], dist)) ?? 0;
    // Altura dos ombros em relação às mãos; só vale com as mãos no alto (segurando a barra)
    main = signal([body.shoulder, body.wrist, body.hip], (s, w) => (trunk > 0 && w.y < s.y + trunk * 0.2 ? 100 * (3 - (s.y - w.y) / trunk) : null));
  } else {
    const flex = exercise === "agachamento" ? kneeFlex : elbowFlex;
    // Lado que aparece melhor e se move: na remada unilateral só um braço trabalha
    const rate = (s: Signal) => {
      const v = smooth(times, s).filter((x): x is number => x !== null).sort((a, b) => a - b);
      const range = v.length ? v[Math.floor(v.length * 0.95)] - v[Math.floor(v.length * 0.05)] : 0;
      return known(s) ** 2 * Math.min(range, 90);
    };
    const [l, r] = [flex(left), flex(right)];
    const useLeft = rate(l) >= rate(r);
    main = useLeft ? l : r;
    body = useLeft ? left : right;
    side = useLeft ? "esquerdo" : "direito";
  }

  const smoothMain = smooth(times, main);
  const spans = findReps(times, smoothMain, config.minAmplitude);

  // Aproveitamento medido durante a série: preparar e guardar o peso não contam contra
  const inside = (i: number) => !spans.length || (times[i] >= spans[0].start - 500 && times[i] <= spans[spans.length - 1].end + 500);
  const needed = signal([body.shoulder, body.hip], () => 1);
  const usable = known(main.map((v, i) => (needed[i] === null ? null : v)).filter((_, i) => inside(i)));
  if (!spans.length) return refuse(usable < MIN_USABLE ? "corpo_cortado" : "sem_repeticoes");
  if (usable < MIN_USABLE) return refuse("corpo_cortado");

  const trunkPx = median(signal([body.shoulder, body.hip], dist).filter((_, i) => inside(i))) ?? 0;
  const shoulders = median(signal([left.shoulder, right.shoulder], dist).filter((_, i) => inside(i)));
  const width = shoulders === null || !trunkPx ? null : shoulders / trunkPx;
  if (width !== null && !back && width > SIDE_MAX) return refuse("angulo_errado", "Este exercício precisa ser gravado de lado. Vire o corpo ou mude o celular de lugar.");
  if (width !== null && back && width < BACK_MIN) return refuse("angulo_errado", "Este exercício precisa ser gravado de costas, com o celular centralizado atrás de você.");

  // Medidas auxiliares
  const s = (raw: Signal) => smooth(times, raw);
  const trunkLean = s(signal([body.hip, body.shoulder], lean));
  const upperArm = s(signal([body.shoulder, body.elbow, body.hip], (sh, e, h) => {
    // Ângulo do braço em relação ao tronco, com sinal (frente ou trás)
    const d = lean(sh, e) - lean(sh, h);
    return ((d + 540) % 360) - 180;
  }));
  const elbowLine = s(signal([body.shoulder, body.hip, body.elbow], (sh, h, e) => (100 * ((h.x - sh.x) * (e.y - sh.y) - (h.y - sh.y) * (e.x - sh.x))) / (dist(sh, h) * trunkPx)));
  const bothElbows = back ? s(signal([left.shoulder, left.elbow, left.wrist, right.shoulder, right.elbow, right.wrist], (a, b, c, d, e, f) => (angle(a, b, c) + angle(d, e, f)) / 2)) : [];
  const shin = median(signal([body.knee, body.ankle], dist));
  const heelUp = s(signal([body.heel, body.foot], (h, f) => (shin ? (100 * (f.y - h.y)) / shin : null)));
  const hipX = s(signal([body.hip, body.wrist], (h, w) => (100 * (h.x - w.x)) / trunkPx));

  const slice = (sig: Signal, a: number, b: number) => {
    const part = sig.slice(a, b + 1);
    return known(part) >= MIN_CHECK_USABLE ? part.filter((v): v is number => v !== null) : null;
  };
  // Quadros da repetição sem a espera parada antes e depois dela
  const window = (r: RepSpan) => {
    let a = r.from;
    let b = r.to;
    while (a < r.peak && times[a + 1] <= r.start) a++;
    while (b > r.peak && times[b - 1] >= r.end) b--;
    return [a, b] as const;
  };
  const range = (v: number[] | null) => (v ? Math.max(...v) - Math.min(...v) : null);
  const maxShift = (v: number[] | null) => (v ? Math.max(...v.map((x) => Math.abs(x - v[0]))) : null);

  const measure = (id: CheckId, r: RepSpan, downS: number): number | null => {
    const [a, b] = window(r);
    switch (id) {
      case "extensao":
        return back ? bothElbows[r.to] ?? null : 180 - smoothMain[r.to]!;
      case "contracao":
      case "profundidade":
        return 180 - smoothMain[r.peak]!;
      case "cotovelo":
        return maxShift(slice(upperArm, a, b));
      case "tronco":
        return range(slice(trunkLean, a, b));
      case "puxada": {
        // O braço pendurado mostra qual é a frente do tronco; passar para o outro lado é passar da linha
        const rest = elbowLine[r.from];
        const top = elbowLine[r.peak];
        return rest == null || top == null ? null : rest > 0 ? -top : top;
      }
      case "altura": {
        const first = smoothMain[spans[0].peak]! - smoothMain[spans[0].from]!;
        return (100 * (smoothMain[r.peak]! - smoothMain[spans[0].from]!)) / first;
      }
      case "balanco":
        return range(slice(hipX, a, b));
      case "inclinacao": {
        const v = slice(trunkLean, a, b);
        return v ? Math.max(...v.map(Math.abs)) : null;
      }
      case "calcanhar": {
        const v = slice(heelUp, a, b);
        return v ? Math.max(...v) - v[0] : null;
      }
      case "descida":
        return downS;
    }
  };

  const cmPerPx = heightCm && trunkPx ? (heightCm * TRUNK_OF_HEIGHT) / trunkPx : null;
  // Ponto acompanhado na estimativa de distância: a mão, ou o corpo na barra e no agachamento
  const mover = exercise === "agachamento" ? body.hip : back ? body.shoulder : body.wrist;

  const reps = spans.map((r): Rep => {
    const first = (r.peakStart - r.start) / 1000;
    const second = (r.end - r.peakEnd) / 1000;
    const [upS, downS] = config.lowersFirst ? [second, first] : [first, second];
    const checks = config.rules.map((rule) => toCheck(rule, measure(rule.id, r, downS)));
    const [a, b] = [mover[window(r)[0]], mover[r.peak]];
    const rangeCm = cmPerPx && a && b ? dist(a, b) * cmPerPx : null;
    return {
      start: Math.round(r.start),
      peakStart: Math.round(r.peakStart),
      peakEnd: Math.round(r.peakEnd),
      end: Math.round(r.end),
      upS: round(upS, 1),
      holdS: round((r.peakEnd - r.peakStart) / 1000, 1),
      downS: round(downS, 1),
      score: scoreOf(checks, config.rules),
      checks,
      rangeCm: rangeCm === null ? null : Math.round(rangeCm),
      speedMs: rangeCm === null || upS <= 0 ? null : round(rangeCm / 100 / upS, 2),
    };
  });

  const scored = reps.flatMap((r) => (r.score === null ? [] : [r.score]));
  const values = back ? smoothMain.map((v) => (v === null ? null : round(v - smoothMain[spans[0].from]!, 1))) : smoothMain.map((v) => (v === null ? null : round(180 - v, 1)));
  return {
    ok: true,
    version: RULES_VERSION,
    exercise,
    side,
    reps,
    score: scored.length ? Math.round(scored.reduce((a, b) => a + b, 0) / scored.length) : null,
    tip: chooseTip(reps, config.rules),
    diagonal: !back && width !== null && width > SIDE_DIAGONAL,
    usable: round(usable, 2),
    series: { unit: back ? "%" : "graus", times, values },
  };
}

function toCheck(rule: Rule, raw: number | null): Check {
  const value = raw === null || !isFinite(raw) ? null : round(raw, rule.unit === "s" ? 1 : 0);
  // Quanto passou do limite, no sentido ruim
  const miss = value === null ? 0 : rule.kind === "min" ? rule.limit - value : value - rule.limit;
  const status: CheckStatus = value === null ? "nao_medido" : miss <= 0 ? "bom" : miss <= rule.tolerance ? "atencao" : "corrigir";
  return { id: rule.id, label: rule.label, status, value, limit: rule.limit, kind: rule.kind, unit: rule.unit };
}

const LOSS: Record<CheckStatus, number> = { bom: 0, atencao: 0.3, corrigir: 0.8, nao_medido: 0 };

/** Média ponderada dos itens medidos. Sem pelo menos metade do peso medido, não há nota. */
function scoreOf(checks: Check[], rules: Rule[]): number | null {
  let total = 0;
  let measured = 0;
  let lost = 0;
  checks.forEach((c, i) => {
    total += rules[i].weight;
    if (c.status === "nao_medido") return;
    measured += rules[i].weight;
    lost += rules[i].weight * LOSS[c.status];
  });
  return measured < total / 2 ? null : Math.round(100 * (1 - lost / measured));
}

/** O item que mais tirou pontos na série. Um deslize leve e isolado não vira dica. */
function chooseTip(reps: Rep[], rules: Rule[]): { check: CheckId | null; text: string } {
  let best: { rule: Rule; loss: number } | null = null;
  rules.forEach((rule, i) => {
    const measured = reps.filter((r) => r.checks[i].status !== "nao_medido");
    if (!measured.length) return;
    const loss = (rule.weight * measured.reduce((sum, r) => sum + LOSS[r.checks[i].status], 0)) / measured.length;
    if (loss >= rule.weight * 0.15 && (!best || loss > best.loss)) best = { rule, loss };
  });
  const found = best as { rule: Rule; loss: number } | null;
  return found ? { check: found.rule.id, text: found.rule.tip } : { check: null, text: "Boa execução. Mantenha esse ritmo e esse controle." };
}

/** O que vai para o servidor: só números por repetição, sem pontos do corpo nem gráfico. */
export function toDiary(a: Extract<FormAnalysis, { ok: true }>) {
  return {
    v: a.version,
    exercise: a.exercise,
    side: a.side,
    tip: a.tip.check,
    reps: a.reps.map((r) => ({
      score: r.score,
      up: r.upS,
      hold: r.holdS,
      down: r.downS,
      cm: r.rangeCm,
      ms: r.speedMs,
      checks: Object.fromEntries(r.checks.map((c) => [c.id, c.value])),
    })),
  };
}
