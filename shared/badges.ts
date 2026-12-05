// Medalhas do check-in: catálogo, critérios e cálculo de conquista e progresso.
import {
  activeDays,
  bestDayStreak,
  bestWeekStreak,
  bestWeekendStreak,
  daysPerWeek,
  hourOf,
  type CheckinLike,
} from "./gamification";

export type BadgeTier = "unica" | "bronze" | "prata" | "ouro";
export const TIER_ORDER: BadgeTier[] = ["bronze", "prata", "ouro"];

export const BADGE_TIER_COLORS: Record<BadgeTier, string> = {
  unica: "#C7F000",
  bronze: "#B87333",
  prata: "#A7ADB7",
  ouro: "#E3B23C",
};

export const BADGE_TIER_LABEL: Record<BadgeTier, string> = {
  unica: "Conquista",
  bronze: "Bronze",
  prata: "Prata",
  ouro: "Ouro",
};

export type BadgeGroup = "primeiros" | "constancia" | "volume" | "variedade" | "horario" | "fim_de_semana" | "treino_app" | "desafio";

export const GROUP_LABEL: Record<BadgeGroup, string> = {
  primeiros: "Primeiros passos",
  constancia: "Constância",
  volume: "Volume",
  variedade: "Variedade",
  horario: "Horário",
  fim_de_semana: "Fim de semana",
  treino_app: "Treino do app",
  desafio: "Desafio do mês",
};

export interface BadgeDef {
  id: string;
  group: BadgeGroup;
  name: string;
  icon: string; // nome em components/Icon.tsx
  unit: string; // para o progresso: "dias", "check-ins"...
  /** uma meta (medalha única) ou três (bronze, prata, ouro) */
  goals: [number] | [number, number, number];
  criterion: string; // texto com {n} no lugar da meta
  metric: keyof BadgeStats;
}

export interface BadgeStats {
  checkins: number;
  photos: number;
  weeksMet: number;
  bestDayStreak: number;
  bestWeekStreak: number;
  hours: number;
  activities: number;
  early: number;
  late: number;
  bestWeekendStreak: number;
  appWorkouts: number;
}

export const BADGES: BadgeDef[] = [
  { id: "primeiro_checkin", group: "primeiros", name: "Primeiro check-in", icon: "check-circle", unit: "check-in", goals: [1], criterion: "Faça seu primeiro check-in.", metric: "checkins" },
  { id: "primeira_foto", group: "primeiros", name: "Momento guardado", icon: "camera", unit: "foto", goals: [1], criterion: "Faça um check-in com foto.", metric: "photos" },
  { id: "primeira_meta", group: "primeiros", name: "Meta da semana", icon: "target", unit: "semana", goals: [1], criterion: "Bata sua meta semanal pela primeira vez.", metric: "weeksMet" },
  { id: "dias_seguidos", group: "constancia", name: "Dias seguidos", icon: "fire", unit: "dias", goals: [3, 7, 30], criterion: "Faça check-in {n} dias seguidos.", metric: "bestDayStreak" },
  { id: "semanas_meta", group: "constancia", name: "Semanas na meta", icon: "calendar", unit: "semanas", goals: [4, 12, 52], criterion: "Bata a meta semanal {n} semanas seguidas.", metric: "bestWeekStreak" },
  { id: "checkins", group: "volume", name: "Check-ins", icon: "check", unit: "check-ins", goals: [10, 50, 200], criterion: "Some {n} check-ins.", metric: "checkins" },
  { id: "horas", group: "volume", name: "Horas ativas", icon: "clock", unit: "horas", goals: [10, 50, 200], criterion: "Some {n} horas de atividade.", metric: "hours" },
  { id: "explorador", group: "variedade", name: "Explorador", icon: "aim", unit: "atividades", goals: [3, 5, 8], criterion: "Faça {n} atividades diferentes.", metric: "activities" },
  { id: "madrugador", group: "horario", name: "Madrugador", icon: "sun", unit: "check-ins", goals: [5, 20, 50], criterion: "{n} check-ins antes das 7h.", metric: "early" },
  { id: "coruja", group: "horario", name: "Coruja", icon: "moon", unit: "check-ins", goals: [5, 20, 50], criterion: "{n} check-ins depois das 21h.", metric: "late" },
  { id: "fim_de_semana", group: "fim_de_semana", name: "Fim de semana ativo", icon: "trophy", unit: "fins de semana", goals: [4, 12, 26], criterion: "Check-in em {n} fins de semana seguidos.", metric: "bestWeekendStreak" },
  { id: "treino_casa", group: "treino_app", name: "Treino em casa", icon: "dumbbell", unit: "treinos", goals: [5, 25, 100], criterion: "{n} treinos do app com check-in.", metric: "appWorkouts" },
];

