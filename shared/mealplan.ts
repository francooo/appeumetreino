// Motor do plano alimentar: necessidade calórica, bloqueios de segurança e cardápio da semana.
// Funções puras (sem banco, sem IA). Todos os números do plano saem daqui e de shared/foods.ts.
// A assistente de IA só explica e pede ajustes; nunca escreve gramas nem calorias.
import { FOODS, FOOD_BY_ID, type Food, type FoodRole } from "./foods";

// ---------- perfil ----------
export type Goal = "perder" | "manter" | "ganhar";
export type Sex = "f" | "m";
export type Activity = "sedentario" | "leve" | "moderado" | "intenso" | "muito_intenso";
export type Budget = "economico" | "medio" | "livre";
export type Prep = "rapido" | "normal" | "livre";

export interface NutritionProfile {
  goal: Goal;
  sex: Sex;
  birthYear: number;
  heightCm: number;
  weightKg: number;
  targetKg: number | null;
  activity: Activity;
  mealsPerDay: number; // 3 a 6
  pregnant: boolean; // gestante ou amamentando
  conditions: string[];
  restrictions: string[]; // vegetariano | vegano | sem_lactose | sem_gluten
  allergies: string[]; // amendoim | castanhas | peixe | frutos_do_mar | ovo | leite | soja | trigo
  budget: Budget;
  prep: Prep;
  liked: string[]; // ids de shared/foods.ts
  disliked: string[];
}

export const ACTIVITY_FACTOR: Record<Activity, number> = {
  sedentario: 1.2,
  leve: 1.375,
  moderado: 1.55,
  intenso: 1.725,
  muito_intenso: 1.9,
};

export const ACTIVITY_LABEL: Record<Activity, string> = {
  sedentario: "Sedentário (pouco ou nenhum exercício)",
  leve: "Leve (1 a 3 treinos por semana)",
  moderado: "Moderado (3 a 5 treinos por semana)",
  intenso: "Intenso (6 ou 7 treinos por semana)",
  muito_intenso: "Muito intenso (treino pesado diário ou trabalho físico)",
};

export const CONDITIONS: { id: string; label: string; block: boolean }[] = [
  { id: "hipertensao", label: "Pressão alta", block: false },
  { id: "colesterol_alto", label: "Colesterol ou triglicerídeos altos", block: false },
  { id: "diabetes_sem_insulina", label: "Diabetes tipo 2 (sem insulina)", block: false },
  { id: "diabetes_insulina", label: "Diabetes com uso de insulina", block: true },
  { id: "doenca_renal", label: "Doença renal", block: true },
  { id: "transtorno_alimentar", label: "Transtorno alimentar (atual ou passado)", block: true },
  { id: "bariatrica", label: "Cirurgia bariátrica", block: true },
];

export const RESTRICTIONS = [
  { id: "vegetariano", label: "Vegetariano" },
  { id: "vegano", label: "Vegano" },
  { id: "sem_lactose", label: "Sem lactose" },
  { id: "sem_gluten", label: "Sem glúten" },
];

export const ALLERGIES = [
  { id: "amendoim", label: "Amendoim" },
  { id: "castanhas", label: "Castanhas e nozes" },
  { id: "peixe", label: "Peixe" },
  { id: "frutos_do_mar", label: "Frutos do mar" },
  { id: "ovo", label: "Ovo" },
  { id: "leite", label: "Leite (proteína do leite)" },
  { id: "soja", label: "Soja" },
  { id: "trigo", label: "Trigo" },
];

export const DISCLAIMER =
  "Sugestão educativa gerada por IA a partir das suas respostas. Não substitui consulta com nutricionista.";

// ---------- necessidade calórica ----------
export interface Targets {
  bmr: number;
  tdee: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  bmi: number;
  /** kg por semana (negativo = perda) */
  weeklyChangeKg: number;
  /** semanas até o peso desejado [mín, máx], ou null */
  etaWeeks: [number, number] | null;
}

