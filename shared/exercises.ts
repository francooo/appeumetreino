// Chave estável de cada exercício (para o histórico de séries) e quais têm análise de movimento.

export type FormExercise = "rosca" | "remada" | "barra" | "agachamento";

/** "Rosca Bíceps" -> "rosca_biceps" */
export const exerciseKey = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

// Exercícios parecidos usam as mesmas regras de análise, mas cada um mantém a própria evolução
const FORM_BY_KEY: Record<string, FormExercise> = {
  rosca_biceps: "rosca",
  rosca_com_elastico: "rosca",
  remada_curvada: "remada",
  remada_unilateral: "remada",
  barra_fixa: "barra",
  chin_up: "barra",
  agachamento_livre: "agachamento",
  agachamento_com_halteres: "agachamento",
  agachamento_com_elastico: "agachamento",
  goblet_squat: "agachamento",
};

/** Escolha direta na tela de análise; `name` é o nome usado nos treinos, para cair na mesma evolução. */
export const FORM_CHOICES = [
  { name: "Rosca Biceps", label: "Rosca bíceps" },
  { name: "Remada Unilateral", label: "Remada unilateral" },
  { name: "Remada Curvada", label: "Remada curvada" },
  { name: "Barra Fixa", label: "Barra fixa" },
  { name: "Agachamento Livre", label: "Agachamento" },
];

/** Regras de análise do exercício, ou null se ele ainda não tem análise. */
export const formExerciseOf = (name: string): FormExercise | null => FORM_BY_KEY[exerciseKey(name)] ?? null;

/** Exercício por tempo ("30s", "1 min"): não entra no diário de repetições. */
export const isTimed = (reps: unknown) => /\d\s*(s\b|seg|min)/i.test(String(reps ?? ""));

/** Primeiro número de "10-12" ou "12 cada lado": sugestão de repetições. */
export const suggestedReps = (reps: unknown): number | null => {
  const m = String(reps ?? "").match(/\d+/);
  return m && !isTimed(reps) ? Number(m[0]) : null;
};

/** "12,5" -> 12.5; vazio -> null (peso do corpo); texto inválido -> undefined */
export const parseKg = (text: string): number | null | undefined => {
  const t = text.trim().replace(",", ".");
  if (!t) return null;
  return /^\d{1,3}(\.\d{1,2})?$/.test(t) && Number(t) <= 500 ? Number(t) : undefined;
};

export const formatLoad = (kg: number | null) =>
  kg === null ? "peso do corpo" : `${String(Math.round(kg * 100) / 100).replace(".", ",")} kg`;

export interface SetLike {
  day: string;
  reps: number;
  weightKg: number | null;
  score: number | null;
}

export interface DayProgress {
  day: string;
  sets: number;
  maxKg: number; // 0 = só peso do corpo
  volume: number; // soma de carga x repetições
  maxReps: number;
}

/** Resumo por dia, do mais antigo para o mais recente. */
export function progressByDay(sets: SetLike[]): DayProgress[] {
  const days = new Map<string, DayProgress>();
  for (const s of sets) {
    const d = days.get(s.day) ?? { day: s.day, sets: 0, maxKg: 0, volume: 0, maxReps: 0 };
    d.sets++;
    d.maxKg = Math.max(d.maxKg, s.weightKg ?? 0);
    d.volume += (s.weightKg ?? 0) * s.reps;
    d.maxReps = Math.max(d.maxReps, s.reps);
    days.set(s.day, d);
  }
  return [...days.values()].sort((a, b) => a.day.localeCompare(b.day));
}

/** Maior carga e, no empate, mais repetições. */
export const bestSet = <T extends SetLike>(sets: T[]): T | null =>
  sets.reduce<T | null>((best, s) => {
    if (!best) return s;
    const diff = (s.weightKg ?? 0) - (best.weightKg ?? 0);
    return diff > 0 || (diff === 0 && s.reps > best.reps) ? s : best;
  }, null);

/** Média das notas da câmera, ou null se nenhuma série foi analisada. */
export function averageScore(sets: SetLike[]): number | null {
  const scores = sets.flatMap((s) => (s.score === null ? [] : [s.score]));
  return scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
}
