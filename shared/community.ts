// Comunidade: categorias, limites e filtro de venda. Usado pelo servidor (fonte da verdade)
// e pelo app (contadores de caracteres e aviso antes de enviar).
export type CategoryId = "treino" | "alimentacao" | "canetas" | "emagrecimento" | "motivacao" | "duvidas" | "outros";

export const CATEGORIES: { id: CategoryId; label: string; icon: string }[] = [
  { id: "treino", label: "Treino", icon: "dumbbell" },
  { id: "alimentacao", label: "Alimentação", icon: "utensils" },
  { id: "canetas", label: "Canetas e remédios", icon: "shield" },
  { id: "emagrecimento", label: "Emagrecimento", icon: "scale" },
  { id: "motivacao", label: "Motivação", icon: "fire" },
  { id: "duvidas", label: "Dúvidas", icon: "info" },
  { id: "outros", label: "Outros", icon: "chat" },
];

export const CATEGORY_IDS = CATEGORIES.map((c) => c.id) as string[];

export const categoryLabel = (id: string) => CATEGORIES.find((c) => c.id === id)?.label ?? "Outros";

export const LIMITS = {
  titleMin: 5,
  titleMax: 120,
  bodyMin: 1,
  bodyMax: 4000,
  commentMax: 1000,
  reportNoteMax: 280,
  postsPerDay: 5,
  commentsPerDay: 60,
  reportsToHide: 3,
  editHours: 24,
  pageSize: 20,
  photoMax: 400_000, // 1080 px, qualidade 0,6
  thumbMax: 60_000, // 240 px
};

export const REPORT_REASONS = [
  { id: "venda", label: "Venda ou troca de remédios e produtos" },
  { id: "conselho_perigoso", label: "Conselho perigoso à saúde (dose, remédio sem receita)" },
  { id: "ofensivo", label: "Ofensa, assédio ou preconceito" },
  { id: "spam", label: "Spam ou propaganda" },
  { id: "outro", label: "Outro motivo" },
] as const;

export const REPORT_REASON_IDS = REPORT_REASONS.map((r) => r.id) as string[];

export const CANETAS_NOTICE =
  "Não é orientação médica. Venda, troca e indicação de dose são proibidas. Converse sempre com seu médico.";

export const RULES_TEXT = [
  "Proibido vender, trocar ou indicar onde comprar remédios, canetas e suplementos.",
  "Não indique doses. A comunidade não substitui médico nem nutricionista.",
  "Respeite todo mundo. Ofensa, assédio e preconceito levam à suspensão.",
  "O que você publica é visto por todos os usuários. Não exponha dados de saúde de outras pessoas.",
  "Viu algo errado? Denuncie pelo menu ⋯ do tópico ou do comentário.",
];

// Texto sem acentos e em minúsculas, para o filtro
const normalize = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

const SALE_PATTERNS: { re: RegExp; reason: string }[] = [
  { re: /\b(vendo|vende|vendem|vendemos|revendo|revende|revenda|vendendo)\b/, reason: "venda" },
  { re: /\b(pix|whats|whatsapp|wpp|zap|zapzap|telegram)\b/, reason: "contato" },
  { re: /\b(chama|me chama|chame|manda mensagem|mande mensagem)\s+(no|na|em)\s+(pv|privado|dm|direct|inbox|whats|zap|insta)/, reason: "contato" },
  { re: /\b(faco|fazemos)\s+entrega|\bentrego\b|\bfrete gratis\b/, reason: "venda" },
  { re: /https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|shop|store|link|ly|me|site|online)(\.br)?\b/, reason: "link" },
  { re: /(\+?55[\s.-]?)?\(?\b\d{2}\)?[\s.-]?9?\d{4}[\s.-]?\d{4}\b/, reason: "telefone" },
];

/**
 * Marca textos de venda, contato ou link. Devolve o motivo ou null.
 * O servidor recusa o envio; o app usa só para avisar antes.
 */
export function flagSale(text: string): string | null {
  const t = normalize(text || "");
  for (const p of SALE_PATTERNS) if (p.re.test(t)) return p.reason;
  return null;
}

export const SALE_MESSAGE: Record<string, string> = {
  venda: "Venda e troca não são permitidas na comunidade.",
  contato: "Não compartilhe contatos (WhatsApp, Pix, privado). A conversa fica aqui na comunidade.",
  link: "Links não são permitidos na comunidade.",
  telefone: "Não compartilhe números de telefone na comunidade.",
};

/** Tempo relativo curto: "agora", "5 min", "3 h", "2 d", "12/03". */
export function timeAgo(iso: string | Date, now = Date.now()): string {
  const t = new Date(iso).getTime();
  const min = Math.max(0, Math.floor((now - t) / 60000));
  if (min < 1) return "agora";
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d} d`;
  const dt = new Date(t);
  return `${String(dt.getDate()).padStart(2, "0")}/${String(dt.getMonth() + 1).padStart(2, "0")}`;
}