export const ageOf = (birthYear: number, now = new Date()) => now.getFullYear() - birthYear;
export const bmiOf = (kg: number, cm: number) => kg / Math.pow(cm / 100, 2);

/** Gasto basal (Mifflin-St Jeor). */
export function bmrOf(sex: Sex, kg: number, cm: number, age: number): number {
  return 10 * kg + 6.25 * cm - 5 * age + (sex === "m" ? 5 : -161);
}

const KCAL_PER_KG = 7700;

export function computeTargets(p: NutritionProfile, now = new Date()): Targets {
  const age = ageOf(p.birthYear, now);
  const bmr = bmrOf(p.sex, p.weightKg, p.heightCm, age);
  const tdee = bmr * ACTIVITY_FACTOR[p.activity];
  const floor = p.sex === "f" ? 1200 : 1500;
  let kcal = tdee;
  if (p.goal === "perder") {
    // −20%, sem passar de ~1% do peso por semana e sem ficar abaixo do piso
    const maxDeficit = (0.01 * p.weightKg * KCAL_PER_KG) / 7;
    const deficit = Math.min(tdee * 0.2, maxDeficit);
    kcal = Math.max(floor, tdee - deficit);
  } else if (p.goal === "ganhar") {
    kcal = tdee * 1.12;
  }
  kcal = Math.round(kcal / 10) * 10;

  // proteína por kg do peso de referência (com sobrepeso, o peso de IMC 25), limitada a 35% das calorias
  const protPerKg = p.goal === "manter" ? 1.4 : 1.8;
  const refKg = Math.min(p.weightKg, 25 * Math.pow(p.heightCm / 100, 2));
  const protein = Math.round(Math.min(protPerKg * refKg, (kcal * 0.35) / 4));
  const fat = Math.round((kcal * 0.27) / 9);
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  const weeklyChangeKg = Math.round((((kcal - tdee) * 7) / KCAL_PER_KG) * 100) / 100;

  let etaWeeks: [number, number] | null = null;
  if (p.targetKg && weeklyChangeKg !== 0) {
    const diff = p.targetKg - p.weightKg;
    if (Math.sign(diff) === Math.sign(weeklyChangeKg)) {
      const w = Math.abs(diff / weeklyChangeKg);
      // o ritmo real varia: faixa de -15% a +40%
      etaWeeks = [Math.max(1, Math.round(w * 0.85)), Math.max(1, Math.round(w * 1.4))];
    }
  }
  return {
    bmr: Math.round(bmr),
    tdee: Math.round(tdee),
    kcal,
    protein,
    carbs,
    fat,
    fiber: 25,
    bmi: Math.round(bmiOf(p.weightKg, p.heightCm) * 10) / 10,
    weeklyChangeKg,
    etaWeeks,
  };
}

// ---------- segurança ----------
export interface Assessment {
  blocked: string | null;
  warnings: string[];
}

export function assessSafety(p: NutritionProfile, now = new Date()): Assessment {
  const age = ageOf(p.birthYear, now);
  const bmi = bmiOf(p.weightKg, p.heightCm);
  const warnings: string[] = [];
  const pro = "Procure um(a) nutricionista ou médico(a) para um plano feito para você.";
  if (age < 18) return { blocked: `Planos automáticos são só para maiores de 18 anos. ${pro}`, warnings };
  if (p.pregnant) return { blocked: `Na gestação e na amamentação a alimentação precisa de acompanhamento profissional. ${pro}`, warnings };
  const blocking = CONDITIONS.filter((c) => c.block && p.conditions.includes(c.id));
  if (blocking.length) {
    return {
      blocked: `Com ${blocking.map((c) => c.label.toLowerCase()).join(" e ")}, a alimentação precisa ser ajustada por um profissional. ${pro}`,
      warnings,
    };
  }
  if (p.goal === "perder" && bmi < 18.5) {
    return { blocked: `Seu IMC (${bmi.toFixed(1)}) já está abaixo do recomendado, então não montamos plano para perder peso. ${pro}`, warnings };
  }
  if (p.targetKg && bmiOf(p.targetKg, p.heightCm) < 18.5) {
    return {
      blocked: `O peso desejado (${p.targetKg} kg) fica abaixo do saudável para sua altura. Escolha um peso com IMC a partir de 18,5 ou ${pro.toLowerCase()}`,
      warnings,
    };
  }
  if (age >= 65) warnings.push("Acima de 65 anos, vale confirmar o plano com um profissional.");
  if (p.conditions.includes("hipertensao")) warnings.push("Pressão alta: o plano evita alimentos com muito sódio. Use pouco sal no preparo.");
  if (p.conditions.includes("diabetes_sem_insulina"))
    warnings.push("Diabetes: prefira as versões integrais e mantenha o acompanhamento médico. Não mude remédios por conta própria.");
  if (p.conditions.includes("colesterol_alto")) warnings.push("Colesterol alto: prefira peixes, frango e azeite e evite frituras.");
  if (p.goal === "ganhar" && bmi >= 30) warnings.push("Seu IMC está acima de 30. Ganho de peso deve ser acompanhado por um profissional.");
  return { blocked: null, warnings };
}

