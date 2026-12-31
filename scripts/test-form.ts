// Teste do motor de análise com movimentos simulados: npx tsx scripts/test-form.ts
import { P, POINTS, type Frame, type PoseVideo } from "../shared/form/pose";
import { analyzeForm, toDiary } from "../shared/form/analyze";
import type { FormExercise } from "../shared/exercises";

let seed = 7;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
const R = Math.PI / 180, W = 720, H = 1280;
const T = 260, UA = 150, FA = 130, TH = 225, SH = 220;

interface RepP { up?: number; hold?: number; down?: number; rest?: number; depth?: number; ret?: number; swing?: number; elbow?: number; heel?: number; lean?: number }
interface Opt { fps?: number; noise?: number; mirror?: boolean; drop?: number; lowVis?: number[]; shoulderW?: number; lead?: number; linear?: boolean; cutEnd?: number; jitterT?: boolean }

// e = esforço de 0 a 1; r = parâmetros da repetição atual
function body(ex: FormExercise, e: number, r: RepP) {
  const p: Record<string, [number, number]> = {};
  const from = (a: [number, number], len: number, deg: number): [number, number] => [a[0] + Math.sin(deg * R) * len, a[1] + Math.cos(deg * R) * len]; // 0 = para baixo, + = frente (direita)
  if (ex === "barra") {
    const hands = 300, half = 110, trunk = T;
    const gap = 270 - e * 200 * (r.depth ?? 1) - (1 - e) * 0; // ombro abaixo das mãos
    const sw = Math.sin(e * Math.PI) * (r.swing ?? 0) * trunk;
    const arm = (s: 1 | -1) => {
      const sh: [number, number] = [360 + s * 75, hands + gap], wr: [number, number] = [360 + s * half, hands];
      const d = Math.hypot(sh[0] - wr[0], sh[1] - wr[1]), a = UA, b = FA, dd = Math.min(d, a + b - 0.01);
      const along = (a * a - b * b + dd * dd) / (2 * dd), off = Math.sqrt(Math.max(0, a * a - along * along));
      const ux = (wr[0] - sh[0]) / d, uy = (wr[1] - sh[1]) / d;
      return { sh, wr, el: [sh[0] + ux * along + s * Math.abs(uy) * off, sh[1] + uy * along + Math.abs(ux) * off * 0] as [number, number] };
    };
    for (const [n, s] of [["left", -1], ["right", 1]] as const) {
      const a = arm(s);
      p[n + "Shoulder"] = a.sh; p[n + "Elbow"] = a.el; p[n + "Wrist"] = a.wr;
      const hip: [number, number] = [360 + s * 50 + sw, a.sh[1] + trunk];
      p[n + "Hip"] = hip; p[n + "Knee"] = [hip[0], hip[1] + TH]; p[n + "Ankle"] = [hip[0], hip[1] + TH + SH]; p[n + "Heel"] = [hip[0], hip[1] + TH + SH + 15]; p[n + "Foot"] = [hip[0], hip[1] + TH + SH + 40];
    }
    return p;
  }
  let hip: [number, number] = [330, 690], trunkDeg = 0, upper = 0, elbow = 175, kneeA = 178;
  if (ex === "rosca") { elbow = 165 + (45 - 165) * e * (r.depth ?? 1); if (r.ret && e >= 0) elbow = Math.min(elbow, r.ret); upper = 3 + (r.elbow ?? 4) * e; trunkDeg = (r.swing ?? 3) * -Math.sin(e * Math.PI); }
  if (ex === "remada") { trunkDeg = 55 + (r.swing ?? 3) * -Math.sin(e * Math.PI); const full = r.depth ?? 1; elbow = 168 - 85 * e * (0.5 + full / 2); upper = -75 * e * full; }
  if (ex === "agachamento") {
    const min = r.depth ?? 85, k = 178 - (178 - min) * e;
    // tornozelo fixo; canela para a frente, coxa para trás
    const ank: [number, number] = [360, 1130], shinDeg = (180 - k) * 0.4;
    const knee: [number, number] = [ank[0] + Math.sin(shinDeg * R) * SH, ank[1] - Math.cos(shinDeg * R) * SH];
    const thighDeg = 180 - k - shinDeg;
    hip = [knee[0] - Math.sin(thighDeg * R) * TH, knee[1] - Math.cos(thighDeg * R) * TH];
    trunkDeg = (r.lean ?? 35) * e;
    p.Knee = knee; p.Ankle = ank; p.Heel = [345, 1150 - (r.heel ?? 0) * SH * e]; p.Foot = [420, 1150];
    upper = trunkDeg; elbow = 60;
  } else { p.Knee = [335, 690 + TH]; p.Ankle = [335, 690 + TH + SH]; p.Heel = [320, 1150]; p.Foot = [395, 1150]; }
  const sh: [number, number] = [hip[0] + Math.sin(trunkDeg * R) * T, hip[1] - Math.cos(trunkDeg * R) * T];
  const el = from(sh, UA, upper), wr = from(el, FA, upper + (180 - elbow));
  Object.assign(p, { Hip: hip, Shoulder: sh, Elbow: el, Wrist: wr });
  return p;
}

