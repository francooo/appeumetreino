import { identifyImage } from "../groq";
import { summarize } from "../../shared/nutrition";
import {
  matchTaco,
  tacoItem,
  matchUsda,
  usdaItem,
  toEnglish,
  productByBarcode,
  packagedItem,
  scale,
  sumNutrients,
  type Nutrients,
  type NutritionItem,
  type NutritionSource,
} from "./index";

const MEAL_TYPES = ["breakfast", "lunch", "snack", "dinner"];
const MEAL_MAX_TOKENS = 600;

// A IA só reconhece o que está na foto; calorias e nutrientes vêm da TACO ou do rótulo.
const PROMPT = `Você analisa fotos de comida para um app de calorias. NÃO calcule calorias totais: só identifique.

Responda APENAS com JSON válido e curto:
{
  "tipo": "prato" | "embalado" | "nada",
  "nome": "nome curto em português",
  "refeicao": "breakfast" | "lunch" | "snack" | "dinner",
  "confianca": 0 a 100,
  "itens": [{ "alimento": "nome com o preparo", "alimento_en": "nome em inglês no padrão USDA", "gramas": número ou null, "est_100g": { "kcal": n, "carboidratos": n, "proteinas": n, "gorduras": n } }],
  "embalado": { "produto": "", "marca": "", "codigo_barras": "só os dígitos se aparecerem na foto, senão null", "porcao_g": número ou null, "porcoes": número, "est_100g": { "kcal": n, "carboidratos": n, "proteinas": n, "gorduras": n }, "rotulo": null ou { "kcal": n, "carboidratos": n, "acucares": n, "proteinas": n, "gorduras": n, "saturadas": n, "fibras": n, "sodio_mg": n } }
}

Regras:
- "prato": comida servida. Até 6 itens. Em "alimento" diga sempre o preparo (ex.: "arroz branco cozido", "peito de frango grelhado", "feijão carioca cozido", "alface crua"). "alimento_en" é o mesmo alimento em inglês, alimento principal primeiro, como na tabela USDA (ex.: "Pasta, cooked", "Cheese, mozzarella", "Tomatoes, sun-dried", "Beans, black, cooked"). "gramas" é a porção estimada pelo tamanho no prato; use null se a foto não permitir estimar (prato cortado, sem referência de tamanho), não chute. "est_100g" é sua estimativa por 100 g, usada só se o alimento não estiver na tabela oficial.
- "embalado": produto industrializado (barra, bebida, iogurte, pacote). Preencha "embalado"; "itens" vazio. "rotulo" só se a tabela nutricional estiver legível na foto, com os valores POR PORÇÃO como impressos. "porcoes" é quantas porções a pessoa vai consumir (ex.: 1 lata, 1 barra). "est_100g" é sua estimativa por 100 g, usada só sem rótulo nem código.
- "nada": a foto não mostra comida.
- Sem markdown, sem texto fora do JSON.`;

const n = (v: unknown) => (typeof v === "number" && isFinite(v) ? v : typeof v === "string" && isFinite(Number(v)) && v.trim() ? Number(v) : null);
const pos = (v: unknown) => { const x = n(v); return x !== null && x >= 0 ? x : null; };

