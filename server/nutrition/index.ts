import taco from "./taco.json";

import { scale, sumNutrients, type Nutrients, type NutritionItem, type NutritionSource } from "../../shared/nutrition";

export { scale, sumNutrients };
export type { Nutrients, NutritionItem, NutritionSource };

// ---------- TACO ----------
type TacoRow = [number, string, string, number, number | null, number | null, number | null, number | null, number | null, number | null];
const ROWS = (taco as unknown as { alimentos: TacoRow[] }).alimentos;

export interface TacoFood { id: number; name: string; group: string; per100g: Nutrients }

function rowToFood(r: TacoRow): TacoFood {
  return {
    id: r[0],
    name: r[1],
    group: r[2],
    per100g: { kcal: r[3], carbs: r[4], sugars: null, protein: r[5], fat: r[6], satFat: r[7], fiber: r[8], sodiumMg: r[9] },
  };
}

const norm = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

const STOP = new Set(["de", "da", "do", "das", "dos", "com", "sem", "e", "a", "o", "em", "ao", "na", "no", "tipo"]);

// Como as pessoas (e a IA) chamam os alimentos x como a TACO escreve
const SYNONYMS: [RegExp, string][] = [
  [/\barroz branco\b/, "arroz tipo 1"],
  [/\bpeito de frango\b/, "frango peito"],
  [/\bfile de frango\b/, "frango peito"],
  [/\bcoxa de frango\b/, "frango coxa"],
  [/\bfeijao preto\b/, "feijao preto"],
  [/\bfeijao\b(?! preto| carioca)/, "feijao carioca"],
  [/\bovo frito\b/, "ovo galinha inteiro frito"],
  [/\bovo cozido\b/, "ovo galinha inteiro cozido"],
  [/\bovos? mexidos?\b/, "ovo galinha inteiro frito"],
  [/\bpao frances\b/, "pao trigo frances"],
  [/\bbatata frita\b/, "batata inglesa frita"],
  [/\bbatata cozida\b/, "batata inglesa cozida"],
  [/\bcarne moida\b/, "carne bovina acem moido cozido"],
  [/\bbife\b/, "carne bovina contra file grelhado"],
  [/\bsalada\b(?! de)/, "alface crespa crua"],
];

const tokens = (s: string) => norm(s).split(" ").filter((t) => t && !STOP.has(t));
const TACO_INDEX = ROWS.map((r) => ({ row: r, toks: new Set(tokens(r[1])), first: tokens(r[1])[0] }));

// plural e gênero não importam: "grelhada" = "grelhado", "crua" = "cru", "batatas" = "batata"
const stem = (t: string) =>
  t.replace(/s$/, "").replace(/(ad|id)a$/, "$1o").replace(/^crua$/, "cru");

// variantes processadas só valem quando o nome pede ("extrato de tomate", "molho")
const PROCESSED = new Set(["extrato", "molho", "pure", "polpa", "doce", "conserva", "enlatado", "desidratado", "po", "industrializado", "instantaneo"].map(stem));

// modo de preparo: muda muito as calorias (macarrão cru 371 kcal, cozido ~100); nunca trocar um pelo outro
const PREP = new Set(["cru", "cozido", "grelhado", "frito", "assado", "refogado", "ensopado", "torrado", "braseado"].map(stem));

function score(qt: string[], et: string[], first: string) {
  const qPrep = qt.filter((t) => PREP.has(t));
  const ePrep = et.filter((t) => PREP.has(t));
  if (qPrep.length && ePrep.length && !qPrep.some((t) => ePrep.includes(t))) return -1;
  const hit = qt.filter((t) => et.includes(t)).length;
  // no máximo uma palavra do nome sem par ("tomate seco" não é "tomate salada")
  if (qt.length - hit > 1 || hit / qt.length < 0.6) return -1;
  const extras = et.filter((t) => !qt.includes(t));
  const processed = extras.filter((t) => PROCESSED.has(t)).length;
  return hit / qt.length - extras.length * 0.03 + (first === qt[0] ? 0.15 : 0) - processed * 0.4;
}

