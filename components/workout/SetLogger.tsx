import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import * as Haptics from "expo-haptics";
import Colors from "@/constants/colors";
import Icon from "@/components/Icon";
import { useApp } from "@/contexts/AppContext";
import { apiErrorMessage } from "@/hooks/useActivity";
import { deleteSet, fetchLastSets, saveSet, updateSet } from "@/hooks/useWorkoutSets";
import { takePendingSet } from "@/lib/formVideos";
import { isAuthError } from "@/lib/query-client";
import type { Exercise } from "@/lib/storage";
import { exerciseKey, formExerciseOf, formatLoad, parseKg, suggestedReps } from "@/shared/exercises";
import { todayBR } from "@/shared/gamification";

export interface SetRow {
  reps: string;
  weight: string;
  savedId?: string;
  /** Alterada depois de salva: o próximo toque no botão atualiza. */
  dirty?: boolean;
  busy?: boolean;
}

interface Props {
  exercise: Exercise;
  rows: SetRow[] | undefined;
  onChange: (update: (rows: SetRow[]) => SetRow[]) => void;
}

const kgText = (kg: number | null | undefined) => (kg == null ? "" : String(kg).replace(".", ","));

// Uma linha por série: repetições, carga e concluir. Registrar é opcional.
export default function SetLogger({ exercise, rows, onChange }: Props) {
  const { user } = useApp();
  const userId = user?.id;
  const [lastText, setLastText] = useState<string | null>(null);
  const [restUntil, setRestUntil] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());

  // Linhas com as repetições do plano; depois completa com os valores da última vez
  useEffect(() => {
    let alive = true;
    if (!rows) {
      const reps = String(suggestedReps(exercise.reps) ?? "");
      onChange(() => Array.from({ length: Math.min(Math.max(1, Number(exercise.sets) || 1), 10) }, () => ({ reps, weight: "" })));
    }
    if (!userId) return;
    fetchLastSets(userId, exercise.name)
      .then(({ sets }) => {
        if (!alive || !sets.length) return;
        setLastText(sets.map((s) => `${s.reps} x ${formatLoad(s.weightKg)}`).slice(0, 4).join(" · "));
        if (rows) return; // voltou para o exercício: mantém o que já estava na tela
        onChange((list) =>
          list.map((r, i) => {
            if (r.savedId || r.dirty || r.busy) return r;
            const prev = sets[Math.min(i, sets.length - 1)];
            return { ...r, reps: String(prev.reps), weight: kgText(prev.weightKg) };
          }),
        );
      })
      .catch(() => {}); // sem histórico ou sem internet: segue com as repetições do plano
    return () => {
      alive = false;
    };
  }, []);

  const restLeft = restUntil ? Math.max(0, Math.ceil((restUntil - now) / 1000)) : 0;
  useEffect(() => {
    if (!restUntil) return;
    const t = setInterval(() => {
      const n = Date.now();
      setNow(n);
      if (n >= restUntil) {
        setRestUntil(null);
        if (Platform.OS !== "web") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
    }, 500);
    return () => clearInterval(t);
  }, [restUntil]);

  // Voltou da análise pela câmera com a série salva: marca a linha dela
  useFocusEffect(
    useCallback(() => {
      const s = takePendingSet(exerciseKey(exercise.name));
      if (!s) return;
      const row: SetRow = { reps: String(s.reps), weight: kgText(s.weightKg), savedId: s.savedId };
      onChange((list) => (s.setNumber <= list.length ? list.map((r, i) => (i === s.setNumber - 1 ? row : r)) : [...list, row]));
    }, [exercise.name, onChange]),
  );

  const analyzeNext = () => {
    const next = (rows ?? []).findIndex((r) => !r.savedId);
    router.push({ pathname: "/form-record", params: { exercise: exercise.name, setNumber: String((next < 0 ? (rows?.length ?? 0) : next) + 1) } });
  };

  const patch = (i: number, p: Partial<SetRow>) => onChange((list) => list.map((r, j) => (j === i ? { ...r, ...p } : r)));

  const toggle = async (i: number) => {
    const row = rows?.[i];
    if (!row || row.busy) return;
    if (!userId) return Alert.alert("Entre na sua conta", "O diário de séries fica guardado na sua conta.");
    const undo = !!row.savedId && !row.dirty;
    const reps = /^\d{1,3}$/.test(row.reps.trim()) ? Number(row.reps) : 0;
    const weightKg = parseKg(row.weight);
    if (!undo) {
      if (reps < 1 || reps > 200) return Alert.alert("Repetições", "Informe um número de 1 a 200.");
      if (weightKg === undefined) return Alert.alert("Carga", "Informe de 0 a 500 kg, ou deixe vazio para peso do corpo.");
    }
    patch(i, { busy: true });
    try {
      if (undo) {
        await deleteSet(userId, row.savedId!);
        patch(i, { busy: false, savedId: undefined });
        setRestUntil(null);
        return;
      }
      const n = { reps, weightKg: weightKg ?? null };
      const saved = row.savedId
        ? await updateSet(userId, row.savedId, n)
        : await saveSet(userId, { day: todayBR(), exerciseName: exercise.name, setNumber: i + 1, ...n });
      patch(i, { busy: false, savedId: saved.id, dirty: false });
      if (Platform.OS !== "web") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      const rest = Number(exercise.restSeconds) || 0;
      if (!row.savedId && rest > 0 && i < (rows?.length ?? 0) - 1) {
        setNow(Date.now());
        setRestUntil(Date.now() + rest * 1000);
      }
    } catch (e) {
      patch(i, { busy: false });
      Alert.alert(
        "Não foi possível salvar",
        isAuthError(e) ? "Sua sessão venceu. Saia e entre de novo pelo Perfil." : apiErrorMessage(e, "Verifique sua conexão e tente de novo."),
      );
    }
  };

  if (!rows) return null;
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Text style={styles.title}>Suas séries</Text>
        {restLeft > 0 ? (
          <Pressable onPress={() => setRestUntil(null)} style={styles.rest} accessibilityRole="button" accessibilityLabel={`Descanso, ${restLeft} segundos. Toque para pular`}>
            <Icon name="clock" size={16} color={Colors.secondary} />
            <Text style={styles.restText}>Descanso {restLeft} s · pular</Text>
          </Pressable>
        ) : null}
      </View>
      {lastText ? <Text style={styles.last}>Última vez: {lastText}</Text> : null}
      <View style={styles.row}>
        <Text style={[styles.label, styles.num]}>Série</Text>
        <Text style={[styles.label, styles.field]}>Repetições</Text>
        <Text style={[styles.label, styles.field]}>Carga (kg)</Text>
        <View style={styles.check} />
      </View>
      {rows.map((r, i) => {
        const done = !!r.savedId && !r.dirty;
        return (
          <View key={i} style={styles.row}>
            <Text style={[styles.numText, styles.num]}>{i + 1}</Text>
            <TextInput
              value={r.reps}
              onChangeText={(t) => patch(i, { reps: t, dirty: true })}
              keyboardType="number-pad"
              maxLength={3}
              selectTextOnFocus
              editable={!r.busy}
              style={[styles.input, styles.field, done && styles.inputDone]}
              accessibilityLabel={`Repetições da série ${i + 1}`}
            />
            <TextInput
              value={r.weight}
              onChangeText={(t) => patch(i, { weight: t, dirty: true })}
              keyboardType="decimal-pad"
              maxLength={6}
              placeholder="corpo"
              placeholderTextColor={Colors.textMuted}
              selectTextOnFocus
              editable={!r.busy}
              style={[styles.input, styles.field, done && styles.inputDone]}
              accessibilityLabel={`Carga da série ${i + 1}, em quilos`}
            />
            <Pressable
              onPress={() => toggle(i)}
              style={[styles.check, styles.checkBtn, done && styles.checkOn]}
              accessibilityRole="button"
              accessibilityLabel={done ? `Desfazer série ${i + 1}` : `Concluir série ${i + 1}`}
            >
              {r.busy ? (
                <ActivityIndicator size="small" color={Colors.text} />
              ) : (
                <Icon name="check" size={20} color={done ? Colors.onPrimary : Colors.textMuted} strokeWidth={2.6} />
              )}
            </Pressable>
          </View>
        );
      })}
      {rows.length < 10 ? (
        <Pressable
          onPress={() =>
            onChange((list) => {
              const prev = list[list.length - 1];
              return [...list, { reps: prev?.reps ?? "", weight: prev?.weight ?? "" }];
            })
          }
          style={styles.add}
          accessibilityRole="button"
        >
          <Icon name="plus" size={18} color={Colors.secondary} />
          <Text style={styles.addText}>Adicionar série</Text>
        </Pressable>
      ) : null}
      {formExerciseOf(exercise.name) ? (
        <Pressable onPress={analyzeNext} style={[styles.add, styles.analyze]} accessibilityRole="button">
          <Icon name="scan" size={18} color={Colors.text} />
          <Text style={[styles.addText, { color: Colors.text }]}>Analisar movimento</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 14, gap: 8, marginBottom: 14, borderRadius: 18, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.card },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 30 },
  title: { fontFamily: "Rubik_700Bold", fontSize: 16, color: Colors.text },
  rest: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: Colors.cobaltSoft },
  restText: { fontFamily: "Rubik_600SemiBold", fontSize: 13, color: Colors.secondary },
  last: { fontFamily: "Rubik_400Regular", fontSize: 13, color: Colors.textSecondary },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  label: { fontFamily: "Rubik_500Medium", fontSize: 12, color: Colors.textSecondary, textAlign: "center" },
  num: { width: 36, textAlign: "center" },
  numText: { fontFamily: "Rubik_700Bold", fontSize: 16, color: Colors.text },
  field: { flex: 1 },
  input: {
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.inputBorder,
    backgroundColor: Colors.inputBg,
    textAlign: "center",
    fontFamily: "Rubik_600SemiBold",
    fontSize: 16,
    color: Colors.text,
    paddingVertical: 0,
  },
  inputDone: { backgroundColor: Colors.limeSoft, borderColor: Colors.limeSoft },
  check: { width: 46 },
  checkBtn: { height: 46, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, alignItems: "center", justifyContent: "center", backgroundColor: Colors.surface },
  checkOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  add: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, minHeight: 40 },
  analyze: { minHeight: 46, borderRadius: 12, backgroundColor: Colors.limeSoft },
  addText: { fontFamily: "Rubik_600SemiBold", fontSize: 14, color: Colors.secondary },
});