function make(ex: FormExercise, reps: RepP[], o: Opt = {}): PoseVideo {
  const fps = o.fps ?? 15, noise = (o.noise ?? 0.003) * H, lead = o.lead ?? 1;
  const segs: { d: number; a: number; b: number; r: RepP }[] = [{ d: lead, a: 0, b: 0, r: reps[0] ?? {} }];
  const low = ex === "agachamento";
  for (const r of reps) {
    const [first, second] = low ? [r.down ?? 2, r.up ?? 1] : [r.up ?? 1, r.down ?? 2];
    segs.push({ d: first, a: 0, b: 1, r }, { d: r.hold ?? 0.3, a: 1, b: 1, r }, { d: second, a: 1, b: 0, r }, { d: r.rest ?? 0.4, a: 0, b: 0, r });
  }
  segs.push({ d: lead, a: 0, b: 0, r: reps[reps.length - 1] ?? {} });
  const total = segs.reduce((s, x) => s + x.d, 0) - (o.cutEnd ?? 0);
  const frames: Frame[] = [];
  for (let i = 0; i / fps <= total; i++) {
    const t = i / fps + (o.jitterT ? (rnd() - 0.5) * 0.02 : 0);
    let u = Math.max(0, t), s = segs[0];
    for (const x of segs) { s = x; if (u <= x.d) break; u -= x.d; }
    const f = Math.min(1, u / s.d), k = o.linear ? f : (1 - Math.cos(Math.PI * f)) / 2;
    const pos = body(ex, s.a + (s.b - s.a) * k, s.r);
    if (o.drop && rnd() < o.drop) { frames.push({ t: t * 1000, points: null }); continue; }
    const pts = Array.from({ length: POINTS }, () => ({ x: 0.5, y: 0.2, z: 0, v: 0.9 }));
    for (const [name, idx] of Object.entries(P)) {
      const m = name.match(/^(left|right)(\w+)$/); if (!m) continue;
      let q = pos[name] ?? pos[m[2]]; if (!q) continue;
      const off = ex === "barra" ? 0 : (m[1] === "left" ? 1 : -1) * (o.shoulderW ?? 0.15) * T / 2;
      let x = q[0] + (["Shoulder", "Hip", "Elbow", "Wrist"].includes(m[2]) ? off : 0) + gauss() * noise; const y = q[1] + gauss() * noise;
      if (o.mirror) x = W - x;
      pts[idx] = { x: x / W, y: y / H, z: 0, v: o.lowVis?.includes(idx) ? 0.2 : m[1] === "right" && ex !== "barra" ? 0.7 : 0.95 };
    }
    frames.push({ t: t * 1000, points: pts });
  }
  return { width: W, height: H, durationMs: total * 1000, frames };
}