// ---------- cardápio ----------
export type Slot = "cafe" | "lanche_manha" | "almoco" | "lanche" | "jantar" | "ceia";

export const SLOT_LABEL: Record<Slot, string> = {
  cafe: "Café da manhã",
  lanche_manha: "Lanche da manhã",
  almoco: "Almoço",
  lanche: "Lanche da tarde",
  jantar: "Jantar",
  ceia: "Ceia",
};

// divisão das calorias e da proteína do dia pelas refeições
const SPLITS: Record<number, [Slot, number, number][]> = {
  3: [["cafe", 0.3, 0.25], ["almoco", 0.4, 0.4], ["jantar", 0.3, 0.35]],
  4: [["cafe", 0.25, 0.2], ["almoco", 0.35, 0.35], ["lanche", 0.1, 0.1], ["jantar", 0.3, 0.35]],
  5: [["cafe", 0.2, 0.2], ["lanche_manha", 0.1, 0.05], ["almoco", 0.3, 0.3], ["lanche", 0.1, 0.1], ["jantar", 0.3, 0.35]],
  6: [["cafe", 0.2, 0.15], ["lanche_manha", 0.08, 0.05], ["almoco", 0.3, 0.3], ["lanche", 0.1, 0.1], ["jantar", 0.25, 0.3], ["ceia", 0.07, 0.1]],
};

export const WEEKDAYS = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];

export interface PlanSwap {
  foodId: string;
  name: string;
  grams: number;
  measure: string;
  kcal: number;
  protein: number;
}

export interface PlanItem {
  foodId: string;
  name: string;
  role: FoodRole;
  grams: number;
  measure: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  swaps: PlanSwap[];
}

export interface Totals {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
}

export interface PlanMeal {
  slot: Slot;
  label: string;
  items: PlanItem[];
  totals: Totals;
}

export interface PlanDay {
  index: number; // 0 = segunda
  label: string;
  meals: PlanMeal[];
  totals: Totals;
}

export interface WeekPlan {
  days: PlanDay[];
  warnings: string[];
}

// sorteio determinístico (mesma semente, mesmo plano)
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const r1 = (n: number) => Math.round(n * 10) / 10;

function fraction(n: number): string {
  const whole = Math.floor(n);
  const half = n - whole >= 0.5;
  if (whole === 0) return half ? "½" : "0";
  return half ? `${whole} ½` : `${whole}`;
}

/** "2 colheres de servir (50 g)" */
export function measureOf(food: Food, grams: number): string {
  const units = Math.round((grams / food.unit.g) * 2) / 2;
  if (units <= 0) return `${grams} g`;
  const label = units > 1 ? food.unit.p : food.unit.s;
  return `${fraction(units)} ${label} (${grams} g)`;
}