/** Dígito verificador de EAN-8/EAN-13/UPC-A: evita consultar um número lido errado. */
export function validBarcode(code: string): boolean {
  if (!/^\d{8}$|^\d{12,13}$/.test(code)) return false;
  const d = code.split("").map(Number);
  const check = d.pop()!;
  const sum = d.reverse().reduce((s, x, i) => s + x * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

function estimatedItem(name: string, grams: number | null, est: any): NutritionItem {
  const per100g: Nutrients = {
    kcal: pos(est?.kcal) ?? 0,
    carbs: pos(est?.carboidratos),
    sugars: null,
    protein: pos(est?.proteinas),
    fat: pos(est?.gorduras),
    satFat: null,
    fiber: null,
    sodiumMg: null,
  };
  const nutrients = scale(per100g, grams || 0);
  return { name, kcal: nutrients.kcal, grams, per100g, nutrients, source: "estimativa_ia", ...(grams ? {} : { needsGrams: true }) };
}

function labelItem(name: string, label: any, servingG: number | null, servings: number): NutritionItem {
  const perServing: Nutrients = {
    kcal: pos(label?.kcal) ?? 0,
    carbs: pos(label?.carboidratos),
    sugars: pos(label?.acucares),
    protein: pos(label?.proteinas),
    fat: pos(label?.gorduras),
    satFat: pos(label?.saturadas),
    fiber: pos(label?.fibras),
    sodiumMg: pos(label?.sodio_mg),
  };
  if (servingG && servingG > 0) {
    const per100g = {} as Nutrients;
    for (const [k, v] of Object.entries(perServing)) (per100g as any)[k] = v === null ? null : (v * 100) / servingG;
    const grams = servingG * servings;
    const nutrients = scale(per100g, grams);
    return { name, kcal: nutrients.kcal, grams, per100g, nutrients, source: "rotulo_foto" };
  }
  // sem o peso da porção: guarda os valores da porção, multiplicados pelas porções
  const nutrients = {} as Nutrients;
  for (const [k, v] of Object.entries(perServing)) (nutrients as any)[k] = v === null ? null : Math.round(v * servings * 10) / 10;
  nutrients.kcal = Math.round(nutrients.kcal);
  return { name, kcal: nutrients.kcal, grams: null, per100g: null, nutrients, source: "rotulo_foto" };
}

export interface MealAnalysis {
  kind: "prato" | "embalado" | "nada";
  name: string;
  meal_type: string | null;
  kcal: number;
  items: NutritionItem[];
  nutrition: { totals: Nutrients; sources: NutritionSource[] };
  confidence: number;
}

export async function analyzeMealPhoto(base64Jpeg: string): Promise<MealAnalysis> {
  // o JSON de resposta é curto; pedir pouco deixa sobrar cota da Groq para a próxima foto
  const text = await identifyImage(base64Jpeg, PROMPT, MEAL_MAX_TOKENS);
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) throw new Error("Resposta da IA invalida");
  const ai = JSON.parse(match[0]);

  const kind: MealAnalysis["kind"] = ai.tipo === "embalado" || ai.tipo === "nada" ? ai.tipo : "prato";
  const items: NutritionItem[] = [];

  if (kind === "prato") {
    for (const it of (Array.isArray(ai.itens) ? ai.itens : []).slice(0, 6)) {
      const name = typeof it?.alimento === "string" ? it.alimento.trim() : "";
      if (!name) continue;
      const grams = pos(it.gramas) || null;
      // ordem: TACO -> USDA -> estimativa da IA (marcada)
      const taco = matchTaco(name);
      if (taco) {
        items.push(tacoItem(taco, grams, name));
        continue;
      }
      const en = typeof it.alimento_en === "string" && it.alimento_en.trim() ? it.alimento_en : toEnglish(name);
      const usda = en ? matchUsda(en) : null;
      items.push(usda ? usdaItem(usda, grams, name) : estimatedItem(name, grams, it.est_100g));
    }
  } else if (kind === "embalado") {
    const e = ai.embalado || {};
    const name = [e.produto, e.marca].filter((x: unknown) => typeof x === "string" && x.trim()).join(" · ") || (typeof ai.nome === "string" ? ai.nome : "Produto");
    const servings = pos(e.porcoes) || 1;
    const code = typeof e.codigo_barras === "string" ? e.codigo_barras.replace(/\D/g, "") : "";
    const product = code && validBarcode(code) ? await productByBarcode(code).catch(() => null) : null;
    if (product) {
      const grams = (product.servingGrams || pos(e.porcao_g) || 100) * servings;
      items.push(packagedItem(product, grams));
    } else if (e.rotulo && typeof e.rotulo === "object") {
      items.push(labelItem(name, e.rotulo, pos(e.porcao_g), servings));
    } else {
      items.push(estimatedItem(name, pos(e.porcao_g) ? (pos(e.porcao_g) as number) * servings : null, ai.itens?.[0]?.est_100g || e.est_100g));
    }
  }

  const nutrition = summarize(items);
  return {
    kind,
    name: typeof ai.nome === "string" && ai.nome.trim() ? ai.nome.trim() : "Refeição",
    meal_type: MEAL_TYPES.includes(ai.refeicao) ? ai.refeicao : null,
    kcal: nutrition.totals.kcal,
    items,
    nutrition,
    confidence: n(ai.confianca) ?? 0,
  };
}
