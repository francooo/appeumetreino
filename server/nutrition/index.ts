import taco from "./taco.json";
import usda from "./usda.json";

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
  [/\b(mussarela|muzzarela|mucarela|mozzarella)\b/, "mozarela"],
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

// ---------- USDA (SR Legacy) ----------
// Complementa a TACO com o que ela não tem (macarrão cozido, queijos, tomate seco...). Nomes em inglês.

type UsdaRow = [number, string, string, number, number | null, number | null, number | null, number | null, number | null, number | null, number | null];
const USDA_ROWS = (usda as unknown as { alimentos: UsdaRow[] }).alimentos;

export interface UsdaFood { id: number; name: string; group: string; per100g: Nutrients }

function usdaToFood(r: UsdaRow): UsdaFood {
  return {
    id: r[0],
    name: r[1],
    group: r[2],
    per100g: { kcal: r[3], carbs: r[4], sugars: r[5], protein: r[6], fat: r[7], satFat: r[8], fiber: r[9], sodiumMg: r[10] },
  };
}

const EN_STOP = new Set(["with", "and", "or", "of", "the", "in", "without", "added", "a", "an", "for", "from", "to", "all", "type", "regular", "commercial"]);

// cozimento úmido conta como "cooked"; os outros preparos não se trocam entre si
const EN_PREP: Record<string, string> = {
  raw: "raw", cooked: "cooked", boiled: "cooked", steamed: "cooked", stewed: "cooked", simmered: "cooked", braised: "cooked",
  poached: "cooked", microwaved: "cooked", grilled: "grilled", broiled: "grilled", fried: "fried", roasted: "roasted",
  baked: "roasted", scrambled: "fried", toasted: "toasted", dried: "dried",
};
// variantes que mudam muito as calorias: só valem quando o nome pede
const EN_PROCESSED = new Set(
  ["canned", "sauce", "juice", "powder", "dehydrated", "mix", "flavored", "sweetened", "babyfood", "frozen", "concentrate",
   "imitation", "substitute", "low", "reduced", "nonfat", "lowfat", "skim", "light", "lite", "part", "free", "bar", "coated"],
);
// detalhes que não mudam o alimento ("with added vitamin D", "3.25% milkfat", "enriched")
const EN_NEUTRAL = new Set(["vitamin", "d", "a", "c", "fortified", "unfortified", "enriched", "unenriched", "salt", "milkfat", "fluid", "drained", "solid", "prepared", "plain", "unprepared", "fresh", "ready", "eat", "style", "made", "home", "includes", "usda", "commodity"]);

const enStem = (t: string) => (t.length > 3 ? t.replace(/ies$/, "y").replace(/oes$/, "o").replace(/([^s])s$/, "$1") : t);
const enTokens = (s: string) =>
  s.toLowerCase().replace(/[^a-z -]+/g, " ").replace(/-/g, " ").split(/\s+/).filter((t) => t.length > 1 && !EN_STOP.has(t)).map(enStem);

// Na USDA o alimento vem antes da 1ª vírgula ("Milk, whole", "Tofu, raw"); o resto são variantes.
// Algumas descrições começam pela categoria ("Fish, tuna", "Crustaceans, shrimp"): aí o alimento é o 2º trecho.
const CATEGORY_HEADS = new Set(["fish", "crustacean", "mollusk", "cereal", "beverage", "alcoholic beverage", "candy", "snack", "spice", "game meat", "nut", "seed"]);
const USDA_INDEX = USDA_ROWS.map((r) => {
  const segs = r[1].split(",").map(enTokens).filter((t) => t.length);
  if (segs.length > 1 && CATEGORY_HEADS.has(segs[0].join(" "))) segs.shift();
  // marcas e redes (PIZZA HUT, McDONALD'S) e pratos de restaurante: só quando nada genérico servir
  const branded = /\b[A-Z]{3,}\b/.test(r[1]) || /^(Fast foods|Restaurant)/.test(r[1]);
  return { row: r, toks: segs.flat(), head: segs[0] || [], segs, branded };
});

type UsdaEntry = (typeof USDA_INDEX)[number];

