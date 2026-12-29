import { sql } from "drizzle-orm";
import {
  pgTable,
  text,
  uuid,
  timestamp,
  integer,
  jsonb,
  real,
  uniqueIndex,
  index,
  boolean,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const users = pgTable("users", {
  id: uuid("id")
    .primaryKey()
    .default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  password: text("password"),
  googleId: text("google_id").unique(),
  level: text("level"),
  // Foto de perfil como data URI JPEG pequena (reduzida no app antes do envio)
  avatar: text("avatar"),
  calorieGoal: integer("calorie_goal").default(2000),
  // Check-in: meta de dias ativos por semana e participação no ranking (opt-in, LGPD)
  weeklyGoal: integer("weekly_goal").default(3),
  rankingOptIn: boolean("ranking_opt_in").default(false),
  rankingName: text("ranking_name"),
  // Comunidade: aceite das regras, suspensão pelo admin e token de push (Expo)
  communityAcceptedAt: timestamp("community_accepted_at"),
  communityBannedAt: timestamp("community_banned_at"),
  pushToken: text("push_token"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const equipment = pgTable("equipment", {
  id: uuid("id")
    .primaryKey()
    .default(sql`gen_random_uuid()`),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id),
  name: text("name").notNull(),
  imageUri: text("image_uri").default(""),
  addedAt: timestamp("added_at").defaultNow(),
});

export const workouts = pgTable("workouts", {
  id: uuid("id")
    .primaryKey()
    .default(sql`gen_random_uuid()`),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id),
  name: text("name").notNull(),
  exercises: jsonb("exercises").notNull(),
  level: text("level").notNull(),
  duration: text("duration").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const workoutHistory = pgTable("workout_history", {
  id: uuid("id")
    .primaryKey()
    .default(sql`gen_random_uuid()`),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id),
  workoutId: text("workout_id").notNull(),
  workoutName: text("workout_name").notNull(),
  completedAt: timestamp("completed_at").defaultNow(),
  duration: integer("duration").notNull(),
});

export const insertUserSchema = createInsertSchema(users).pick({
  name: true,
  email: true,
  password: true,
  googleId: true,
});

// Refeicoes do medidor de calorias. `day` e a data local do aparelho (YYYY-MM-DD)
export const meals = pgTable("meals", {
  id: uuid("id")
    .primaryKey()
    .default(sql`gen_random_uuid()`),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id),
  day: text("day").notNull(),
  eatenAt: timestamp("eaten_at").notNull(),
  mealType: text("meal_type").notNull(),
  name: text("name").notNull(),
  kcal: integer("kcal").notNull(),
  photo: text("photo"),
  items: jsonb("items"),
  // totais da tabela nutricional e as fontes usadas (TACO, rótulo, estimativa)
  nutrition: jsonb("nutrition"),
  createdAt: timestamp("created_at").defaultNow(),
});

// Peso corporal: um registro por usuario por dia
export const weights = pgTable(
  "weights",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    day: text("day").notNull(),
    kg: real("kg").notNull(),
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => [uniqueIndex("weights_user_day_idx").on(t.userId, t.day)],
);

// Check-in de atividade física: um registro por atividade feita no dia (só o dia de hoje)
export const checkins = pgTable(
  "checkins",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    day: text("day").notNull(),
    doneAt: timestamp("done_at").notNull(),
    activity: text("activity").notNull(),
    activityLabel: text("activity_label"),
    minutes: integer("minutes").notNull(),
    note: text("note"),
    // foto do momento: data URI JPEG de 720 px reduzida no app
    photo: text("photo"),
    // pontos calculados pelo servidor (shared/gamification.ts)
    xp: integer("xp").notNull(),
    source: text("source").notNull().default("manual"),
    workoutHistoryId: text("workout_history_id"),
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => [index("checkins_user_day_idx").on(t.userId, t.day)],
);

// Medalhas conquistadas. Nada é apagado: perdeu o critério, ganha revoked_at (histórico)
export const userBadges = pgTable(
  "user_badges",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    badgeId: text("badge_id").notNull(),
    tier: text("tier").notNull(),
    earnedAt: timestamp("earned_at").defaultNow(),
    revokedAt: timestamp("revoked_at"),
  },
  (t) => [uniqueIndex("user_badges_user_badge_idx").on(t.userId, t.badgeId)],
);

// Comunidade: tópicos. status: visible | hidden (3 denúncias ou admin) | removed
export const posts = pgTable(
  "posts",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    category: text("category").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    // foto opcional (data URI JPEG 1080 px) e miniatura para o feed (240 px)
    photo: text("photo"),
    thumb: text("thumb"),
    likeCount: integer("like_count").notNull().default(0),
    commentCount: integer("comment_count").notNull().default(0),
    status: text("status").notNull().default("visible"),
    lastActivityAt: timestamp("last_activity_at").notNull().defaultNow(),
    lastNotifiedAt: timestamp("last_notified_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    editedAt: timestamp("edited_at"),
  },
  (t) => [
    index("posts_status_activity_idx").on(t.status, t.lastActivityAt),
    index("posts_category_status_activity_idx").on(t.category, t.status, t.lastActivityAt),
    index("posts_user_idx").on(t.userId, t.createdAt),
  ],
);

// Comentários e respostas (parent_id aponta sempre para um comentário raiz: um nível só)
export const postComments = pgTable(
  "post_comments",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    postId: uuid("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    parentId: uuid("parent_id"),
    body: text("body").notNull(),
    likeCount: integer("like_count").notNull().default(0),
    status: text("status").notNull().default("visible"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    editedAt: timestamp("edited_at"),
  },
  (t) => [
    index("post_comments_post_idx").on(t.postId, t.createdAt),
    index("post_comments_user_idx").on(t.userId, t.createdAt),
  ],
);

// Curtidas de tópicos e comentários (target_type: post | comment)
export const postLikes = pgTable(
  "post_likes",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    targetType: text("target_type").notNull(),
    targetId: uuid("target_id").notNull(),
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => [uniqueIndex("post_likes_unique_idx").on(t.userId, t.targetType, t.targetId)],
);

// Denúncias (uma por usuário e alvo). resolution: restored | removed | banned
export const reports = pgTable(
  "reports",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    reporterId: uuid("reporter_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    targetType: text("target_type").notNull(),
    targetId: uuid("target_id").notNull(),
    reason: text("reason").notNull(),
    note: text("note"),
    createdAt: timestamp("created_at").defaultNow(),
    resolvedAt: timestamp("resolved_at"),
    resolution: text("resolution"),
  },
  (t) => [
    uniqueIndex("reports_unique_idx").on(t.reporterId, t.targetType, t.targetId),
    index("reports_target_idx").on(t.targetType, t.targetId),
  ],
);

// Bloqueios: quem bloqueia deixa de ver o bloqueado, e vice-versa
export const userBlocks = pgTable(
  "user_blocks",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    blockerId: uuid("blocker_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    blockedId: uuid("blocked_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => [uniqueIndex("user_blocks_unique_idx").on(t.blockerId, t.blockedId)],
);

// Avisos do sininho: comentário no meu tópico, resposta ao meu comentário, curtida no meu tópico.
// O app lê no sininho e, em segundo plano, mostra como notificação local (sem Firebase).
export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").notNull(), // comment | reply | like_post
    actorId: uuid("actor_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    postId: uuid("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    commentId: uuid("comment_id"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    readAt: timestamp("read_at"),
  },
  (t) => [index("notifications_user_idx").on(t.userId, t.createdAt)],
);

// Plano alimentar: questionário (dados de saúde, com consentimento LGPD), planos e conversa com a assistente
export const nutritionProfiles = pgTable("nutrition_profiles", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  data: jsonb("data").notNull(), // NutritionProfile (shared/mealplan.ts), sem o peso (vem de weights)
  consentAt: timestamp("consent_at").notNull(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const mealPlans = pgTable(
  "meal_plans",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    seed: integer("seed").notNull(),
    targets: jsonb("targets").notNull(),
    plan: jsonb("plan").notNull(),
    profile: jsonb("profile").notNull(), // perfil usado (com o peso do momento)
    assessment: jsonb("assessment"), // { summary, tips[] } da assistente
    status: text("status").notNull().default("active"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [index("meal_plans_user_idx").on(t.userId, t.status)],
);

// Diário de séries: carga e repetições. `analysis` só tem números por repetição (sem vídeo nem pontos do corpo).
export const workoutSets = pgTable(
  "workout_sets",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    day: text("day").notNull(),
    doneAt: timestamp("done_at").notNull().defaultNow(),
    exerciseKey: text("exercise_key").notNull(), // shared/exercises.ts
    exerciseName: text("exercise_name").notNull(),
    setNumber: integer("set_number").notNull(),
    reps: integer("reps").notNull(),
    weightKg: real("weight_kg"), // null = peso do corpo
    source: text("source").notNull().default("manual"), // manual | camera
    score: integer("score"), // 0 a 100, só na análise pela câmera
    analysis: jsonb("analysis"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("workout_sets_user_ex_idx").on(t.userId, t.exerciseKey, t.day)],
);

// Fotos de evolução (antes e atual). Dado sensível: só o dono vê, nunca vai para a Comunidade.
export const progressPhotos = pgTable(
  "progress_photos",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    day: text("day").notNull(),
    photo: text("photo").notNull(), // JPEG base64, 1080 px de altura
    thumb: text("thumb").notNull(), // miniatura para a linha do tempo
    weightKg: real("weight_kg"), // peso do dia (ou o último antes dele)
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("progress_photos_user_idx").on(t.userId, t.day)],
);

export const nutritionMessages = pgTable(
  "nutrition_messages",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role").notNull(), // user | assistant
    content: text("content").notNull(),
    action: jsonb("action"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("nutrition_messages_user_idx").on(t.userId, t.createdAt)],
);

export const registerSchema = z.object({
  name: z.string().min(1),
  email: z.string().email(),
  password: z.string().min(6),
});

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const googleAuthSchema = z.object({
  idToken: z.string().min(1),
});

export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof users.$inferSelect;
export type Equipment = typeof equipment.$inferSelect;
export type Workout = typeof workouts.$inferSelect;
export type WorkoutHistory = typeof workoutHistory.$inferSelect;
export type Meal = typeof meals.$inferSelect;
export type WorkoutSet = typeof workoutSets.$inferSelect;
export type WeightEntry = typeof weights.$inferSelect;
export type Checkin = typeof checkins.$inferSelect;
export type UserBadge = typeof userBadges.$inferSelect;
export type Post = typeof posts.$inferSelect;
export type PostComment = typeof postComments.$inferSelect;
