import React, { useState } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Colors from "@/constants/colors";
import Icon, { type IconName } from "@/components/Icon";
import AppHeader from "@/components/AppHeader";
import Medal from "@/components/Medal";
import ProgressRing from "@/components/ui/ProgressRing";
import ShareSheet from "@/components/share/ShareSheet";
import type { ShareContent } from "@/components/share/ShareCard";
import { PrimaryButton } from "@/components/ui/Buttons";
import { Sparks } from "@/components/ui/Layout";
import { useApp } from "@/contexts/AppContext";
import { useActivity } from "@/hooks/useActivity";
import { MONTHLY_GOAL } from "@/shared/badges";
import { setSelectedCheckin, type CheckinItem, type ProgressBadge } from "@/lib/activity";
import { formatRelativeDay, formatTime } from "@/lib/dates";
import {
  ACTIVITIES,
  RULES,
  TIER_COLORS,
  TIER_LABEL,
  activityLabel,
  formatMinutes,
} from "@/shared/gamification";

const WEEKDAY_LETTER = ["S", "T", "Q", "Q", "S", "S", "D"];
const fmt = (n: number) => n.toLocaleString("pt-BR");
const activityIcon = (id: string) => (ACTIVITIES.find((a) => a.id === id)?.icon || "activity") as IconName;

function CheckinCard({ item, onPress }: { item: CheckinItem; onPress: () => void }) {
  const day = formatRelativeDay(item.day);
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.checkin, pressed && { opacity: 0.85 }]}
      accessibilityRole="button"
      accessibilityLabel={`${activityLabel(item.activity, item.activityLabel)}, ${formatMinutes(item.minutes)}, ${item.xp} XP. Editar`}
    >
      {item.photo ? (
        <Image source={{ uri: item.photo }} style={styles.checkinPhoto} />
      ) : (
        <View style={[styles.checkinPhoto, styles.checkinPhotoEmpty]}>
          <Icon name={activityIcon(item.activity)} size={30} color={Colors.text} strokeWidth={2} />
        </View>
      )}
      <View style={styles.checkinInfo}>
        <Text style={styles.checkinTitle} numberOfLines={1}>
          {activityLabel(item.activity, item.activityLabel)}
        </Text>
        <Text style={styles.checkinMeta}>
          {formatMinutes(item.minutes)} · {day.charAt(0).toUpperCase() + day.slice(1)}, {formatTime(item.doneAt)}
        </Text>
        {item.note ? (
          <Text style={styles.checkinNote} numberOfLines={2}>
            {item.note}
          </Text>
        ) : null}
      </View>
      <View style={styles.xpChip}>
        <Text style={styles.xpChipText}>+{item.xp} XP</Text>
      </View>
    </Pressable>
  );
}

