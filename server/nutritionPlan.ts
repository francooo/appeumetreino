// Plano alimentar: questionário (LGPD), geração do cardápio da semana, trocas, conversa com a
// assistente e uso das calorias como meta. Todas as rotas exigem o token do dono (requireOwner).
// Números sempre do motor (shared/mealplan.ts); a IA só explica e propõe ações validadas aqui.
import type { Express, Request, Response } from "express";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import { db } from "./db";
import { requireOwner } from "./auth";
import { storage } from "./storage";
import { mealPlans, nutritionMessages, nutritionProfiles } from "../shared/schema";
import { FOOD_BY_ID } from "../shared/foods";
import {
  ALLERGIES,
  CONDITIONS,
  DISCLAIMER,
  RESTRICTIONS,
  SLOT_LABEL,
  assessSafety,
  buildWeekPlan,
  computeTargets,
  regenerateDay,
  swapItem,
  type NutritionProfile,
  type Slot,
  type Targets,
  type WeekPlan,
} from "../shared/mealplan";
import { todayBR, weekdayOf } from "../shared/gamification";
import { GroqRateLimitError } from "./groq";
import { assessPlan, chatWithAgent, type AgentAction, type PlanAssessment } from "./nutrition/agent";

const CHAT_PER_DAY = 30;
const GOALS = ["perder", "manter", "ganhar"];
const ACTIVITIES = ["sedentario", "leve", "moderado", "intenso", "muito_intenso"];
const BUDGETS = ["economico", "medio", "livre"];
const PREPS = ["rapido", "normal", "livre"];

type StoredProfile = Omit<NutritionProfile, "weightKg">;

const ids = (v: unknown, allowed: string[]) =>
  Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && allowed.includes(x)))] : [];

/** Valida o questionário. Devolve o perfil ou a mensagem de erro. */
function parseProfile(b: any): { error: string } | { profile: StoredProfile } {
  if (!b || typeof b !== "object") return { error: "Questionário inválido" };
  const year = new Date().getFullYear();
  const num = (v: unknown) => (typeof v === "number" ? v : Number(v));
  if (!GOALS.includes(b.goal)) return { error: "Escolha o objetivo" };
  if (b.sex !== "f" && b.sex !== "m") return { error: "Escolha o sexo" };
  const birthYear = num(b.birthYear);
  if (!Number.isInteger(birthYear) || birthYear < year - 100 || birthYear > year - 10) return { error: "Ano de nascimento inválido" };
  const heightCm = num(b.heightCm);
  if (!(heightCm >= 120 && heightCm <= 230)) return { error: "Altura de 120 a 230 cm" };
  let targetKg: number | null = null;
  if (b.targetKg !== null && b.targetKg !== undefined && b.targetKg !== "") {
    targetKg = Math.round(num(b.targetKg) * 10) / 10;
    if (!(targetKg >= 30 && targetKg <= 300)) return { error: "Peso desejado de 30 a 300 kg" };
  }
  if (!ACTIVITIES.includes(b.activity)) return { error: "Escolha o nível de atividade" };
  const mealsPerDay = num(b.mealsPerDay);
  if (!Number.isInteger(mealsPerDay) || mealsPerDay < 3 || mealsPerDay > 6) return { error: "De 3 a 6 refeições por dia" };
  const foodIds = [...FOOD_BY_ID.keys()];
  const liked = ids(b.liked, foodIds);
  const disliked = ids(b.disliked, foodIds).filter((id) => !liked.includes(id));
  return {
    profile: {
      goal: b.goal,
      sex: b.sex,
      birthYear,
      heightCm: Math.round(heightCm),
      targetKg,
      activity: b.activity,
      mealsPerDay,
      pregnant: b.pregnant === true,
      conditions: ids(b.conditions, CONDITIONS.map((c) => c.id)),
      restrictions: ids(b.restrictions, RESTRICTIONS.map((r) => r.id)),
      allergies: ids(b.allergies, ALLERGIES.map((a) => a.id)),
      budget: BUDGETS.includes(b.budget) ? b.budget : "medio",
      prep: PREPS.includes(b.prep) ? b.prep : "normal",
      liked,
      disliked,
    },
  };
}

async function loadProfile(userId: string): Promise<StoredProfile | null> {
  const [row] = await db.select().from(nutritionProfiles).where(eq(nutritionProfiles.userId, userId));
  return row ? (row.data as StoredProfile) : null;
}