// Desafio do mês: 12 check-ins no mês dá a medalha daquele mês (id "mes_ativo:2026-12")
export const MONTHLY_GOAL = 12;
const MONTHS = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
export const monthlyBadgeId = (month: string) => `mes_ativo:${month}`;
export const monthlyBadgeName = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return `${MONTHS[m - 1]} ativo ${y}`;
};

export function badgeStats(list: CheckinLike[], goal: number): BadgeStats {
  const minutes = list.reduce((s, c) => s + c.minutes, 0);
  return {
    checkins: list.length,
    photos: list.filter((c) => c.hasPhoto).length,
    weeksMet: [...daysPerWeek(list).values()].filter((n) => n >= goal).length,
    bestDayStreak: bestDayStreak(list),
    bestWeekStreak: bestWeekStreak(list, goal),
    hours: Math.floor(minutes / 60),
    activities: new Set(list.map((c) => c.activity)).size,
    early: list.filter((c) => hourOf(c.doneAt) < 7).length,
    late: list.filter((c) => hourOf(c.doneAt) >= 21).length,
    bestWeekendStreak: bestWeekendStreak(list),
    appWorkouts: list.filter((c) => c.source === "treino_app").length,
  };
}

export interface BadgeState {
  id: string;
  name: string;
  group: BadgeGroup;
  icon: string;
  criterion: string; // critério da próxima faixa (ou da última, se completa)
  tier: BadgeTier | null; // faixa conquistada (null = bloqueada)
  value: number;
  next: number | null; // meta da próxima faixa (null = completa)
  unit: string;
}

/** Faixa conquistada e progresso de cada medalha (as do mês vêm por último). */
export function evaluateBadges(list: CheckinLike[], goal: number): BadgeState[] {
  const stats = badgeStats(list, goal);
  const out: BadgeState[] = BADGES.map((b) => {
    const value = stats[b.metric];
    let tier: BadgeTier | null = null;
    let next: number | null = null;
    if (b.goals.length === 1) {
      if (value >= b.goals[0]) tier = "unica";
      else next = b.goals[0];
    } else {
      b.goals.forEach((g, i) => {
        if (value >= g) tier = TIER_ORDER[i];
      });
      next = b.goals.find((g) => value < g) ?? null;
    }
    const shown = next ?? b.goals[b.goals.length - 1];
    return { id: b.id, name: b.name, group: b.group, icon: b.icon, criterion: b.criterion.replace("{n}", String(shown)), tier, value, next, unit: b.unit };
  });
  // desafios do mês: um por mês com 12 check-ins (só os conquistados)
  const perMonth = new Map<string, number>();
  for (const c of list) perMonth.set(c.day.slice(0, 7), (perMonth.get(c.day.slice(0, 7)) || 0) + 1);
  for (const [month, n] of [...perMonth].sort()) {
    if (n >= MONTHLY_GOAL) {
      out.push({ id: monthlyBadgeId(month), name: monthlyBadgeName(month), group: "desafio", icon: "trophy", criterion: `${MONTHLY_GOAL} check-ins no mês.`, tier: "unica", value: n, next: null, unit: "check-ins" });
    }
  }
  return out;
}

/** O desafio do mês atual, conquistado ou não (para mostrar o progresso). */
export function currentMonthChallenge(list: Pick<CheckinLike, "day">[], today: string): BadgeState {
  const month = today.slice(0, 7);
  const n = list.filter((c) => c.day.startsWith(month)).length;
  return {
    id: monthlyBadgeId(month),
    name: monthlyBadgeName(month),
    group: "desafio",
    icon: "trophy",
    criterion: `${MONTHLY_GOAL} check-ins no mês.`,
    tier: n >= MONTHLY_GOAL ? "unica" : null,
    value: Math.min(n, MONTHLY_GOAL),
    next: n >= MONTHLY_GOAL ? null : MONTHLY_GOAL,
    unit: "check-ins",
  };
}

export const activeDaysCount = (list: Pick<CheckinLike, "day">[]) => activeDays(list).length;
