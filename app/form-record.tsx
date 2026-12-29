import React, { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CameraView, useCameraPermissions } from "expo-camera";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import Colors from "@/constants/colors";
import Icon from "@/components/Icon";
import CameraGuide from "@/components/form/CameraGuide";
import TextField from "@/components/ui/TextField";
import { BackButton } from "@/components/ui/Layout";
import { PrimaryButton, SecondaryButton } from "@/components/ui/Buttons";
import { useApp } from "@/contexts/AppContext";
import {
  MAX_VIDEOS,
  deleteAllFormVideos,
  discardTemp,
  formatSize,
  hasFormConsent,
  listFormVideos,
  loadHeight,
  saveFormConsent,
  saveFormVideo,
  saveHeight,
  usedBytes,
  type FormVideoMeta,
} from "@/lib/formVideos";
import { analyzeVideo, cancelAnalysis, isPoseVideoAvailable } from "@/modules/pose-video";
import { FORM_CHOICES, formExerciseOf } from "@/shared/exercises";
import { analyzeForm } from "@/shared/form/analyze";
import { decodePoseVideo } from "@/shared/form/pose";
import { EXERCISE_RULES } from "@/shared/form/rules";

const MAX_SECONDS = 60;
const TIMERS = [5, 10];
const KEEP_AWAKE = "form-analysis";

type Stage = "setup" | "camera" | "analyzing";

const parseHeight = (t: string): number | null | undefined => {
  if (!t.trim()) return null;
  const cm = Number(t);
  return Number.isInteger(cm) && cm >= 120 && cm <= 230 ? cm : undefined;
};

