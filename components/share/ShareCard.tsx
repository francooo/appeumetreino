import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import Colors from "@/constants/colors";
import Icon, { type IconName } from "@/components/Icon";
import { Sparks, Stripes } from "@/components/ui/Layout";
import { ACTIVITIES, TIER_COLORS, TIER_LABEL, activityLabel, formatMinutes, type LevelInfo } from "@/shared/gamification";
import { formatKg, formatPhotoDay, formatSpan } from "@/lib/progressPhotos";

// Cartões que viram imagem para Instagram (Stories 9:16 e Feed 4:5). Desenhados em 360 px de largura
// e capturados em 1080 px (3x). Nada sai do celular até a pessoa compartilhar.

export type ShareFormat = "story" | "feed";
export const CARD_W = 360;
export const cardHeight = (f: ShareFormat) => (f === "story" ? 640 : 450);

export type ShareContent =
  | {
      kind: "checkin";
      day: string;
      activity: string;
      activityLabel: string | null;
      minutes: number;
      xp: number;
      photo: string | null;
      dayStreak: number;
      weekActive: number;
      weeklyGoal: number;
      level: LevelInfo;
    }
  | {
      kind: "week";
      days: { day: string; active: boolean }[];
      activeDays: number;
      weeklyGoal: number;
      weekXp: number;
      weekStreak: number;
      level: LevelInfo;
    }
  | {
      kind: "compare";
      before: { photo: string; day: string; weightKg: number | null };
      after: { photo: string; day: string; weightKg: number | null };
    };

export interface ShareOptions {
  firstName: string | null; // null = sem nome
  usePhoto: boolean;
  showWeight: boolean;
}

const WEEK_LETTERS = ["S", "T", "Q", "Q", "S", "S", "D"];
const iconOf = (id: string) => (ACTIVITIES.find((a) => a.id === id)?.icon ?? "activity") as IconName;

function Brand() {
  return (
    <View style={styles.brand}>
      <View style={styles.brandIcon}>
        <Icon name="dumbbell" size={16} color={Colors.onPrimary} strokeWidth={2.8} />
      </View>
      <Text style={styles.brandName}>Eu me treino</Text>
    </View>
  );
}

