// Rotas do check-in de atividade física: check-ins, progresso (XP, nível, sequências, medalhas),
// configurações (meta semanal, ranking) e ranking da semana. Todas exigem o token de sessão.
// O servidor é a fonte da verdade dos pontos: o XP vem de shared/gamification.ts, nunca do app.
import type { Express, Request, Response } from "express";
import { requireOwner, sessionUser } from "./auth";
import { storage, type CheckinLite } from "./storage";
import type { Checkin, User } from "../shared/schema";
import {
  ACTIVITY_IDS,
  RULES,
  addDays,
  bonusEvents,
  clampGoal,
  dayOf,
  dayStreak,
  diffDays,
  levelOf,
  todayBR,
  totalXp,
  weekDays,
  weekStart,
  weekStreak,
  weekXp,
  xpForDay,
  type BonusEvent,
} from "../shared/gamification";
import { TIER_ORDER, currentMonthChallenge, evaluateBadges, type BadgeState } from "../shared/badges";

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE = /^[0-9a-f-]{36}$/i;
const MAX_NOTE = 280;
const MAX_LABEL = 40;
const MAX_PHOTO_LENGTH = 300_000; // foto de 720 px, qualidade 0,6 (~60 a 150 KB em base64)
const RANKING_SIZE = 50;

const goalOf = (u: User | undefined) => clampGoal(u?.weeklyGoal ?? RULES.defaultGoal);

// Check-in como o app recebe (sem userId)
function publicCheckin(c: Checkin) {
  return {
    id: c.id,
    day: c.day,
    doneAt: c.doneAt,
    activity: c.activity,
    activityLabel: c.activityLabel,
    minutes: c.minutes,
    note: c.note,
    photo: c.photo,
    xp: c.xp,
    source: c.source,
    workoutHistoryId: c.workoutHistoryId,
  };
}

function validPhoto(photo: unknown): { error: string } | { photo: string | null } {
  if (photo === null || photo === undefined || photo === "") return { photo: null };
  if (typeof photo !== "string" || !photo.startsWith("data:image/jpeg;base64,")) return { error: "Foto inválida" };
  if (photo.length > MAX_PHOTO_LENGTH) return { error: "Foto muito grande" };
  return { photo };
}

function validNote(note: unknown): { error: string } | { note: string | null } {
  if (note === null || note === undefined) return { note: null };
  if (typeof note !== "string") return { error: "Comentário inválido" };
  const t = note.trim();
  if (t.length > MAX_NOTE) return { error: `Comentário com mais de ${MAX_NOTE} caracteres` };
  return { note: t || null };
}

/**
 * Recalcula e grava o XP dos check-ins de um dia (o limite diário e o bônus de atividade nova
 * dependem da ordem e do check-in anterior). Devolve a lista atualizada.
 */
async function recomputeDay(userId: string, day: string, list: CheckinLite[]): Promise<CheckinLite[]> {
  const before = list.filter((c) => c.day < day);
  const prevActivity = before.length ? before[before.length - 1].activity : null;
  const recalculated = xpForDay(list.filter((c) => c.day === day), prevActivity);
  for (const c of recalculated) {
    const old = list.find((x) => x.id === c.id);
    if (old && old.xp !== c.xp) await storage.updateCheckin(userId, c.id, { xp: c.xp });
  }
  const byId = new Map(recalculated.map((c) => [c.id, c.xp]));
  return list.map((c) => (byId.has(c.id) ? { ...c, xp: byId.get(c.id)! } : c));
}

const tierRank = (t: string | null) => (t === "unica" ? 1 : t ? TIER_ORDER.indexOf(t as any) + 1 : 0);

/**
 * Compara as medalhas calculadas com as gravadas: grava as conquistadas e as faixas novas,
 * e revoga (com histórico) as que deixaram de valer. Devolve as conquistas novas.
 */
async function syncBadges(userId: string, list: CheckinLite[], goal: number): Promise<BadgeState[]> {
  const states = evaluateBadges(list, goal);
  const stored = new Map((await storage.getUserBadges(userId)).map((b) => [b.badgeId, b]));
  const earned: BadgeState[] = [];
  for (const s of states) {
    const old = stored.get(s.id);
    const oldRank = old && !old.revokedAt ? tierRank(old.tier) : 0;
    const rank = tierRank(s.tier);
    if (rank > oldRank) {
      await storage.saveBadge(userId, s.id, s.tier!);
      earned.push(s);
    } else if (rank > 0 && rank < oldRank) {
      await storage.saveBadge(userId, s.id, s.tier!); // perdeu uma faixa, mas ainda tem a medalha
    } else if (rank === 0 && oldRank > 0) {
      await storage.revokeBadge(userId, s.id);
    }
  }
  // desafios do mês que deixaram de valer (só aparecem em states quando conquistados)
  const monthly = new Set(states.filter((s) => s.group === "desafio").map((s) => s.id));
  for (const [id, b] of stored) {
    if (id.startsWith("mes_ativo:") && !b.revokedAt && !monthly.has(id)) await storage.revokeBadge(userId, id);
  }
  return earned;
}