async function activePlan(userId: string) {
  const [row] = await db
    .select()
    .from(mealPlans)
    .where(and(eq(mealPlans.userId, userId), eq(mealPlans.status, "active")))
    .orderBy(desc(mealPlans.createdAt))
    .limit(1);
  return row ?? null;
}

const todayIndex = () => weekdayOf(todayBR()) - 1; // 0 = segunda

function planResponse(row: typeof mealPlans.$inferSelect) {
  return {
    id: row.id,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    targets: row.targets as Targets,
    plan: row.plan as WeekPlan,
    assessment: row.assessment as PlanAssessment | null,
    goal: (row.profile as NutritionProfile).goal,
    today: todayIndex(),
    disclaimer: DISCLAIMER,
  };
}

async function savePlan(id: string, plan: WeekPlan, profile?: NutritionProfile) {
  const [row] = await db
    .update(mealPlans)
    .set({ plan, ...(profile ? { profile } : {}), updatedAt: new Date() })
    .where(eq(mealPlans.id, id))
    .returning();
  return row;
}

const randomSeed = () => Math.floor(Math.random() * 2_000_000_000);

/** Aplica uma ação da assistente. Devolve a descrição curta do que mudou, ou null se a ação for inválida. */
async function applyAction(
  userId: string,
  row: typeof mealPlans.$inferSelect,
  action: AgentAction,
): Promise<{ label: string; row: typeof mealPlans.$inferSelect } | null> {
  const profile = row.profile as NutritionProfile;
  const targets = row.targets as Targets;
  const plan = structuredClone(row.plan as WeekPlan);
  const validDay = (d: unknown) => Number.isInteger(d) && (d as number) >= 0 && (d as number) <= 6;
  switch (action?.type) {
    case "swap_item": {
      if (!validDay(action.day) || !(action.slot in SLOT_LABEL) || !Number.isInteger(action.itemIndex)) return null;
      const out = swapItem(plan, profile, action.day, action.slot, action.itemIndex, String(action.foodId));
      if (!out) return null;
      const food = FOOD_BY_ID.get(String(action.foodId))!;
      return { label: `Troquei por ${food.name.toLowerCase()} (${SLOT_LABEL[action.slot].toLowerCase()}, ${plan.days[action.day].label.toLowerCase()})`, row: await savePlan(row.id, out) };
    }
    case "regenerate_day": {
      if (!validDay(action.day)) return null;
      const out = regenerateDay(plan, profile, targets, action.day, randomSeed());
      return { label: `Refiz o cardápio de ${plan.days[action.day].label.toLowerCase()}`, row: await savePlan(row.id, out) };
    }
    case "regenerate_week": {
      const out = buildWeekPlan(profile, targets, randomSeed());
      return { label: "Montei uma nova semana", row: await savePlan(row.id, out) };
    }
    case "exclude_food": {
      const food = FOOD_BY_ID.get(String(action.foodId));
      if (!food) return null;
      const next: NutritionProfile = {
        ...profile,
        liked: profile.liked.filter((id) => id !== food.id),
        disliked: [...new Set([...profile.disliked, food.id])],
      };
      const { weightKg, ...stored } = next;
      await db.update(nutritionProfiles).set({ data: stored, updatedAt: new Date() }).where(eq(nutritionProfiles.userId, userId));
      const out = buildWeekPlan(next, targets, row.seed);
      return { label: `Tirei ${food.name.toLowerCase()} do seu plano`, row: await savePlan(row.id, out, next) };
    }
    case "change_meals_per_day": {
      const meals = Number(action.meals);
      if (!Number.isInteger(meals) || meals < 3 || meals > 6) return null;
      const next: NutritionProfile = { ...profile, mealsPerDay: meals };
      const { weightKg, ...stored } = next;
      await db.update(nutritionProfiles).set({ data: stored, updatedAt: new Date() }).where(eq(nutritionProfiles.userId, userId));
      const out = buildWeekPlan(next, targets, row.seed);
      return { label: `Agora são ${meals} refeições por dia`, row: await savePlan(row.id, out, next) };
    }
    default:
      return null;
  }
}