/** Melhor alimento da TACO para um nome, ou null se nenhum for parecido o bastante. */
export function matchTaco(name: string): TacoFood | null {
  let q = norm(name);
  for (const [re, to] of SYNONYMS) q = q.replace(re, to);
  const qt = tokens(q).map(stem);
  if (!qt.length) return null;
  let best: { score: number; row: TacoRow } | null = null;
  for (const e of TACO_INDEX) {
    const et = [...e.toks].map(stem);
    // o alimento principal (primeira palavra do nome) tem que estar na descrição
    if (!et.includes(qt[0])) continue;
    const sc = score(qt, et, stem(e.first));
    if (!best || sc > best.score) best = { score: sc, row: e.row };
  }
  return best && best.score >= 0.5 ? rowToFood(best.row) : null;
}

/** Busca para o usuário trocar um alimento mal identificado. */
export function searchTaco(query: string, limit = 12): TacoFood[] {
  const qt = tokens(query).map(stem);
  if (!qt.length) return [];
  return TACO_INDEX.map((e) => {
    const et = [...e.toks].map(stem);
    const hit = qt.filter((t) => et.some((x) => x.startsWith(t))).length;
    return { e, hit, sc: score(qt, et, stem(e.first)) };
  })
    .filter((x) => x.hit === qt.length)
    .sort((a, b) => b.sc - a.sc)
    .slice(0, limit)
    .map((x) => rowToFood(x.e.row));
}

// ---------- itens ----------
export function tacoItem(food: TacoFood, grams: number, label?: string): NutritionItem {
  const nutrients = scale(food.per100g, grams);
  return { name: label || food.name, kcal: nutrients.kcal, grams, per100g: food.per100g, nutrients, source: "taco", tacoId: food.id };
}

// ---------- Open Food Facts ----------
export interface PackagedProduct {
  barcode: string;
  name: string;
  brand: string | null;
  quantity: string | null;
  servingGrams: number | null;
  per100g: Nutrients;
}

const num = (v: unknown) => {
  const x = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return isFinite(x) ? Math.round(x * 100) / 100 : null;
};

/** Produto pelo código de barras na Open Food Facts; null se não existir ou não tiver calorias. */
export async function productByBarcode(code: string): Promise<PackagedProduct | null> {
  const fields = "code,product_name,product_name_pt,brands,quantity,serving_quantity,nutriments";
  const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=${fields}`, {
    headers: { "User-Agent": "EuMeTreino/1.1 (app de treino e calorias)" },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Open Food Facts ${res.status}`);
  const data = await res.json();
  const p = data?.product;
  const n = p?.nutriments || {};
  let kcal = num(n["energy-kcal_100g"]);
  if (kcal === null && num(n["energy_100g"]) !== null) kcal = Math.round((num(n["energy_100g"]) as number) / 4.184);
  if (!p || kcal === null) return null;
  const sodium = num(n.sodium_100g);
  return {
    barcode: String(p.code || code),
    name: String(p.product_name_pt || p.product_name || "Produto"),
    brand: p.brands ? String(p.brands).split(",")[0].trim() : null,
    quantity: p.quantity ? String(p.quantity) : null,
    servingGrams: num(p.serving_quantity),
    per100g: {
      kcal,
      carbs: num(n.carbohydrates_100g),
      sugars: num(n.sugars_100g),
      protein: num(n.proteins_100g),
      fat: num(n.fat_100g),
      satFat: num(n["saturated-fat_100g"]),
      fiber: num(n.fiber_100g),
      sodiumMg: sodium === null ? null : Math.round(sodium * 1000),
    },
  };
}

export function packagedItem(p: PackagedProduct, grams: number): NutritionItem {
  const nutrients = scale(p.per100g, grams);
  return {
    name: [p.name, p.brand].filter(Boolean).join(" · "),
    kcal: nutrients.kcal,
    grams,
    per100g: p.per100g,
    nutrients,
    source: "rotulo_off",
    barcode: p.barcode,
  };
}
