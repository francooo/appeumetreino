// Converte o USDA FoodData Central SR Legacy (JSON oficial) para o formato compacto do servidor.
// Download: https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_json_2018-04.zip
// Uso: node scripts/converter-usda.mjs <caminho do JSON descompactado>
// Saída: server/nutrition/usda.json (valores por 100 g)
import fs from "node:fs";

const src = process.argv[2];
if (!src) {
  console.error("Informe o caminho do JSON do SR Legacy.");
  process.exit(1);
}

// ids de nutrientes do FDC
const IDS = { kcal: 1008, carbs: 1005, sugars: 2000, protein: 1003, fat: 1004, satFat: 1258, fiber: 1079, sodiumMg: 1093 };
// categorias que só geram correspondências erradas para refeições comuns
const SKIP = new Set(["Baby Foods", "American Indian/Alaska Native Foods"]);

const foods = JSON.parse(fs.readFileSync(src, "utf8")).SRLegacyFoods;
const r = (v, d = 1) => (v === undefined || v === null ? null : Math.round(v * 10 ** d) / 10 ** d);
const out = [];
for (const f of foods) {
  if (SKIP.has(f.foodCategory?.description)) continue;
  const byId = new Map(f.foodNutrients.filter((n) => typeof n.amount === "number").map((n) => [n.nutrient.id, n.amount]));
  let kcal = byId.get(IDS.kcal);
  if (kcal === undefined && byId.has(1062)) kcal = byId.get(1062) / 4.184; // só kJ
  if (kcal === undefined) continue;
  out.push([
    f.fdcId,
    f.description,
    f.foodCategory?.description || "",
    Math.round(kcal),
    r(byId.get(IDS.carbs)),
    r(byId.get(IDS.sugars)),
    r(byId.get(IDS.protein)),
    r(byId.get(IDS.fat)),
    r(byId.get(IDS.satFat)),
    r(byId.get(IDS.fiber)),
    r(byId.get(IDS.sodiumMg), 0),
  ]);
}

const data = {
  fonte: "U.S. Department of Agriculture, Agricultural Research Service. FoodData Central: SR Legacy (2018-04). fdc.nal.usda.gov",
  licenca: "Domínio público (CC0 1.0)",
  base: "100 g",
  campos: ["fdcId", "descricao", "categoria", "kcal", "carboidratos_g", "acucares_g", "proteinas_g", "gorduras_g", "saturadas_g", "fibras_g", "sodio_mg"],
  alimentos: out,
};
fs.writeFileSync(new URL("../server/nutrition/usda.json", import.meta.url), JSON.stringify(data));
console.log(`${out.length} alimentos gravados`);
