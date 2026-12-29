// Diário de séries: carga, repetições e, quando a série foi analisada pela câmera, a nota e os
// números por repetição. O vídeo e os pontos do corpo ficam só no celular e são recusados aqui.
import type { Express, Request, Response } from "express";
import { and, asc, desc, eq, gte, lte } from "drizzle-orm";
import { db } from "./db";
import { requireOwner } from "./auth";
import { workoutSets } from "../shared/schema";
import { addDays, todayBR } from "../shared/gamification";
import { exerciseKey } from "../shared/exercises";

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const MAX_ANALYSIS = 20_000;
const MAX_ROWS = 2000;

const validDay = (d: unknown): d is string => {
  if (typeof d !== "string" || !DAY_RE.test(d)) return false;
  const t = new Date(`${d}T12:00:00Z`);
  return !isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d;
};

/** Repetições e carga: usados ao criar e ao editar. */
function parseNumbers(b: any): { error: string } | { reps: number; weightKg: number | null } {
  if (!Number.isInteger(b?.reps) || b.reps < 1 || b.reps > 200) return { error: "Repetições de 1 a 200" };
  const w = b.weightKg ?? null;
  if (w !== null && (typeof w !== "number" || !isFinite(w) || w < 0 || w > 500)) return { error: "Carga de 0 a 500 kg" };
  return { reps: b.reps, weightKg: w === null ? null : Math.round(w * 100) / 100 };
}

export function registerWorkoutSetRoutes(app: Express) {
  app.get("/api/user/:id/sets", requireOwner, async (req: Request, res: Response) => {
    try {
      const to = req.query.to ?? todayBR();
      const from = req.query.from ?? (validDay(to) ? addDays(to, -365) : "");
      if (!validDay(from) || !validDay(to)) return res.status(400).json({ message: "Período inválido" });
      const key = typeof req.query.exercise === "string" ? exerciseKey(req.query.exercise) : null;
      const rows = await db
        .select()
        .from(workoutSets)
        .where(
          and(
            eq(workoutSets.userId, String(req.params.id)),
            gte(workoutSets.day, from),
            lte(workoutSets.day, to),
            key ? eq(workoutSets.exerciseKey, key) : undefined,
          ),
        )
        .orderBy(desc(workoutSets.day), asc(workoutSets.setNumber), asc(workoutSets.createdAt))
        .limit(MAX_ROWS);
      res.json(rows);
    } catch (error) {
      console.error("Sets list error:", error);
      res.status(500).json({ message: "Erro ao carregar as séries" });
    }
  });

  // Séries do último dia em que a pessoa fez este exercício (preenche a carga no treino)
  app.get("/api/user/:id/sets/last", requireOwner, async (req: Request, res: Response) => {
    try {
      const key = exerciseKey(String(req.query.exercise ?? ""));
      if (!key) return res.status(400).json({ message: "Informe o exercício" });
      const mine = and(eq(workoutSets.userId, String(req.params.id)), eq(workoutSets.exerciseKey, key));
      const [last] = await db.select({ day: workoutSets.day }).from(workoutSets).where(mine).orderBy(desc(workoutSets.day)).limit(1);
      if (!last) return res.json({ day: null, sets: [] });
      const sets = await db
        .select()
        .from(workoutSets)
        .where(and(mine, eq(workoutSets.day, last.day)))
        .orderBy(asc(workoutSets.setNumber), asc(workoutSets.createdAt));
      res.json({ day: last.day, sets });
    } catch (error) {
      console.error("Last sets error:", error);
      res.status(500).json({ message: "Erro ao carregar a última vez" });
    }
  });

  app.post("/api/user/:id/sets", requireOwner, async (req: Request, res: Response) => {
    try {
      const b = req.body ?? {};
      const name = typeof b.exerciseName === "string" ? b.exerciseName.trim() : "";
      const key = exerciseKey(name);
      if (!key || name.length > 80) return res.status(400).json({ message: "Exercício inválido" });
      if (!validDay(b.day) || b.day > todayBR()) return res.status(400).json({ message: "Data inválida" });
      if (!Number.isInteger(b.setNumber) || b.setNumber < 1 || b.setNumber > 30) return res.status(400).json({ message: "Número da série inválido" });
      const n = parseNumbers(b);
      if ("error" in n) return res.status(400).json({ message: n.error });
      const camera = b.source === "camera";
      const score = camera ? (b.score ?? null) : null;
      if (score !== null && (!Number.isInteger(score) || score < 0 || score > 100)) return res.status(400).json({ message: "Nota inválida" });
      const analysis = camera ? (b.analysis ?? null) : null;
      if (analysis !== null && (typeof analysis !== "object" || Array.isArray(analysis) || JSON.stringify(analysis).length > MAX_ANALYSIS)) {
        return res.status(400).json({ message: "Análise inválida" });
      }
      const [row] = await db
        .insert(workoutSets)
        .values({
          userId: String(req.params.id),
          day: b.day,
          exerciseKey: key,
          exerciseName: name,
          setNumber: b.setNumber,
          ...n,
          source: camera ? "camera" : "manual",
          score,
          analysis,
        })
        .returning();
      res.status(201).json(row);
    } catch (error) {
      console.error("Set save error:", error);
      res.status(500).json({ message: "Erro ao salvar a série" });
    }
  });

  app.put("/api/user/:id/sets/:setId", requireOwner, async (req: Request, res: Response) => {
    try {
      const n = parseNumbers(req.body);
      if ("error" in n) return res.status(400).json({ message: n.error });
      const setId = String(req.params.setId);
      const [row] = UUID_RE.test(setId)
        ? await db
            .update(workoutSets)
            .set(n)
            .where(and(eq(workoutSets.id, setId), eq(workoutSets.userId, String(req.params.id))))
            .returning()
        : [];
      if (!row) return res.status(404).json({ message: "Série não encontrada" });
      res.json(row);
    } catch (error) {
      console.error("Set update error:", error);
      res.status(500).json({ message: "Erro ao salvar a série" });
    }
  });

  // LGPD: apaga nota e números da análise; carga e repetições ficam. Antes de "/:setId".
  app.delete("/api/user/:id/sets/analysis", requireOwner, async (req: Request, res: Response) => {
    try {
      await db
        .update(workoutSets)
        .set({ analysis: null, score: null })
        .where(and(eq(workoutSets.userId, String(req.params.id)), eq(workoutSets.source, "camera")));
      res.json({ ok: true });
    } catch (error) {
      console.error("Sets analysis delete error:", error);
      res.status(500).json({ message: "Erro ao apagar as análises" });
    }
  });

  app.delete("/api/user/:id/sets/:setId", requireOwner, async (req: Request, res: Response) => {
    try {
      const setId = String(req.params.setId);
      const out = UUID_RE.test(setId)
        ? await db
            .delete(workoutSets)
            .where(and(eq(workoutSets.id, setId), eq(workoutSets.userId, String(req.params.id))))
            .returning({ id: workoutSets.id })
        : [];
      if (!out.length) return res.status(404).json({ message: "Série não encontrada" });
      res.json({ ok: true });
    } catch (error) {
      console.error("Set delete error:", error);
      res.status(500).json({ message: "Erro ao apagar a série" });
    }
  });
}