/** Progresso completo do usuário (aba Atividade, Perfil, Início). */
async function buildProgress(user: User, list: CheckinLite[]) {
  const goal = goalOf(user);
  const today = todayBR();
  const xp = totalXp(list, goal);
  const level = levelOf(xp);
  const days = weekDays(today);
  const activeSet = new Set(list.map((c) => c.day));
  const todayList = list.filter((c) => c.day === today);
  const stored = new Map((await storage.getUserBadges(user.id)).map((b) => [b.badgeId, b]));
  const badges = evaluateBadges(list, goal).map((b) => {
    const s = stored.get(b.id);
    return { ...b, earnedAt: s && !s.revokedAt ? s.earnedAt : null };
  });
  const month = currentMonthChallenge(list, today);
  if (!badges.some((b) => b.id === month.id)) badges.push({ ...month, earnedAt: null });
  return {
    xp,
    level,
    weeklyGoal: goal,
    week: {
      start: days[0],
      days: days.map((d) => ({ day: d, active: activeSet.has(d), today: d === today })),
      activeDays: days.filter((d) => activeSet.has(d)).length,
      xp: weekXp(list, goal, today),
    },
    streaks: {
      week: weekStreak(list, goal, today),
      day: dayStreak(list, today),
    },
    today: {
      day: today,
      checkins: todayList.length,
      xp: todayList.reduce((s, c) => s + c.xp, 0),
      canCheckin: todayList.length < RULES.maxCheckinsPerDay,
      lastActivity: list.length ? list[list.length - 1].activity : null,
    },
    totals: {
      checkins: list.length,
      minutes: list.reduce((s, c) => s + c.minutes, 0),
      badges: badges.filter((b) => b.tier).length,
    },
    badges,
  };
}

// Bônus que aparecem depois de uma mudança (para a comemoração)
const newBonuses = (before: BonusEvent[], after: BonusEvent[]) => {
  const key = (b: BonusEvent) => `${b.day}|${b.reason}|${b.xp}`;
  const old = new Set(before.map(key));
  return after.filter((b) => !old.has(key(b)));
};