function nutrientsOf(food: Food, grams: number) {
  const f = grams / 100;
  return {
    kcal: Math.round(food.n.kcal * f),
    protein: r1(food.n.protein * f),
    carbs: r1(food.n.carbs * f),
    fat: r1(food.n.fat * f),
    fiber: r1(food.n.fiber * f),
  };
}

// metas altas (ganho de peso, atletas): porções máximas maiores, proporcionais à meta
let maxScale = 1;
// as porções máximas do catálogo cabem numa refeição de ~800 kcal; refeições maiores ampliam o limite
const scaleFor = (kcal: number, meals = 4) => Math.min(2.2, Math.max(1, kcal / 2400, (kcal * (meals <= 3 ? 0.4 : 0.35)) / 800));

function roundGrams(food: Food, grams: number): number {
  if (food.step === 0 || food.min === food.max) return food.min;
  const g = Math.round(grams / food.step) * food.step;
  const max = Math.round((food.max * maxScale) / food.step) * food.step;
  return Math.min(max, Math.max(food.min, g));
}

function makeItem(food: Food, grams: number, role: FoodRole): PlanItem {
  const g = roundGrams(food, grams);
  return { foodId: food.id, name: food.name, role, grams: g, measure: measureOf(food, g), ...nutrientsOf(food, g), swaps: [] };
}

function sumTotals(items: { kcal: number; protein: number; carbs: number; fat: number; fiber: number }[]): Totals {
  const t = items.reduce(
    (a, i) => ({ kcal: a.kcal + i.kcal, protein: a.protein + i.protein, carbs: a.carbs + i.carbs, fat: a.fat + i.fat, fiber: a.fiber + i.fiber }),
    { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 },
  );
  return { kcal: Math.round(t.kcal), protein: r1(t.protein), carbs: r1(t.carbs), fat: r1(t.fat), fiber: r1(t.fiber) };
}

// ---------- quais alimentos a pessoa pode comer ----------
const BUDGET_MAX: Record<Budget, number> = { economico: 1, medio: 2, livre: 3 };
const PREP_MAX: Record<Prep, number> = { rapido: 2, normal: 3, livre: 3 };

/** Alimento proibido por restrição, alergia, "não como" ou pressão alta (sódio). */
export function isExcluded(food: Food, p: NutritionProfile): boolean {
  if (p.disliked.includes(food.id)) return true;
  if (food.allergens.some((a) => p.allergies.includes(a))) return true;
  const r = p.restrictions;
  if ((r.includes("vegetariano") || r.includes("vegano")) && food.tags.some((t) => t === "meat" || t === "fish" || t === "seafood")) return true;
  if (r.includes("vegano") && food.tags.some((t) => t === "egg" || t === "dairy")) return true;
  if (r.includes("sem_lactose") && food.tags.includes("lactose")) return true;
  if (r.includes("sem_gluten") && food.tags.includes("gluten")) return true;
  if (p.conditions.includes("hipertensao") && food.n.sodiumMg > 400) return true;
  return false;
}

interface Pools {
  liked: Map<FoodRole, Food[]>;
  neutral: Map<FoodRole, Food[]>;
}

function buildPools(p: NutritionProfile): Pools {
  const liked = new Map<FoodRole, Food[]>();
  const neutral = new Map<FoodRole, Food[]>();
  const likedSet = new Set(p.liked);
  for (const f of FOODS) {
    if (isExcluded(f, p)) continue;
    const affordable = f.cost <= BUDGET_MAX[p.budget] && f.prep <= PREP_MAX[p.prep];
    for (const role of f.roles) {
      if (likedSet.has(f.id)) liked.set(role, [...(liked.get(role) || []), f]);
      // neutro: não marcado; respeita orçamento e preparo (o que a pessoa marcou "gosto" entra mesmo se for caro)
      else if (affordable) neutral.set(role, [...(neutral.get(role) || []), f]);
    }
  }
  return { liked, neutral };
}