function enScore(qt: string[], e: UsdaEntry) {
  const et = e.toks;
  const qPrep = qt.map((t) => EN_PREP[t]).filter(Boolean);
  const ePrep = et.map((t) => EN_PREP[t]).filter(Boolean);
  if (qPrep.length && ePrep.length && !qPrep.some((t) => ePrep.includes(t))) return -1;
  const hit = qt.filter((t) => et.includes(t)).length;
  if (qt.length - hit > 1 || hit / qt.length < 0.6) return -1;
  let sc = hit / qt.length;
  // o alimento principal tem que estar no começo da descrição
  sc += e.head.includes(qt[0]) ? 0.2 : -0.3;
  // palavra a mais no nome do alimento muda o alimento ("Tofu yogurt" não é tofu)
  sc -= e.head.filter((t) => !qt.includes(t)).length * 0.25;
  // variantes: quanto mais cedo aparecem as palavras pedidas, melhor ("Milk, whole" > "Milk, buttermilk, fluid, whole")
  const rest = e.segs.slice(1);
  qt.slice(1).forEach((t) => {
    const i = rest.findIndex((s) => s.includes(t));
    if (i >= 0) sc -= i * 0.04;
  });
  const extras = et.filter((t) => !qt.includes(t) && !EN_NEUTRAL.has(t) && !EN_PREP[t]);
  sc -= extras.length * 0.02;
  sc -= extras.filter((t) => EN_PROCESSED.has(t)).length * 0.4;
  // pediu um preparo e a descrição não diz: pode ser o cru
  if (qPrep.length && !ePrep.length) sc -= 0.3;
  // não pediu preparo: prefere o cru / sem preparo ("Tofu, raw" antes de "Tofu, fried")
  if (!qPrep.length && ePrep.some((p) => p !== "raw")) sc -= 0.15;
  if (e.branded) sc -= 0.25;
  return sc;
}

/** Melhor alimento da USDA para um nome em inglês, ou null. */
export function matchUsda(nameEn: string): UsdaFood | null {
  const qt = enTokens(nameEn);
  if (!qt.length) return null;
  let best: { score: number; row: UsdaRow } | null = null;
  for (const e of USDA_INDEX) {
    if (!e.toks.includes(qt[0])) continue;
    const sc = enScore(qt, e);
    if (!best || sc > best.score) best = { score: sc, row: e.row };
  }
  return best && best.score >= 0.6 ? usdaToFood(best.row) : null;
}

// ---------- glossário pt -> en ----------
// Reserva quando a IA não manda o nome em inglês, e busca do app (o usuário digita em português).
const PHRASES: [RegExp, string][] = [
  [/\btomate seco\b/, "tomatoes sun dried"],
  [/\bpeito de frango\b/, "chicken breast"],
  [/\bcarne moida\b/, "beef ground"],
  [/\bbatata doce\b/, "sweet potato"],
  [/\bcouve flor\b/, "cauliflower"],
  [/\bbatata inglesa\b/, "potatoes"],
  [/\bpasta de amendoim\b/, "peanut butter"],
  [/\bcreme de leite\b/, "cream"],
  [/\bleite condensado\b/, "milk condensed sweetened"],
  [/\bqueijo minas\b/, "cheese queso fresco"],
  [/\bqueijo branco\b/, "cheese queso fresco"],
  [/\bqueijo coalho\b/, "cheese queso blanco"],
  [/\bfrutas vermelhas\b/, "berries"],
  [/\bfeijao preto\b/, "beans black"],
  [/\bfeijao carioca\b/, "beans pinto"],
  [/\bgrao de bico\b/, "chickpeas"],
  [/\bazeite\b/, "oil olive"],
  [/\bpao de forma\b/, "bread white"],
  [/\bpao integral\b/, "bread whole wheat"],
  [/\bcarne de porco\b/, "pork"],
  [/\bcarne bovina\b/, "beef"],
  [/\bclara de ovo\b/, "egg white"],
  [/\bgema de ovo\b/, "egg yolk"],
];
const WORDS: Record<string, string> = {
  macarrao: "pasta", espaguete: "spaghetti", massa: "pasta", lasanha: "lasagna", arroz: "rice", feijao: "beans", lentilha: "lentils",
  ervilha: "peas", milho: "corn", aveia: "oats", granola: "granola", pao: "bread", torrada: "toast", biscoito: "cookies", bolacha: "crackers",
  bolo: "cake", pizza: "pizza", hamburguer: "hamburger", batata: "potatoes", mandioca: "cassava", aipim: "cassava", inhame: "yam",
  cenoura: "carrots", beterraba: "beets", abobrinha: "squash zucchini", abobora: "pumpkin", brocolis: "broccoli", couve: "kale",
  repolho: "cabbage", alface: "lettuce", rucula: "arugula", espinafre: "spinach", tomate: "tomatoes",
  cebola: "onions", alho: "garlic", pepino: "cucumber", pimentao: "peppers sweet", berinjela: "eggplant", cogumelo: "mushrooms",
  champignon: "mushrooms", quiabo: "okra", chuchu: "chayote", vagem: "beans snap", palmito: "hearts of palm", azeitona: "olives",
  abacate: "avocados", banana: "bananas", maca: "apples", laranja: "oranges", mamao: "papayas", manga: "mangos", abacaxi: "pineapple",
  melancia: "watermelon", melao: "melons", morango: "strawberries", uva: "grapes", pera: "pears", kiwi: "kiwifruit", limao: "lemons",
  goiaba: "guavas", maracuja: "passion fruit", coco: "coconut", acai: "acai", ameixa: "plums", passas: "raisins", tamara: "dates",
  frango: "chicken", galinha: "chicken", peru: "turkey", carne: "beef", boi: "beef", porco: "pork", lombo: "pork loin", bacon: "bacon",
  presunto: "ham", salsicha: "frankfurter", linguica: "sausage", salame: "salami", peixe: "fish", salmao: "salmon", atum: "tuna",
  sardinha: "sardine", tilapia: "tilapia", bacalhau: "cod", camarao: "shrimp", ovo: "egg", ovos: "egg", leite: "milk", iogurte: "yogurt",
  queijo: "cheese", requeijao: "cheese cream", manteiga: "butter", margarina: "margarine", mussarela: "mozzarella",
  parmesao: "parmesan", ricota: "ricotta", cottage: "cottage", nata: "cream", chocolate: "chocolate", acucar: "sugar", mel: "honey",
  sorvete: "ice cream", gelatina: "gelatin", pudim: "pudding", amendoim: "peanuts", castanha: "nuts", amendoa: "almonds", nozes: "walnuts",
  chia: "chia", linhaca: "flaxseed", tofu: "tofu", soja: "soybeans", oleo: "oil", maionese: "mayonnaise", ketchup: "catsup",
  mostarda: "mustard", cafe: "coffee", cha: "tea", suco: "juice", refrigerante: "carbonated beverage", cerveja: "beer", vinho: "wine",
  agua: "water", sopa: "soup", molho: "sauce", farinha: "flour", tapioca: "tapioca", cuscuz: "couscous", quinoa: "quinoa", pipoca: "popcorn",
  // preparo
  cozido: "cooked", cozida: "cooked", cozidos: "cooked", cozidas: "cooked", cru: "raw", crua: "raw", crus: "raw", cruas: "raw",
  grelhado: "grilled", grelhada: "grilled", frito: "fried", frita: "fried", fritos: "fried", fritas: "fried", assado: "roasted",
  assada: "roasted", mexido: "scrambled", mexidos: "scrambled", refogado: "cooked", ensopado: "stewed", vapor: "steamed", seco: "dried",
  seca: "dried", integral: "whole", desnatado: "nonfat", desnatada: "nonfat", magro: "lean", natural: "plain", branco: "white", branca: "white",
  preto: "black", vermelho: "red", verde: "green", doce: "sweet", peito: "breast", coxa: "thigh", file: "fillet",
};

