import { and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { db } from "./db";
import {
  users,
  equipment,
  workouts,
  workoutHistory,
  meals,
  weights,
  checkins,
  userBadges,
  type Checkin,
  type UserBadge,
  type Meal,
  type WeightEntry,
  type User,
  type InsertUser,
  type Equipment,
  type Workout,
  type WorkoutHistory,
} from "../shared/schema";

export type MealInput = Pick<Meal, "day" | "eatenAt" | "mealType" | "name" | "kcal" | "photo" | "items" | "nutrition">;

export type CheckinInput = Pick<
  Checkin,
  "day" | "doneAt" | "activity" | "activityLabel" | "minutes" | "note" | "photo" | "xp" | "source" | "workoutHistoryId"
>;

/** Check-in sem a foto (para o motor da gamificação: listas longas sem carregar imagens). */
export interface CheckinLite {
  id: string;
  userId: string;
  day: string;
  doneAt: Date;
  activity: string;
  minutes: number;
  xp: number;
  source: string;
  hasPhoto: boolean;
  noteLength: number;
}

export interface UserSettings {
  weeklyGoal?: number;
  rankingOptIn?: boolean;
  rankingName?: string | null;
}

export interface IStorage {
  getUser(id: string): Promise<User | undefined>;
  getUserByEmail(email: string): Promise<User | undefined>;
  getUserByGoogleId(googleId: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  updateUserLevel(userId: string, level: string): Promise<void>;
  linkGoogleId(userId: string, googleId: string): Promise<User>;
  updateUserAvatar(userId: string, avatar: string | null): Promise<void>;
  updateUserName(userId: string, name: string): Promise<User | undefined>;
  updateCalorieGoal(userId: string, goal: number): Promise<void>;
  getMealsByDay(userId: string, day: string): Promise<Meal[]>;
  addMeal(userId: string, meal: MealInput): Promise<Meal>;
  updateMeal(userId: string, mealId: string, meal: MealInput): Promise<Meal | undefined>;
  deleteMeal(userId: string, mealId: string): Promise<boolean>;
  getWeights(userId: string, from: string, to: string): Promise<WeightEntry[]>;
  getLatestWeight(userId: string): Promise<WeightEntry | undefined>;
  saveWeight(userId: string, day: string, kg: number): Promise<WeightEntry>;
  getEquipmentByUser(userId: string): Promise<Equipment[]>;
  addEquipment(userId: string, name: string, imageUri?: string): Promise<Equipment>;
  removeEquipment(id: string, userId: string): Promise<void>;
  getWorkoutsByUser(userId: string): Promise<Workout[]>;
  saveWorkout(userId: string, workout: Omit<Workout, "userId">): Promise<Workout>;
  updateWorkout(
    userId: string,
    workoutId: string,
    data: Pick<Workout, "exercises" | "duration">,
  ): Promise<Workout | undefined>;
  getHistoryByUser(userId: string): Promise<WorkoutHistory[]>;
  addHistory(userId: string, entry: Omit<WorkoutHistory, "userId">): Promise<WorkoutHistory>;
  getCheckins(userId: string, from: string, to: string): Promise<Checkin[]>;
  getCheckin(userId: string, checkinId: string): Promise<Checkin | undefined>;
  getCheckinsLite(userIds: string[]): Promise<CheckinLite[]>;
  addCheckin(userId: string, data: CheckinInput): Promise<Checkin>;
  updateCheckin(userId: string, checkinId: string, data: Partial<Pick<Checkin, "note" | "photo" | "xp">>): Promise<Checkin | undefined>;
  deleteCheckin(userId: string, checkinId: string): Promise<boolean>;
  getUserBadges(userId: string): Promise<UserBadge[]>;
  saveBadge(userId: string, badgeId: string, tier: string): Promise<void>;
  revokeBadge(userId: string, badgeId: string): Promise<void>;
  updateSettings(userId: string, data: UserSettings): Promise<User | undefined>;
  getRankingUsers(): Promise<User[]>;
}

export class DatabaseStorage implements IStorage {
  async getUser(id: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user;
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.email, email));
    return user;
  }

  async getUserByGoogleId(googleId: string): Promise<User | undefined> {
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.googleId, googleId));
    return user;
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const [user] = await db.insert(users).values(insertUser).returning();
    return user;
  }

  async updateUserLevel(userId: string, level: string): Promise<void> {
    await db.update(users).set({ level }).where(eq(users.id, userId));
  }

  async linkGoogleId(userId: string, googleId: string): Promise<User> {
    const [user] = await db
      .update(users)
      .set({ googleId })
      .where(eq(users.id, userId))
      .returning();
    return user;
  }

  async updateUserAvatar(userId: string, avatar: string | null): Promise<void> {
    await db.update(users).set({ avatar }).where(eq(users.id, userId));
  }

  async updateUserName(userId: string, name: string): Promise<User | undefined> {
    const [user] = await db.update(users).set({ name }).where(eq(users.id, userId)).returning();
    return user;
  }

  async updateCalorieGoal(userId: string, goal: number): Promise<void> {
    await db.update(users).set({ calorieGoal: goal }).where(eq(users.id, userId));
  }

  async getMealsByDay(userId: string, day: string): Promise<Meal[]> {
    return db
      .select()
      .from(meals)
      .where(and(eq(meals.userId, userId), eq(meals.day, day)))
      .orderBy(asc(meals.eatenAt));
  }

  async addMeal(userId: string, meal: MealInput): Promise<Meal> {
    const [saved] = await db.insert(meals).values({ ...meal, userId }).returning();
    return saved;
  }

  async updateMeal(userId: string, mealId: string, meal: MealInput): Promise<Meal | undefined> {
    const [saved] = await db
      .update(meals)
      .set(meal)
      .where(and(eq(meals.id, mealId), eq(meals.userId, userId)))
      .returning();
    return saved;
  }

  async deleteMeal(userId: string, mealId: string): Promise<boolean> {
    const deleted = await db
      .delete(meals)
      .where(and(eq(meals.id, mealId), eq(meals.userId, userId)))
      .returning({ id: meals.id });
    return deleted.length > 0;
  }

  async getWeights(userId: string, from: string, to: string): Promise<WeightEntry[]> {
    return db
      .select()
      .from(weights)
      .where(and(eq(weights.userId, userId), gte(weights.day, from), lte(weights.day, to)))
      .orderBy(asc(weights.day));
  }

  async getLatestWeight(userId: string): Promise<WeightEntry | undefined> {
    const [latest] = await db
      .select()
      .from(weights)
      .where(eq(weights.userId, userId))
      .orderBy(desc(weights.day))
      .limit(1);
    return latest;
  }

  async saveWeight(userId: string, day: string, kg: number): Promise<WeightEntry> {
    // Um registro por dia: registrar de novo no mesmo dia substitui o valor
    const [saved] = await db
      .insert(weights)
      .values({ userId, day, kg })
      .onConflictDoUpdate({ target: [weights.userId, weights.day], set: { kg } })
      .returning();
    return saved;
  }

  async getEquipmentByUser(userId: string): Promise<Equipment[]> {
    return db
      .select()
      .from(equipment)
      .where(eq(equipment.userId, userId));
  }

  async addEquipment(
    userId: string,
    name: string,
    imageUri?: string,
  ): Promise<Equipment> {
    const [item] = await db
      .insert(equipment)
      .values({ userId, name, imageUri: imageUri || "" })
      .returning();
    return item;
  }

  async removeEquipment(id: string, userId: string): Promise<void> {
    const { and } = await import("drizzle-orm");
    await db
      .delete(equipment)
      .where(and(eq(equipment.id, id), eq(equipment.userId, userId)));
  }

  async getWorkoutsByUser(userId: string): Promise<Workout[]> {
    return db
      .select()
      .from(workouts)
      .where(eq(workouts.userId, userId));
  }

  async saveWorkout(
    userId: string,
    workout: Omit<Workout, "userId">,
  ): Promise<Workout> {
    const [saved] = await db
      .insert(workouts)
      .values({ ...workout, userId })
      .returning();
    return saved;
  }

  async updateWorkout(
    userId: string,
    workoutId: string,
    data: Pick<Workout, "exercises" | "duration">,
  ): Promise<Workout | undefined> {
    const [updated] = await db
      .update(workouts)
      .set(data)
      .where(and(eq(workouts.id, workoutId), eq(workouts.userId, userId)))
      .returning();
    return updated;
  }

  async getHistoryByUser(userId: string): Promise<WorkoutHistory[]> {
    return db
      .select()
      .from(workoutHistory)
      .where(eq(workoutHistory.userId, userId));
  }

  async addHistory(
    userId: string,
    entry: Omit<WorkoutHistory, "userId">,
  ): Promise<WorkoutHistory> {
    const [saved] = await db
      .insert(workoutHistory)
      .values({ ...entry, userId })
      .returning();
    return saved;
  }

  async getCheckins(userId: string, from: string, to: string): Promise<Checkin[]> {
    return db
      .select()
      .from(checkins)
      .where(and(eq(checkins.userId, userId), gte(checkins.day, from), lte(checkins.day, to)))
      .orderBy(desc(checkins.doneAt));
  }

  async getCheckin(userId: string, checkinId: string): Promise<Checkin | undefined> {
    const [c] = await db
      .select()
      .from(checkins)
      .where(and(eq(checkins.id, checkinId), eq(checkins.userId, userId)));
    return c;
  }

  async getCheckinsLite(userIds: string[]): Promise<CheckinLite[]> {
    if (!userIds.length) return [];
    return db
      .select({
        id: checkins.id,
        userId: checkins.userId,
        day: checkins.day,
        doneAt: checkins.doneAt,
        activity: checkins.activity,
        minutes: checkins.minutes,
        xp: checkins.xp,
        source: checkins.source,
        hasPhoto: sql<boolean>`${checkins.photo} is not null`,
        noteLength: sql<number>`coalesce(char_length(${checkins.note}), 0)::int`,
      })
      .from(checkins)
      .where(inArray(checkins.userId, userIds))
      .orderBy(asc(checkins.doneAt));
  }

  async addCheckin(userId: string, data: CheckinInput): Promise<Checkin> {
    const [saved] = await db.insert(checkins).values({ ...data, userId }).returning();
    return saved;
  }

  async updateCheckin(
    userId: string,
    checkinId: string,
    data: Partial<Pick<Checkin, "note" | "photo" | "xp">>,
  ): Promise<Checkin | undefined> {
    const [saved] = await db
      .update(checkins)
      .set(data)
      .where(and(eq(checkins.id, checkinId), eq(checkins.userId, userId)))
      .returning();
    return saved;
  }

  async deleteCheckin(userId: string, checkinId: string): Promise<boolean> {
    const deleted = await db
      .delete(checkins)
      .where(and(eq(checkins.id, checkinId), eq(checkins.userId, userId)))
      .returning({ id: checkins.id });
    return deleted.length > 0;
  }

  async getUserBadges(userId: string): Promise<UserBadge[]> {
    return db.select().from(userBadges).where(eq(userBadges.userId, userId)).orderBy(asc(userBadges.earnedAt));
  }

  /** Grava a faixa conquistada (ou recuperada depois de revogada): earned_at passa a ser agora. */
  async saveBadge(userId: string, badgeId: string, tier: string): Promise<void> {
    await db
      .insert(userBadges)
      .values({ userId, badgeId, tier })
      .onConflictDoUpdate({
        target: [userBadges.userId, userBadges.badgeId],
        set: { tier, earnedAt: new Date(), revokedAt: null },
      });
  }

  async revokeBadge(userId: string, badgeId: string): Promise<void> {
    await db
      .update(userBadges)
      .set({ revokedAt: new Date() })
      .where(and(eq(userBadges.userId, userId), eq(userBadges.badgeId, badgeId)));
  }

  async updateSettings(userId: string, data: UserSettings): Promise<User | undefined> {
    const [user] = await db.update(users).set(data).where(eq(users.id, userId)).returning();
    return user;
  }

  async getRankingUsers(): Promise<User[]> {
    return db.select().from(users).where(eq(users.rankingOptIn, true));
  }
}

export const storage = new DatabaseStorage();
