// Plano alimentar no app: tipos das respostas da API e conversão de uma refeição do plano
// em registro de refeição (mesmo formato de "Registrar manualmente", com nutrientes da TACO).
import { FOOD_BY_ID } from "@/shared/foods";
import { SLOT_LABEL, type NutritionProfile, type PlanMeal, type Slot, type Targets, type WeekPlan } from "@/shared/mealplan";
import { scale, summarize, type NutritionItem } from "@/shared/nutrition";
import type { MealType } from "@/lib/storage";
import type { MealDraft } from "@/hooks/useCalories";
import { todayKey } from "@/lib/dates";

export type StoredProfile = Omit<NutritionProfile, "weightKg">;

export interface PlanAssessment {
  summary: string;
  tips: string[];
}

export interface ActivePlan {
  id: string;
  createdAt: string;
  updatedAt: string;
  targets: Targets;
  plan: WeekPlan;
  assessment: PlanAssessment | null;
  goal: NutritionProfile["goal"];
  /** dia de hoje no plano (0 = segunda) */
  today: number;
  disclaimer: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  action: { label: string } | null;
  createdAt: string;
}

const SLOT_MEAL_TYPE: Record<Slot, MealType> = {
  cafe: "breakfast",
  lanche_manha: "snack",
  almoco: "lunch",
  lanche: "snack",
  jantar: "dinner",
  ceia: "snack",
};

/** Refeição do plano como registro de hoje (itens com gramas e nutrientes por 100 g). */
export function planMealToDraft(meal: PlanMeal): MealDraft {
  const items: NutritionItem[] = meal.items.map((it) => {
    const food = FOOD_BY_ID.get(it.foodId);
    if (!food) {
      const nutrients = { kcal: it.kcal, carbs: it.carbs, sugars: null, protein: it.protein, fat: it.fat, satFat: null, fiber: it.fiber, sodiumMg: null };
      return { name: it.name, kcal: it.kcal, grams: it.grams, per100g: null, nutrients, source: "manual" };
    }
    const per100g = { ...food.n, sugars: null, satFat: null };
    const nutrients = scale(per100g, it.grams);
    const tacoId = food.source.startsWith("TACO") ? Number(food.source.slice(5)) : undefined;
    return {
      name: food.name,
      kcal: nutrients.kcal,
      grams: it.grams,
      per100g,
      nutrients,
      source: tacoId ? "taco" : "usda",
      ...(tacoId ? { tacoId } : {}),
    };
  });
  const nutrition = summarize(items);
  const name = `${SLOT_LABEL[meal.slot]} do plano`;
  return {
    day: todayKey(),
    eatenAt: new Date().toISOString(),
    mealType: SLOT_MEAL_TYPE[meal.slot],
    name,
    kcal: Math.round(nutrition.totals.kcal),
    photo: null,
    items,
    nutrition,
  };
}

// Plano já carregado, para a conversa abrir sem esperar e o plano refletir o que a conversa mudou
let cached: ActivePlan | null = null;
export const setCachedPlan = (p: ActivePlan | null) => {
  cached = p;
};
export const getCachedPlan = () => cached;

// O questionário pede um plano novo; a tela do plano gera ao ganhar foco
let pendingGenerate = false;
export const requestGenerate = () => {
  pendingGenerate = true;
};
export const takeGenerateRequest = () => {
  const v = pendingGenerate;
  pendingGenerate = false;
  return v;
};