// Gravar (ou escolher) a série e analisar no próprio celular
export default function FormRecordScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { user } = useApp();
  const userId = user?.id;
  const params = useLocalSearchParams<{ exercise?: string; setNumber?: string }>();
  const given = params.exercise && formExerciseOf(params.exercise) ? params.exercise : null;

  const [consent, setConsent] = useState<boolean | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [stage, setStage] = useState<Stage>("setup");
  const [name, setName] = useState<string>(given ?? FORM_CHOICES[0].name);
  const [heightText, setHeightText] = useState("");
  const [recent, setRecent] = useState<{ list: FormVideoMeta[]; bytes: number }>({ list: [], bytes: 0 });
  const [progress, setProgress] = useState(0);

  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const [ready, setReady] = useState(false);
  const [facing, setFacing] = useState<"front" | "back">("front");
  const [timer, setTimer] = useState(TIMERS[1]);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [seconds, setSeconds] = useState<number | null>(null); // null = sem gravar
  const alive = useRef(true);
  const discard = useRef(false);

  const view = EXERCISE_RULES[formExerciseOf(name)!].view;

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      cancelAnalysis();
      deactivateKeepAwake(KEEP_AWAKE).catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (!userId) return;
    hasFormConsent(userId).then(setConsent);
    loadHeight(userId).then((cm) => cm && setHeightText((t) => t || String(cm)));
  }, [userId]);

  const refresh = useCallback(() => {
    if (userId && Platform.OS !== "web") setRecent({ list: listFormVideos(userId), bytes: usedBytes(userId) });
  }, [userId]);
  useFocusEffect(refresh);

  useEffect(() => {
    if (seconds === null) return;
    const t = setTimeout(() => setSeconds((s) => (s === null ? null : s + 1)), 1000);
    return () => clearTimeout(t);
  }, [seconds]);

  const analyze = async (uri: string) => {
    if (!userId) return;
    setStage("analyzing");
    setProgress(0);
    activateKeepAwakeAsync(KEEP_AWAKE).catch(() => {});
    try {
      const heightCm = parseHeight(heightText) ?? null;
      const raw = await analyzeVideo(uri, { model: "full", maxFps: 15, maxSeconds: MAX_SECONDS }, (p) => alive.current && setProgress(p));
      if (!alive.current) return;
      const result = analyzeForm(decodePoseVideo(raw), formExerciseOf(name)!, heightCm);
      const meta = saveFormVideo(userId, uri, raw, {
        exerciseName: name,
        heightCm,
        score: result.ok ? result.score : null,
        reps: result.ok ? result.reps.length : 0,
      });
      router.replace({ pathname: "/form-result", params: { id: meta.id, setNumber: params.setNumber ?? "" } });
    } catch (e: any) {
      if (!alive.current) return;
      setStage("setup");
      if (e?.code !== "ERR_POSE_CANCELLED") {
        Alert.alert("Não foi possível analisar", e?.code === "ERR_POSE_VIDEO" || e?.code === "ERR_POSE_BUSY" ? String(e.message) : "Tente de novo com outro vídeo, de até 60 segundos.");
      }
    } finally {
      deactivateKeepAwake(KEEP_AWAKE).catch(() => {});
      discardTemp(uri);
    }
  };

  // Altura vazia é válida; preenchida errado, avisa antes de gravar
  const checkHeight = () => {
    const cm = parseHeight(heightText);
    if (cm === undefined) {
      Alert.alert("Altura", "Informe de 120 a 230 cm, ou deixe em branco.");
      return false;
    }
    if (userId) saveHeight(userId, cm);
    return true;
  };

  const openCamera = async () => {
    if (!checkHeight()) return;
    if (!permission?.granted) {
      const p = await requestPermission();
      if (!p.granted) {
        Alert.alert("Permita a câmera", "Sem a câmera, você ainda pode escolher um vídeo da galeria.", [
          { text: "Agora não", style: "cancel" },
          ...(p.canAskAgain ? [] : [{ text: "Abrir configurações", onPress: () => Linking.openSettings() }]),
        ]);
        return;
      }
    }
    setReady(false);
    setStage("camera");
  };

  const pick = async () => {
    if (!checkHeight()) return;
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["videos"] });
      const a = res.canceled ? null : res.assets[0];
      if (!a?.uri) return;
      if (a.duration && a.duration > MAX_SECONDS * 1000 + 500) {
        discardTemp(a.uri);
        return Alert.alert("Vídeo longo demais", `Escolha um vídeo de até ${MAX_SECONDS} segundos, com uma série só.`);
      }
      await analyze(a.uri);
    } catch {
      Alert.alert("Erro", "Não foi possível abrir este vídeo.");
    }
  };

  const record = async () => {
    if (countdown !== null || seconds !== null) return;
    discard.current = false;
    for (let s = timer; s > 0; s--) {
      setCountdown(s);
      Haptics.selectionAsync().catch(() => {});
      await new Promise((r) => setTimeout(r, 1000));
      if (!alive.current || discard.current) return setCountdown(null);
    }
    setCountdown(null);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setSeconds(0);
    try {
      const video = await camera.current?.recordAsync({ maxDuration: MAX_SECONDS });
      setSeconds(null);
      if (!video?.uri) return;
      if (discard.current || !alive.current) return discardTemp(video.uri);
      await analyze(video.uri);
    } catch {
      setSeconds(null);
      if (alive.current && !discard.current) Alert.alert("Erro", "Não foi possível gravar. Tente de novo.");
    }
  };

  const closeCamera = () => {
    discard.current = true;
    if (seconds !== null) camera.current?.stopRecording();
    setStage("setup");
  };

  const askDeleteAll = () =>
    Alert.alert("Apagar todos os vídeos?", "Os vídeos e as análises guardados neste celular serão apagados. As séries salvas no diário continuam.", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Apagar todos",
        style: "destructive",
        onPress: () => {
          if (userId) deleteAllFormVideos(userId);
          refresh();
        },
      },
    ]);

  if (stage === "camera") {
    const recording = seconds !== null;
    return (
      <View style={[styles.dark, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 16 }]}>
        <View style={styles.header}>
          <BackButton onPress={closeCamera} shape="square" />
          <Text style={[styles.headerTitle, { color: "#FFFFFF" }]}>{name}</Text>
        </View>
        <Text style={styles.lead}>{view === "lado" ? "Fique de lado" : "Fique de costas"} para o celular, com o corpo inteiro na imagem.</Text>
        <View style={styles.preview}>
          <CameraView
            ref={camera}
            style={StyleSheet.absoluteFill}
            facing={facing}
            mode="video"
            mute
            videoQuality="720p"
            onCameraReady={() => setReady(true)}
          />
          {countdown !== null ? (
            <View style={styles.countdown} pointerEvents="none">
              <Text style={styles.countdownText}>{countdown}</Text>
            </View>
          ) : null}
          {recording ? (
            <View style={styles.recTag} pointerEvents="none">
              <View style={styles.recDot} />
              <Text style={styles.recText}>
                {seconds} s de {MAX_SECONDS} s
              </Text>
            </View>
          ) : null}
        </View>
        <View style={styles.controls}>
          <View style={styles.timers}>
            {TIMERS.map((t) => (
              <Pressable
                key={t}
                onPress={() => setTimer(t)}
                disabled={recording || countdown !== null}
                style={[styles.timerChip, timer === t && { backgroundColor: Colors.primary }]}
                accessibilityRole="radio"
                accessibilityState={{ selected: timer === t }}
                accessibilityLabel={`Começar em ${t} segundos`}
              >
                <Text style={[styles.timerText, timer === t && { color: Colors.text }]}>{t} s</Text>
              </Pressable>
            ))}
          </View>
          <Pressable
            onPress={recording ? () => camera.current?.stopRecording() : record}
            disabled={!ready || countdown !== null}
            style={({ pressed }) => [styles.shutter, (pressed || !ready || countdown !== null) && { opacity: 0.6 }]}
            accessibilityRole="button"
            accessibilityLabel={recording ? "Parar e analisar" : `Gravar em ${timer} segundos`}
          >
            <View style={recording ? styles.stop : styles.start} />
          </Pressable>
          <View style={styles.sideWrap}>
            <Pressable
              onPress={() => {
                setReady(false);
                setFacing(facing === "front" ? "back" : "front");
              }}
              disabled={recording || countdown !== null}
              style={styles.sideBtn}
              accessibilityRole="button"
              accessibilityLabel="Trocar câmera"
            >
              <Icon name="rotate-camera" size={26} color="#FFFFFF" />
            </Pressable>
          </View>
        </View>
      </View>
    );
  }

  let body: React.ReactNode;
  if (!userId) body = <Text style={styles.text}>Entre na sua conta para analisar seus movimentos.</Text>;
  else if (!isPoseVideoAvailable) body = <Text style={styles.text}>A análise de movimento precisa do aplicativo Android na versão 1.7.0 ou mais nova.</Text>;
  else if (consent === null) body = null;
  else if (stage === "analyzing") {
    body = (
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Analisando sua série</Text>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${Math.round(progress * 100)}%` }]} />
        </View>
        <Text style={styles.text}>{Math.round(progress * 100)}% · mantenha o aplicativo aberto. Um vídeo longo pode levar mais de um minuto.</Text>
        <SecondaryButton label="Cancelar" icon="close" onPress={cancelAnalysis} />
      </View>
    );
  } else if (!consent) {
    body = (
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Veja como você executa o exercício</Text>
        <Text style={styles.text}>Grave uma série e o app conta as repetições, mede os tempos e os ângulos e dá uma dica para a próxima.</Text>
        <View style={styles.notice}>
          <Icon name="lock" size={20} color={Colors.secondary} />
          <Text style={styles.noticeText}>
            O vídeo e os pontos do seu corpo ficam só neste celular, e a análise funciona sem internet. Se você salvar a série no diário, só
            os números vão para a sua conta. Você pode apagar tudo quando quiser.
          </Text>
        </View>
        <Pressable onPress={() => setAccepted(!accepted)} style={styles.consent} accessibilityRole="checkbox" accessibilityState={{ checked: accepted }}>
          <View style={[styles.box, accepted && styles.boxOn]}>{accepted ? <Icon name="check" size={16} color={Colors.text} strokeWidth={2.8} /> : null}</View>
          <Text style={styles.consentText}>Autorizo o app a analisar vídeos do meu corpo neste celular para avaliar meus exercícios.</Text>
        </Pressable>
        <PrimaryButton
          label="Continuar"
          disabled={!accepted}
          onPress={async () => {
            await saveFormConsent(userId);
            setConsent(true);
          }}
        />
      </View>
    );
  } else {
    body = (
      <>
        {given ? (
          <Text style={styles.cardTitle}>{given}</Text>
        ) : (
          <View style={styles.chips}>
            {FORM_CHOICES.map((c) => (
              <Pressable key={c.name} onPress={() => setName(c.name)} style={[styles.chip, name === c.name && styles.chipOn]} accessibilityRole="radio" accessibilityState={{ selected: name === c.name }}>
                <Text style={[styles.chipText, name === c.name && { color: "#FFFFFF" }]}>{c.label}</Text>
              </Pressable>
            ))}
          </View>
        )}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{view === "lado" ? "Grave de lado" : "Grave de costas"}</Text>
          <CameraGuide view={view} width={Math.min(width, 520) - 76} />
          <Text style={styles.text}>
            Apoie o celular em pé, na altura do quadril, com o corpo inteiro na imagem. Grave uma série só, de até {MAX_SECONDS} segundos, sem outras
            pessoas na frente.
          </Text>
        </View>
        <TextField icon="aim" label="Sua altura em cm (opcional)" placeholder="Para estimar distância e velocidade" keyboardType="number-pad" maxLength={3} value={heightText} onChangeText={setHeightText} />
        <PrimaryButton label="Gravar série" leadingIcon="camera" trailingIcon={null} onPress={openCamera} />
        <SecondaryButton label="Escolher da galeria" icon="gallery" onPress={pick} />
        <Text style={styles.small}>Análise educativa por IA. Não substitui um profissional de educação física. Pare se sentir dor.</Text>

        {recent.list.length ? (
          <>
            <Text style={styles.section}>Análises neste celular</Text>
            {recent.list.map((m) => (
              <Pressable
                key={m.id}
                onPress={() => router.push({ pathname: "/form-result", params: { id: m.id } })}
                style={({ pressed }) => [styles.row, pressed && { opacity: 0.8 }]}
                accessibilityRole="button"
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.rowTitle}>{m.exerciseName}</Text>
                  <Text style={styles.small}>
                    {new Date(m.createdAt).toLocaleDateString("pt-BR")} · {m.reps ? `${m.reps} rep.` : "não analisada"}
                    {m.score !== null ? ` · nota ${m.score}` : ""}
                  </Text>
                </View>
                <Icon name="chevron-right" size={20} color={Colors.textSecondary} />
              </Pressable>
            ))}
            <Text style={styles.small}>
              Usando {formatSize(recent.bytes)}. O app guarda as {MAX_VIDEOS} mais recentes e apaga as antigas.
            </Text>
            <Pressable onPress={askDeleteAll} style={styles.deleteLink} accessibilityRole="button">
              <Icon name="trash" size={18} color={Colors.error} />
              <Text style={styles.deleteText}>Apagar todos os vídeos</Text>
            </Pressable>
          </>
        ) : null}
      </>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: Colors.background }}
      contentContainerStyle={[styles.content, { paddingTop: Platform.OS === "web" ? 67 : insets.top + 12, paddingBottom: insets.bottom + 32 }]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.header}>
        <BackButton onPress={() => router.back()} shape="square" />
        <Text style={styles.headerTitle}>Analisar movimento</Text>
      </View>
      {body}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, gap: 14 },
  dark: { flex: 1, backgroundColor: Colors.heroDark, paddingHorizontal: 20, gap: 12 },
  header: { flexDirection: "row", alignItems: "center", gap: 16 },
  headerTitle: { flex: 1, fontFamily: "Rubik_700Bold", fontSize: 22, color: Colors.text },
  lead: { fontFamily: "Rubik_400Regular", fontSize: 14, lineHeight: 20, color: "#C9CCD3" },
  card: { padding: 18, gap: 14, borderRadius: 24, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.card },
  cardTitle: { fontFamily: "Rubik_700Bold", fontSize: 18, color: Colors.text },
  text: { fontFamily: "Rubik_400Regular", fontSize: 14, lineHeight: 20, color: Colors.textSecondary },
  small: { fontFamily: "Rubik_400Regular", fontSize: 13, lineHeight: 18, color: Colors.textSecondary },
  section: { fontFamily: "Rubik_700Bold", fontSize: 18, color: Colors.text, marginTop: 8 },
  notice: { flexDirection: "row", gap: 10, padding: 14, borderRadius: 18, backgroundColor: Colors.cobaltSoft },
  noticeText: { flex: 1, fontFamily: "Rubik_400Regular", fontSize: 14, lineHeight: 20, color: Colors.text },
  consent: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  box: { width: 26, height: 26, marginTop: 2, borderRadius: 8, borderWidth: 2, borderColor: Colors.text, alignItems: "center", justifyContent: "center" },
  boxOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  consentText: { flex: 1, fontFamily: "Rubik_400Regular", fontSize: 15, lineHeight: 21, color: Colors.text },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 44, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.card, justifyContent: "center" },
  chipOn: { backgroundColor: Colors.heroDark, borderColor: Colors.heroDark },
  chipText: { fontFamily: "Rubik_600SemiBold", fontSize: 14, color: Colors.text },
  track: { height: 10, borderRadius: 5, overflow: "hidden", backgroundColor: Colors.progressTrack },
  fill: { height: 10, borderRadius: 5, backgroundColor: Colors.secondary },
  row: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: 18, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.card },
  rowTitle: { fontFamily: "Rubik_600SemiBold", fontSize: 16, color: Colors.text },
  deleteLink: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 10 },
  deleteText: { fontFamily: "Rubik_500Medium", fontSize: 14, color: Colors.error },
  preview: { flex: 1, borderRadius: 24, overflow: "hidden", backgroundColor: "#000" },
  countdown: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center" },
  countdownText: { fontFamily: "Rubik_800ExtraBold", fontSize: 120, color: Colors.primary },
  recTag: { position: "absolute", top: 14, alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: Colors.overlay },
  recDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: Colors.error },
  recText: { fontFamily: "Rubik_600SemiBold", fontSize: 15, color: "#FFFFFF" },
  controls: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  timers: { width: 110, flexDirection: "row", gap: 8 },
  timerChip: { minHeight: 40, minWidth: 50, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.14)" },
  timerText: { fontFamily: "Rubik_600SemiBold", fontSize: 14, color: "#FFFFFF" },
  shutter: { width: 78, height: 78, borderRadius: 39, borderWidth: 4, borderColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  start: { width: 60, height: 60, borderRadius: 30, backgroundColor: Colors.error },
  stop: { width: 32, height: 32, borderRadius: 6, backgroundColor: Colors.error },
  sideWrap: { width: 110, alignItems: "flex-end" },
  sideBtn: { width: 52, height: 52, borderRadius: 26, backgroundColor: "rgba(255,255,255,0.14)", alignItems: "center", justifyContent: "center" },
});
