// Comunidade: tópicos, comentários com respostas (um nível), curtidas, denúncias, bloqueios
// e moderação pelo admin (ADMIN_EMAILS). Todas as rotas exigem o token de sessão.
// LGPD: o app recebe só nome curto, foto de perfil e nível do autor. Nunca id, e-mail
// ou dados de check-in. Conteúdo de quem foi suspenso ou bloqueado não aparece.
import type { Express, Request, Response } from "express";
import { and, desc, eq, gt, gte, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { db } from "./db";
import { isAdminEmail, requireOwner, sessionUser } from "./auth";
import { storage, type CheckinLite } from "./storage";
import { displayName } from "./checkins";
import { notifications, posts, postComments, postLikes, reports, userBlocks, users, type Post, type PostComment, type User } from "../shared/schema";
import { CATEGORY_IDS, LIMITS, REPORT_REASON_IDS, SALE_MESSAGE, flagSale } from "../shared/community";
import { RULES, clampGoal, levelOf, totalXp } from "../shared/gamification";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Target = "post" | "comment";

const clean = (v: unknown) => (typeof v === "string" ? v.trim().replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n") : "");
const oneLine = (v: unknown) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "");

function validJpeg(v: unknown, max: number): { error: string } | { value: string | null } {
  if (v === null || v === undefined || v === "") return { value: null };
  if (typeof v !== "string" || !v.startsWith("data:image/jpeg;base64,")) return { error: "Foto inválida" };
  if (v.length > max) return { error: "Foto muito grande" };
  return { value: v };
}

function saleError(...texts: string[]): string | null {
  for (const t of texts) {
    const r = flagSale(t);
    if (r) return SALE_MESSAGE[r] ?? "Esse texto não é permitido na comunidade.";
  }
  return null;
}

// ---------- autores ----------
interface Author {
  name: string;
  avatar: string | null;
  level: number;
}

async function authorsOf(ids: string[]): Promise<Map<string, Author>> {
  const unique = [...new Set(ids)];
  const map = new Map<string, Author>();
  if (!unique.length) return map;
  const list = await db.select().from(users).where(inArray(users.id, unique));
  const lite = await storage.getCheckinsLite(unique);
  const byUser = new Map<string, CheckinLite[]>();
  for (const c of lite) byUser.set(c.userId, [...(byUser.get(c.userId) || []), c]);
  for (const u of list) {
    const goal = clampGoal(u.weeklyGoal ?? RULES.defaultGoal);
    map.set(u.id, {
      name: displayName(u),
      avatar: u.avatar ?? null,
      level: levelOf(totalXp(byUser.get(u.id) || [], goal)).level,
    });
  }
  return map;
}

const UNKNOWN: Author = { name: "Usuário", avatar: null, level: 1 };

// Autores que eu não vejo: bloqueados por mim, quem me bloqueou e suspensos
async function hiddenAuthors(me: string): Promise<string[]> {
  const blocks = await db
    .select()
    .from(userBlocks)
    .where(or(eq(userBlocks.blockerId, me), eq(userBlocks.blockedId, me)));
  const banned = await db.select({ id: users.id }).from(users).where(sql`${users.communityBannedAt} is not null`);
  const ids = new Set<string>();
  for (const b of blocks) ids.add(b.blockerId === me ? b.blockedId : b.blockerId);
  for (const b of banned) if (b.id !== me) ids.add(b.id);
  return [...ids];
}

async function getUser(id: string): Promise<User | undefined> {
  return storage.getUser(id);
}

/** Usuário que pode escrever: aceitou as regras e não está suspenso. Senão responde e devolve null. */
async function writer(req: Request, res: Response): Promise<User | null> {
  const user = await getUser(sessionUser(req)!);
  if (!user) {
    res.status(401).json({ message: "Sessão expirada. Entre de novo." });
    return null;
  }
  if (user.communityBannedAt) {
    res.status(403).json({ message: "Sua conta está suspensa na comunidade. Você ainda pode ler os tópicos." });
    return null;
  }
  if (!user.communityAcceptedAt) {
    res.status(403).json({ message: "Aceite as regras da comunidade para participar." });
    return null;
  }
  return user;
}

async function recountComments(postId: string) {
  await db
    .update(posts)
    .set({
      commentCount: sql`(select count(*)::int from ${postComments} where ${postComments.postId} = ${postId} and ${postComments.status} = 'visible')`,
    })
    .where(eq(posts.id, postId));
}

async function recountLikes(type: Target, id: string) {
  const count = sql`(select count(*)::int from ${postLikes} where ${postLikes.targetType} = ${type} and ${postLikes.targetId} = ${id})`;
  if (type === "post") await db.update(posts).set({ likeCount: count }).where(eq(posts.id, id));
  else await db.update(postComments).set({ likeCount: count }).where(eq(postComments.id, id));
}

async function findTarget(type: Target, id: string): Promise<{ userId: string; status: string; postId: string } | null> {
  if (!UUID_RE.test(id)) return null;
  if (type === "post") {
    const [p] = await db.select().from(posts).where(eq(posts.id, id));
    return p ? { userId: p.userId, status: p.status, postId: p.id } : null;
  }
  const [c] = await db.select().from(postComments).where(eq(postComments.id, id));
  return c ? { userId: c.userId, status: c.status, postId: c.postId } : null;
}

async function setTargetStatus(type: Target, id: string, status: string) {
  if (type === "post") {
    await db.update(posts).set({ status }).where(eq(posts.id, id));
  } else {
    const [c] = await db.update(postComments).set({ status }).where(eq(postComments.id, id)).returning();
    if (c) await recountComments(c.postId);
  }
}

async function resolveReports(type: Target, id: string, resolution: string) {
  await db
    .update(reports)
    .set({ resolvedAt: new Date(), resolution })
    .where(and(eq(reports.targetType, type), eq(reports.targetId, id), isNull(reports.resolvedAt)));
}

const parseTarget = (v: unknown): Target | null => (v === "post" || v === "comment" ? v : null);

// ---------- formato de saída ----------
function feedItem(p: Post & { excerpt: string }, a: Author, me: string, liked: Set<string>) {
  return {
    id: p.id,
    category: p.category,
    title: p.title,
    excerpt: p.excerpt,
    thumb: p.thumb ?? null,
    hasPhoto: !!p.thumb,
    likeCount: p.likeCount,
    commentCount: p.commentCount,
    likedByMe: liked.has(p.id),
    isMine: p.userId === me,
    status: p.status,
    createdAt: p.createdAt,
    editedAt: p.editedAt,
    author: a,
  };
}

function commentItem(c: PostComment, a: Author, me: string, liked: Set<string>, admin: boolean) {
  const removed = c.status === "removed";
  return {
    id: c.id,
    parentId: c.parentId,
    body: removed ? null : c.body,
    removed,
    status: c.status,
    likeCount: c.likeCount,
    likedByMe: liked.has(c.id),
    isMine: c.userId === me,
    canDelete: !removed && (c.userId === me || admin),
    createdAt: c.createdAt,
    editedAt: c.editedAt,
    author: removed ? UNKNOWN : a,
  };
}

export function registerCommunityRoutes(app: Express) {
  app.use("/api/community", requireOwner);

  // Token de push do aparelho (Expo). null desliga os avisos.
  app.put("/api/user/:id/push-token", requireOwner, async (req: Request, res: Response) => {
    try {
      const token = req.body?.token;
      if (token !== null && (typeof token !== "string" || !/^ExponentPushToken\[[A-Za-z0-9_-]+\]$/.test(token))) {
        return res.status(400).json({ message: "Token inválido" });
      }
      await db.update(users).set({ pushToken: token }).where(eq(users.id, String(req.params.id)));
      res.json({ ok: true });
    } catch (error) {
      console.error("Push token error:", error);
      res.status(500).json({ message: "Erro ao salvar" });
    }
  });

  // Situação do usuário na comunidade
  app.get("/api/community/me", async (req: Request, res: Response) => {
    try {
      const user = await getUser(sessionUser(req)!);
      if (!user) return res.status(401).json({ message: "Sessão expirada. Entre de novo." });
      res.json({
        accepted: !!user.communityAcceptedAt,
        banned: !!user.communityBannedAt,
        isAdmin: isAdminEmail(user.email),
      });
    } catch (error) {
      console.error("Community me error:", error);
      res.status(500).json({ message: "Erro ao carregar a comunidade" });
    }
  });

  app.post("/api/community/accept", async (req: Request, res: Response) => {
    try {
      const me = sessionUser(req)!;
      await db.update(users).set({ communityAcceptedAt: new Date() }).where(eq(users.id, me));
      res.json({ accepted: true });
    } catch (error) {
      console.error("Community accept error:", error);
      res.status(500).json({ message: "Erro ao salvar" });
    }
  });

  // Feed: ?category=&sort=recent|hot&cursor=<offset>
  app.get("/api/community/posts", async (req: Request, res: Response) => {
    try {
      const me = sessionUser(req)!;
      const category = typeof req.query.category === "string" && CATEGORY_IDS.includes(req.query.category) ? req.query.category : null;
      const sort = req.query.sort === "hot" ? "hot" : "recent";
      const offset = Math.max(0, Math.min(10_000, Number(req.query.cursor) || 0));
      const hidden = await hiddenAuthors(me);

      const conds = [
        or(eq(posts.status, "visible"), and(eq(posts.status, "hidden"), eq(posts.userId, me))),
        category ? eq(posts.category, category) : undefined,
        hidden.length ? sql`${posts.userId} not in (${sql.join(hidden.map((h) => sql`${h}::uuid`), sql`, `)})` : undefined,
      ].filter(Boolean);

      const order =
        sort === "hot"
          ? sql`(${posts.likeCount} + 2 * ${posts.commentCount} + 1) / power(extract(epoch from (now() - ${posts.createdAt})) / 3600 + 2, 1.5) desc`
          : sql`${posts.lastActivityAt} desc`;

      const rows = await db
        .select({
          id: posts.id,
          userId: posts.userId,
          category: posts.category,
          title: posts.title,
          excerpt: sql<string>`left(${posts.body}, 220)`,
          thumb: posts.thumb,
          likeCount: posts.likeCount,
          commentCount: posts.commentCount,
          status: posts.status,
          createdAt: posts.createdAt,
          editedAt: posts.editedAt,
        })
        .from(posts)
        .where(and(...conds))
        .orderBy(order, desc(posts.id))
        .limit(LIMITS.pageSize + 1)
        .offset(offset);

      const page = rows.slice(0, LIMITS.pageSize);
      const ids = page.map((p) => p.id);
      const likes = ids.length
        ? await db
            .select({ id: postLikes.targetId })
            .from(postLikes)
            .where(and(eq(postLikes.userId, me), eq(postLikes.targetType, "post"), inArray(postLikes.targetId, ids)))
        : [];
      const liked = new Set(likes.map((l) => l.id));
      const authors = await authorsOf(page.map((p) => p.userId));
      res.json({
        items: page.map((p) => feedItem(p as any, authors.get(p.userId) ?? UNKNOWN, me, liked)),
        nextCursor: rows.length > LIMITS.pageSize ? offset + LIMITS.pageSize : null,
      });
    } catch (error) {
      console.error("Community feed error:", error);
      res.status(500).json({ message: "Erro ao carregar os tópicos" });
    }
  });

  // Tópico completo com comentários e respostas
  app.get("/api/community/posts/:pid", async (req: Request, res: Response) => {
    try {
      const me = sessionUser(req)!;
      const pid = String(req.params.pid);
      if (!UUID_RE.test(pid)) return res.status(404).json({ message: "Tópico não encontrado" });
      const user = await getUser(me);
      const admin = isAdminEmail(user?.email);
      const [p] = await db.select().from(posts).where(eq(posts.id, pid));
      const hidden = await hiddenAuthors(me);
      if (
        !p ||
        p.status === "removed" ||
        (p.status === "hidden" && p.userId !== me && !admin) ||
        (hidden.includes(p.userId) && !admin)
      ) {
        return res.status(404).json({ message: "Tópico não encontrado ou removido" });
      }

      const all = await db.select().from(postComments).where(eq(postComments.postId, pid)).orderBy(postComments.createdAt);
      const visibleTo = (c: PostComment) =>
        !hidden.includes(c.userId) && (c.status === "visible" || (c.status === "hidden" && (c.userId === me || admin)));
      const replies = all.filter((c) => c.parentId && visibleTo(c));
      const hasReplies = new Set(replies.map((r) => r.parentId));
      // comentário raiz removido continua como "Comentário removido" se tiver respostas
      const roots = all.filter((c) => !c.parentId && (visibleTo(c) || (c.status === "removed" && hasReplies.has(c.id))));
      const shown = [...roots, ...replies];

      const likeIds = [p.id, ...shown.map((c) => c.id)];
      const likes = await db
        .select({ id: postLikes.targetId })
        .from(postLikes)
        .where(and(eq(postLikes.userId, me), inArray(postLikes.targetId, likeIds)));
      const liked = new Set(likes.map((l) => l.id));
      const authors = await authorsOf([p.userId, ...shown.map((c) => c.userId)]);
      const ageHours = (Date.now() - new Date(p.createdAt).getTime()) / 3_600_000;

      res.json({
        post: {
          ...feedItem({ ...p, excerpt: "" }, authors.get(p.userId) ?? UNKNOWN, me, liked),
          body: p.body,
          photo: p.photo ?? null,
          canEdit: p.userId === me && ageHours <= LIMITS.editHours,
          canDelete: p.userId === me || admin,
        },
        comments: roots.map((r) => ({
          ...commentItem(r, authors.get(r.userId) ?? UNKNOWN, me, liked, admin),
          replies: replies
            .filter((c) => c.parentId === r.id)
            .map((c) => commentItem(c, authors.get(c.userId) ?? UNKNOWN, me, liked, admin)),
        })),
      });
    } catch (error) {
      console.error("Community post error:", error);
      res.status(500).json({ message: "Erro ao carregar o tópico" });
    }
  });

  // Criar tópico
  app.post("/api/community/posts", async (req: Request, res: Response) => {
    try {
      const user = await writer(req, res);
      if (!user) return;
      const b = req.body ?? {};
      const category = String(b.category || "");
      if (!CATEGORY_IDS.includes(category)) return res.status(400).json({ message: "Escolha uma categoria" });
      const title = oneLine(b.title);
      const body = clean(b.body);
      if (title.length < LIMITS.titleMin || title.length > LIMITS.titleMax) {
        return res.status(400).json({ message: `Título de ${LIMITS.titleMin} a ${LIMITS.titleMax} caracteres` });
      }
      if (body.length < LIMITS.bodyMin || body.length > LIMITS.bodyMax) {
        return res.status(400).json({ message: `Texto de até ${LIMITS.bodyMax} caracteres` });
      }
      const sale = saleError(title, body);
      if (sale) return res.status(400).json({ message: sale });
      const photo = validJpeg(b.photo, LIMITS.photoMax);
      if ("error" in photo) return res.status(400).json({ message: photo.error });
      const thumb = validJpeg(b.thumb, LIMITS.thumbMax);
      if ("error" in thumb) return res.status(400).json({ message: thumb.error });

      const [{ n }] = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(posts)
        .where(and(eq(posts.userId, user.id), gte(posts.createdAt, new Date(Date.now() - 86_400_000))));
      if (n >= LIMITS.postsPerDay) {
        return res.status(429).json({ message: `Limite de ${LIMITS.postsPerDay} tópicos por dia. Volte amanhã.` });
      }

      const [p] = await db
        .insert(posts)
        .values({
          userId: user.id,
          category,
          title,
          body,
          photo: photo.value,
          thumb: photo.value ? thumb.value ?? null : null,
        })
        .returning();
      res.status(201).json({ id: p.id });
    } catch (error) {
      console.error("Community create error:", error);
      res.status(500).json({ message: "Erro ao publicar o tópico" });
    }
  });

  // Editar tópico (autor, até 24 h): título, texto, categoria e remover a foto
  app.put("/api/community/posts/:pid", async (req: Request, res: Response) => {
    try {
      const user = await writer(req, res);
      if (!user) return;
      const pid = String(req.params.pid);
      if (!UUID_RE.test(pid)) return res.status(404).json({ message: "Tópico não encontrado" });
      const [p] = await db.select().from(posts).where(eq(posts.id, pid));
      if (!p || p.status === "removed") return res.status(404).json({ message: "Tópico não encontrado" });
      if (p.userId !== user.id) return res.status(403).json({ message: "Só quem publicou pode editar" });
      if ((Date.now() - new Date(p.createdAt).getTime()) / 3_600_000 > LIMITS.editHours) {
        return res.status(400).json({ message: `Só dá para editar nas primeiras ${LIMITS.editHours} horas` });
      }
      const b = req.body ?? {};
      const data: Partial<Post> = { editedAt: new Date() };
      if ("category" in b) {
        if (!CATEGORY_IDS.includes(String(b.category))) return res.status(400).json({ message: "Escolha uma categoria" });
        data.category = String(b.category);
      }
      if ("title" in b) {
        const title = oneLine(b.title);
        if (title.length < LIMITS.titleMin || title.length > LIMITS.titleMax) {
          return res.status(400).json({ message: `Título de ${LIMITS.titleMin} a ${LIMITS.titleMax} caracteres` });
        }
        data.title = title;
      }
      if ("body" in b) {
        const body = clean(b.body);
        if (body.length < LIMITS.bodyMin || body.length > LIMITS.bodyMax) {
          return res.status(400).json({ message: `Texto de até ${LIMITS.bodyMax} caracteres` });
        }
        data.body = body;
      }
      const sale = saleError(data.title ?? "", data.body ?? "");
      if (sale) return res.status(400).json({ message: sale });
      if (b.removePhoto === true) {
        data.photo = null;
        data.thumb = null;
      }
      await db.update(posts).set(data).where(eq(posts.id, pid));
      res.json({ id: pid });
    } catch (error) {
      console.error("Community edit error:", error);
      res.status(500).json({ message: "Erro ao salvar o tópico" });
    }
  });

  // Excluir tópico (autor ou admin)
  app.delete("/api/community/posts/:pid", async (req: Request, res: Response) => {
    try {
      const me = sessionUser(req)!;
      const user = await getUser(me);
      const pid = String(req.params.pid);
      const t = await findTarget("post", pid);
      if (!t || t.status === "removed") return res.status(404).json({ message: "Tópico não encontrado" });
      if (t.userId !== me && !isAdminEmail(user?.email)) return res.status(403).json({ message: "Acesso negado" });
      await setTargetStatus("post", pid, "removed");
      await resolveReports("post", pid, "removed");
      res.json({ ok: true });
    } catch (error) {
      console.error("Community delete error:", error);
      res.status(500).json({ message: "Erro ao excluir o tópico" });
    }
  });

  // Comentar ou responder: { body, parentId? }
  app.post("/api/community/posts/:pid/comments", async (req: Request, res: Response) => {
    try {
      const user = await writer(req, res);
      if (!user) return;
      const pid = String(req.params.pid);
      const t = await findTarget("post", pid);
      if (!t || t.status !== "visible") return res.status(404).json({ message: "Tópico não encontrado ou removido" });
      const hidden = await hiddenAuthors(user.id);
      if (hidden.includes(t.userId)) return res.status(404).json({ message: "Tópico não encontrado ou removido" });
      const body = clean(req.body?.body);
      if (!body) return res.status(400).json({ message: "Escreva o comentário" });
      if (body.length > LIMITS.commentMax) {
        return res.status(400).json({ message: `Comentário de até ${LIMITS.commentMax} caracteres` });
      }
      const sale = saleError(body);
      if (sale) return res.status(400).json({ message: sale });

      let parentId: string | null = null;
      if (req.body?.parentId) {
        const pidStr = String(req.body.parentId);
        if (!UUID_RE.test(pidStr)) return res.status(400).json({ message: "Comentário não encontrado" });
        const [parent] = await db.select().from(postComments).where(eq(postComments.id, pidStr));
        if (!parent || parent.postId !== pid) return res.status(400).json({ message: "Comentário não encontrado" });
        parentId = parent.parentId ?? parent.id; // um nível só: resposta de resposta vai para a raiz
      }

      const [{ n }] = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(postComments)
        .where(and(eq(postComments.userId, user.id), gte(postComments.createdAt, new Date(Date.now() - 86_400_000))));
      if (n >= LIMITS.commentsPerDay) {
        return res.status(429).json({ message: `Limite de ${LIMITS.commentsPerDay} comentários por dia. Volte amanhã.` });
      }

      const [c] = await db.insert(postComments).values({ postId: pid, userId: user.id, parentId, body }).returning();
      await recountComments(pid);
      await db.update(posts).set({ lastActivityAt: new Date() }).where(eq(posts.id, pid));
      await addCommentNotifications(pid, t.userId, c, user.id);
      notifyComment(pid, c, user).catch((e) => console.error("Push error:", e));
      res.status(201).json({ id: c.id, parentId });
    } catch (error) {
      console.error("Community comment error:", error);
      res.status(500).json({ message: "Erro ao enviar o comentário" });
    }
  });

  // Editar comentário (autor)
  app.put("/api/community/comments/:cid", async (req: Request, res: Response) => {
    try {
      const user = await writer(req, res);
      if (!user) return;
      const cid = String(req.params.cid);
      const t = await findTarget("comment", cid);
      if (!t || t.status === "removed") return res.status(404).json({ message: "Comentário não encontrado" });
      if (t.userId !== user.id) return res.status(403).json({ message: "Só quem comentou pode editar" });
      const body = clean(req.body?.body);
      if (!body || body.length > LIMITS.commentMax) {
        return res.status(400).json({ message: `Comentário de até ${LIMITS.commentMax} caracteres` });
      }
      const sale = saleError(body);
      if (sale) return res.status(400).json({ message: sale });
      await db.update(postComments).set({ body, editedAt: new Date() }).where(eq(postComments.id, cid));
      res.json({ id: cid });
    } catch (error) {
      console.error("Community comment edit error:", error);
      res.status(500).json({ message: "Erro ao salvar o comentário" });
    }
  });

  // Excluir comentário (autor ou admin)
  app.delete("/api/community/comments/:cid", async (req: Request, res: Response) => {
    try {
      const me = sessionUser(req)!;
      const user = await getUser(me);
      const cid = String(req.params.cid);
      const t = await findTarget("comment", cid);
      if (!t || t.status === "removed") return res.status(404).json({ message: "Comentário não encontrado" });
      if (t.userId !== me && !isAdminEmail(user?.email)) return res.status(403).json({ message: "Acesso negado" });
      await setTargetStatus("comment", cid, "removed");
      await resolveReports("comment", cid, "removed");
      res.json({ ok: true });
    } catch (error) {
      console.error("Community comment delete error:", error);
      res.status(500).json({ message: "Erro ao excluir o comentário" });
    }
  });

  // Curtir e descurtir (idempotente)
  const like = (type: Target, on: boolean) => async (req: Request, res: Response) => {
    try {
      const user = await writer(req, res);
      if (!user) return;
      const id = String(req.params.tid);
      const t = await findTarget(type, id);
      if (!t || t.status !== "visible") return res.status(404).json({ message: "Não encontrado" });
      if (on) {
        const inserted = await db
          .insert(postLikes)
          .values({ userId: user.id, targetType: type, targetId: id })
          .onConflictDoNothing()
          .returning({ id: postLikes.id });
        if (inserted.length && type === "post") await addLikeNotification(id, t.userId, user.id);
      } else {
        await db
          .delete(postLikes)
          .where(and(eq(postLikes.userId, user.id), eq(postLikes.targetType, type), eq(postLikes.targetId, id)));
      }
      await recountLikes(type, id);
      const table = type === "post" ? posts : postComments;
      const [row] = await db.select({ likeCount: table.likeCount }).from(table).where(eq(table.id, id));
      res.json({ liked: on, likeCount: row?.likeCount ?? 0 });
    } catch (error) {
      console.error("Community like error:", error);
      res.status(500).json({ message: "Erro ao curtir" });
    }
  };
  app.post("/api/community/posts/:tid/like", like("post", true));
  app.delete("/api/community/posts/:tid/like", like("post", false));
  app.post("/api/community/comments/:tid/like", like("comment", true));
  app.delete("/api/community/comments/:tid/like", like("comment", false));

  // Denunciar: { targetType, targetId, reason, note? }. Com 3 denúncias distintas, fica oculto.
  app.post("/api/community/report", async (req: Request, res: Response) => {
    try {
      const me = sessionUser(req)!;
      const b = req.body ?? {};
      const type = parseTarget(b.targetType);
      const id = String(b.targetId || "");
      if (!type) return res.status(400).json({ message: "Denúncia inválida" });
      if (!REPORT_REASON_IDS.includes(String(b.reason))) return res.status(400).json({ message: "Escolha um motivo" });
      const note = oneLine(b.note).slice(0, LIMITS.reportNoteMax) || null;
      const t = await findTarget(type, id);
      if (!t || t.status === "removed") return res.status(404).json({ message: "Não encontrado" });
      if (t.userId === me) return res.status(400).json({ message: "Você não pode denunciar o próprio conteúdo" });
      await db
        .insert(reports)
        .values({ reporterId: me, targetType: type, targetId: id, reason: String(b.reason), note })
        .onConflictDoNothing();
      const [{ n }] = await db
        .select({ n: sql<number>`count(distinct ${reports.reporterId})::int` })
        .from(reports)
        .where(and(eq(reports.targetType, type), eq(reports.targetId, id), isNull(reports.resolvedAt)));
      if (n >= LIMITS.reportsToHide && t.status === "visible") await setTargetStatus(type, id, "hidden");
      res.json({ ok: true });
    } catch (error) {
      console.error("Community report error:", error);
      res.status(500).json({ message: "Erro ao enviar a denúncia" });
    }
  });

  // Bloqueios
  app.get("/api/community/blocks", async (req: Request, res: Response) => {
    try {
      const me = sessionUser(req)!;
      const list = await db.select().from(userBlocks).where(eq(userBlocks.blockerId, me)).orderBy(desc(userBlocks.createdAt));
      const authors = await authorsOf(list.map((b) => b.blockedId));
      res.json(
        list.map((b) => {
          const a = authors.get(b.blockedId) ?? UNKNOWN;
          return { id: b.id, name: a.name, avatar: a.avatar };
        }),
      );
    } catch (error) {
      console.error("Community blocks error:", error);
      res.status(500).json({ message: "Erro ao carregar os bloqueios" });
    }
  });

  // Bloquear o autor de um tópico ou comentário: { targetType, targetId }
  app.post("/api/community/blocks", async (req: Request, res: Response) => {
    try {
      const me = sessionUser(req)!;
      const type = parseTarget(req.body?.targetType);
      const t = type ? await findTarget(type, String(req.body?.targetId || "")) : null;
      if (!t) return res.status(404).json({ message: "Não encontrado" });
      if (t.userId === me) return res.status(400).json({ message: "Você não pode bloquear a si mesmo" });
      await db.insert(userBlocks).values({ blockerId: me, blockedId: t.userId }).onConflictDoNothing();
      res.json({ ok: true });
    } catch (error) {
      console.error("Community block error:", error);
      res.status(500).json({ message: "Erro ao bloquear" });
    }
  });

  app.delete("/api/community/blocks/:bid", async (req: Request, res: Response) => {
    try {
      const me = sessionUser(req)!;
      const bid = String(req.params.bid);
      if (!UUID_RE.test(bid)) return res.status(404).json({ message: "Não encontrado" });
      await db.delete(userBlocks).where(and(eq(userBlocks.id, bid), eq(userBlocks.blockerId, me)));
      res.json({ ok: true });
    } catch (error) {
      console.error("Community unblock error:", error);
      res.status(500).json({ message: "Erro ao desbloquear" });
    }
  });

  // ---------- sininho ----------
  // Lista dos avisos (últimos 50) e quantos não foram lidos
  app.get("/api/community/notifications", async (req: Request, res: Response) => {
    try {
      const me = sessionUser(req)!;
      res.json(await listNotifications(me, null, 50));
    } catch (error) {
      console.error("Notifications error:", error);
      res.status(500).json({ message: "Erro ao carregar os avisos" });
    }
  });

  // Verificação em segundo plano: avisos não lidos criados depois de ?since= (ISO)
  app.get("/api/community/notifications/new", async (req: Request, res: Response) => {
    try {
      const me = sessionUser(req)!;
      const since = typeof req.query.since === "string" && !Number.isNaN(Date.parse(req.query.since)) ? new Date(req.query.since) : null;
      res.json(await listNotifications(me, since, 10, true));
    } catch (error) {
      console.error("Notifications new error:", error);
      res.status(500).json({ message: "Erro ao carregar os avisos" });
    }
  });

  // Marcar como lidos: { all: true } ou { ids: [...] }
  app.post("/api/community/notifications/read", async (req: Request, res: Response) => {
    try {
      const me = sessionUser(req)!;
      const ids: string[] = Array.isArray(req.body?.ids) ? req.body.ids.filter((x: unknown) => typeof x === "string" && UUID_RE.test(x)).slice(0, 100) : [];
      const where =
        req.body?.all === true
          ? and(eq(notifications.userId, me), isNull(notifications.readAt))
          : ids.length
            ? and(eq(notifications.userId, me), inArray(notifications.id, ids))
            : null;
      if (where) await db.update(notifications).set({ readAt: new Date() }).where(where);
      res.json({ ok: true });
    } catch (error) {
      console.error("Notifications read error:", error);
      res.status(500).json({ message: "Erro ao salvar" });
    }
  });

  // ---------- moderação (admin) ----------
  async function requireAdmin(req: Request, res: Response): Promise<boolean> {
    const user = await getUser(sessionUser(req)!);
    if (!isAdminEmail(user?.email)) {
      res.status(403).json({ message: "Acesso negado" });
      return false;
    }
    return true;
  }

  // Fila: conteúdo com denúncias abertas ou oculto
  app.get("/api/community/admin/queue", async (req: Request, res: Response) => {
    try {
      if (!(await requireAdmin(req, res))) return;
      const open = await db.select().from(reports).where(isNull(reports.resolvedAt)).orderBy(desc(reports.createdAt));
      const hiddenPosts = await db.select({ id: posts.id }).from(posts).where(eq(posts.status, "hidden"));
      const hiddenComments = await db.select({ id: postComments.id }).from(postComments).where(eq(postComments.status, "hidden"));
      const keys = new Map<string, { type: Target; id: string }>();
      for (const r of open) keys.set(`${r.targetType}:${r.targetId}`, { type: r.targetType as Target, id: r.targetId });
      for (const p of hiddenPosts) keys.set(`post:${p.id}`, { type: "post", id: p.id });
      for (const c of hiddenComments) keys.set(`comment:${c.id}`, { type: "comment", id: c.id });

      const postIds = [...keys.values()].filter((k) => k.type === "post").map((k) => k.id);
      const commentIds = [...keys.values()].filter((k) => k.type === "comment").map((k) => k.id);
      const ps = postIds.length ? await db.select().from(posts).where(inArray(posts.id, postIds)) : [];
      const cs = commentIds.length ? await db.select().from(postComments).where(inArray(postComments.id, commentIds)) : [];
      const authors = await authorsOf([...ps.map((p) => p.userId), ...cs.map((c) => c.userId)]);

      const items = [
        ...ps
          .filter((p) => p.status !== "removed")
          .map((p) => ({ type: "post" as const, id: p.id, postId: p.id, status: p.status, title: p.title, text: p.body.slice(0, 400), userId: p.userId, createdAt: p.createdAt })),
        ...cs
          .filter((c) => c.status !== "removed")
          .map((c) => ({ type: "comment" as const, id: c.id, postId: c.postId, status: c.status, title: null, text: c.body.slice(0, 400), userId: c.userId, createdAt: c.createdAt })),
      ].map(({ userId, ...it }) => {
        const rs = open.filter((r) => r.targetType === it.type && r.targetId === it.id);
        const reasons: Record<string, number> = {};
        for (const r of rs) reasons[r.reason] = (reasons[r.reason] || 0) + 1;
        return {
          ...it,
          author: authors.get(userId) ?? UNKNOWN,
          reports: rs.length,
          reasons,
          notes: rs.map((r) => r.note).filter(Boolean),
        };
      });
      items.sort((a, b) => b.reports - a.reports);
      res.json(items);
    } catch (error) {
      console.error("Community queue error:", error);
      res.status(500).json({ message: "Erro ao carregar a moderação" });
    }
  });

  // Resolver: { targetType, targetId, action: restore | remove | ban_user }
  app.post("/api/community/admin/resolve", async (req: Request, res: Response) => {
    try {
      if (!(await requireAdmin(req, res))) return;
      const type = parseTarget(req.body?.targetType);
      const id = String(req.body?.targetId || "");
      const action = String(req.body?.action || "");
      const t = type ? await findTarget(type, id) : null;
      if (!type || !t) return res.status(404).json({ message: "Não encontrado" });
      if (action === "restore") {
        await setTargetStatus(type, id, "visible");
        await resolveReports(type, id, "restored");
      } else if (action === "remove") {
        await setTargetStatus(type, id, "removed");
        await resolveReports(type, id, "removed");
      } else if (action === "ban_user") {
        await setTargetStatus(type, id, "removed");
        await resolveReports(type, id, "banned");
        await db.update(users).set({ communityBannedAt: new Date() }).where(eq(users.id, t.userId));
      } else {
        return res.status(400).json({ message: "Ação inválida" });
      }
      res.json({ ok: true });
    } catch (error) {
      console.error("Community resolve error:", error);
      res.status(500).json({ message: "Erro ao moderar" });
    }
  });
}

// ---------- sininho: criação e leitura ----------
async function addCommentNotifications(postId: string, postAuthor: string, c: PostComment, actor: string) {
  const rows: { userId: string; type: string }[] = [];
  if (postAuthor !== actor) rows.push({ userId: postAuthor, type: "comment" });
  if (c.parentId) {
    const [parent] = await db.select({ userId: postComments.userId }).from(postComments).where(eq(postComments.id, c.parentId));
    if (parent && parent.userId !== actor) {
      // o autor do tópico que também é o autor do comentário recebe só a resposta
      const i = rows.findIndex((r) => r.userId === parent.userId);
      if (i >= 0) rows.splice(i, 1);
      rows.push({ userId: parent.userId, type: "reply" });
    }
  }
  if (!rows.length) return;
  await db.insert(notifications).values(rows.map((r) => ({ ...r, actorId: actor, postId, commentId: c.id })));
}

// Curtida no tópico: um aviso por pessoa e tópico (curtir, descurtir e curtir de novo não repete)
async function addLikeNotification(postId: string, postAuthor: string, actor: string) {
  if (postAuthor === actor) return;
  const [exists] = await db
    .select({ id: notifications.id })
    .from(notifications)
    .where(and(eq(notifications.userId, postAuthor), eq(notifications.actorId, actor), eq(notifications.postId, postId), eq(notifications.type, "like_post")));
  if (!exists) await db.insert(notifications).values({ userId: postAuthor, type: "like_post", actorId: actor, postId });
}

const NOTIF_TEXT: Record<string, string> = {
  comment: "comentou no seu tópico",
  reply: "respondeu seu comentário",
  like_post: "curtiu seu tópico",
};

async function listNotifications(me: string, since: Date | null, limit: number, unreadOnly = false) {
  const hidden = await hiddenAuthors(me);
  const conds = [
    eq(notifications.userId, me),
    since ? gt(notifications.createdAt, since) : undefined,
    unreadOnly ? isNull(notifications.readAt) : undefined,
    hidden.length ? sql`${notifications.actorId} not in (${sql.join(hidden.map((h) => sql`${h}::uuid`), sql`, `)})` : undefined,
    sql`${posts.status} <> 'removed'`,
  ].filter(Boolean);
  const rows = await db
    .select({
      id: notifications.id,
      type: notifications.type,
      actorId: notifications.actorId,
      postId: notifications.postId,
      commentId: notifications.commentId,
      createdAt: notifications.createdAt,
      readAt: notifications.readAt,
      postTitle: posts.title,
      commentBody: postComments.body,
      commentStatus: postComments.status,
    })
    .from(notifications)
    .innerJoin(posts, eq(posts.id, notifications.postId))
    .leftJoin(postComments, eq(postComments.id, notifications.commentId))
    .where(and(...conds))
    .orderBy(desc(notifications.createdAt))
    .limit(limit);
  const visible = rows.filter((r) => !r.commentId || r.commentStatus === "visible");
  const authors = await authorsOf(visible.map((r) => r.actorId));
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(notifications)
    .innerJoin(posts, eq(posts.id, notifications.postId))
    .where(
      and(
        eq(notifications.userId, me),
        isNull(notifications.readAt),
        sql`${posts.status} <> 'removed'`,
        hidden.length ? sql`${notifications.actorId} not in (${sql.join(hidden.map((h) => sql`${h}::uuid`), sql`, `)})` : undefined,
      ),
    );
  return {
    unread: n,
    items: visible.map((r) => {
      const a = authors.get(r.actorId) ?? UNKNOWN;
      const body = r.commentBody ?? "";
      return {
        id: r.id,
        type: r.type,
        postId: r.postId,
        title: `${a.name} ${NOTIF_TEXT[r.type] ?? "interagiu com você"}`,
        text: r.commentId ? (body.length > 120 ? `${body.slice(0, 120)}…` : body) : r.postTitle,
        postTitle: r.postTitle,
        actor: a,
        createdAt: r.createdAt,
        read: !!r.readAt,
      };
    }),
  };
}

// ---------- notificações push (Expo) ----------
// Só envia para quem tem push_token salvo (app com notificações ativadas). No máximo um aviso
// por tópico a cada 10 minutos para o autor; respostas avisam o autor do comentário.
const PUSH_URL = "https://exp.host/--/api/v2/push/send";
const PUSH_GAP_MS = 10 * 60_000;

async function notifyComment(postId: string, c: PostComment, from: User) {
  const [p] = await db.select().from(posts).where(eq(posts.id, postId));
  if (!p) return;
  const targets = new Map<string, { title: string; body: string }>();
  const who = displayName(from);
  const preview = c.body.length > 90 ? `${c.body.slice(0, 90)}…` : c.body;

  if (p.userId !== from.id) {
    const recent = p.lastNotifiedAt && Date.now() - new Date(p.lastNotifiedAt).getTime() < PUSH_GAP_MS;
    if (!recent) targets.set(p.userId, { title: `${who} comentou no seu tópico`, body: preview });
  }
  if (c.parentId) {
    const [parent] = await db.select().from(postComments).where(eq(postComments.id, c.parentId));
    if (parent && parent.userId !== from.id) {
      targets.set(parent.userId, { title: `${who} respondeu seu comentário`, body: preview });
    }
  }
  if (!targets.size) return;

  // quem bloqueou o autor do comentário (ou foi bloqueado) não recebe
  const blocks = await db
    .select()
    .from(userBlocks)
    .where(or(eq(userBlocks.blockerId, from.id), eq(userBlocks.blockedId, from.id)));
  const skip = new Set(blocks.map((b) => (b.blockerId === from.id ? b.blockedId : b.blockerId)));
  const ids = [...targets.keys()].filter((id) => !skip.has(id));
  if (!ids.length) return;
  const rows = await db
    .select({ id: users.id, token: users.pushToken })
    .from(users)
    .where(and(inArray(users.id, ids), sql`${users.pushToken} is not null`, ne(users.pushToken, "")));
  const messages = rows.map((r) => ({
    to: r.token,
    sound: "default",
    title: targets.get(r.id)!.title,
    body: targets.get(r.id)!.body,
    data: { url: `/community-post?id=${postId}` },
  }));
  if (!messages.length) return;
  await fetch(PUSH_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(messages),
  });
  if (rows.some((r) => r.id === p.userId)) {
    await db.update(posts).set({ lastNotifiedAt: new Date() }).where(eq(posts.id, postId));
  }
}