function GoalSheet({
  visible,
  goal,
  onClose,
  onSave,
}: {
  visible: boolean;
  goal: number;
  onClose: () => void;
  onSave: (g: number) => Promise<void>;
}) {
  const [saving, setSaving] = useState<number | null>(null);
  const options = Array.from({ length: RULES.maxGoal - RULES.minGoal + 1 }, (_, i) => RULES.minGoal + i);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <Text style={styles.sheetTitle}>Meta da semana</Text>
          <Text style={styles.sheetText}>
            Quantos dias por semana você quer se movimentar? Bater a meta vale +{RULES.weeklyGoalBonus} XP e mantém sua
            sequência de semanas.
          </Text>
          <View style={styles.goalRow}>
            {options.map((g) => (
              <Pressable
                key={g}
                onPress={async () => {
                  setSaving(g);
                  try {
                    await onSave(g);
                  } finally {
                    setSaving(null);
                  }
                }}
                style={[styles.goalOption, g === goal && styles.goalOptionSelected]}
                accessibilityRole="radio"
                accessibilityState={{ selected: g === goal }}
                accessibilityLabel={`${g} dias por semana`}
              >
                {saving === g ? (
                  <ActivityIndicator color={Colors.onPrimary} />
                ) : (
                  <Text style={[styles.goalOptionText, g === goal && styles.goalOptionTextSelected]}>{g}</Text>
                )}
              </Pressable>
            ))}
          </View>
          <Text style={styles.sheetHint}>dias por semana</Text>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export default function ActivityScreen() {
  const insets = useSafeAreaInsets();
  const { logout, updateCheckinSettings } = useApp();
  const { progress, checkins, isLoading, error, needsLogin, reload } = useActivity();
  const [goalOpen, setGoalOpen] = useState(false);
  const [share, setShare] = useState<ShareContent | null>(null);

  const openNew = () => {
    setSelectedCheckin(null);
    router.push({ pathname: "/checkin-entry", params: { mode: "new" } });
  };
  const openEdit = (c: CheckinItem) => {
    setSelectedCheckin(c);
    router.push({ pathname: "/checkin-entry", params: { mode: "edit" } });
  };

  const earned: ProgressBadge[] = (progress?.badges || [])
    .filter((b) => b.tier)
    .sort((a, b) => String(b.earnedAt || "").localeCompare(String(a.earnedAt || "")));
  const month = progress?.badges.find((b) => b.group === "desafio" && b.id.endsWith(progress.today.day.slice(0, 7)));

  if (needsLogin) {
    return (
      <View style={[styles.container, styles.center, { paddingTop: insets.top + 12 }]}>
        <View style={[styles.cardIcon, { backgroundColor: Colors.limeSoft }]}>
          <Icon name="lock" size={26} color={Colors.text} strokeWidth={2.2} />
        </View>
        <Text style={styles.loginTitle}>Entre de novo para usar o check-in</Text>
        <Text style={styles.loginText}>
          Por segurança, o check-in precisa de um login novo nesta versão do app. Seus treinos e refeições continuam
          salvos.
        </Text>
        <PrimaryButton
          label="Entrar de novo"
          onPress={async () => {
            await logout();
            router.replace("/(auth)/login");
          }}
          style={{ alignSelf: "stretch" }}
        />
      </View>
    );
  }

  const lvl = progress?.level;
  const tierColor = lvl ? TIER_COLORS[lvl.tier] : Colors.primary;

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: Platform.OS === "web" ? 67 : insets.top + 12,
            paddingBottom: Platform.OS === "web" ? 34 + 90 : insets.bottom + 110,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <AppHeader />

        <View style={styles.titleRow}>
          <Text style={styles.title}>Atividade</Text>
          <Sparks size={44} style={styles.titleSparks} />
        </View>

        {error ? (
          <Pressable onPress={reload} accessibilityRole="button">
            <Text style={styles.error}>{error} Toque para tentar de novo.</Text>
          </Pressable>
        ) : null}

        {isLoading && !progress ? (
          <ActivityIndicator color={Colors.secondary} style={{ marginTop: 40 }} />
        ) : progress && lvl ? (
          <>
            {/* Nível */}
            <View style={styles.card}>
              <View style={styles.levelTop}>
                <ProgressRing value={lvl.progress} size={116} stroke={12} color={tierColor}>
                  <Text style={styles.levelSmall}>Nível</Text>
                  <Text style={styles.levelValue}>{lvl.level}</Text>
                </ProgressRing>
                <View style={styles.levelText}>
                  <View style={[styles.tierChip, { backgroundColor: tierColor }]}>
                    <Text style={[styles.tierChipText, { color: lvl.tier === "amarelo" ? Colors.onPrimary : "#FFFFFF" }]}>
                      Faixa {TIER_LABEL[lvl.tier]}
                    </Text>
                  </View>
                  <Text style={styles.xpValue}>
                    {fmt(progress.xp)} <Text style={styles.xpUnit}>XP</Text>
                  </Text>
                  <Text style={styles.muted}>
                    Faltam {fmt(lvl.nextXp - lvl.xp)} XP para o nível {lvl.level + 1}
                  </Text>
                </View>
              </View>
            </View>

            {/* Semana */}
            <View style={styles.card}>
              <View style={styles.weekHeader}>
                <Text style={styles.cardTitle}>Esta semana</Text>
                <Text style={styles.weekXp}>+{fmt(progress.week.xp)} XP</Text>
              </View>
              <View style={styles.weekRow}>
                {progress.week.days.map((d, i) => (
                  <View key={d.day} style={styles.weekDay}>
                    <View
                      style={[
                        styles.dayDot,
                        d.active && styles.dayDotActive,
                        d.today && !d.active && styles.dayDotToday,
                      ]}
                      accessibilityLabel={`${d.day}${d.active ? ", com check-in" : ""}`}
                    >
                      {d.active ? <Icon name="check" size={20} color={Colors.onPrimary} strokeWidth={3} /> : null}
                    </View>
                    <Text style={[styles.dayLetter, d.today && styles.dayLetterToday]}>{WEEKDAY_LETTER[i]}</Text>
                  </View>
                ))}
              </View>
              <Pressable
                onPress={() => setGoalOpen(true)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={`${progress.week.activeDays} de ${progress.weeklyGoal} dias nesta semana. Alterar meta`}
              >
                <Text style={styles.goalText}>
                  <Text style={styles.goalStrong}>
                    {progress.week.activeDays} de {progress.weeklyGoal} dias
                  </Text>{" "}
                  nesta semana <Text style={styles.goalEdit}>· alterar meta</Text>
                </Text>
              </Pressable>
              <View style={styles.streakRow}>
                <View style={styles.streak}>
                  <Icon name="fire" size={22} color={progress.streaks.week ? Colors.warning : Colors.textMuted} strokeWidth={2} />
                  <Text style={styles.streakText}>
                    <Text style={styles.streakValue}>{progress.streaks.week}</Text>{" "}
                    {progress.streaks.week === 1 ? "semana na meta" : "semanas na meta"}
                  </Text>
                </View>
                <View style={styles.streak}>
                  <Icon name="calendar" size={22} color={Colors.secondary} strokeWidth={2} />
                  <Text style={styles.streakText}>
                    <Text style={styles.streakValue}>{progress.streaks.day}</Text>{" "}
                    {progress.streaks.day === 1 ? "dia seguido" : "dias seguidos"}
                  </Text>
                </View>
              </View>

              {progress.today.canCheckin ? (
                <PrimaryButton label="Fazer check-in de hoje" leadingIcon="check-circle" trailingIcon={null} onPress={openNew} />
              ) : (
                <View style={styles.limit}>
                  <Icon name="check-circle" size={22} color={Colors.success} strokeWidth={2.2} />
                  <Text style={styles.limitText}>
                    Você fez {RULES.maxCheckinsPerDay} check-ins hoje, o máximo do dia. Volte amanhã.
                  </Text>
                </View>
              )}
              {progress.week.activeDays > 0 ? (
                <Pressable
                  onPress={() =>
                    setShare({
                      kind: "week",
                      days: progress.week.days,
                      activeDays: progress.week.activeDays,
                      weeklyGoal: progress.weeklyGoal,
                      weekXp: progress.week.xp,
                      weekStreak: progress.streaks.week,
                      level: progress.level,
                    })
                  }
                  style={styles.shareWeek}
                  accessibilityRole="button"
                >
                  <Icon name="send" size={20} color={Colors.secondary} />
                  <Text style={styles.shareWeekText}>Compartilhar minha semana</Text>
                </Pressable>
              ) : null}
            </View>

            {/* Desafio do mês */}
            {month ? (
              <View style={[styles.card, styles.monthCard]}>
                <View style={styles.cardTitleRow}>
                  <Medal tier={month.tier} icon="trophy" size={44} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>{month.name}</Text>
                    <Text style={styles.muted}>{month.tier ? "Desafio do mês concluído." : month.criterion}</Text>
                  </View>
                </View>
                <View style={styles.barRow}>
                  <View style={styles.barTrack}>
                    <View style={[styles.barFill, { width: `${Math.min(month.value / MONTHLY_GOAL, 1) * 100}%` }]} />
                  </View>
                  <Text style={styles.barText}>{month.value} de {MONTHLY_GOAL}</Text>
                </View>
              </View>
            ) : null}

            {/* Medalhas */}
            <View style={styles.card}>
              <View style={styles.weekHeader}>
                <Text style={styles.cardTitle}>Medalhas</Text>
                <Pressable onPress={() => router.push("/medals")} hitSlop={8} accessibilityRole="button">
                  <Text style={styles.link}>Ver todas</Text>
                </Pressable>
              </View>
              {earned.length ? (
                <View style={styles.shelf}>
                  {earned.slice(0, 6).map((b) => (
                    <Pressable
                      key={b.id}
                      onPress={() => router.push("/medals")}
                      style={styles.shelfItem}
                      accessibilityRole="button"
                      accessibilityLabel={b.name}
                    >
                      <Medal tier={b.tier} icon={b.icon} size={58} />
                      <Text style={styles.shelfName} numberOfLines={2}>
                        {b.name}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ) : (
                <Text style={styles.muted}>Faça o primeiro check-in para ganhar sua primeira medalha.</Text>
              )}
            </View>

            {/* Ranking */}
            <Pressable
              onPress={() => router.push("/ranking")}
              style={({ pressed }) => [styles.card, styles.rankingRow, pressed && { opacity: 0.85 }]}
              accessibilityRole="button"
            >
              <View style={[styles.cardIcon, { backgroundColor: Colors.cobaltSoft }]}>
                <Icon name="trophy" size={26} color={Colors.secondary} strokeWidth={2.2} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>Ranking da semana</Text>
                <Text style={styles.muted}>Compare seu XP com quem participa. Zera toda segunda.</Text>
              </View>
              <Icon name="chevron-right" size={22} color={Colors.text} />
            </Pressable>

            {/* Recentes */}
            <Text style={styles.sectionTitle}>Atividades recentes</Text>
            {checkins.length ? (
              <View style={{ gap: 10 }}>
                {checkins.map((c) => (
                  <CheckinCard key={c.id} item={c} onPress={() => openEdit(c)} />
                ))}
              </View>
            ) : (
              <Text style={styles.muted}>Nenhum check-in nos últimos 30 dias.</Text>
            )}
          </>
        ) : null}
      </ScrollView>

      <GoalSheet
        visible={goalOpen}
        goal={progress?.weeklyGoal ?? RULES.defaultGoal}
        onClose={() => setGoalOpen(false)}
        onSave={async (g) => {
          try {
            await updateCheckinSettings({ weeklyGoal: g });
            await reload();
            setGoalOpen(false);
          } catch {
            setGoalOpen(false);
          }
        }}
      />
      <ShareSheet content={share} onClose={() => setShare(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  shareWeek: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 4 },
  shareWeekText: { fontFamily: "Rubik_600SemiBold", fontSize: 15, color: Colors.secondary },
  container: { flex: 1, backgroundColor: Colors.background },
  center: { alignItems: "center", justifyContent: "center", paddingHorizontal: 28, gap: 14 },
  content: { paddingHorizontal: 20 },
  titleRow: { paddingRight: 44, marginBottom: 16 },
  title: { fontFamily: "Rubik_800ExtraBold", fontSize: 32, lineHeight: 38, color: Colors.text },
  titleSparks: { position: "absolute", right: 0, top: -12 },
  error: { fontFamily: "Rubik_400Regular", fontSize: 14, color: Colors.error, marginBottom: 12 },
  card: {
    padding: 18,
    marginBottom: 16,
    gap: 14,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
  },
  cardTitleRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  cardIcon: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  cardTitle: { fontFamily: "Rubik_800ExtraBold", fontSize: 19, color: Colors.text },
  muted: { fontFamily: "Rubik_400Regular", fontSize: 14, color: Colors.textSecondary },
  levelTop: { flexDirection: "row", alignItems: "center", gap: 16 },
  levelSmall: { fontFamily: "Rubik_500Medium", fontSize: 13, color: Colors.textSecondary },
  levelValue: { fontFamily: "Rubik_800ExtraBold", fontSize: 38, lineHeight: 42, color: Colors.text },
  levelText: { flex: 1, gap: 6 },
  tierChip: { alignSelf: "flex-start", paddingHorizontal: 12, paddingVertical: 5, borderRadius: 14 },
  tierChipText: { fontFamily: "Rubik_700Bold", fontSize: 13 },
  xpValue: { fontFamily: "Rubik_800ExtraBold", fontSize: 34, color: Colors.text },
  xpUnit: { fontSize: 22 },
  weekHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  weekXp: { fontFamily: "Rubik_700Bold", fontSize: 15, color: Colors.secondary },
  weekRow: { flexDirection: "row", justifyContent: "space-between" },
  weekDay: { alignItems: "center", gap: 6 },
  dayDot: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Colors.backgroundLight,
    alignItems: "center",
    justifyContent: "center",
  },
  dayDotActive: { backgroundColor: Colors.primary },
  dayDotToday: { borderWidth: 2, borderColor: Colors.secondary, backgroundColor: Colors.card },
  dayLetter: { fontFamily: "Rubik_500Medium", fontSize: 13, color: Colors.textSecondary },
  dayLetterToday: { fontFamily: "Rubik_700Bold", color: Colors.text },
  goalText: { fontFamily: "Rubik_400Regular", fontSize: 15, color: Colors.textSecondary },
  goalStrong: { fontFamily: "Rubik_700Bold", color: Colors.text },
  goalEdit: { fontFamily: "Rubik_600SemiBold", color: Colors.secondary },
  streakRow: { flexDirection: "row", gap: 10 },
  streak: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 12,
    borderRadius: 16,
    backgroundColor: Colors.background,
  },
  streakText: { flex: 1, fontFamily: "Rubik_400Regular", fontSize: 13, color: Colors.textSecondary },
  streakValue: { fontFamily: "Rubik_800ExtraBold", fontSize: 18, color: Colors.text },
  limit: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 14,
    borderRadius: 16,
    backgroundColor: "#E9F6EE",
  },
  limitText: { flex: 1, fontFamily: "Rubik_500Medium", fontSize: 14, color: Colors.text },
  monthCard: { backgroundColor: "#F6FBE5", borderColor: "#E4EFC4" },
  barRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  barTrack: { flex: 1, height: 12, borderRadius: 6, backgroundColor: Colors.progressTrack, overflow: "hidden" },
  barFill: { height: "100%", borderRadius: 6, backgroundColor: Colors.secondary },
  barText: { fontFamily: "Rubik_600SemiBold", fontSize: 14, color: Colors.text },
  link: { fontFamily: "Rubik_600SemiBold", fontSize: 15, color: Colors.secondary },
  shelf: { flexDirection: "row", flexWrap: "wrap", rowGap: 12 },
  shelfItem: { width: "33.33%", alignItems: "center", gap: 4 },
  shelfName: { fontFamily: "Rubik_500Medium", fontSize: 12, color: Colors.text, textAlign: "center", paddingHorizontal: 4 },
  rankingRow: { flexDirection: "row", alignItems: "center" },
  sectionTitle: { fontFamily: "Rubik_800ExtraBold", fontSize: 21, color: Colors.text, marginTop: 4, marginBottom: 12 },
  checkin: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 10,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
  },
  checkinPhoto: { width: 76, height: 76, borderRadius: 14 },
  checkinPhotoEmpty: { backgroundColor: Colors.limeSoft, alignItems: "center", justifyContent: "center" },
  checkinInfo: { flex: 1, gap: 2 },
  checkinTitle: { fontFamily: "Rubik_700Bold", fontSize: 16, color: Colors.text },
  checkinMeta: { fontFamily: "Rubik_400Regular", fontSize: 13, color: Colors.textSecondary },
  checkinNote: { fontFamily: "Rubik_400Regular", fontSize: 13, color: Colors.text },
  xpChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12, backgroundColor: Colors.limeSoft },
  xpChipText: { fontFamily: "Rubik_700Bold", fontSize: 13, color: Colors.primaryDark },
  loginTitle: { fontFamily: "Rubik_800ExtraBold", fontSize: 22, color: Colors.text, textAlign: "center" },
  loginText: { fontFamily: "Rubik_400Regular", fontSize: 15, color: Colors.textSecondary, textAlign: "center", marginBottom: 8 },
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(17,19,24,0.45)" },
  sheet: {
    padding: 24,
    paddingBottom: 36,
    gap: 12,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: Colors.background,
  },
  sheetTitle: { fontFamily: "Rubik_800ExtraBold", fontSize: 22, color: Colors.text },
  sheetText: { fontFamily: "Rubik_400Regular", fontSize: 15, color: Colors.textSecondary },
  sheetHint: { fontFamily: "Rubik_400Regular", fontSize: 13, color: Colors.textSecondary, textAlign: "center" },
  goalRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 6 },
  goalOption: {
    width: 44,
    height: 52,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
    alignItems: "center",
    justifyContent: "center",
  },
  goalOptionSelected: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  goalOptionText: { fontFamily: "Rubik_700Bold", fontSize: 20, color: Colors.text },
  goalOptionTextSelected: { color: Colors.onPrimary },
});
