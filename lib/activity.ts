// Tipos do check-in como a API devolve (server/checkins.ts) e o check-in aberto para edição.
import type { BadgeState } from "@/shared/badges";
import type { BonusEvent, LevelInfo } from "@/shared/gamification";

export interface CheckinItem {
  id: string;
  day: string;
  doneAt: string;
  activity: string;
  activityLabel: string | null;
  minutes: number;
  note: string | null;
  photo: string | null;
  xp: number;
  source: "manual" | "treino_app";
  workoutHistoryId: string | null;
}

export type ProgressBadge = BadgeState & { earnedAt: string | null };

export interface Progress {
  xp: number;
  level: LevelInfo;
  weeklyGoal: number;
  week: {
    start: string;
    days: { day: string; active: boolean; today: boolean }[];
    activeDays: number;
    xp: number;
  };
  streaks: { week: number; day: number };
  today: { day: string; checkins: number; xp: number; canCheckin: boolean; lastActivity: string | null };
  totals: { checkins: number; minutes: number; badges: number };
  badges: ProgressBadge[];
}

/** Resposta do POST: o que a comemoração mostra. */
export interface CheckinResult {
  checkin: CheckinItem;
  xp: number;
  xpGained: number;
  bonuses: BonusEvent[];
  levelUp: { from: number; to: number; tier: LevelInfo["tier"] } | null;
  newBadges: BadgeState[];
  streaks: { week: number; day: number };
  progress: Progress;
}

export interface CheckinDraft {
  day: string;
  doneAt: string;
  activity: string;
  activityLabel: string | null;
  minutes: number;
  note: string | null;
  photo: string | null;
  source: "manual" | "treino_app";
  workoutHistoryId: string | null;
}

// Check-in aberto para edição: passado por memória porque a foto em base64 não cabe na rota
let selected: CheckinItem | null = null;
export const setSelectedCheckin = (c: CheckinItem | null) => {
  selected = c;
};
export const getSelectedCheckin = () => selected;

// Último progresso carregado (a tela de check-in usa para a prévia de XP sem nova chamada)
let lastProgress: Progress | null = null;
export const setLastProgress = (p: Progress | null) => {
  lastProgress = p;
};
export const getLastProgress = () => lastProgress;