let bad = 0;
const check = (n: string, ok: boolean, info: any = "") => { if (!ok) bad++; if (!ok || info) console.log(ok ? "ok  " : "FALHA", n, info); else console.log("ok  ", n); };
const show = (a: any) => !a.ok ? a.reason : `n=${a.reps.length} nota=${a.score} dica=${a.tip.check} | ` + a.reps.slice(0, 4).map((r: any) => `${r.upS}/${r.holdS}/${r.downS} ` + r.checks.map((c: any) => `${c.id.slice(0, 4)}:${c.value}${c.status[0]}`).join(",")).join(" ; ");
const st = (a: any, i: number, id: string) => a.reps?.[i]?.checks.find((c: any) => c.id === id)?.status;
const n = (k: number, r: RepP = {}) => Array.from({ length: k }, () => ({ ...r }));
const EX: FormExercise[] = ["rosca", "remada", "barra", "agachamento"];

for (const ex of EX) {
  for (const mirror of [false, true]) {
    const a: any = analyzeForm(make(ex, n(4), { mirror }), ex, 175);
    check(`${ex}${mirror ? " espelhado" : ""}: 4 corretas`, a.ok && a.reps.length === 4 && a.score >= 90 && a.tip.check === null, show(a));
    if (a.ok) check(`  tempos (1 s / 2 s)`, a.reps.every((r: any) => Math.abs(r.upS - 1) <= 0.25 && Math.abs(r.downS - 2) <= 0.4), `cm=${a.reps[0].rangeCm} m/s=${a.reps[0].speedMs}`);
  }
  const f: any = analyzeForm(make(ex, n(5, { down: 0.6 })), ex); check(`${ex}: descida rápida`, f.reps?.length === 5 && f.tip.check === "descida" && f.score < 90, show(f));
}
const bads: [FormExercise, string, RepP, string][] = [
  ["rosca", "tronco balançando", { swing: 25 }, "tronco"], ["rosca", "cotovelo sobe", { elbow: 35 }, "cotovelo"], ["rosca", "não estende embaixo", { ret: 130 }, "extensao"], ["rosca", "não sobe tudo", { depth: 0.65 }, "contracao"],
  ["remada", "tronco balançando", { swing: 25 }, "tronco"], ["remada", "puxada curta", { depth: 0.35 }, "puxada"],
  ["barra", "balanço", { swing: 0.4 }, "balanco"],
  ["agachamento", "raso", { depth: 125 }, "profundidade"], ["agachamento", "tronco inclinado", { lean: 65 }, "inclinacao"], ["agachamento", "calcanhar sobe", { heel: 0.2 }, "calcanhar"],
];
for (const [ex, name, r, id] of bads) { const a: any = analyzeForm(make(ex, n(4, r)), ex); check(`${ex}: ${name}`, a.reps?.length === 4 && a.tip.check === id && a.reps.every((_: any, i: number) => st(a, i, id) === "corrigir"), show(a)); }

