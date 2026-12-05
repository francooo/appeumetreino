import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";

// Token de sessão: base64url(payload).base64url(HMAC-SHA256). Sem estado no servidor.
// SESSION_SECRET vem do ambiente (Vercel). Sem ela, em desenvolvimento usa um segredo
// temporário: os tokens deixam de valer quando o servidor reinicia.
const SECRET =
  process.env.SESSION_SECRET ||
  (() => {
    if (process.env.NODE_ENV === "production") {
      console.warn("AVISO: SESSION_SECRET nao configurada. Tokens de sessao valem so ate o proximo deploy.");
    }
    return crypto.randomBytes(32).toString("hex");
  })();

const TTL_DAYS = 180;

const b64 = (b: Buffer | string) => Buffer.from(b).toString("base64url");
const sign = (data: string) => crypto.createHmac("sha256", SECRET).update(data).digest("base64url");

export function signSession(userId: string): string {
  const now = Math.floor(Date.now() / 1000);
  const payload = b64(JSON.stringify({ uid: userId, iat: now, exp: now + TTL_DAYS * 86400 }));
  return `${payload}.${sign(payload)}`;
}

/** Id do usuário dono do token, ou null se o token for inválido ou estiver vencido. */
export function verifySession(token: string | undefined | null): string | null {
  if (!token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = sign(payload);
  const a = Buffer.from(sig), b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (typeof data.uid !== "string" || typeof data.exp !== "number" || data.exp < Date.now() / 1000) return null;
    return data.uid;
  } catch {
    return null;
  }
}

function bearer(req: Request): string | null {
  const h = req.headers.authorization || "";
  return h.startsWith("Bearer ") ? h.slice(7).trim() : null;
}

/** Usuário autenticado da requisição (ou null). */
export function sessionUser(req: Request): string | null {
  return verifySession(bearer(req));
}

/** Rotas novas: exige token e que ele seja do usuário em :id. */
export function requireOwner(req: Request, res: Response, next: NextFunction) {
  const token = bearer(req);
  if (!token) return res.status(401).json({ message: "Sessão expirada. Entre de novo." });
  const uid = verifySession(token);
  if (!uid) return res.status(401).json({ message: "Sessão expirada. Entre de novo." });
  if (req.params.id && req.params.id !== uid) return res.status(403).json({ message: "Acesso negado" });
  next();
}

/** Rotas antigas: o APK 1.2.0 não manda token, então sem token passa; com token, tem de ser do dono. */
export function ownerIfToken(req: Request, res: Response, next: NextFunction) {
  const token = bearer(req);
  if (!token) return next();
  const uid = verifySession(token);
  if (!uid) return res.status(401).json({ message: "Sessão expirada. Entre de novo." });
  if (req.params.id && req.params.id !== uid) return res.status(403).json({ message: "Acesso negado" });
  next();
}

/** Admin da comunidade: e-mails na variável ADMIN_EMAILS (separados por vírgula). */
export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const list = (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(email.trim().toLowerCase());
}