const ROLE_LABEL: Record<FoodRole, string> = {
  carb: "arroz, batatas ou massas",
  bcarb: "pães, tapioca ou cuscuz",
  protein: "carnes, peixes, ovos ou tofu",
  bprotein: "ovos, leite, iogurte ou queijos",
  legume: "feijões",
  veg_raw: "verduras para salada",
  veg_cooked: "legumes cozidos",
  fruit: "frutas",
  fat: "azeite",
  bfat: "manteiga",
  nuts: "castanhas",
};

// ---------- montagem ----------
interface Picker {
  pick(role: FoodRole, avoid: string[]): Food | null;
  candidates(role: FoodRole): Food[];
  warnings: Set<string>;
}

function makePicker(p: NutritionProfile, rand: () => number): Picker {
  const pools = buildPools(p);
  const warnings = new Set<string>();
  const candidates = (role: FoodRole) => {
    const liked = pools.liked.get(role) || [];
    return liked.length ? liked : pools.neutral.get(role) || [];
  };
  return {
    warnings,
    candidates,
    pick(role, avoid) {
      // o que a pessoa marcou como "gosto" manda; sem nenhum marcado no papel, usa opções comuns
      const liked = pools.liked.get(role) || [];
      const neutral = pools.neutral.get(role) || [];
      const list = liked.length ? liked : neutral;
      const main = ["carb", "bcarb", "protein", "bprotein", "fruit"].includes(role);
      if (!liked.length && neutral.length && main) {
        warnings.add(`Você não marcou ${ROLE_LABEL[role]} de que gosta; escolhemos opções comuns. Marque mais para variar.`);
      }
      if (liked.length > 0 && liked.length < 3 && role === "protein") {
        warnings.add("Você marcou poucas proteínas, então elas se repetem na semana. Marque mais para variar.");
      }
      if (!list.length) return null;
      // evita os últimos usados; com poucas opções, evita ao menos o último
      const fresh = list.filter((f) => !avoid.includes(f.id));
      const notLast = list.filter((f) => f.id !== avoid[0]);
      const from = fresh.length ? fresh : notLast.length ? notLast : list;
      // preferidos têm o dobro de chance
      // preferidos pesam o dobro; proteína principal pouco proteica (ex.: tofu da TACO, 6,6 g) pesa menos
      const weights = from.map((f) => (p.liked.includes(f.id) ? 2 : 1) * (role === "protein" && f.n.protein < 10 ? 0.4 : 1));
      let x = rand() * weights.reduce((a, b) => a + b, 0);
      for (let i = 0; i < from.length; i++) {
        x -= weights[i];
        if (x <= 0) return from[i];
      }
      return from[from.length - 1];
    },
  };
}

interface Slotted {
  role: FoodRole;
  food: Food;
  flex: "carb" | "protein" | "kcal" | null; // o que esta porção ajusta
}

function templateFor(slot: Slot, dayIndex: number, picker: Picker, recent: Map<string, string[]>, rich: boolean): Slotted[] {
  const out: Slotted[] = [];
  const take = (role: FoodRole, flex: Slotted["flex"], key = `${slot}:${role}`) => {
    const avoid = recent.get(key) || [];
    const food = picker.pick(role, avoid);
    if (!food) return false;
    out.push({ role, food, flex });
    recent.set(key, [food.id, ...avoid].slice(0, 2));
    return true;
  };
  if (slot === "cafe") {
    take("bcarb", "carb");
    take("bprotein", "protein");
    take("fruit", null);
    if (rich) take("bfat", null);
  } else if (slot === "almoco" || slot === "jantar") {
    // a mesma proteína não se repete na mesma refeição em dias seguidos nem no almoço e jantar do mesmo dia
    const sameSlot = recent.get(`prot:${slot}`) || [];
    const today = recent.get(`prot:day${dayIndex}`) || [];
    const avoidProt = [...sameSlot.slice(0, 1), ...today, ...sameSlot.slice(1)];
    const prot = picker.pick("protein", avoidProt);
    if (prot) {
      out.push({ role: "protein", food: prot, flex: "protein" });
      recent.set(`prot:${slot}`, [prot.id, ...sameSlot].slice(0, 2));
      recent.set(`prot:day${dayIndex}`, [...today, prot.id]);
    } else {
      // sem proteína principal possível (ex.: vegano sem soja): ovo/queijo/tofu de café entram aqui
      take("bprotein", "protein", "main:bprotein");
    }
    take("carb", "carb");
    // feijão todo dia no almoço; no jantar, dia sim, dia não
    if (slot === "almoco" || dayIndex % 2 === 0) take("legume", null);
    take("veg_raw", null);
    take("veg_cooked", null);
    take("fat", null);
  } else if (slot === "lanche" || slot === "lanche_manha") {
    take("fruit", null);
    // alterna entre laticínio/ovo e castanhas
    if (rich) {
      // meta alta (ganho de peso): laticínio/ovo e castanhas
      take("bprotein", "kcal");
      take("nuts", "kcal");
    } else if ((dayIndex + (slot === "lanche" ? 0 : 1)) % 2 === 0) take("bprotein", "kcal") || take("nuts", "kcal");
    else take("nuts", "kcal") || take("bprotein", "kcal");
  } else if (slot === "ceia") {
    take("bprotein", "kcal") || take("fruit", null);
  }
  return out;
}