for (const [ex, r, id] of [["rosca", { depth: 0.55 }, "contracao"], ["barra", { depth: 0.6 }, "altura"], ["agachamento", { depth: 125 }, "profundidade"]] as const) {
  const a: any = analyzeForm(make(ex, [{}, {}, r, {}]), ex); check(`${ex}: só a 3ª incompleta`, a.reps?.length === 4 && [0, 1, 3].every((i) => st(a, i, id) === "bom") && st(a, 2, id) === "corrigir", show(a));
}
for (const ex of EX) {
  let a: any = analyzeForm(make(ex, [], { lead: 5 }), ex); check(`${ex}: parado, sem exercício`, !a.ok && a.reason === "sem_repeticoes", show(a));
  a = analyzeForm(make(ex, n(6), { drop: 0.1 }), ex); check(`${ex}: 10% de quadros sumindo`, a.reps?.length === 6, show(a).slice(0, 40));
  a = analyzeForm(make(ex, n(6), { drop: 0.7 }), ex); check(`${ex}: 70% sumindo é recusado`, !a.ok, show(a));
  const core = ex === "agachamento" ? [P.leftAnkle, P.rightAnkle] : [P.leftWrist, P.rightWrist];
  a = analyzeForm(make(ex, n(4), { lowVis: core }), ex); check(`${ex}: corpo cortado é recusado`, !a.ok && a.reason === "corpo_cortado", show(a));
  a = analyzeForm(make(ex, n(4), { cutEnd: 2.9 }), ex); check(`${ex}: vídeo cortado na última`, a.reps?.length === 3, show(a).slice(0, 40));
}
let a: any = analyzeForm(make("rosca", n(4), { shoulderW: 0.8 }), "rosca"); check("rosca de frente é recusada", !a.ok && a.reason === "angulo_errado", show(a));
a = analyzeForm(make("rosca", n(4), { shoulderW: 0.5 }), "rosca"); check("rosca na diagonal avisa", a.ok && a.diagonal, show(a).slice(0, 30));
a = analyzeForm(make("rosca", n(4)), "agachamento"); check("exercício errado", !a.ok, show(a));
a = analyzeForm(make("agachamento", n(4), { lowVis: [P.leftHeel, P.rightHeel] }), "agachamento"); check("calcanhar escondido: não medido, com nota", a.ok && st(a, 0, "calcanhar") === "nao_medido" && a.score >= 90, show(a));
a = analyzeForm(make("rosca", n(30)), "rosca", 175); check("30 repetições cabem no diário", a.reps?.length === 30 && JSON.stringify(toDiary(a)).length < 20000, `${JSON.stringify(toDiary(a)).length} bytes`);

// Varredura: contagem com ritmo, quadros por segundo e ruído variados
let right = 0, tries = 0; const miss: string[] = []; const errUp: number[] = [], errDown: number[] = [];
const t0 = Date.now();
for (let i = 0; i < 1200; i++) {
  const ex = EX[i % 4], k = 1 + Math.floor(rnd() * 15), fps = [12, 15, 24, 30][Math.floor(rnd() * 4)], noise = 0.001 + rnd() * 0.007;
  const reps = Array.from({ length: k }, () => ({ up: 0.6 + rnd() * 1.4, down: 0.6 + rnd() * 2.4, hold: rnd() * 0.8, rest: rnd() * 1.5 }));
  const an: any = analyzeForm(make(ex, reps, { fps, noise, drop: rnd() * 0.1, linear: rnd() < 0.3, mirror: rnd() < 0.5, jitterT: true, lead: 0.3 + rnd() * 2 }), ex);
  tries++;
  if (an.reps?.length === k) { right++; an.reps.forEach((r: any, j: number) => { errUp.push(Math.abs(r.upS - reps[j].up)); errDown.push(Math.abs(r.downS - reps[j].down)); }); }
  else miss.push(`${ex} esperado ${k}, veio ${an.reps?.length ?? an.reason} (fps ${fps}, ruído ${noise.toFixed(4)})`);
}
const q = (v: number[], p: number) => v.sort((x, y) => x - y)[Math.floor(v.length * p)].toFixed(2);
console.log(`\nVarredura: ${right}/${tries} com contagem exata (${((right / tries) * 100).toFixed(1)}%), ${((Date.now() - t0) / tries).toFixed(1)} ms por análise`);
console.log(`Erro nos tempos: subida mediana ${q(errUp, 0.5)} s, 95% até ${q(errUp, 0.95)} s; descida mediana ${q(errDown, 0.5)} s, 95% até ${q(errDown, 0.95)} s`);
console.log(miss.slice(0, 12).join("\n"));
check("contagem exata em pelo menos 97%", right / tries >= 0.97);
console.log(bad ? `\nFALHAS: ${bad}` : "\nTUDO OK");
