// Gamificação do check-in: pontos (XP), níveis, sequências e bônus.
// Funções puras, usadas pelo servidor (fonte da verdade) e pelo app (prévia antes de salvar).
// Datas no horário de Brasília (UTC-3, sem horário de verão desde 2019).

export const TZ_OFFSET_MIN = -180;

// ---------- regras ----------
export const RULES = {
  base: 10,
  perMinutes: 5, // +1 XP a cada 5 min
  maxMinutesCounted: 120,
  photo: 5,
  note: 3,
  noteMinChars: 10,
  newActivity: 2,
  maxCheckinsPerDay: 3,
  maxXpPerDay: 100,
  minMinutes: 10,
  maxMinutes: 360,
  weeklyGoalBonus: 30,
  weekStreakStep: 5,
  weekStreakMaxExtra: 50,
  dayStreakBonus: { 3: 10, 7: 25, 30: 100 } as Record<number, number>,
  minGoal: 2,
  maxGoal: 7,
  defaultGoal: 3,
};

// ---------- datas (YYYY-MM-DD em Brasília) ----------
const pad = (n: number) => String(n).padStart(2, "0");

/** Dia (YYYY-MM-DD) de um instante, no horário de Brasília. */
export function dayOf(date: Date | string): string {
  const d = new Date(new Date(date).getTime() + TZ_OFFSET_MIN * 60000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** Hora (0-23) de um instante em Brasília. */
export function hourOf(date: Date | string): number {
  return new Date(new Date(date).getTime() + TZ_OFFSET_MIN * 60000).getUTCHours();
}

export const todayBR = () => dayOf(new Date());

const toUTC = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
const fromUTC = (t: number) => {
  const d = new Date(t);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};

export const addDays = (day: string, n: number) => fromUTC(toUTC(day) + n * 86400000);
export const diffDays = (a: string, b: string) => Math.round((toUTC(a) - toUTC(b)) / 86400000);

/** 1 = segunda ... 7 = domingo */
export const weekdayOf = (day: string) => {
  const w = new Date(toUTC(day)).getUTCDay();
  return w === 0 ? 7 : w;
};

/** Segunda-feira da semana do dia (semanas de segunda a domingo, como a ISO). */
export const weekStart = (day: string) => addDays(day, 1 - weekdayOf(day));

/** Os 7 dias da semana do dia, de segunda a domingo. */
export const weekDays = (day: string) => Array.from({ length: 7 }, (_, i) => addDays(weekStart(day), i));

// ---------- check-in ----------
export interface CheckinLike {
  id?: string;
  day: string;
  doneAt: string | Date;
  activity: string;
  minutes: number;
  hasPhoto: boolean;
  noteLength: number;
  source?: string;
  xp?: number;
}

export interface XpBreakdown {
  base: number;
  duration: number;
  photo: number;
  note: number;
  newActivity: number;
  capped: number; // quanto o limite diário cortou
  total: number;
}

/** XP de um check-in, dado o XP já ganho no dia e a atividade do check-in anterior. */
export function xpForCheckin(c: Pick<CheckinLike, "minutes" | "hasPhoto" | "noteLength" | "activity">, ctx: { xpToday: number; prevActivity: string | null }): XpBreakdown {
  const minutes = Math.max(0, Math.min(c.minutes, RULES.maxMinutesCounted));
  const parts = {
    base: RULES.base,
    duration: Math.floor(minutes / RULES.perMinutes),
    photo: c.hasPhoto ? RULES.photo : 0,
    note: c.noteLength >= RULES.noteMinChars ? RULES.note : 0,
    newActivity: ctx.prevActivity && ctx.prevActivity !== c.activity ? RULES.newActivity : 0,
  };
  const raw = parts.base + parts.duration + parts.photo + parts.note + parts.newActivity;
  const room = Math.max(0, RULES.maxXpPerDay - ctx.xpToday);
  const total = Math.min(raw, room);
  return { ...parts, capped: raw - total, total };
}

/**
 * Recalcula o XP de cada check-in de um dia, em ordem de horário (o limite diário vale na ordem).
 * prevActivity = atividade do último check-in antes desse dia.
 */
export function xpForDay<T extends CheckinLike>(dayCheckins: T[], prevActivity: string | null): (T & { xp: number })[] {
  const sorted = [...dayCheckins].sort((a, b) => new Date(a.doneAt).getTime() - new Date(b.doneAt).getTime());
  let xpToday = 0;
  let prev = prevActivity;
  return sorted.map((c) => {
    const xp = xpForCheckin(c, { xpToday, prevActivity: prev }).total;
    xpToday += xp;
    prev = c.activity;
    return { ...c, xp };
  });
}

// ---------- sequências ----------
/** Dias ativos (com pelo menos um check-in), sem repetição, em ordem. */
export const activeDays = (list: Pick<CheckinLike, "day">[]) => [...new Set(list.map((c) => c.day))].sort();

/** Quantos dias ativos em cada semana (chave = segunda-feira). */
export function daysPerWeek(list: Pick<CheckinLike, "day">[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const d of activeDays(list)) m.set(weekStart(d), (m.get(weekStart(d)) || 0) + 1);
  return m;
}

/** Semanas seguidas com a meta batida. A semana atual só conta depois de batida. */
export function weekStreak(list: Pick<CheckinLike, "day">[], goal: number, today = todayBR()): number {
  const per = daysPerWeek(list);
  let w = weekStart(today);
  if ((per.get(w) || 0) < goal) w = addDays(w, -7);
  let n = 0;
  while ((per.get(w) || 0) >= goal) {
    n++;
    w = addDays(w, -7);
  }
  return n;
}

/** Dias seguidos com check-in, terminando hoje (ou ontem, se ainda não houve check-in hoje). */
export function dayStreak(list: Pick<CheckinLike, "day">[], today = todayBR()): number {
  const set = new Set(activeDays(list));
  let d = set.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (set.has(d)) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

/** Maior sequência de dias seguidos já feita. */
export function bestDayStreak(list: Pick<CheckinLike, "day">[]): number {
  let best = 0, run = 0, prev: string | null = null;
  for (const d of activeDays(list)) {
    run = prev && diffDays(d, prev) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return best;
}

/** Maior sequência de semanas com a meta batida. */
export function bestWeekStreak(list: Pick<CheckinLike, "day">[], goal: number): number {
  const met = [...daysPerWeek(list)].filter(([, n]) => n >= goal).map(([w]) => w).sort();
  let best = 0, run = 0, prev: string | null = null;
  for (const w of met) {
    run = prev && diffDays(w, prev) === 7 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = w;
  }
  return best;
}

/** Maior sequência de fins de semana seguidos com check-in (sábado ou domingo). */
export function bestWeekendStreak(list: Pick<CheckinLike, "day">[]): number {
  const weekends = [...new Set(activeDays(list).filter((d) => weekdayOf(d) >= 6).map((d) => weekStart(d)))].sort();
  let best = 0, run = 0, prev: string | null = null;
  for (const w of weekends) {
    run = prev && diffDays(w, prev) === 7 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = w;
  }
  return best;
}

// ---------- bônus ----------
export interface BonusEvent {
  day: string; // dia em que o bônus foi ganho
  xp: number;
  reason: "meta_semanal" | "dias_seguidos";
  detail: string;
}

/**
 * Bônus calculados a partir do histórico (nunca gravados: excluir um check-in recalcula tudo).
 * - meta semanal batida: +30, mais +5 por semana seguida de sequência (até +50);
 * - 3, 7 e 30 dias seguidos: +10, +25, +100 (uma vez por sequência).
 */
export function bonusEvents(list: Pick<CheckinLike, "day">[], goal: number): BonusEvent[] {
  const out: BonusEvent[] = [];
  // meta semanal: o bônus cai no dia em que a meta foi batida
  const days = activeDays(list);
  const byWeek = new Map<string, string[]>();
  for (const d of days) byWeek.set(weekStart(d), [...(byWeek.get(weekStart(d)) || []), d]);
  let run = 0, prevWeek: string | null = null;
  for (const w of [...byWeek.keys()].sort()) {
    const ds = byWeek.get(w)!;
    if (ds.length < goal) continue;
    run = prevWeek && diffDays(w, prevWeek) === 7 ? run + 1 : 1;
    prevWeek = w;
    const extra = Math.min((run - 1) * RULES.weekStreakStep, RULES.weekStreakMaxExtra);
    out.push({ day: ds[goal - 1], xp: RULES.weeklyGoalBonus + extra, reason: "meta_semanal", detail: run > 1 ? `${run} semanas seguidas` : "meta da semana" });
  }
  // dias seguidos
  let streak = 0, prev: string | null = null;
  for (const d of days) {
    streak = prev && diffDays(d, prev) === 1 ? streak + 1 : 1;
    prev = d;
    const b = RULES.dayStreakBonus[streak];
    if (b) out.push({ day: d, xp: b, reason: "dias_seguidos", detail: `${streak} dias seguidos` });
  }
  return out.sort((a, b) => a.day.localeCompare(b.day));
}

// ---------- totais e níveis ----------
/** XP total: soma dos check-ins mais os bônus. */
export function totalXp(list: (Pick<CheckinLike, "day"> & { xp?: number })[], goal: number): number {
  return list.reduce((s, c) => s + (c.xp || 0), 0) + bonusEvents(list, goal).reduce((s, b) => s + b.xp, 0);
}

/** XP de uma semana (para o ranking): check-ins da semana mais os bônus ganhos nela. */
export function weekXp(list: (Pick<CheckinLike, "day"> & { xp?: number })[], goal: number, anyDayOfWeek: string): number {
  const ws = weekStart(anyDayOfWeek);
  const inWeek = (d: string) => weekStart(d) === ws;
  return (
    list.filter((c) => inWeek(c.day)).reduce((s, c) => s + (c.xp || 0), 0) +
    bonusEvents(list, goal).filter((b) => inWeek(b.day)).reduce((s, b) => s + b.xp, 0)
  );
}

/** XP mínimo para chegar ao nível L: 0, 100, 250, 450, 700 ... (nível 10: 2.700; nível 20: 10.450). */
export const xpForLevel = (L: number) => (L <= 1 ? 0 : 25 * L * (L + 1) - 50);

export interface LevelInfo {
  level: number;
  tier: LevelTier;
  xp: number;
  levelXp: number; // XP onde o nível atual começa
  nextXp: number; // XP do próximo nível
  progress: number; // 0..1 dentro do nível
}

export type LevelTier = "amarelo" | "laranja" | "verde" | "azul" | "roxo" | "preto";

export const TIER_COLORS: Record<LevelTier, string> = {
  amarelo: "#F5C400",
  laranja: "#F57C00",
  verde: "#2E9E4F",
  azul: "#2F6FE4",
  roxo: "#5B2C83",
  preto: "#111318",
};

export const TIER_LABEL: Record<LevelTier, string> = {
  amarelo: "Amarelo",
  laranja: "Laranja",
  verde: "Verde",
  azul: "Azul",
  roxo: "Roxo",
  preto: "Preto",
};

export const tierOf = (level: number): LevelTier =>
  level >= 25 ? "preto" : level >= 20 ? "roxo" : level >= 15 ? "azul" : level >= 10 ? "verde" : level >= 5 ? "laranja" : "amarelo";

export function levelOf(xp: number): LevelInfo {
  let L = 1;
  while (xpForLevel(L + 1) <= xp) L++;
  const levelXp = xpForLevel(L), nextXp = xpForLevel(L + 1);
  return { level: L, tier: tierOf(L), xp, levelXp, nextXp, progress: (xp - levelXp) / (nextXp - levelXp) };
}

export const clampGoal = (g: unknown) => {
  const n = Math.round(Number(g));
  return Number.isFinite(n) ? Math.min(RULES.maxGoal, Math.max(RULES.minGoal, n)) : RULES.defaultGoal;
};

// ---------- atividades ----------
export const ACTIVITIES = [
  { id: "corrida", label: "Corrida", icon: "run" },
  { id: "caminhada", label: "Caminhada", icon: "walk" },
  { id: "bicicleta", label: "Bicicleta", icon: "bike" },
  { id: "musculacao", label: "Musculação", icon: "dumbbell" },
  { id: "treino_app", label: "Treino do app", icon: "activity" },
  { id: "funcional", label: "Funcional", icon: "bolt" },
  { id: "natacao", label: "Natação", icon: "swim" },
  { id: "yoga", label: "Yoga", icon: "yoga" },
  { id: "futebol", label: "Futebol", icon: "ball" },
  { id: "danca", label: "Dança", icon: "music" },
  { id: "outra", label: "Outra", icon: "plus" },
] as const;

export type ActivityId = (typeof ACTIVITIES)[number]["id"];
export const ACTIVITY_IDS = ACTIVITIES.map((a) => a.id) as string[];
export const activityLabel = (id: string, custom?: string | null) =>
  id === "outra" && custom ? custom : ACTIVITIES.find((a) => a.id === id)?.label || "Atividade";

/** "1 h 15 min", "45 min" */
export const formatMinutes = (m: number) => {
  const h = Math.floor(m / 60), r = m % 60;
  return h ? (r ? `${h} h ${r} min` : `${h} h`) : `${r} min`;
};
