import React, { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Colors from "@/constants/colors";
import Icon, { type IconName } from "@/components/Icon";
import MotionChart, { type MotionChartHandle } from "@/components/form/MotionChart";
import PosePlayer, { type PosePlayerHandle } from "@/components/form/PosePlayer";
import { BackButton } from "@/components/ui/Layout";
import { PrimaryButton, SecondaryButton } from "@/components/ui/Buttons";
import { useApp } from "@/contexts/AppContext";
import { apiErrorMessage } from "@/hooks/useActivity";
import { fetchLastSets, saveSet } from "@/hooks/useWorkoutSets";
import { deleteFormVideo, loadFormVideo, setPendingSet, updateFormVideo, videoUri } from "@/lib/formVideos";
import { isAuthError } from "@/lib/query-client";
import { exerciseKey, formExerciseOf, parseKg } from "@/shared/exercises";
import { analyzeForm, toDiary, type Check, type CheckStatus } from "@/shared/form/analyze";
import { decodePoseVideo } from "@/shared/form/pose";
import { dayOf, todayBR } from "@/shared/gamification";

const STATUS: Record<CheckStatus, { label: string; icon: IconName; color: string }> = {
  bom: { label: "Bom", icon: "check-circle", color: Colors.success },
  atencao: { label: "Atenção", icon: "info", color: Colors.warning },
  corrigir: { label: "Corrigir", icon: "flag", color: Colors.error },
  nao_medido: { label: "Não medido", icon: "eye-off", color: Colors.textMuted },
};

const num = (v: number) => String(v).replace(".", ",");
const withUnit = (v: number, unit: Check["unit"]) => (unit === "graus" ? `${num(v)}°` : unit === "s" ? `${num(v)} s` : `${num(v)}%`);

// Resultado da análise: vídeo com esqueleto, nota, repetições, itens verificados e salvar no diário
export default function FormResultScreen() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { user } = useApp();
  const userId = user?.id;
  const params = useLocalSearchParams<{ id: string; setNumber?: string }>();
  const player = useRef<PosePlayerHandle>(null);
  const chart = useRef<MotionChartHandle>(null);

  const data = useMemo(() => {
    const stored = userId ? loadFormVideo(userId, params.id) : null;
    const exercise = stored ? formExerciseOf(stored.meta.exerciseName) : null;
    if (!stored || !exercise) return null;
    const pose = decodePoseVideo(stored.raw);
    return { ...stored, pose, result: analyzeForm(pose, exercise, stored.meta.heightCm) };
  }, [userId, params.id]);

  const [selected, setSelected] = useState(0);
  const [reps, setReps] = useState(data?.result.ok ? String(data.result.reps.length) : "");
  const [weight, setWeight] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(!!data?.meta.savedSetId);
  const [setNumber, setSetNumber] = useState(Number(params.setNumber) || 0); // 0 = a próxima do dia
  const name = data?.meta.exerciseName;

  // Carga da última vez e, fora do treino, o número da próxima série de hoje
  useEffect(() => {
    if (!userId || !name || saved) return;
    fetchLastSets(userId, name)
      .then(({ day, sets }) => {
        const last = sets[sets.length - 1];
        if (last?.weightKg != null) setWeight((w) => w || num(last.weightKg!));
        if (day === todayBR()) setSetNumber((n) => n || Math.min(30, Math.max(...sets.map((s) => s.setNumber)) + 1));
      })
      .catch(() => {});
  }, [userId, name]);

  const askDelete = () =>
    Alert.alert("Apagar este vídeo?", "O vídeo e a análise saem deste celular. Se a série foi salva no diário, ela continua lá.", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Apagar",
        style: "destructive",
        onPress: () => {
          if (userId) deleteFormVideo(userId, params.id);
          router.back();
        },
      },
    ]);

  const again = () => {
    if (name) router.replace({ pathname: "/form-record", params: { exercise: name, setNumber: params.setNumber ?? "" } });
  };

  const header = (
    <View style={styles.header}>
      <BackButton onPress={() => router.back()} shape="square" />
      <Text style={styles.headerTitle} numberOfLines={1}>
        {name ?? "Análise"}
      </Text>
      {data ? (
        <Pressable onPress={askDelete} hitSlop={10} accessibilityRole="button" accessibilityLabel="Apagar vídeo">
          <Icon name="trash" size={22} color={Colors.textSecondary} />
        </Pressable>
      ) : null}
    </View>
  );
  const page = (children: React.ReactNode) => (
    <ScrollView
      style={{ flex: 1, backgroundColor: Colors.background }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32 }]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {header}
      {children}
    </ScrollView>
  );

  if (!data || !userId) return page(<Text style={styles.text}>Este vídeo não está mais neste celular.</Text>);
  const { result, pose, meta, raw } = data;

  const video = (
    <PosePlayer ref={player} uri={videoUri(userId, meta.id)} pose={pose} maxWidth={width - 40} maxHeight={height * 0.5} onTime={(ms) => chart.current?.setTime(ms)} />
  );

  if (!result.ok) {
    return page(
      <>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Não deu para avaliar esta gravação</Text>
          <Text style={styles.text}>{result.message}</Text>
          <PrimaryButton label="Gravar de novo" leadingIcon="camera" trailingIcon={null} onPress={again} />
        </View>
        {video}
      </>,
    );
  }

  const rep = result.reps[Math.min(selected, result.reps.length - 1)];
  const choose = (i: number) => {
    setSelected(i);
    player.current?.seek(result.reps[i].start);
  };

  const save = async () => {
    const n = /^\d{1,3}$/.test(reps.trim()) ? Number(reps) : 0;
    const weightKg = parseKg(weight);
    if (n < 1 || n > 200) return Alert.alert("Repetições", "Informe um número de 1 a 200.");
    if (weightKg === undefined) return Alert.alert("Carga", "Informe de 0 a 500 kg, ou deixe vazio para peso do corpo.");
    setSaving(true);
    try {
      const row = await saveSet(userId, {
        day: dayOf(new Date(meta.createdAt)),
        exerciseName: meta.exerciseName,
        setNumber: setNumber || 1,
        reps: n,
        weightKg,
        source: "camera",
        score: result.score,
        analysis: toDiary(result),
      });
      updateFormVideo(userId, { ...meta, savedSetId: row.id });
      if (params.setNumber) setPendingSet({ exerciseKey: exerciseKey(meta.exerciseName), setNumber: row.setNumber, savedId: row.id, reps: n, weightKg });
      setSaved(true);
    } catch (e) {
      Alert.alert(
        "Não foi possível salvar",
        isAuthError(e) ? "Sua sessão venceu. Saia e entre de novo pelo Perfil." : apiErrorMessage(e, "Verifique sua conexão e tente de novo. A análise continua guardada no celular."),
      );
    } finally {
      setSaving(false);
    }
  };

  return page(
    <>
      <View style={styles.scoreCard}>
        <View style={{ alignItems: "center" }}>
          <Text style={styles.score}>{result.score ?? "--"}</Text>
          <Text style={styles.scoreLabel}>nota da série</Text>
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={styles.repsCount}>
            {result.reps.length} {result.reps.length === 1 ? "repetição" : "repetições"}
          </Text>
          <Text style={styles.scoreText}>Nota experimental: as regras ainda estão sendo calibradas.</Text>
        </View>
      </View>
      <View style={styles.tip}>
        <Icon name="lightbulb" size={24} color={Colors.text} />
        <Text style={styles.tipText}>{result.tip.text}</Text>
      </View>
      {result.diagonal ? <Text style={styles.text}>O vídeo está um pouco na diagonal, e isso reduz a precisão. Na próxima, fique bem de lado para o celular.</Text> : null}

      {video}

      <View style={styles.card}>
        <Text style={styles.cardTitle}>{result.series.unit === "%" ? "Altura do corpo" : formExerciseOf(meta.exerciseName) === "agachamento" ? "Ângulo do joelho" : "Ângulo do cotovelo"}</Text>
        <MotionChart
          ref={chart}
          times={result.series.times}
          values={result.series.values}
          unit={result.series.unit}
          reps={result.reps}
          selected={selected}
          onSeek={(ms) => player.current?.seek(ms)}
        />
        {result.series.unit === "%" ? <Text style={styles.small}>Subida em relação ao tamanho do tronco.</Text> : null}
      </View>

      <Text style={styles.section}>Repetições</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {result.reps.map((r, i) => (
          <Pressable
            key={r.start}
            onPress={() => choose(i)}
            style={[styles.rep, i === selected && styles.repOn]}
            accessibilityRole="button"
            accessibilityState={{ selected: i === selected }}
            accessibilityLabel={`${i + 1}ª repetição, nota ${r.score ?? "não calculada"}`}
          >
            <Text style={[styles.repNum, i === selected && { color: "#FFFFFF" }]}>{i + 1}ª</Text>
            <Text style={[styles.repScore, i === selected && { color: Colors.primary }]}>{r.score ?? "--"}</Text>
          </Pressable>
        ))}
      </ScrollView>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>{selected + 1}ª repetição</Text>
        <View style={styles.tempos}>
          {(
            [
              ["Subida", rep.upS],
              ["Pausa", rep.holdS],
              ["Descida", rep.downS],
            ] as const
          ).map(([label, v]) => (
            <View key={label} style={styles.tempo}>
              <Text style={styles.tempoValue}>{num(v)} s</Text>
              <Text style={styles.small}>{label}</Text>
            </View>
          ))}
        </View>
        {rep.checks.map((c) => {
          const s = STATUS[c.status];
          return (
            <View key={c.id} style={styles.check}>
              <Icon name={s.icon} size={22} color={s.color} />
              <View style={{ flex: 1 }}>
                <Text style={styles.checkLabel}>{c.label}</Text>
                <Text style={styles.small}>
                  {c.value === null
                    ? "Não apareceu bem no vídeo"
                    : `${withUnit(c.value, c.unit)} · meta ${c.kind === "min" ? "a partir de" : "até"} ${withUnit(c.limit, c.unit)}`}
                </Text>
              </View>
              <Text style={styles.checkStatus}>{s.label}</Text>
            </View>
          );
        })}
        {rep.rangeCm !== null && rep.speedMs !== null ? (
          <Text style={styles.small}>
            Estimativa pela sua altura: {formExerciseOf(meta.exerciseName) === "agachamento" ? "o quadril" : result.side === "ambos" ? "o corpo" : "a mão"} percorreu cerca de {rep.rangeCm} cm,
            a {num(rep.speedMs)} m/s na subida. Não entra na nota.
          </Text>
        ) : null}
      </View>
      {result.side !== "ambos" ? <Text style={styles.small}>Medido pelo lado {result.side} do corpo, o que aparece melhor no vídeo.</Text> : null}

      <View style={styles.card}>
        <Text style={styles.cardTitle}>{saved ? "Série salva no diário" : "Salvar no diário"}</Text>
        {saved ? (
          <SecondaryButton label="Ver minha evolução" icon="trend-up" onPress={() => router.push({ pathname: "/exercise-progress", params: { exercise: meta.exerciseName } })} />
        ) : (
          <>
            <View style={{ flexDirection: "row", gap: 12 }}>
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={styles.small}>Repetições</Text>
                <TextInput value={reps} onChangeText={setReps} keyboardType="number-pad" maxLength={3} selectTextOnFocus style={styles.input} accessibilityLabel="Repetições" />
              </View>
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={styles.small}>Carga (kg)</Text>
                <TextInput value={weight} onChangeText={setWeight} keyboardType="decimal-pad" maxLength={6} placeholder="corpo" placeholderTextColor={Colors.textMuted} selectTextOnFocus style={styles.input} accessibilityLabel="Carga em quilos" />
              </View>
            </View>
            <Text style={styles.small}>Corrija as repetições se a contagem não bater. A câmera não reconhece a carga. Só os números vão para a sua conta; o vídeo fica no celular.</Text>
            <PrimaryButton label="Salvar série" trailingIcon="check" onPress={save} loading={saving} />
          </>
        )}
      </View>
      <SecondaryButton label="Gravar outra série" icon="camera" onPress={again} />
      <Text style={styles.small}>
        Análise educativa por IA. Não substitui um profissional de educação física. Pare se sentir dor. Vídeo de {Math.round(raw.durationMs / 1000)} s analisado
        em {Math.round(raw.elapsedMs / 1000)} s.
      </Text>
    </>,
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, gap: 14 },
  header: { flexDirection: "row", alignItems: "center", gap: 16 },
  headerTitle: { flex: 1, fontFamily: "Rubik_700Bold", fontSize: 22, color: Colors.text },
  text: { fontFamily: "Rubik_400Regular", fontSize: 14, lineHeight: 20, color: Colors.textSecondary },
  small: { fontFamily: "Rubik_400Regular", fontSize: 13, lineHeight: 18, color: Colors.textSecondary },
  section: { fontFamily: "Rubik_700Bold", fontSize: 18, color: Colors.text },
  card: { padding: 16, gap: 12, borderRadius: 20, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.card },
  cardTitle: { fontFamily: "Rubik_700Bold", fontSize: 17, color: Colors.text },
  scoreCard: { flexDirection: "row", alignItems: "center", gap: 20, padding: 18, borderRadius: 24, backgroundColor: Colors.heroDark },
  score: { fontFamily: "Rubik_800ExtraBold", fontSize: 52, lineHeight: 58, color: Colors.primary },
  scoreLabel: { fontFamily: "Rubik_500Medium", fontSize: 13, color: "#C9CCD3" },
  repsCount: { fontFamily: "Rubik_700Bold", fontSize: 20, color: "#FFFFFF" },
  scoreText: { fontFamily: "Rubik_400Regular", fontSize: 13, lineHeight: 18, color: "#C9CCD3" },
  tip: { flexDirection: "row", alignItems: "center", gap: 12, padding: 16, borderRadius: 20, backgroundColor: Colors.limeSoft },
  tipText: { flex: 1, fontFamily: "Rubik_600SemiBold", fontSize: 16, lineHeight: 22, color: Colors.text },
  rep: { minWidth: 64, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 16, alignItems: "center", borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.card },
  repOn: { backgroundColor: Colors.heroDark, borderColor: Colors.heroDark },
  repNum: { fontFamily: "Rubik_500Medium", fontSize: 13, color: Colors.textSecondary },
  repScore: { fontFamily: "Rubik_700Bold", fontSize: 20, color: Colors.text },
  tempos: { flexDirection: "row", gap: 8 },
  tempo: { flex: 1, paddingVertical: 10, borderRadius: 14, alignItems: "center", backgroundColor: Colors.surface },
  tempoValue: { fontFamily: "Rubik_700Bold", fontSize: 18, color: Colors.text },
  check: { flexDirection: "row", alignItems: "center", gap: 12 },
  checkLabel: { fontFamily: "Rubik_600SemiBold", fontSize: 15, color: Colors.text },
  checkStatus: { fontFamily: "Rubik_600SemiBold", fontSize: 13, color: Colors.text },
  input: { height: 50, borderRadius: 14, borderWidth: 1, borderColor: Colors.inputBorder, backgroundColor: Colors.inputBg, textAlign: "center", fontFamily: "Rubik_600SemiBold", fontSize: 18, color: Colors.text, paddingVertical: 0 },
});