/** Porções da refeição: fixas primeiro; proteína e carboidrato resolvem calorias e proteína da refeição. */
function fitMeal(slots: Slotted[], kcal: number, protein: number): PlanItem[] {
  const fixed = slots.filter((s) => !s.flex);
  const items = new Map<Slotted, PlanItem>();
  const portion = (f: Food) => (f.step === 0 || f.min === f.max ? f.min : Math.max(f.min, Math.min(f.max, f.unit.g)));
  for (const s of fixed) items.set(s, makeItem(s.food, portion(s.food), s.role));
  const fixedKcal = [...items.values()].reduce((a, i) => a + i.kcal, 0);
  const fixedProt = [...items.values()].reduce((a, i) => a + i.protein, 0);
  let k = Math.max(0, kcal - fixedKcal);
  let pr = Math.max(0, protein - fixedProt);

  const prot = slots.find((s) => s.flex === "protein");
  const carb = slots.find((s) => s.flex === "carb");
  const free = slots.filter((s) => s.flex === "kcal");

  if (prot && carb) {
    // 2 equações: kcal e proteína
    const pk = prot.food.n.kcal / 100, pp = prot.food.n.protein / 100;
    const ck = carb.food.n.kcal / 100, cp = carb.food.n.protein / 100;
    const det = pk * cp - ck * pp;
    let gp: number, gc: number;
    if (Math.abs(det) > 1e-6) {
      gp = (k * cp - ck * pr) / det;
      gc = (pk * pr - pp * k) / det;
    } else {
      gp = -1;
      gc = -1;
    }
    if (!(gp > 0 && gc > 0)) {
      gp = pp > 0 ? pr / pp : prot.food.unit.g;
      gc = Math.max(0, (k - gp * pk) / ck);
    }
    const ip = makeItem(prot.food, gp, prot.role);
    const ic = makeItem(carb.food, Math.max(0, (k - ip.kcal) / ck), carb.role);
    items.set(prot, ip);
    items.set(carb, ic);
  } else if (prot) {
    items.set(prot, makeItem(prot.food, prot.food.n.protein > 0 ? pr / (prot.food.n.protein / 100) : k / (prot.food.n.kcal / 100), prot.role));
  } else if (carb) {
    items.set(carb, makeItem(carb.food, k / (carb.food.n.kcal / 100), carb.role));
  }
  if (free.length) {
    // calorias que sobram, divididas entre os itens livres (ex.: iogurte e castanhas no lanche)
    const used = [...items.values()].reduce((a, i) => a + i.kcal, 0);
    const each = Math.max(0, kcal - used) / free.length;
    for (const f of free) items.set(f, makeItem(f.food, each / (f.food.n.kcal / 100), f.role));
  }
  // mantém a ordem do molde
  return slots.map((s) => items.get(s)!).filter(Boolean);
}

