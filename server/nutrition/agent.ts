// Assistente de nutrição (IA, Groq). Ela explica o plano, responde dúvidas e transforma pedidos
// de ajuste em ações estruturadas. Os números (kcal, gramas, macros) vêm sempre do motor
// (shared/mealplan.ts): a assistente não inventa valores, e o servidor valida cada ação.
import { chatJson, type ChatMessage } from "../groq";
import { FOODS } from "../../shared/foods";
import {
  ACTIVITY_LABEL,
  SLOT_LABEL,
  isExcluded,
  type NutritionProfile,
  type Slot,
  type Targets,
  type WeekPlan,
} from "../../shared/mealplan";

export interface PlanAssessment {
  summary: string;
  tips: string[];
}

export type AgentAction =
  | { type: "swap_item"; day: number; slot: Slot; itemIndex: number; foodId: string }
  | { type: "regenerate_day"; day: number }
  | { type: "regenerate_week" }
  | { type: "exclude_food"; foodId: string }
  | { type: "change_meals_per_day"; meals: number };

const GOAL_TEXT = { perder: "perder peso", manter: "manter o peso", ganhar: "ganhar peso" } as const;

const SYSTEM = `Você é a assistente de nutrição do app "Eu me treino". Fala português do Brasil, com tom acolhedor, direto e curto.
Regras obrigatórias:
- Você NÃO é nutricionista e nunca diz que é. Seu plano é uma sugestão educativa e não substitui consulta com nutricionista.
- Nunca indique remédios, canetas emagrecedoras (Ozempic, Mounjaro etc.), anabolizantes, suplementos com dose, jejum prolongado ou dietas abaixo das calorias do plano. Se pedirem, recuse com gentileza e recomende um profissional.
- Diante de sintomas, doenças, gestação ou transtorno alimentar, recomende procurar médico(a) ou nutricionista.
- Não invente números. Só cite calorias, gramas e macros que estão no contexto.
- Responda SEMPRE com um objeto JSON válido, sem texto fora dele.`;

