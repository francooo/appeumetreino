import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import * as Haptics from "expo-haptics";
import Svg, { Circle, Path } from "react-native-svg";
import Colors from "@/constants/colors";
import Icon from "@/components/Icon";
import TextField from "@/components/ui/TextField";
import { BackButton } from "@/components/ui/Layout";
import { PrimaryButton, SecondaryButton } from "@/components/ui/Buttons";
import { useApp } from "@/contexts/AppContext";
import { apiErrorMessage } from "@/hooks/useActivity";
import { uploadProgressPhoto } from "@/hooks/useProgressPhotos";
import { preparePhoto } from "@/lib/progressPhotos";
import { todayBR } from "@/shared/gamification";

const TIMERS = [0, 5, 10];

// "2026-03-12" <-> "12/03/2026"
const toBR = (day: string) => day.split("-").reverse().join("/");
function fromBR(s: string): string | null {
  const m = s.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  const day = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  const d = new Date(`${day}T12:00:00Z`);
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === day ? day : null;
}

// Contorno de corpo de frente, para repetir a mesma posição em todas as fotos
function BodyGuide() {
  return (
    <Svg viewBox="0 0 300 400" style={StyleSheet.absoluteFill} preserveAspectRatio="xMidYMid meet" pointerEvents="none">
      <Circle cx="150" cy="62" r="30" stroke="rgba(199,240,0,0.9)" strokeWidth="3" strokeDasharray="8 6" fill="none" />
      <Path
        d="M150 96 C120 96 96 104 86 116 C76 128 72 160 68 196 C66 214 62 236 60 250 M150 96 C180 96 204 104 214 116 C224 128 228 160 232 196 C234 214 238 236 240 250 M104 130 C102 170 106 200 110 214 C106 250 108 300 114 384 M196 130 C198 170 194 200 190 214 C194 250 192 300 186 384 M150 236 L150 384"
        stroke="rgba(199,240,0,0.9)"
        strokeWidth="3"
        strokeDasharray="8 6"
        fill="none"
        strokeLinecap="round"
      />
    </Svg>
  );
}

