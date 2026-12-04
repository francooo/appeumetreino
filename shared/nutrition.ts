// Tabela nutricional: tipos e contas usados pelo servidor e pelo app, para os dois somarem igual.

/** Os 8 nutrientes do rótulo. null = a fonte não informa (ex.: a TACO não tem açúcares). */
export interface Nutrients {
  kcal: number;
  carbs: number | null;
  sugars: number | null;
  protein: number | null;
  fat: number | null;
  satFat: number | null;
  fiber: number | null;
  sodiumMg: number | null;
}

export type NutritionSource = "taco" | "usda" | "rotulo_off" | "rotulo_foto" | "estimativa_ia" | "manual";

export interface NutritionItem {
  name: string;
  kcal: number;
  grams: number | null;
  per100g: Nutrients | null;
  nutrients: Nutrients;
  source: NutritionSource;
  tacoId?: number;
  usdaId?: number;
  barcode?: string;
  /** A foto não permitiu estimar a porção: o usuário precisa informar os gramas antes de salvar. */
  needsGrams?: boolean;
}

export interface MealNutrition {
  totals: Nutrients;
  sources: NutritionSource[];
}

export const NUTRIENT_KEYS: (keyof Nutrients)[] = ["kcal", "carbs", "sugars", "protein", "fat", "satFat", "fiber", "sodiumMg"];

const round = (k: keyof Nutrients, v: number) => (k === "kcal" || k === "sodiumMg" ? Math.round(v) : Math.round(v * 10) / 10);

/** Nutrientes de uma quantidade, a partir dos valores por 100 g. */
export function scale(per100g: Nutrients, grams: number): Nutrients {
  const out = {} as Nutrients;
  for (const k of NUTRIENT_KEYS) {
    const v = per100g[k];
    (out as any)[k] = v === null || v === undefined ? (k === "kcal" ? 0 : null) : round(k, (v * grams) / 100);
  }
  return out;
}

/** Soma dos itens. Um nutriente fica null só se nenhum item o informar. */
export function sumNutrients(list: Nutrients[]): Nutrients {
  const out = {} as Nutrients;
  for (const k of NUTRIENT_KEYS) {
    const known = list.map((n) => n?.[k]).filter((v): v is number => typeof v === "number");
    (out as any)[k] = known.length ? round(k, known.reduce((a, b) => a + b, 0)) : k === "kcal" ? 0 : null;
  }
  return out;
}

export function summarize(items: NutritionItem[]): MealNutrition {
  return {
    totals: sumNutrients(items.map((i) => i.nutrients)),
    sources: [...new Set(items.map((i) => i.source))],
  };
}

/** O mesmo item com outra quantidade (só quando há valores por 100 g). */
export function withGrams(item: NutritionItem, grams: number): NutritionItem {
  if (!item.per100g) return item;
  const nutrients = scale(item.per100g, grams);
  return { ...item, grams, nutrients, kcal: nutrients.kcal, needsGrams: grams > 0 ? undefined : item.needsGrams };
}

/** Itens que ainda precisam dos gramas (têm valores por 100 g, mas nenhuma porção). */
export function missingGrams(items: NutritionItem[]): NutritionItem[] {
  return items.filter((i) => i.per100g && (i.needsGrams || !i.grams));
}