function swapsFor(item: PlanItem, picker: Picker): PlanSwap[] {
  const food = FOOD_BY_ID.get(item.foodId)!;
  return picker
    .candidates(item.role)
    .filter((f) => f.id !== food.id)
    .map((f) => {
      const fixed = f.step === 0 || f.min === f.max;
      const g = fixed ? f.min : roundGrams(f, f.n.kcal > 0 ? (item.kcal / f.n.kcal) * 100 : f.unit.g);
      const n = nutrientsOf(f, g);
      return { foodId: f.id, name: f.name, grams: g, measure: measureOf(f, g), kcal: n.kcal, protein: n.protein, diff: Math.abs(n.kcal - item.kcal) };
    })
    .sort((a, b) => a.diff - b.diff)
    .slice(0, 2)
    .map(({ diff, ...s }) => s);
}

function adjustDay(meals: PlanMeal[], t: Targets) {
  const snackFlex = () =>
    meals
      .filter((m) => m.slot === "lanche" || m.slot === "lanche_manha" || m.slot === "ceia")
      .flatMap((m) => m.items.filter((i) => i.role === "nuts" || i.role === "bprotein"));
  // corrige o dia: carboidratos das refeições principais para fechar as calorias (±4%)
  const flexCarbs = () =>
    meals.filter((m) => m.slot === "almoco" || m.slot === "jantar" || m.slot === "cafe").flatMap((m) => m.items.filter((i) => i.role === "carb" || i.role === "bcarb"));
  const flexProts = () =>
    meals
      .filter((m) => m.slot === "almoco" || m.slot === "jantar" || m.slot === "cafe")
      .flatMap((m) => m.items.filter((i) => i.role === "protein" || i.role === "bprotein"));
  const fats = () => meals.flatMap((m) => m.items.filter((i) => i.role === "fat"));
  const resize = (it: PlanItem, delta: number) => {
    const f = FOOD_BY_ID.get(it.foodId)!;
    if (f.step === 0 || f.min === f.max) return false;
    const g = roundGrams(f, it.grams + delta * f.step);
    if (g === it.grams) return false;
    Object.assign(it, { grams: g, measure: measureOf(f, g), ...nutrientsOf(f, g) });
    return true;
  };
  const total = () => sumTotals(meals.flatMap((m) => m.items));
  for (let i = 0; i < 200; i++) {
    const d = total();
    if (d.protein < t.protein * 0.92) {
      const it = flexProts().sort((a, b) => a.grams - b.grams)[0];
      if (it && resize(it, 1)) continue;
    }
    const diff = d.kcal - t.kcal;
    if (Math.abs(diff) <= t.kcal * 0.04) break;
    const dir = diff > 0 ? -1 : 1;
    const carbs = flexCarbs().sort((a, b) => (diff > 0 ? b.grams - a.grams : a.grams - b.grams));
    if (carbs.some((c) => resize(c, dir))) continue;
    // carboidratos no limite: ajusta os lanches e, faltando calorias, a proteína (até 130% da meta)
    if (snackFlex().some((c) => resize(c, dir))) continue;
    if (dir > 0 && d.protein < t.protein * 1.3 && flexProts().some((c) => resize(c, 1))) continue;
    if (dir > 0 && fats().some((c) => resize(c, 1))) continue;
    if (dir < 0 && d.protein > t.protein * 1.1 && flexProts().some((c) => resize(c, -1))) continue;
    break;
  }
  for (const m of meals) m.totals = sumTotals(m.items);
}