function profileText(p: NutritionProfile, t: Targets) {
  return [
    `Objetivo: ${GOAL_TEXT[p.goal]}. Sexo: ${p.sex === "f" ? "feminino" : "masculino"}. Peso ${p.weightKg} kg, altura ${p.heightCm} cm${p.targetKg ? `, peso desejado ${p.targetKg} kg` : ""}.`,
    `Atividade: ${ACTIVITY_LABEL[p.activity]}. Refeições por dia: ${p.mealsPerDay}.`,
    `Restrições: ${p.restrictions.join(", ") || "nenhuma"}. Alergias: ${p.allergies.join(", ") || "nenhuma"}. Condições: ${p.conditions.join(", ") || "nenhuma"}.`,
    `Meta diária calculada: ${t.kcal} kcal, ${t.protein} g de proteína, ${t.carbs} g de carboidrato, ${t.fat} g de gordura. Gasto estimado: ${t.tdee} kcal. IMC ${t.bmi}.`,
    t.etaWeeks ? `Prazo estimado para o peso desejado: ${t.etaWeeks[0]} a ${t.etaWeeks[1]} semanas (${t.weeklyChangeKg} kg por semana).` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function planText(plan: WeekPlan, onlyDay?: number, withMeasures = true) {
  return plan.days
    .filter((d) => onlyDay === undefined || d.index === onlyDay)
    .map(
      (d) =>
        `Dia ${d.index} (${d.label}), ${d.totals.kcal} kcal:\n` +
        d.meals
          .map((m) => `  ${m.slot} (${m.label}): ${m.items.map((i, idx) => (withMeasures ? `[${idx}] ${i.name} ${i.measure}` : `[${idx}] ${i.foodId}`)).join("; ")}`)
          .join("\n"),
    )
    .join("\n");
}

/** Avaliação curta do plano (situação, meta, prazo) e 3 dicas. Sem IA disponível, texto fixo. */
export async function assessPlan(p: NutritionProfile, t: Targets, plan: WeekPlan, warnings: string[]): Promise<PlanAssessment> {
  const fallback: PlanAssessment = {
    summary:
      `Para ${GOAL_TEXT[p.goal]}, sua meta é de cerca de ${t.kcal} kcal por dia, com ${t.protein} g de proteína.` +
      (t.etaWeeks ? ` No ritmo do plano, o peso desejado chega em ${t.etaWeeks[0]} a ${t.etaWeeks[1]} semanas.` : "") +
      " O cardápio abaixo já respeita suas escolhas e restrições.",
    tips: [
      "Siga as porções em medidas caseiras; com o tempo você aprende a montar o prato no olho.",
      "Beba água ao longo do dia e prefira preparos assados, grelhados ou cozidos.",
      "Registre as refeições no app para acompanhar as calorias de verdade.",
    ],
  };
  try {
    const out = await chatJson<{ summary?: string; tips?: string[] }>(
      [
        { role: "system", content: SYSTEM },
        {
          role: "user",
          content:
            `Avalie a pessoa e o plano abaixo. Devolva JSON {"summary": string (3 a 4 frases: situação atual, meta diária e prazo, citando só os números do contexto), "tips": [3 dicas práticas e curtas, adaptadas às restrições e ao objetivo]}.\n\n` +
            `${profileText(p, t)}\nAvisos do sistema: ${warnings.join(" ") || "nenhum"}\n\nCardápio de segunda:\n${planText(plan, 0)}`,
        },
      ],
      600,
    );
    if (out?.summary && Array.isArray(out.tips) && out.tips.length) {
      return { summary: String(out.summary).slice(0, 900), tips: out.tips.slice(0, 3).map((x) => String(x).slice(0, 220)) };
    }
  } catch (e) {
    console.error("Assistente (avaliação):", e);
  }
  return fallback;
}

/** Resposta da conversa e, se for o caso, uma ação de ajuste do plano (validada depois pelo servidor). */
export async function chatWithAgent(
  p: NutritionProfile,
  t: Targets,
  plan: WeekPlan,
  history: ChatMessage[],
  message: string,
  today: number,
): Promise<{ reply: string; action: AgentAction | null }> {
  // Contexto enxuto (a cota da Groq conta tokens por minuto): ids dos alimentos agrupados por papel
  const byRole = new Map<string, string[]>();
  for (const f of FOODS) {
    if (isExcluded(f, p)) continue;
    for (const r of f.roles) byRole.set(r, [...(byRole.get(r) ?? []), f.id]);
  }
  const allowed = [...byRole].map(([r, list]) => `${r}: ${list.join(",")}`).join("\n");
  const instructions = `Contexto da pessoa:\n${profileText(p, t)}\nHoje é o dia ${today} (${["segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo"][today]}).

Cardápio da semana (dia, refeição e [índice] id do alimento):
${planText(plan, undefined, false)}

Alimentos permitidos para trocas, por papel (troque só por um id do mesmo papel do item):
${allowed}

Devolva JSON {"reply": string (resposta curta, até 4 frases), "action": objeto ou null}.
Ações possíveis (use só quando a pessoa pedir mudança no plano):
- {"type":"swap_item","day":0-6,"slot":"${Object.keys(SLOT_LABEL).join('"|"')}","itemIndex":número,"foodId":id permitido com o mesmo papel do item}
- {"type":"regenerate_day","day":0-6}
- {"type":"regenerate_week"}
- {"type":"exclude_food","foodId":id} (a pessoa não quer mais um alimento)
- {"type":"change_meals_per_day","meals":3-6}
No "reply", fale os nomes dos alimentos em português (ex.: "peito de frango"), nunca os ids.
Se a pessoa só tirar dúvida, "action": null. Ao propor ação, explique no "reply" o que vai mudar, sem citar gramas novas (o app recalcula).`;
  try {
    const out = await chatJson<{ reply?: string; action?: AgentAction | null }>(
      [{ role: "system", content: `${SYSTEM}\n\n${instructions}` }, ...history.slice(-8), { role: "user", content: message }],
      500,
    );
    if (out?.reply) return { reply: String(out.reply).slice(0, 1200), action: out.action ?? null };
  } catch (e) {
    console.error("Assistente (conversa):", e);
    throw e;
  }
  return { reply: "Não entendi bem. Pode explicar de outro jeito?", action: null };
}
