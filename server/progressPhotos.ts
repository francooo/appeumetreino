// Fotos de evolução (antes e atual) para o comparativo com cortina deslizante.
// Fotos do corpo são dado sensível (LGPD): todas as rotas exigem o token do dono e nada daqui
// aparece em outras rotas (Comunidade, ranking). A lista devolve só miniaturas.
import type { Express, Request, Response } from "express";
import { and, asc, count, desc, eq, lte } from "drizzle-orm";
import { db } from "./db";
import { requireOwner } from "./auth";
import { progressPhotos, weights } from "../shared/schema";
import { todayBR } from "../shared/gamification";

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const JPEG = "data:image/jpeg;base64,";
const MAX_PHOTO = 700_000; // ~500 KB de JPEG (1080 px de altura, qualidade 0,7)
const MAX_THUMB = 80_000;
const MAX_PHOTOS = 60;

// Peso registrado no dia da foto, ou o último antes dele
async function weightOn(userId: string, day: string): Promise<number | null> {
  const [w] = await db
    .select({ kg: weights.kg })
    .from(weights)
    .where(and(eq(weights.userId, userId), lte(weights.day, day)))
    .orderBy(desc(weights.day))
    .limit(1);
  return w?.kg ?? null;
}

export function registerProgressPhotoRoutes(app: Express) {
  app.get("/api/user/:id/progress-photos", requireOwner, async (req: Request, res: Response) => {
    try {
      const rows = await db
        .select({ id: progressPhotos.id, day: progressPhotos.day, weightKg: progressPhotos.weightKg, thumb: progressPhotos.thumb })
        .from(progressPhotos)
        .where(eq(progressPhotos.userId, String(req.params.id)))
        .orderBy(asc(progressPhotos.day), asc(progressPhotos.createdAt));
      res.json(rows);
    } catch (error) {
      console.error("Progress photos list error:", error);
      res.status(500).json({ message: "Erro ao carregar as fotos" });
    }
  });

  app.get("/api/user/:id/progress-photos/:photoId", requireOwner, async (req: Request, res: Response) => {
    try {
      const [row] = await db
        .select({ id: progressPhotos.id, day: progressPhotos.day, weightKg: progressPhotos.weightKg, photo: progressPhotos.photo })
        .from(progressPhotos)
        .where(and(eq(progressPhotos.id, String(req.params.photoId)), eq(progressPhotos.userId, String(req.params.id))));
      if (!row) return res.status(404).json({ message: "Foto não encontrada" });
      res.setHeader("Cache-Control", "private, no-store");
      res.json(row);
    } catch (error) {
      // id que não é uuid cai aqui
      res.status(404).json({ message: "Foto não encontrada" });
    }
  });

  app.post("/api/user/:id/progress-photos", requireOwner, async (req: Request, res: Response) => {
    try {
      const id = String(req.params.id);
      const { day, photo, thumb } = req.body ?? {};
      if (typeof day !== "string" || !DAY_RE.test(day) || day > todayBR() || day < "2000-01-01") {
        return res.status(400).json({ message: "Data inválida" });
      }
      if (typeof photo !== "string" || !photo.startsWith(JPEG) || typeof thumb !== "string" || !thumb.startsWith(JPEG)) {
        return res.status(400).json({ message: "Foto inválida" });
      }
      if (photo.length > MAX_PHOTO || thumb.length > MAX_THUMB) return res.status(400).json({ message: "Foto muito grande" });
      const [{ n }] = await db.select({ n: count() }).from(progressPhotos).where(eq(progressPhotos.userId, id));
      if (n >= MAX_PHOTOS) {
        return res.status(400).json({ message: `Limite de ${MAX_PHOTOS} fotos. Apague alguma para adicionar outra.` });
      }
      const weightKg = await weightOn(id, day);
      const [row] = await db
        .insert(progressPhotos)
        .values({ userId: id, day, photo, thumb, weightKg })
        .returning({ id: progressPhotos.id, day: progressPhotos.day, weightKg: progressPhotos.weightKg, thumb: progressPhotos.thumb });
      res.status(201).json(row);
    } catch (error) {
      console.error("Progress photo save error:", error);
      res.status(500).json({ message: "Erro ao salvar a foto" });
    }
  });

  app.delete("/api/user/:id/progress-photos/:photoId", requireOwner, async (req: Request, res: Response) => {
    try {
      const out = await db
        .delete(progressPhotos)
        .where(and(eq(progressPhotos.id, String(req.params.photoId)), eq(progressPhotos.userId, String(req.params.id))))
        .returning({ id: progressPhotos.id });
      if (!out.length) return res.status(404).json({ message: "Foto não encontrada" });
      res.json({ ok: true });
    } catch {
      res.status(404).json({ message: "Foto não encontrada" });
    }
  });

  // LGPD: apaga todas as fotos de evolução
  app.delete("/api/user/:id/progress-photos", requireOwner, async (req: Request, res: Response) => {
    try {
      await db.delete(progressPhotos).where(eq(progressPhotos.userId, String(req.params.id)));
      res.json({ ok: true });
    } catch (error) {
      console.error("Progress photos delete error:", error);
      res.status(500).json({ message: "Erro ao apagar as fotos" });
    }
  });
}