function LevelPill({ level }: { level: LevelInfo }) {
  return (
    <View style={[styles.pill, { backgroundColor: TIER_COLORS[level.tier] }]}>
      <Text style={styles.pillText}>
        Nível {level.level} · {TIER_LABEL[level.tier]}
      </Text>
    </View>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

export default function ShareCard({ content, format, options }: { content: ShareContent; format: ShareFormat; options: ShareOptions }) {
  const H = cardHeight(format);
  const story = format === "story";

  if (content.kind === "compare") {
    const { before, after } = content;
    const diff = before.weightKg !== null && after.weightKg !== null ? after.weightKg - before.weightKg : null;
    const photoH = story ? 420 : 300;
    return (
      <View style={[styles.card, { height: H }]}>
        <View style={styles.compareTop}>
          <Text style={styles.kicker}>{options.firstName ? `A evolução de ${options.firstName}` : "Minha evolução"}</Text>
          <Text style={styles.compareSpan}>{formatSpan(before.day, after.day)} de treino</Text>
        </View>
        <View style={[styles.compareRow, { height: photoH }]}>
          {[before, after].map((p, i) => (
            <View key={i} style={styles.compareHalf}>
              <Image source={{ uri: p.photo }} style={StyleSheet.absoluteFill} contentFit="cover" />
              <LinearGradient colors={["transparent", "rgba(17,19,24,0.85)"]} style={styles.compareShade} />
              <View style={[styles.compareTag, i === 1 && { backgroundColor: Colors.primary }]}>
                <Text style={[styles.compareTagText, i === 1 && { color: Colors.text }]}>{i === 0 ? "Antes" : "Atual"}</Text>
              </View>
              <View style={styles.compareInfo}>
                <Text style={styles.compareDay}>{formatPhotoDay(p.day)}</Text>
                {options.showWeight && p.weightKg !== null ? <Text style={styles.compareKg}>{formatKg(p.weightKg)} kg</Text> : null}
              </View>
            </View>
          ))}
          <View style={styles.compareLine} />
        </View>
        <View style={styles.compareBottom}>
          {options.showWeight && diff !== null && Math.abs(diff) >= 0.1 ? (
            <Text style={styles.compareDiff}>
              {diff < 0 ? "−" : "+"}
              {formatKg(Math.abs(diff))} kg
            </Text>
          ) : (
            <Text style={styles.compareDiffSm}>Constância é tudo.</Text>
          )}
          <Brand />
        </View>
      </View>
    );
  }

  if (content.kind === "week") {
    const done = content.activeDays >= content.weeklyGoal;
    return (
      <View style={[styles.card, { height: H }]}>
        <Stripes style={styles.stripes} />
        <Sparks size={54} style={styles.sparks} />
        <View style={[styles.weekBody, { paddingTop: story ? 120 : 40 }]}>
          <Text style={styles.kicker}>{options.firstName ? `A semana de ${options.firstName}` : "Minha semana de treino"}</Text>
          <Text style={styles.bigTitle}>
            {content.activeDays} de {content.weeklyGoal} dias
          </Text>
          <Text style={styles.sub}>{done ? "Meta da semana cumprida!" : "Seguindo firme na semana."}</Text>
          <View style={styles.weekDots}>
            {content.days.map((d, i) => (
              <View key={d.day} style={styles.weekDotCol}>
                <View style={[styles.weekDot, d.active && styles.weekDotOn]}>
                  {d.active ? <Icon name="check" size={18} color={Colors.text} strokeWidth={3} /> : null}
                </View>
                <Text style={styles.weekLetter}>{WEEK_LETTERS[i]}</Text>
              </View>
            ))}
          </View>
          <View style={styles.stats}>
            <Stat value={`+${content.weekXp}`} label="XP na semana" />
            {content.weekStreak > 0 ? (
              <Stat value={String(content.weekStreak)} label={content.weekStreak === 1 ? "semana na meta" : "semanas na meta"} />
            ) : null}
          </View>
          <LevelPill level={content.level} />
        </View>
        <View style={styles.footer}>
          <Brand />
        </View>
      </View>
    );
  }

  // check-in
  const hasPhoto = options.usePhoto && !!content.photo;
  return (
    <View style={[styles.card, { height: H }]}>
      {hasPhoto ? (
        <>
          <Image source={{ uri: content.photo! }} style={StyleSheet.absoluteFill} contentFit="cover" />
          <LinearGradient
            colors={["rgba(17,19,24,0.35)", "transparent", "rgba(17,19,24,0.92)"]}
            locations={[0, 0.35, 0.75]}
            style={StyleSheet.absoluteFill}
          />
        </>
      ) : (
        <>
          <Stripes style={styles.stripes} />
          <Sparks size={54} style={styles.sparks} />
        </>
      )}
      <View style={styles.checkinTop}>
        <Brand />
      </View>
      <View style={styles.checkinBottom}>
        <Text style={styles.kicker}>{options.firstName ? `${options.firstName} treinou hoje` : "Treino de hoje"}</Text>
        <View style={styles.activityRow}>
          <View style={styles.activityIcon}>
            <Icon name={iconOf(content.activity)} size={26} color={Colors.text} strokeWidth={2.4} />
          </View>
          <Text style={styles.activityName} numberOfLines={1}>
            {activityLabel(content.activity, content.activityLabel)}
          </Text>
        </View>
        <View style={styles.stats}>
          <Stat value={formatMinutes(content.minutes)} label="de treino" />
          <Stat value={`+${content.xp}`} label="XP" />
          {content.dayStreak > 1 ? <Stat value={String(content.dayStreak)} label="dias seguidos" /> : null}
        </View>
        <View style={styles.checkinMeta}>
          <LevelPill level={content.level} />
          <Text style={styles.metaText}>
            {content.weekActive} de {content.weeklyGoal} dias na semana
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { width: CARD_W, backgroundColor: Colors.heroDark, overflow: "hidden" },
  stripes: { position: "absolute", right: -40, top: -30 },
  sparks: { position: "absolute", left: 22, top: 30 },
  brand: { flexDirection: "row", alignItems: "center", gap: 8 },
  brandIcon: { width: 28, height: 28, borderRadius: 8, backgroundColor: Colors.primary, alignItems: "center", justifyContent: "center" },
  brandName: { fontFamily: "Rubik_700Bold", fontSize: 15, color: "#FFFFFF" },
  kicker: { fontFamily: "Rubik_600SemiBold", fontSize: 14, color: Colors.primary, textTransform: "uppercase", letterSpacing: 0.5 },
  bigTitle: { fontFamily: "Rubik_800ExtraBold", fontSize: 44, color: "#FFFFFF", lineHeight: 50 },
  sub: { fontFamily: "Rubik_500Medium", fontSize: 16, color: "#E5E7EB" },
  pill: { alignSelf: "flex-start", borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  pillText: { fontFamily: "Rubik_700Bold", fontSize: 13, color: "#FFFFFF" },
  stats: { flexDirection: "row", gap: 22, flexWrap: "wrap" },
  stat: { gap: 0 },
  statValue: { fontFamily: "Rubik_800ExtraBold", fontSize: 28, color: "#FFFFFF" },
  statLabel: { fontFamily: "Rubik_400Regular", fontSize: 12, color: "#C9CCD3" },
  footer: { position: "absolute", left: 24, bottom: 24 },
  // semana
  weekBody: { paddingHorizontal: 24, gap: 16 },
  weekDots: { flexDirection: "row", justifyContent: "space-between", marginVertical: 6 },
  weekDotCol: { alignItems: "center", gap: 6 },
  weekDot: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.3)",
    alignItems: "center",
    justifyContent: "center",
  },
  weekDotOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  weekLetter: { fontFamily: "Rubik_600SemiBold", fontSize: 12, color: "#C9CCD3" },
  // check-in
  checkinTop: { position: "absolute", left: 24, top: 28 },
  checkinBottom: { position: "absolute", left: 24, right: 24, bottom: 30, gap: 14 },
  activityRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  activityIcon: { width: 46, height: 46, borderRadius: 23, backgroundColor: Colors.primary, alignItems: "center", justifyContent: "center" },
  activityName: { flex: 1, fontFamily: "Rubik_800ExtraBold", fontSize: 34, color: "#FFFFFF" },
  checkinMeta: { flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" },
  metaText: { fontFamily: "Rubik_500Medium", fontSize: 13, color: "#E5E7EB" },
  // antes e depois
  compareTop: { paddingHorizontal: 22, paddingTop: 26, paddingBottom: 14, gap: 4 },
  compareSpan: { fontFamily: "Rubik_800ExtraBold", fontSize: 24, color: "#FFFFFF" },
  compareRow: { flexDirection: "row", marginHorizontal: 12, borderRadius: 18, overflow: "hidden" },
  compareHalf: { flex: 1, backgroundColor: "#22252C" },
  compareShade: { position: "absolute", left: 0, right: 0, bottom: 0, height: 90 },
  compareTag: { position: "absolute", top: 10, left: 10, backgroundColor: "rgba(17,19,24,0.75)", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  compareTagText: { fontFamily: "Rubik_700Bold", fontSize: 12, color: "#FFFFFF" },
  compareInfo: { position: "absolute", left: 10, bottom: 10 },
  compareDay: { fontFamily: "Rubik_600SemiBold", fontSize: 13, color: "#FFFFFF" },
  compareKg: { fontFamily: "Rubik_800ExtraBold", fontSize: 18, color: "#FFFFFF" },
  compareLine: { position: "absolute", left: "50%", marginLeft: -1.5, top: 0, bottom: 0, width: 3, backgroundColor: Colors.primary },
  compareBottom: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 22 },
  compareDiff: { fontFamily: "Rubik_800ExtraBold", fontSize: 30, color: Colors.primary },
  compareDiffSm: { fontFamily: "Rubik_600SemiBold", fontSize: 15, color: "#E5E7EB" },
});