/** Cardápio de segunda a domingo. Mesma semente e mesmo perfil geram o mesmo plano. */
export function buildWeekPlan(p: NutritionProfile, t: Targets, seed: number): WeekPlan {
  maxScale = scaleFor(t.kcal, p.mealsPerDay);
  const rand = rng(seed);
  const picker = makePicker(p, rand);
  const split = SPLITS[Math.min(6, Math.max(3, p.mealsPerDay))];
  const recent = new Map<string, string[]>();
  const days: PlanDay[] = [];
  for (let d = 0; d < 7; d++) {
    const meals: PlanMeal[] = split.map(([slot, kShare, pShare]) => {
      const slots = templateFor(slot, d, picker, recent, t.kcal >= 2500);
      const items = fitMeal(slots, t.kcal * kShare, t.protein * pShare);
      return { slot, label: SLOT_LABEL[slot], items, totals: sumTotals(items) };
    });
    adjustDay(meals, t);
    // ainda faltando calorias com as porções no limite: complementos (feijão, castanhas, manteiga, fruta)
    for (let round = 0; round < 3 && sumTotals(meals.flatMap((m) => m.items)).kcal < t.kcal * 0.95; round++) {
      let added = false;
      for (const m of meals) {
        const has = (role: FoodRole) => m.items.some((i) => i.role === role);
        const add = (role: FoodRole) => {
          const f = picker.pick(role, m.items.map((i) => i.foodId));
          if (!f) return;
          const g = f.step === 0 || f.min === f.max ? f.min : Math.max(f.min, Math.min(f.max, f.unit.g * 2));
          m.items.push(makeItem(f, g, role));
          added = true;
        };
        if ((m.slot === "almoco" || m.slot === "jantar") && !has("legume")) add("legume");
        else if (m.slot === "cafe" && !has("bfat")) add("bfat");
        else if (!has("nuts") && round > 0) add("nuts");
        else if (round > 1) add("fruit");
      }
      if (!added) break;
      adjustDay(meals, t);
    }
    for (const m of meals) for (const it of m.items) it.swaps = swapsFor(it, picker);
    days.push({ index: d, label: WEEKDAYS[d], meals, totals: sumTotals(meals.flatMap((m) => m.items)) });
  }
  if (days.some((d) => Math.abs(d.totals.kcal - t.kcal) > t.kcal * 0.06)) {
    picker.warnings.add("Com os alimentos escolhidos, alguns dias ficaram longe da meta de calorias. Marque mais alimentos de que gosta para equilibrar.");
  }
  if (p.restrictions.includes("vegano")) {
    const low = days.some((d) => d.totals.protein < t.protein * 0.85);
    if (low) picker.warnings.add("Na alimentação vegana, a proteína pode ficar abaixo da meta. Vale ter orientação profissional.");
  }
  return { days, warnings: [...picker.warnings] };
}

/** Recalcula os totais depois de uma troca. */
export function retotal(plan: WeekPlan): WeekPlan {
  for (const d of plan.days) {
    for (const m of d.meals) m.totals = sumTotals(m.items);
    d.totals = sumTotals(d.meals.flatMap((m) => m.items));
  }
  return plan;
}

/** Troca um item por outro alimento (do mesmo papel), mantendo as calorias do item. */
export function swapItem(plan: WeekPlan, p: NutritionProfile, day: number, slot: Slot, itemIndex: number, foodId: string): WeekPlan | null {
  const meal = plan.days[day]?.meals.find((m) => m.slot === slot);
  const item = meal?.items[itemIndex];
  const food = FOOD_BY_ID.get(foodId);
  if (!meal || !item || !food) return null;
  if (!food.roles.includes(item.role) || isExcluded(food, p)) return null;
  const fixed = food.step === 0 || food.min === food.max;
  maxScale = scaleFor(plan.days[day].totals.kcal);
  const g = fixed ? food.min : roundGrams(food, food.n.kcal > 0 ? (item.kcal / food.n.kcal) * 100 : food.unit.g);
  const picker = makePicker(p, rng(1));
  const next = makeItem(food, g, item.role);
  next.swaps = swapsFor(next, picker);
  meal.items[itemIndex] = next;
  return retotal(plan);
}

/** Refaz um dia (semente nova só para ele). */
export function regenerateDay(plan: WeekPlan, p: NutritionProfile, t: Targets, day: number, seed: number): WeekPlan {
  const fresh = buildWeekPlan(p, t, seed);
  plan.days[day] = { ...fresh.days[day], index: day, label: WEEKDAYS[day] };
  return plan;
}
