import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import Colors from "@/constants/colors";
import Icon from "@/components/Icon";
import type { Progress } from "@/lib/activity";
import { TIER_COLORS } from "@/shared/gamification";

const WEEKDAY_LETTER = ["S", "T", "Q", "Q", "S", "S", "D"];

// Cartão compacto da semana de check-ins (tela Início): dias ativos, meta, sequência e nível.
export default function WeekCard({ progress }: { progress: Progress }) {
  const { week, weeklyGoal, streaks, level } = progress;
  return (
    <Pressable
      onPress={() => router.push("/(tabs)/activity")}
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]}
      accessibilityRole="button"
      accessibilityLabel={`Sua semana: ${week.activeDays} de ${weeklyGoal} dias. Nível ${level.level}. Abrir atividade`}
    >
      <View style={styles.top}>
        <Text style={styles.title}>Sua semana</Text>
        <View style={[styles.level, { backgroundColor: TIER_COLORS[level.tier] }]}>
          <Text style={[styles.levelText, { color: level.tier === "amarelo" ? Colors.onPrimary : "#FFFFFF" }]}>
            Nível {level.level}
          </Text>
        </View>
      </View>
      <View style={styles.days}>
        {week.days.map((d, i) => (
          <View key={d.day} style={styles.day}>
            <View style={[styles.dot, d.active && styles.dotActive, d.today && !d.active && styles.dotToday]}>
              {d.active ? <Icon name="check" size={16} color={Colors.onPrimary} strokeWidth={3} /> : null}
            </View>
            <Text style={[styles.letter, d.today && styles.letterToday]}>{WEEKDAY_LETTER[i]}</Text>
          </View>
        ))}
      </View>
      <View style={styles.bottom}>
        <Text style={styles.text}>
          <Text style={styles.strong}>
            {week.activeDays} de {weeklyGoal} dias
          </Text>{" "}
          na meta
        </Text>
        <View style={styles.streak}>
          <Icon name="fire" size={18} color={streaks.week ? Colors.warning : Colors.textMuted} strokeWidth={2.2} />
          <Text style={styles.text}>
            {streaks.week} {streaks.week === 1 ? "semana" : "semanas"}
          </Text>
        </View>
        <Icon name="chevron-right" size={20} color={Colors.text} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: 16,
    gap: 12,
    marginBottom: 16,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
  },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontFamily: "Rubik_800ExtraBold", fontSize: 18, color: Colors.text },
  level: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  levelText: { fontFamily: "Rubik_700Bold", fontSize: 12 },
  days: { flexDirection: "row", justifyContent: "space-between" },
  day: { alignItems: "center", gap: 4 },
  dot: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Colors.backgroundLight,
    alignItems: "center",
    justifyContent: "center",
  },
  dotActive: { backgroundColor: Colors.primary },
  dotToday: { borderWidth: 2, borderColor: Colors.secondary, backgroundColor: Colors.card },
  letter: { fontFamily: "Rubik_500Medium", fontSize: 12, color: Colors.textSecondary },
  letterToday: { fontFamily: "Rubik_700Bold", color: Colors.text },
  bottom: { flexDirection: "row", alignItems: "center", gap: 12 },
  text: { fontFamily: "Rubik_400Regular", fontSize: 14, color: Colors.textSecondary },
  strong: { fontFamily: "Rubik_700Bold", color: Colors.text },
  streak: { flex: 1, flexDirection: "row", alignItems: "center", gap: 4, justifyContent: "flex-end" },
});
