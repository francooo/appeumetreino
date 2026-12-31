import React, { useMemo, useState } from "react";
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Colors from "@/constants/colors";
import Icon from "@/components/Icon";
import { BackButton } from "@/components/ui/Layout";
import ProgressChart from "@/components/workout/ProgressChart";
import { apiErrorMessage } from "@/hooks/useActivity";
import { useWorkoutSets, type WorkoutSetItem } from "@/hooks/useWorkoutSets";
import { averageScore, bestSet, exerciseKey, formatLoad, progressByDay } from "@/shared/exercises";

type Metric = "maxKg" | "volume" | "maxReps";
const METRICS: { id: Metric; label: string; format: (v: number) => string }[] = [
  { id: "maxKg", label: "Carga", format: (v) => formatLoad(v) },
  { id: "volume", label: "Volume", format: (v) => `${Math.round(v).toLocaleString("pt-BR")} kg` },
  { id: "maxReps", label: "Repetições", format: (v) => `${v} rep.` },
];
const MAX_DAYS = 30;

const fullDay = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

// Diário de séries: sem parâmetro mostra os exercícios registrados; com um exercício, a evolução dele
export default function ExerciseProgressScreen() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ exercise?: string }>();
  const { sets, isLoading, error, remove, removeAnalysis } = useWorkoutSets();
  const [metric, setMetric] = useState<Metric | null>(null);
  const key = params.exercise ? exerciseKey(params.exercise) : null;

  const mine = useMemo(() => (key ? sets.filter((s) => s.exerciseKey === key) : []), [sets, key]);
  const days = useMemo(() => progressByDay(mine), [mine]);
  // Só peso do corpo: carga e volume não dizem nada, sobra repetições
  const hasLoad = days.some((d) => d.maxKg > 0);
  const current = METRICS.find((m) => m.id === (hasLoad ? (metric ?? "maxKg") : "maxReps"))!;
  const points = useMemo(
    () => days.filter((d) => current.id === "maxReps" || d.maxKg > 0).map((d) => ({ day: d.day, value: d[current.id] })),
    [days, current.id],
  );

  // A lista vem do servidor do dia mais recente para o mais antigo
  const exercises = useMemo(() => {
    const map = new Map<string, WorkoutSetItem[]>();
    for (const s of sets) map.set(s.exerciseKey, [...(map.get(s.exerciseKey) ?? []), s]);
    return [...map.values()];
  }, [sets]);

  const askRemove = (s: WorkoutSetItem) =>
    Alert.alert("Apagar série?", `${s.reps} x ${formatLoad(s.weightKg)}, em ${fullDay(s.day)}.`, [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Apagar",
        style: "destructive",
        onPress: () => remove(s.id).catch((e) => Alert.alert("Não foi possível apagar", apiErrorMessage(e, "Tente de novo."))),
      },
    ]);

  const askRemoveAnalysis = () =>
    Alert.alert("Apagar dados da câmera?", "As notas e os números das análises de movimento serão apagados. Carga e repetições continuam no diário.", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Apagar",
        style: "destructive",
        onPress: () => removeAnalysis().catch((e) => Alert.alert("Não foi possível apagar", apiErrorMessage(e, "Tente de novo."))),
      },
    ]);

  const empty = (
    <View style={styles.empty}>
      <Icon name="dumbbell" size={32} color={Colors.textMuted} />
      <Text style={styles.emptyText}>
        {key ? "Nenhuma série deste exercício ainda." : "Seu diário está vazio."} Durante o treino, preencha repetições e carga e toque em
        concluir em cada série.
      </Text>
    </View>
  );

  let body: React.ReactNode;
  if (isLoading) body = <ActivityIndicator color={Colors.secondary} style={{ marginTop: 60 }} />;
  else if (error) body = <Text style={styles.error}>{error}</Text>;
  else if (key && mine.length) {
    const best = bestSet(mine)!;
    const score = averageScore(mine);
    body = (
      <>
        <View style={styles.stats}>
          <View style={styles.stat}>
            <Text style={styles.statLabel}>Melhor marca</Text>
            <Text style={styles.statValue}>
              {best.weightKg ? `${formatLoad(best.weightKg)} x ${best.reps}` : `${best.reps} rep.`}
            </Text>
            <Text style={styles.statHint}>{fullDay(best.day)}</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statLabel}>{score === null ? "Dias registrados" : "Nota média"}</Text>
            <Text style={styles.statValue}>{score === null ? days.length : score}</Text>
            <Text style={styles.statHint}>{score === null ? "no último ano" : "análise da câmera, de 0 a 100"}</Text>
          </View>
        </View>

        <View style={styles.card}>
          {hasLoad ? (
            <View style={styles.tabs}>
              {METRICS.map((m) => (
                <Pressable
                  key={m.id}
                  onPress={() => setMetric(m.id)}
                  style={[styles.tab, m.id === current.id && styles.tabOn]}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: m.id === current.id }}
                >
                  <Text style={[styles.tabText, m.id === current.id && styles.tabTextOn]}>{m.label}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          <Text style={styles.cardHint}>
            {current.id === "maxKg" ? "Maior carga do dia" : current.id === "volume" ? "Soma de carga x repetições no dia" : "Mais repetições em uma série no dia"}
          </Text>
          <ProgressChart points={points} format={current.format} />
        </View>

        <Text style={styles.section}>Séries</Text>
        {[...days].reverse().slice(0, MAX_DAYS).map((d) => (
          <View key={d.day} style={styles.card}>
            <Text style={styles.dayTitle}>{fullDay(d.day)}</Text>
            {mine
              .filter((s) => s.day === d.day)
              .map((s) => (
                <View key={s.id} style={styles.setRow}>
                  <Text style={styles.setNum}>{s.setNumber}ª</Text>
                  <Text style={styles.setText}>
                    {s.reps} x {formatLoad(s.weightKg)}
                    {s.score !== null ? ` · nota ${s.score}` : ""}
                  </Text>
                  <Pressable onPress={() => askRemove(s)} hitSlop={12} accessibilityRole="button" accessibilityLabel={`Apagar a ${s.setNumber}ª série`}>
                    <Icon name="trash" size={18} color={Colors.textMuted} />
                  </Pressable>
                </View>
              ))}
          </View>
        ))}
        {days.length > MAX_DAYS ? <Text style={styles.cardHint}>Mostrando os {MAX_DAYS} dias mais recentes.</Text> : null}
      </>
    );
  } else if (!key && exercises.length) {
    body = (
      <>
        {exercises.map((list) => (
          <Pressable
            key={list[0].exerciseKey}
            onPress={() => router.push({ pathname: "/exercise-progress", params: { exercise: list[0].exerciseName } })}
            style={({ pressed }) => [styles.exRow, pressed && { opacity: 0.8 }]}
            accessibilityRole="button"
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.exName}>{list[0].exerciseName}</Text>
              <Text style={styles.cardHint}>
                Última vez em {fullDay(list[0].day)}: {list[0].reps} x {formatLoad(list[0].weightKg)}
              </Text>
            </View>
            <Icon name="chevron-right" size={20} color={Colors.textSecondary} />
          </Pressable>
        ))}
        {sets.some((s) => s.source === "camera" && (s.score !== null || s.analysis)) ? (
          <Pressable onPress={askRemoveAnalysis} style={styles.deleteLink} accessibilityRole="button">
            <Icon name="trash" size={18} color={Colors.error} />
            <Text style={styles.deleteText}>Apagar dados da análise de movimento</Text>
          </Pressable>
        ) : null}
      </>
    );
  } else body = empty;

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: Platform.OS === "web" ? 67 : insets.top + 12, paddingBottom: insets.bottom + 32 }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <BackButton onPress={() => router.back()} shape="square" />
          <Text style={styles.headerTitle}>{params.exercise || "Diário de séries"}</Text>
        </View>
        {body}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { paddingHorizontal: 20, gap: 14 },
  header: { flexDirection: "row", alignItems: "center", gap: 16, marginBottom: 4 },
  headerTitle: { flex: 1, fontFamily: "Rubik_700Bold", fontSize: 22, color: Colors.text },
  error: { fontFamily: "Rubik_500Medium", fontSize: 14, color: Colors.error },
  empty: { alignItems: "center", gap: 10, paddingVertical: 40 },
  emptyText: { fontFamily: "Rubik_400Regular", fontSize: 14, lineHeight: 20, color: Colors.textSecondary, textAlign: "center" },
  stats: { flexDirection: "row", gap: 10 },
  stat: { flex: 1, padding: 14, gap: 2, borderRadius: 18, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.card },
  statLabel: { fontFamily: "Rubik_500Medium", fontSize: 13, color: Colors.textSecondary },
  statValue: { fontFamily: "Rubik_700Bold", fontSize: 20, color: Colors.text },
  statHint: { fontFamily: "Rubik_400Regular", fontSize: 12, color: Colors.textSecondary },
  card: { padding: 14, gap: 8, borderRadius: 18, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.card },
  cardHint: { fontFamily: "Rubik_400Regular", fontSize: 13, color: Colors.textSecondary },
  tabs: { flexDirection: "row", gap: 6 },
  tab: { flex: 1, minHeight: 40, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: Colors.surface },
  tabOn: { backgroundColor: Colors.heroDark },
  tabText: { fontFamily: "Rubik_600SemiBold", fontSize: 13, color: Colors.text },
  tabTextOn: { color: "#FFFFFF" },
  section: { fontFamily: "Rubik_700Bold", fontSize: 18, color: Colors.text, marginTop: 6 },
  dayTitle: { fontFamily: "Rubik_600SemiBold", fontSize: 14, color: Colors.text },
  setRow: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 32 },
  setNum: { width: 28, fontFamily: "Rubik_600SemiBold", fontSize: 14, color: Colors.textSecondary },
  setText: { flex: 1, fontFamily: "Rubik_500Medium", fontSize: 15, color: Colors.text },
  exRow: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: 18, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.card },
  exName: { fontFamily: "Rubik_600SemiBold", fontSize: 16, color: Colors.text },
  deleteLink: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 10 },
  deleteText: { fontFamily: "Rubik_500Medium", fontSize: 14, color: Colors.error },
});