/** Traduz um nome em português para busca na USDA. null se alguma palavra importante não estiver no glossário. */
export function toEnglish(name: string, strict = true): string | null {
  let q = norm(name);
  const out: string[] = [];
  for (const [re, to] of PHRASES) {
    if (re.test(q)) {
      out.push(to);
      q = q.replace(re, " ");
    }
  }
  for (const w of tokens(q)) {
    const en = WORDS[w];
    if (en) out.push(en);
    else if (strict) return null;
  }
  return out.length ? out.join(" ") : null;
}

export function searchUsda(query: string, limit = 12): UsdaFood[] {
  const en = /[a-z]/i.test(query) ? toEnglish(query, false) || query : query;
  const qt = enTokens(en);
  if (!qt.length) return [];
  return USDA_INDEX.map((e) => ({
    e,
    hit: qt.filter((t) => e.toks.some((x) => x.startsWith(t))).length,
    sc: enScore(qt, e),
  }))
    .filter((x) => x.hit === qt.length)
    .sort((a, b) => b.sc - a.sc || a.e.toks.length - b.e.toks.length)
    .slice(0, limit)
    .map((x) => usdaToFood(x.e.row));
}

// ---------- itens ----------
export function tacoItem(food: TacoFood, grams: number | null, label?: string): NutritionItem {
  const nutrients = scale(food.per100g, grams || 0);
  return {
    name: label || food.name,
    kcal: nutrients.kcal,
    grams,
    per100g: food.per100g,
    nutrients,
    source: "taco",
    tacoId: food.id,
    ...(grams ? {} : { needsGrams: true }),
  };
}

export function usdaItem(food: UsdaFood, grams: number | null, label?: string): NutritionItem {
  const nutrients = scale(food.per100g, grams || 0);
  return {
    name: label || food.name,
    kcal: nutrients.kcal,
    grams,
    per100g: food.per100g,
    nutrients,
    source: "usda",
    usdaId: food.id,
    ...(grams ? {} : { needsGrams: true }),
  };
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
