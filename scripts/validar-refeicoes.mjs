// Valida as calorias das refeições já salvas (somente leitura no banco).
// Para cada refeição busca o produto na Open Food Facts e lista: valor salvo x referência x fonte.
// Uso: node --env-file=.env scripts/validar-refeicoes.mjs [--json]
// Nada é alterado: as correções só são aplicadas depois de aprovadas, por outro comando.
import pg from "pg";

const UA = "EuMeTreino/1.1 (validacao de calorias)";
const FIELDS = "code,product_name,brands,quantity,serving_quantity,nutriments,countries_tags";

const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]+/g, " ").trim();

async function search(q) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const url = `https://search.openfoodfacts.org/search?q=${encodeURIComponent(q)}&page_size=8&fields=${FIELDS}`;
      const res = await fetch(url, { headers: { "User-Agent": UA } });
      if (res.ok) return (await res.json()).hits || [];
    } catch {}
    await new Promise((r) => setTimeout(r, 1500 * attempt));
  }
  return [];
}

// o melhor resultado: mais palavras do nome em comum, com calorias, de preferência vendido no Brasil
function best(name, hits) {
  const q = norm(name).split(" ").filter((t) => t.length > 2);
  let top = null;
  for (const h of hits) {
    const kcal = h.nutriments?.["energy-kcal_100g"];
    if (typeof kcal !== "number") continue;
    const text = norm(`${h.product_name} ${(h.brands || []).join(" ")}`);
    const hit = q.filter((t) => text.includes(t)).length / (q.length || 1);
    const br = (h.countries_tags || []).includes("en:brazil") ? 0.1 : 0;
    const score = hit + br;
    if (!top || score > top.score) top = { score, hit, h };
  }
  return top && top.hit >= 0.6 ? top.h : null;
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL.replace("channel_binding=require", "channel_binding=prefer") });
await client.connect();
const { rows } = await client.query("select id, day, name, kcal, items from meals order by eaten_at");
await client.end();

const report = [];
for (const m of rows) {
  const label = m.items?.[0]?.name || m.name;
  const h = best(label, await search(label)) || best(m.name, await search(m.name));
  let ref = null;
  if (h) {
    const per100 = h.nutriments["energy-kcal_100g"];
    const serving = typeof h.serving_quantity === "number" ? h.serving_quantity : Number(h.serving_quantity) || null;
    ref = {
      produto: `${h.product_name}${h.brands?.length ? " · " + h.brands.join(", ") : ""}`,
      embalagem: h.quantity || null,
      kcal_100g: Math.round(per100 * 10) / 10,
      porcao_g: serving,
      kcal_porcao: serving ? Math.round((per100 * serving) / 100) : null,
      link: `https://world.openfoodfacts.org/product/${h.code}`,
    };
  }
  report.push({ id: m.id, dia: m.day, nome: label, kcal_salvo: m.kcal, referencia: ref });
}

if (process.argv.includes("--json")) {
  console.log(JSON.stringify(report, null, 2));
} else {
  for (const r of report) {
    console.log(`\n${r.dia}  ${r.nome}  |  salvo: ${r.kcal_salvo} kcal`);
    if (!r.referencia) console.log("  sem referência confiável: confirmar pelo rótulo (escanear o código de barras no app)");
    else console.log(`  referência: ${r.referencia.produto} (${r.referencia.embalagem || "?"}) | ${r.referencia.kcal_100g} kcal/100 g | porção ${r.referencia.porcao_g ?? "?"} g = ${r.referencia.kcal_porcao ?? "?"} kcal\n  ${r.referencia.link}`);
  }
}