export function registerCheckinRoutes(app: Express) {
  // Lista de check-ins de um período (padrão: últimos 30 dias)
  app.get("/api/user/:id/checkins", requireOwner, async (req: Request, res: Response) => {
    try {
      const id = String(req.params.id);
      const today = todayBR();
      const to = DAY_RE.test(String(req.query.to)) ? String(req.query.to) : today;
      const from = DAY_RE.test(String(req.query.from)) ? String(req.query.from) : addDays(to, -29);
      if (from > to || diffDays(to, from) > 366) return res.status(400).json({ message: "Período inválido" });
      const list = await storage.getCheckins(id, from, to);
      res.json(list.map(publicCheckin));
    } catch (error) {
      console.error("Get checkins error:", error);
      res.status(500).json({ message: "Erro ao carregar check-ins" });
    }
  });

  // Novo check-in (só o dia de hoje)
  app.post("/api/user/:id/checkins", requireOwner, async (req: Request, res: Response) => {
    try {
      const id = String(req.params.id);
      const user = await storage.getUser(id);
      if (!user) return res.status(404).json({ message: "Usuário não encontrado" });
      const b = req.body ?? {};
      const now = new Date();
      const today = todayBR();

      // data: hoje (aceita 1 dia de diferença por causa do relógio e do fuso do aparelho)
      const day = DAY_RE.test(String(b.day)) ? String(b.day) : today;
      if (Math.abs(diffDays(day, today)) > 1) return res.status(400).json({ message: "O check-in vale só para o dia de hoje" });
      let doneAt = b.doneAt ? new Date(b.doneAt) : now;
      if (Number.isNaN(doneAt.getTime())) return res.status(400).json({ message: "Horário inválido" });
      if (doneAt.getTime() > now.getTime() + 5 * 60000) return res.status(400).json({ message: "Horário no futuro" });
      if (dayOf(doneAt) !== day) doneAt = now; // horário de outro dia: usa o de agora

      const activity = String(b.activity ?? "");
      if (!ACTIVITY_IDS.includes(activity)) return res.status(400).json({ message: "Atividade inválida" });
      const label = typeof b.activityLabel === "string" ? b.activityLabel.trim().slice(0, MAX_LABEL) : "";
      if (activity === "outra" && !label) return res.status(400).json({ message: "Diga qual foi a atividade" });

      const minutes = Number(b.minutes);
      if (!Number.isInteger(minutes) || minutes < RULES.minMinutes || minutes > RULES.maxMinutes) {
        return res.status(400).json({ message: `Duração de ${RULES.minMinutes} min a ${RULES.maxMinutes / 60} h` });
      }
      const note = validNote(b.note);
      if ("error" in note) return res.status(400).json({ message: note.error });
      const photo = validPhoto(b.photo);
      if ("error" in photo) return res.status(400).json({ message: photo.error });
      const source = b.source === "treino_app" ? "treino_app" : "manual";
      const workoutHistoryId =
        source === "treino_app" && typeof b.workoutHistoryId === "string" ? b.workoutHistoryId.slice(0, 64) : null;

      const goal = goalOf(user);
      const before = await storage.getCheckinsLite([id]);
      if (before.filter((c) => c.day === day).length >= RULES.maxCheckinsPerDay) {
        return res.status(400).json({ message: `Limite de ${RULES.maxCheckinsPerDay} check-ins por dia` });
      }
      const xpBefore = totalXp(before, goal);

      const saved = await storage.addCheckin(id, {
        day,
        doneAt,
        activity,
        activityLabel: activity === "outra" ? label : null,
        minutes,
        note: note.note,
        photo: photo.photo,
        xp: 0,
        source,
        workoutHistoryId,
      });
      const lite: CheckinLite = {
        id: saved.id, userId: id, day, doneAt, activity, minutes, xp: 0, source,
        hasPhoto: !!photo.photo, noteLength: note.note?.length ?? 0,
      };
      const merged = [...before, lite].sort((a, b) => new Date(a.doneAt).getTime() - new Date(b.doneAt).getTime());
      const list = await recomputeDay(id, day, merged);
      const xp = list.find((c) => c.id === saved.id)!.xp;
      const newBadges = await syncBadges(id, list, goal);
      const xpAfter = totalXp(list, goal);
      const levelBefore = levelOf(xpBefore).level;
      const progress = await buildProgress(user, list);

      res.status(201).json({
        checkin: publicCheckin({ ...saved, xp }),
        xp,
        bonuses: newBonuses(bonusEvents(before, goal), bonusEvents(list, goal)),
        xpGained: xpAfter - xpBefore,
        levelUp: progress.level.level > levelBefore ? { from: levelBefore, to: progress.level.level, tier: progress.level.tier } : null,
        newBadges,
        streaks: progress.streaks,
        progress,
      });
    } catch (error) {
      console.error("Add checkin error:", error);
      res.status(500).json({ message: "Erro ao salvar o check-in" });
    }
  });

  // Edita só o comentário e a foto (atividade, duração e horário não mudam: não dá para inflar pontos)
  app.put("/api/user/:id/checkins/:cid", requireOwner, async (req: Request, res: Response) => {
    try {
      const id = String(req.params.id);
      const cid = String(req.params.cid);
      if (!UUID_RE.test(cid)) return res.status(400).json({ message: "Check-in inválido" });
      const user = await storage.getUser(id);
      const current = await storage.getCheckin(id, cid);
      if (!user || !current) return res.status(404).json({ message: "Check-in não encontrado" });
      const b = req.body ?? {};
      const data: { note?: string | null; photo?: string | null } = {};
      if ("note" in b) {
        const note = validNote(b.note);
        if ("error" in note) return res.status(400).json({ message: note.error });
        data.note = note.note;
      }
      if ("photo" in b) {
        const photo = validPhoto(b.photo);
        if ("error" in photo) return res.status(400).json({ message: photo.error });
        data.photo = photo.photo;
      }
      await storage.updateCheckin(id, cid, data);
      const goal = goalOf(user);
      const list = await recomputeDay(id, current.day, await storage.getCheckinsLite([id]));
      const newBadges = await syncBadges(id, list, goal);
      const updated = await storage.getCheckin(id, cid);
      res.json({ checkin: publicCheckin(updated!), newBadges, progress: await buildProgress(user, list) });
    } catch (error) {
      console.error("Update checkin error:", error);
      res.status(500).json({ message: "Erro ao atualizar o check-in" });
    }
  });

  app.delete("/api/user/:id/checkins/:cid", requireOwner, async (req: Request, res: Response) => {
    try {
      const id = String(req.params.id);
      const cid = String(req.params.cid);
      if (!UUID_RE.test(cid)) return res.status(400).json({ message: "Check-in inválido" });
      const user = await storage.getUser(id);
      const current = await storage.getCheckin(id, cid);
      if (!user || !current) return res.status(404).json({ message: "Check-in não encontrado" });
      await storage.deleteCheckin(id, cid);
      const list = await recomputeDay(id, current.day, await storage.getCheckinsLite([id]));
      await syncBadges(id, list, goalOf(user));
      res.json({ ok: true, progress: await buildProgress(user, list) });
    } catch (error) {
      console.error("Delete checkin error:", error);
      res.status(500).json({ message: "Erro ao excluir o check-in" });
    }
  });

  app.get("/api/user/:id/progress", requireOwner, async (req: Request, res: Response) => {
    try {
      const id = String(req.params.id);
      const user = await storage.getUser(id);
      if (!user) return res.status(404).json({ message: "Usuário não encontrado" });
      res.json(await buildProgress(user, await storage.getCheckinsLite([id])));
    } catch (error) {
      console.error("Get progress error:", error);
      res.status(500).json({ message: "Erro ao carregar o progresso" });
    }
  });

  // Meta semanal e participação no ranking
  app.put("/api/user/:id/settings", requireOwner, async (req: Request, res: Response) => {
    try {
      const id = String(req.params.id);
      const b = req.body ?? {};
      const data: { weeklyGoal?: number; rankingOptIn?: boolean; rankingName?: string | null } = {};
      if ("weeklyGoal" in b) {
        const g = Number(b.weeklyGoal);
        if (!Number.isInteger(g) || g < RULES.minGoal || g > RULES.maxGoal) {
          return res.status(400).json({ message: `Meta de ${RULES.minGoal} a ${RULES.maxGoal} dias` });
        }
        data.weeklyGoal = g;
      }
      if ("rankingOptIn" in b) data.rankingOptIn = b.rankingOptIn === true;
      if ("rankingName" in b) {
        const n = typeof b.rankingName === "string" ? b.rankingName.trim().replace(/\s+/g, " ") : "";
        if (n.length > 24) return res.status(400).json({ message: "Apelido com mais de 24 caracteres" });
        data.rankingName = n || null;
      }
      const user = await storage.updateSettings(id, data);
      if (!user) return res.status(404).json({ message: "Usuário não encontrado" });
      // a meta muda as medalhas de semana na meta
      if ("weeklyGoal" in data) await syncBadges(id, await storage.getCheckinsLite([id]), goalOf(user));
      res.json({
        weeklyGoal: goalOf(user),
        rankingOptIn: user.rankingOptIn ?? false,
        rankingName: user.rankingName ?? null,
      });
    } catch (error) {
      console.error("Update settings error:", error);
      res.status(500).json({ message: "Erro ao salvar as configurações" });
    }
  });

  // Ranking da semana (segunda a domingo, horário de Brasília). Só quem aceitou participar.
  // LGPD: devolve só nome curto, foto de perfil, nível e XP da semana. Nada de id, e-mail
  // ou foto de check-in.
  app.get("/api/ranking/week", requireOwner, async (req: Request, res: Response) => {
    try {
      const me = sessionUser(req)!;
      const today = todayBR();
      const users = await storage.getRankingUsers();
      const all = await storage.getCheckinsLite(users.map((u) => u.id));
      const byUser = new Map<string, CheckinLite[]>();
      for (const c of all) byUser.set(c.userId, [...(byUser.get(c.userId) || []), c]);
      const rows = users
        .map((u) => {
          const list = byUser.get(u.id) || [];
          const goal = goalOf(u);
          return {
            uid: u.id,
            name: displayName(u),
            avatar: u.avatar ?? null,
            level: levelOf(totalXp(list, goal)).level,
            weekXp: weekXp(list, goal, today),
            activeDays: new Set(list.filter((c) => weekStart(c.day) === weekStart(today)).map((c) => c.day)).size,
          };
        })
        .sort((a, b) => b.weekXp - a.weekXp || b.activeDays - a.activeDays || a.name.localeCompare(b.name, "pt-BR"));
      const ranked = rows.map(({ uid, ...r }, i) => ({ position: i + 1, ...r, isMe: uid === me }));
      const mine = ranked.find((r) => r.isMe) ?? null;
      res.json({
        weekStart: weekStart(today),
        resetsOn: addDays(weekStart(today), 7),
        participants: ranked.length,
        optedIn: !!mine,
        top: ranked.slice(0, RANKING_SIZE),
        me: mine,
      });
    } catch (error) {
      console.error("Ranking error:", error);
      res.status(500).json({ message: "Erro ao carregar o ranking" });
    }
  });
}

/** Apelido escolhido, ou primeiro nome mais a inicial do último sobrenome ("Ana S."). */
export function displayName(u: User): string {
  if (u.rankingName) return u.rankingName;
  const parts = u.name.trim().split(/\s+/);
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.` : parts[0];
}