// Foto de evolução: câmera com guia e timer, ou galeria (com a data da foto)
export default function ProgressCameraScreen() {
  const insets = useSafeAreaInsets();
  const { user } = useApp();
  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const [facing, setFacing] = useState<"front" | "back">("front");
  const [timer, setTimer] = useState(5);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [processing, setProcessing] = useState(false);
  const [prepared, setPrepared] = useState<{ photo: string; thumb: string } | null>(null);
  const [dayText, setDayText] = useState(toBR(todayBR()));
  const [saving, setSaving] = useState(false);
  const cancelled = useRef(false);

  useEffect(() => () => {
    cancelled.current = true;
  }, []);

  const use = async (uri: string, width: number, height: number) => {
    setProcessing(true);
    try {
      setPrepared(await preparePhoto(uri, width, height));
    } catch {
      Alert.alert("Erro", "Não foi possível usar esta foto.");
    } finally {
      setProcessing(false);
    }
  };

  const shoot = async () => {
    try {
      if (Platform.OS !== "web") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      const pic = await camera.current?.takePictureAsync({ quality: 0.9 });
      if (pic?.uri) await use(pic.uri, pic.width, pic.height);
    } catch {
      Alert.alert("Erro", "Não foi possível tirar a foto. Tente de novo.");
    }
  };

  const startShot = async () => {
    if (countdown !== null) return;
    setDayText(toBR(todayBR()));
    for (let s = timer; s > 0; s--) {
      setCountdown(s);
      Haptics.selectionAsync().catch(() => {});
      await new Promise((r) => setTimeout(r, 1000));
      if (cancelled.current) return;
    }
    setCountdown(null);
    await shoot();
  };

  const pickFromGallery = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert("Permissão necessária", "Permita o acesso às fotos para escolher uma imagem.");
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1, exif: true });
    const a = res.canceled ? null : res.assets[0];
    if (!a?.uri) return;
    // data original da foto (EXIF "2026:03:12 08:30:00"), para registrar um "antes" antigo
    const exifDate = String(a.exif?.DateTimeOriginal ?? a.exif?.DateTime ?? "");
    const m = exifDate.match(/^(\d{4}):(\d{2}):(\d{2})/);
    setDayText(m ? `${m[3]}/${m[2]}/${m[1]}` : toBR(todayBR()));
    await use(a.uri, a.width, a.height);
  };

  const save = async () => {
    if (!user?.id || !prepared) return;
    const day = fromBR(dayText);
    if (!day || day > todayBR()) {
      Alert.alert("Data inválida", "Informe a data da foto no formato dd/mm/aaaa (não pode ser no futuro).");
      return;
    }
    setSaving(true);
    try {
      await uploadProgressPhoto(user.id, { day, ...prepared });
      router.back();
    } catch (e) {
      Alert.alert("Não foi possível salvar", apiErrorMessage(e, "Verifique sua conexão e tente de novo."));
    } finally {
      setSaving(false);
    }
  };

  // Conferir a foto e a data antes de salvar
  if (prepared) {
    return (
      <View style={styles.containerLight}>
        <ScrollView contentContainerStyle={[styles.review, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24 }]}>
          <View style={styles.header}>
            <BackButton onPress={() => setPrepared(null)} shape="square" />
            <Text style={styles.headerTitleDark}>Conferir foto</Text>
          </View>
          <Image source={{ uri: prepared.photo }} style={styles.reviewPhoto} contentFit="cover" />
          <TextField icon="calendar" label="Data da foto" placeholder="dd/mm/aaaa" keyboardType="numbers-and-punctuation" maxLength={10} value={dayText} onChangeText={setDayText} />
          <Text style={styles.hint}>O peso daquela data entra sozinho, a partir dos seus registros de peso.</Text>
          <PrimaryButton label="Salvar foto" onPress={save} loading={saving} trailingIcon="check" />
          <SecondaryButton label="Tirar outra" icon="camera" onPress={() => setPrepared(null)} disabled={saving} />
        </ScrollView>
      </View>
    );
  }

  const denied = permission && !permission.granted;

  return (
    <View style={[styles.container, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 16 }]}>
      <View style={styles.header}>
        <BackButton onPress={() => router.back()} shape="square" />
        <Text style={styles.headerTitle}>Foto de evolução</Text>
      </View>
      <Text style={styles.lead}>De frente, corpo inteiro dentro do contorno. Mesma luz, distância e roupa ajudam a comparar.</Text>

      <View style={styles.preview}>
        {permission?.granted ? (
          <CameraView ref={camera} style={StyleSheet.absoluteFill} facing={facing} mirror={facing === "front"} />
        ) : (
          <View style={styles.permission}>
            <Icon name="camera" size={40} color="#FFFFFF" />
            <Text style={styles.permissionText}>Permita o acesso à câmera para tirar a foto.</Text>
            <Pressable
              onPress={() => (denied && !permission?.canAskAgain ? Linking.openSettings() : requestPermission())}
              style={styles.permissionBtn}
              accessibilityRole="button"
            >
              <Text style={styles.permissionBtnText}>{denied && !permission?.canAskAgain ? "Abrir configurações" : "Permitir câmera"}</Text>
            </Pressable>
          </View>
        )}
        {permission?.granted ? <BodyGuide /> : null}
        {countdown !== null ? (
          <View style={styles.countdown} pointerEvents="none">
            <Text style={styles.countdownText}>{countdown}</Text>
          </View>
        ) : null}
        {processing ? (
          <View style={styles.processing}>
            <ActivityIndicator size="large" color={Colors.primary} />
          </View>
        ) : null}
      </View>

      <View style={styles.controls}>
        <Pressable onPress={pickFromGallery} style={styles.sideBtn} accessibilityRole="button" accessibilityLabel="Escolher da galeria">
          <Icon name="gallery" size={26} color="#FFFFFF" />
        </Pressable>
        <Pressable
          onPress={startShot}
          disabled={!permission?.granted || countdown !== null || processing}
          style={({ pressed }) => [styles.shutter, pressed && { opacity: 0.8 }]}
          accessibilityRole="button"
          accessibilityLabel={timer ? `Tirar foto em ${timer} segundos` : "Tirar foto"}
        >
          <View style={styles.shutterInner} />
        </Pressable>
        <Pressable
          onPress={() => setFacing(facing === "front" ? "back" : "front")}
          style={styles.sideBtn}
          accessibilityRole="button"
          accessibilityLabel="Trocar câmera"
        >
          <Icon name="rotate-camera" size={26} color="#FFFFFF" />
        </Pressable>
      </View>
      <View style={styles.timers}>
        <Icon name="clock" size={18} color="#C9CCD3" />
        {TIMERS.map((t) => (
          <Pressable key={t} onPress={() => setTimer(t)} style={[styles.timerChip, timer === t && styles.timerChipOn]} accessibilityRole="radio" accessibilityState={{ selected: timer === t }}>
            <Text style={[styles.timerText, timer === t && { color: Colors.text }]}>{t ? `${t} s` : "Sem timer"}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.heroDark, paddingHorizontal: 20, gap: 12 },
  containerLight: { flex: 1, backgroundColor: Colors.background },
  header: { flexDirection: "row", alignItems: "center", gap: 16 },
  headerTitle: { fontFamily: "Rubik_700Bold", fontSize: 22, color: "#FFFFFF" },
  headerTitleDark: { fontFamily: "Rubik_700Bold", fontSize: 22, color: Colors.text },
  lead: { fontFamily: "Rubik_400Regular", fontSize: 14, lineHeight: 20, color: "#C9CCD3" },
  preview: { flex: 1, borderRadius: 24, overflow: "hidden", backgroundColor: "#000" },
  permission: { flex: 1, alignItems: "center", justifyContent: "center", gap: 14, padding: 24 },
  permissionText: { fontFamily: "Rubik_400Regular", fontSize: 15, color: "#FFFFFF", textAlign: "center" },
  permissionBtn: { minHeight: 44, paddingHorizontal: 18, borderRadius: 22, backgroundColor: Colors.primary, justifyContent: "center" },
  permissionBtnText: { fontFamily: "Rubik_600SemiBold", fontSize: 15, color: Colors.onPrimary },
  countdown: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center" },
  countdownText: { fontFamily: "Rubik_800ExtraBold", fontSize: 120, color: Colors.primary },
  processing: { ...StyleSheet.absoluteFillObject, backgroundColor: Colors.overlay, alignItems: "center", justifyContent: "center" },
  controls: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20 },
  sideBtn: { width: 52, height: 52, borderRadius: 26, backgroundColor: "rgba(255,255,255,0.14)", alignItems: "center", justifyContent: "center" },
  shutter: { width: 78, height: 78, borderRadius: 39, borderWidth: 4, borderColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  shutterInner: { width: 60, height: 60, borderRadius: 30, backgroundColor: Colors.primary },
  timers: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  timerChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.12)" },
  timerChipOn: { backgroundColor: Colors.primary },
  timerText: { fontFamily: "Rubik_600SemiBold", fontSize: 13, color: "#FFFFFF" },
  review: { paddingHorizontal: 20, gap: 14 },
  reviewPhoto: { width: "100%", aspectRatio: 3 / 4, borderRadius: 24, backgroundColor: Colors.backgroundLight },
  hint: { fontFamily: "Rubik_400Regular", fontSize: 13, color: Colors.textSecondary, lineHeight: 18 },
});