export function registerNutritionPlanRoutes(app: Express) {
  // Questionário salvo e o peso mais recente
  app.get("/api/user/:id/nutrition/profile", requireOwner, async (req: Request, res: Response) => {
    try {
      const id = String(req.params.id);
      const [profile, latest] = await Promise.all([loadProfile(id), storage.getLatestWeight(id)]);
      res.json({ profile, weightKg: latest?.kg ?? null });
    } catch (error) {
      console.error("Nutrition profile error:", error);
      res.status(500).json({ message: "Erro ao carregar o questionário" });
    }
  });

  // Salva o questionário: exige consentimento e o peso atual (vai também para o histórico de peso)
  app.put("/api/user/:id/nutrition/profile", requireOwner, async (req: Request, res: Response) => {
    try {
      const id = String(req.params.id);
      if (req.body?.consent !== true) {
        return res.status(400).json({ message: "Para montar o plano, autorize o uso dos seus dados de saúde." });
      }
      const parsed = parseProfile(req.body?.profile);
      if ("error" in parsed) return res.status(400).json({ message: parsed.error });
      const kg = Math.round(Number(req.body?.weightKg) * 10) / 10;
      if (!(kg >= 30 && kg <= 300)) return res.status(400).json({ message: "Peso atual de 30 a 300 kg" });
      const latest = await storage.getLatestWeight(id);
      if (!latest || Math.abs(latest.kg - kg) >= 0.1) await storage.saveWeight(id, todayBR(), kg);
      await db
        .insert(nutritionProfiles)
        .values({ userId: id, data: parsed.profile, consentAt: new Date() })
        .onConflictDoUpdate({ target: nutritionProfiles.userId, set: { data: parsed.profile, updatedAt: new Date() } });
      res.json({ profile: parsed.profile, weightKg: kg });
    } catch (error) {
      console.error("Nutrition profile save error:", error);
      res.status(500).json({ message: "Erro ao salvar o questionário" });
    }
  });

  // Gera um plano novo (avaliação, bloqueios de segurança, cardápio e texto da assistente)
  app.post("/api/user/:id/nutrition/plan", requireOwner, async (req: Request, res: Response) => {
    try {
      const id = String(req.params.id);
      const stored = await loadProfile(id);
      if (!stored) return res.status(400).json({ message: "Responda o questionário primeiro" });
      const latest = await storage.getLatestWeight(id);
      if (!latest) return res.status(400).json({ message: "Informe seu peso atual" });
      const profile: NutritionProfile = { ...stored, weightKg: latest.kg };
      const safety = assessSafety(profile);
      if (safety.blocked) return res.json({ blocked: safety.blocked, disclaimer: DISCLAIMER });
      const targets = computeTargets(profile);
      const seed = randomSeed();
      const plan = buildWeekPlan(profile, targets, seed);
      plan.warnings = [...safety.warnings, ...plan.warnings];
      const assessment = await assessPlan(profile, targets, plan, plan.warnings);
      await db.update(mealPlans).set({ status: "archived" }).where(and(eq(mealPlans.userId, id), eq(mealPlans.status, "active")));
      const [row] = await db.insert(mealPlans).values({ userId: id, seed, targets, plan, profile, assessment }).returning();
      res.status(201).json(planResponse(row));
    } catch (error) {
      console.error("Nutrition plan error:", error);
      res.status(500).json({ message: "Erro ao montar o plano" });
    }
  });

  app.get("/api/user/:id/nutrition/plan", requireOwner, async (req: Request, res: Response) => {
    try {
      const row = await activePlan(String(req.params.id));
      res.json(row ? planResponse(row) : { plan: null });
    } catch (error) {
      console.error("Nutrition plan get error:", error);
      res.status(500).json({ message: "Erro ao carregar o plano" });
    }
  });

  // Troca um item por uma das substituições (sem IA): { day, slot, itemIndex, foodId }
  app.post("/api/user/:id/nutrition/plan/swap", requireOwner, async (req: Request, res: Response) => {
    try {
      const id = String(req.params.id);
      const row = await activePlan(id);
      if (!row) return res.status(404).json({ message: "Nenhum plano ativo" });
      const b = req.body ?? {};
      const out = await applyAction(id, row, {
        type: "swap_item",
        day: Number(b.day),
        slot: String(b.slot) as Slot,
        itemIndex: Number(b.itemIndex),
        foodId: String(b.foodId),
      });
      if (!out) return res.status(400).json({ message: "Essa troca não é possível" });
      res.json(planResponse(out.row));
    } catch (error) {
      console.error("Nutrition swap error:", error);
      res.status(500).json({ message: "Erro ao trocar o alimento" });
    }
  });

  // Conversa com a assistente
  app.get("/api/user/:id/nutrition/chat", requireOwner, async (req: Request, res: Response) => {
    try {
      const id = String(req.params.id);
      const rows = await db
        .select()
        .from(nutritionMessages)
        .where(eq(nutritionMessages.userId, id))
        .orderBy(desc(nutritionMessages.createdAt))
        .limit(50);
      res.json(rows.reverse().map((m) => ({ id: m.id, role: m.role, content: m.content, action: m.action, createdAt: m.createdAt })));
    } catch (error) {
      console.error("Nutrition chat get error:", error);
      res.status(500).json({ message: "Erro ao carregar a conversa" });
    }
  });

  app.post("/api/user/:id/nutrition/chat", requireOwner, async (req: Request, res: Response) => {
    try {
      const id = String(req.params.id);
      const message = typeof req.body?.message === "string" ? req.body.message.trim().slice(0, 600) : "";
      if (!message) return res.status(400).json({ message: "Escreva sua mensagem" });
      const row = await activePlan(id);
      if (!row) return res.status(400).json({ message: "Monte seu plano primeiro" });
      const [{ n }] = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(nutritionMessages)
        .where(and(eq(nutritionMessages.userId, id), eq(nutritionMessages.role, "user"), gte(nutritionMessages.createdAt, new Date(Date.now() - 86_400_000))));
      if (n >= CHAT_PER_DAY) return res.status(429).json({ message: `Limite de ${CHAT_PER_DAY} mensagens por dia. Volte amanhã.` });

      const historyRows = await db
        .select()
        .from(nutritionMessages)
        .where(eq(nutritionMessages.userId, id))
        .orderBy(desc(nutritionMessages.createdAt))
        .limit(8);
      const history = historyRows.reverse().map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));

      let reply: string;
      let action: AgentAction | null;
      try {
        ({ reply, action } = await chatWithAgent(row.profile as NutritionProfile, row.targets as Targets, row.plan as WeekPlan, history, message, todayIndex()));
      } catch (e) {
        if (e instanceof GroqRateLimitError) {
          return res.status(503).json({ message: `A assistente está ocupada. Tente de novo em ${e.retryAfter} segundos.` });
        }
        return res.status(503).json({ message: "A assistente está indisponível agora. Tente de novo em instantes." });
      }

      let applied: { label: string } | null = null;
      let updated = row;
      if (action) {
        const out = await applyAction(id, row, action).catch(() => null);
        if (out) {
          applied = { label: out.label };
          updated = out.row;
        } else {
          reply += "\n\n(Não consegui aplicar essa mudança automaticamente. Use o botão de troca no item ou peça de outro jeito.)";
        }
      }
      await db.insert(nutritionMessages).values([
        { userId: id, role: "user", content: message },
        { userId: id, role: "assistant", content: reply, action: applied },
      ]);
      res.json({ reply, applied, plan: applied ? planResponse(updated) : null });
    } catch (error) {
      console.error("Nutrition chat error:", error);
      res.status(500).json({ message: "Erro na conversa" });
    }
  });

  // Usa as calorias do plano como meta diária do app
  app.post("/api/user/:id/nutrition/apply-goal", requireOwner, async (req: Request, res: Response) => {
    try {
      const id = String(req.params.id);
      const row = await activePlan(id);
      if (!row) return res.status(404).json({ message: "Nenhum plano ativo" });
      const kcal = (row.targets as Targets).kcal;
      await storage.updateCalorieGoal(id, kcal);
      res.json({ calorieGoal: kcal });
    } catch (error) {
      console.error("Nutrition apply goal error:", error);
      res.status(500).json({ message: "Erro ao salvar a meta" });
    }
  });

  // LGPD: apaga questionário, planos e conversa
  app.delete("/api/user/:id/nutrition", requireOwner, async (req: Request, res: Response) => {
    try {
      const id = String(req.params.id);
      await db.delete(nutritionMessages).where(eq(nutritionMessages.userId, id));
      await db.delete(mealPlans).where(eq(mealPlans.userId, id));
      await db.delete(nutritionProfiles).where(eq(nutritionProfiles.userId, id));
      res.json({ ok: true });
    } catch (error) {
      console.error("Nutrition delete error:", error);
      res.status(500).json({ message: "Erro ao apagar os dados" });
    }
  });
}

