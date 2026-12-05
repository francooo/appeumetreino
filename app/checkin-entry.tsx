import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import Colors from "@/constants/colors";
import Icon, { type IconName } from "@/components/Icon";
import TextField from "@/components/ui/TextField";
import CheckinCelebration from "@/components/CheckinCelebration";
import { KeyboardAwareScrollViewCompat } from "@/components/KeyboardAwareScrollViewCompat";
import { PrimaryButton, SecondaryButton } from "@/components/ui/Buttons";
import { BackButton } from "@/components/ui/Layout";
import { apiErrorMessage, useCheckinActions } from "@/hooks/useActivity";
import { getLastProgress, getSelectedCheckin, type CheckinResult } from "@/lib/activity";
import { formatDayLong } from "@/lib/dates";
import { isAuthError } from "@/lib/query-client";
import {
  ACTIVITIES,
  RULES,
  activityLabel,
  formatMinutes,
  todayBR,
  xpForCheckin,
} from "@/shared/gamification";

const QUICK_MINUTES = [15, 30, 45, 60, 90, 120];
const STEP = 5;
const MAX_NOTE = 280;

export default function CheckinEntryScreen() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    mode?: string;
    activity?: string;
    minutes?: string;
    source?: string;
    workoutHistoryId?: string;
  }>();
  const editing = params.mode === "edit" ? getSelectedCheckin() : null;
  const fromWorkout = !editing && params.source === "treino_app";
  const { addCheckin, updateCheckin, deleteCheckin } = useCheckinActions();

  const initialMinutes = () => {
    const m = Math.round(Number(params.minutes) / STEP) * STEP;
    return Number.isFinite(m) && m > 0 ? Math.min(RULES.maxMinutes, Math.max(RULES.minMinutes, m)) : 30;
  };
  const [activity, setActivity] = useState<string>(
    editing?.activity ?? (ACTIVITIES.some((a) => a.id === params.activity) ? params.activity! : fromWorkout ? "treino_app" : "corrida"),
  );
  const [label, setLabel] = useState(editing?.activityLabel ?? "");
  const [minutes, setMinutes] = useState<number>(editing?.minutes ?? initialMinutes());
  const [note, setNote] = useState(editing?.note ?? "");
  const [photo, setPhoto] = useState<string | null>(editing?.photo ?? null);
  const [processing, setProcessing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<CheckinResult | null>(null);

  const day = editing?.day ?? todayBR();

  // Prévia do XP com as mesmas regras do servidor (o servidor confirma ao salvar)
  const preview = useMemo(() => {
    if (editing) return null;
    const p = getLastProgress();
    return xpForCheckin(
      { minutes, hasPhoto: !!photo, noteLength: note.trim().length, activity },
      { xpToday: p?.today.xp ?? 0, prevActivity: p?.today.lastActivity ?? null },
    );
  }, [editing, minutes, photo, note, activity]);

  const pickPhoto = async (source: "camera" | "library") => {
    const permission =
      source === "camera"
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        "Permissão necessária",
        source === "camera"
          ? "Permita o acesso à câmera para fotografar sua atividade."
          : "Permita o acesso às fotos para escolher uma imagem.",
      );
      return;
    }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 1 };
    const res =
      source === "camera" ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    if (res.canceled || !res.assets[0]?.uri) return;
    setProcessing(true);
    try {
      // 720 px de largura, qualidade 0,6: guarda o momento sem pesar no banco
      const out = await manipulateAsync(res.assets[0].uri, [{ resize: { width: 720 } }], {
        compress: 0.6,
        format: SaveFormat.JPEG,
        base64: true,
      });
      if (!out.base64) throw new Error("sem base64");
      setPhoto(`data:image/jpeg;base64,${out.base64}`);
    } catch {
      Alert.alert("Erro", "Não foi possível usar esta foto.");
    } finally {
      setProcessing(false);
    }
  };

  const handleError = (e: unknown, fallback: string) => {
    if (isAuthError(e)) {
      Alert.alert("Sessão expirada", "Entre de novo pela aba Atividade para fazer check-in.");
      return;
    }
    Alert.alert("Erro", apiErrorMessage(e, fallback));
  };

  const handleSave = async () => {
    const trimmed = note.trim();
    if (!editing && activity === "outra" && !label.trim()) {
      Alert.alert("Qual atividade?", "Escreva o nome da atividade.");
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await updateCheckin(editing.id, { note: trimmed || null, photo });
        router.back();
      } else {
        const r = await addCheckin({
          day,
          doneAt: new Date().toISOString(),
          activity,
          activityLabel: activity === "outra" ? label.trim() : null,
          minutes,
          note: trimmed || null,
          photo,
          source: fromWorkout ? "treino_app" : "manual",
          workoutHistoryId: fromWorkout ? params.workoutHistoryId ?? null : null,
        });
        setResult(r);
      }
    } catch (e) {
      handleError(e, "Não foi possível salvar o check-in. Verifique sua conexão.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = () => {
    if (!editing) return;
    Alert.alert("Excluir check-in", "O XP e as medalhas que dependem dele serão recalculados.", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Excluir",
        style: "destructive",
        onPress: async () => {
          try {
            await deleteCheckin(editing.id);
            router.back();
          } catch (e) {
            handleError(e, "Não foi possível excluir o check-in.");
          }
        },
      },
    ]);
  };

  const dayLabel = formatDayLong(day);

  return (
    <View style={styles.container}>
      <KeyboardAwareScrollViewCompat
        bottomOffset={24}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: Platform.OS === "web" ? 67 : insets.top + 12,
            paddingBottom: insets.bottom + 24,
          },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <BackButton onPress={() => router.back()} shape="square" />
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>{editing ? "Editar check-in" : "Check-in de hoje"}</Text>
            <Text style={styles.headerDay}>{dayLabel}</Text>
          </View>
        </View>

        {/* Atividade */}
        <Text style={styles.sectionLabel}>Atividade</Text>
        {editing ? (
          <View style={styles.readOnly}>
            <Icon
              name={(ACTIVITIES.find((a) => a.id === editing.activity)?.icon || "activity") as IconName}
              size={24}
              color={Colors.text}
            />
            <Text style={styles.readOnlyText}>
              {activityLabel(editing.activity, editing.activityLabel)} · {formatMinutes(editing.minutes)}
            </Text>
          </View>
        ) : (
          <View style={styles.chips} accessibilityRole="radiogroup">
            {ACTIVITIES.map((a) => (
              <Pressable
                key={a.id}
                onPress={() => setActivity(a.id)}
                style={[styles.chip, activity === a.id && styles.chipSelected]}
                accessibilityRole="radio"
                accessibilityState={{ selected: activity === a.id }}
              >
                <Icon name={a.icon as IconName} size={20} color={Colors.text} strokeWidth={2} />
                <Text style={[styles.chipText, activity === a.id && styles.chipTextSelected]}>{a.label}</Text>
              </Pressable>
            ))}
          </View>
        )}
        {!editing && activity === "outra" ? (
          <View style={{ marginTop: 12 }}>
            <TextField
              icon="edit"
              label="Qual atividade"
              placeholder="Ex.: Escalada"
              value={label}
              onChangeText={setLabel}
              maxLength={40}
            />
          </View>
        ) : null}

        {/* Duração */}
        {!editing ? (
          <>
            <Text style={styles.sectionLabel}>Duração</Text>
            <View style={styles.durationBox}>
              <Pressable
                onPress={() => setMinutes((m) => Math.max(RULES.minMinutes, m - STEP))}
                style={styles.stepBtn}
                accessibilityRole="button"
                accessibilityLabel="Menos 5 minutos"
                disabled={minutes <= RULES.minMinutes}
              >
                <Text style={[styles.stepText, minutes <= RULES.minMinutes && { opacity: 0.3 }]}>−</Text>
              </Pressable>
              <Text style={styles.durationValue} accessibilityLiveRegion="polite">
                {formatMinutes(minutes)}
              </Text>
              <Pressable
                onPress={() => setMinutes((m) => Math.min(RULES.maxMinutes, m + STEP))}
                style={styles.stepBtn}
                accessibilityRole="button"
                accessibilityLabel="Mais 5 minutos"
                disabled={minutes >= RULES.maxMinutes}
              >
                <Text style={[styles.stepText, minutes >= RULES.maxMinutes && { opacity: 0.3 }]}>+</Text>
              </Pressable>
            </View>
            <View style={[styles.chips, { marginTop: 10 }]}>
              {QUICK_MINUTES.map((m) => (
                <Pressable
                  key={m}
                  onPress={() => setMinutes(m)}
                  style={[styles.chipSmall, minutes === m && styles.chipSelected]}
                  accessibilityRole="button"
                >
                  <Text style={[styles.chipText, minutes === m && styles.chipTextSelected]}>{formatMinutes(m)}</Text>
                </Pressable>
              ))}
            </View>
          </>
        ) : (
          <Text style={styles.hint}>Atividade e duração não mudam depois do check-in. Você pode editar o comentário e a foto.</Text>
        )}

        {/* Comentário */}
        <Text style={styles.sectionLabel}>Comentário</Text>
        <TextField
          icon="edit"
          placeholder="Como foi? (opcional)"
          value={note}
          onChangeText={setNote}
          maxLength={MAX_NOTE}
          multiline
        />
        <Text style={styles.counter}>
          {note.length}/{MAX_NOTE}
        </Text>

        {/* Foto */}
        <Text style={styles.sectionLabel}>Foto do momento</Text>
        {photo ? (
          <View style={styles.photoWrap}>
            <Image source={{ uri: photo }} style={styles.photo} resizeMode="cover" />
            <Pressable
              onPress={() => setPhoto(null)}
              style={styles.photoRemove}
              accessibilityRole="button"
              accessibilityLabel="Remover foto"
            >
              <Icon name="trash" size={20} color="#FFFFFF" strokeWidth={2} />
            </Pressable>
          </View>
        ) : null}
        {processing ? <ActivityIndicator color={Colors.secondary} style={{ marginVertical: 12 }} /> : null}
        <View style={styles.photoActions}>
          <SecondaryButton
            label={photo ? "Tirar outra foto" : "Tirar foto"}
            icon="camera"
            iconColor={Colors.secondary}
            onPress={() => pickPhoto("camera")}
            disabled={processing}
          />
          <SecondaryButton
            label="Escolher da galeria"
            icon="gallery"
            iconColor={Colors.secondary}
            onPress={() => pickPhoto("library")}
            disabled={processing}
          />
        </View>

        {/* Prévia do XP */}
        {preview ? (
          <View style={styles.preview}>
            <Text style={styles.previewXp}>+{preview.total} XP</Text>
            <Text style={styles.previewText}>
              {[
                `check-in +${preview.base}`,
                preview.duration ? `duração +${preview.duration}` : null,
                preview.photo ? `foto +${preview.photo}` : null,
                preview.note ? `comentário +${preview.note}` : null,
                preview.newActivity ? `atividade nova +${preview.newActivity}` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </Text>
            {preview.capped > 0 ? (
              <Text style={styles.previewText}>O limite de {RULES.maxXpPerDay} XP por dia cortou {preview.capped} XP.</Text>
            ) : !photo ? (
              <Text style={styles.previewText}>Com foto, ganha +{RULES.photo} XP.</Text>
            ) : null}
          </View>
        ) : null}

        <PrimaryButton
          label={editing ? "Salvar alterações" : "Fazer check-in"}
          leadingIcon={editing ? undefined : "check-circle"}
          trailingIcon={null}
          onPress={handleSave}
          loading={saving}
          disabled={saving || processing}
          style={{ marginTop: 20 }}
        />
        {editing ? (
          <Pressable onPress={handleDelete} style={styles.delete} accessibilityRole="button">
            <Text style={styles.deleteText}>Excluir check-in</Text>
          </Pressable>
        ) : null}
      </KeyboardAwareScrollViewCompat>

      <CheckinCelebration
        result={result}
        onClose={() => {
          setResult(null);
          router.back();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { paddingHorizontal: 20 },
  header: { flexDirection: "row", alignItems: "center", gap: 16, marginBottom: 8 },
  headerTitle: { fontFamily: "Rubik_700Bold", fontSize: 22, color: Colors.text },
  headerDay: { fontFamily: "Rubik_400Regular", fontSize: 14, color: Colors.textSecondary },
  sectionLabel: { fontFamily: "Rubik_700Bold", fontSize: 16, color: Colors.text, marginTop: 20, marginBottom: 10 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
  },
  chipSmall: {
    minHeight: 40,
    justifyContent: "center",
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
  },
  chipSelected: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipText: { fontFamily: "Rubik_500Medium", fontSize: 15, color: Colors.text },
  chipTextSelected: { fontFamily: "Rubik_700Bold", color: Colors.onPrimary },
  readOnly: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 14,
    borderRadius: 16,
    backgroundColor: Colors.backgroundLight,
  },
  readOnlyText: { fontFamily: "Rubik_600SemiBold", fontSize: 16, color: Colors.text },
  hint: { fontFamily: "Rubik_400Regular", fontSize: 13, color: Colors.textSecondary, marginTop: 8 },
  durationBox: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 8,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
  },
  stepBtn: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: Colors.backgroundLight,
    alignItems: "center",
    justifyContent: "center",
  },
  stepText: { fontFamily: "Rubik_700Bold", fontSize: 30, color: Colors.text, lineHeight: 34 },
  durationValue: { fontFamily: "Rubik_800ExtraBold", fontSize: 30, color: Colors.text },
  counter: { fontFamily: "Rubik_400Regular", fontSize: 12, color: Colors.textMuted, textAlign: "right", marginTop: 4 },
  photoWrap: { height: 240, borderRadius: 24, overflow: "hidden", backgroundColor: Colors.backgroundLight, marginBottom: 12 },
  photo: { width: "100%", height: "100%" },
  photoRemove: {
    position: "absolute",
    top: 12,
    right: 12,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(17,19,24,0.6)",
    alignItems: "center",
    justifyContent: "center",
  },
  photoActions: { gap: 10 },
  preview: {
    marginTop: 20,
    padding: 16,
    gap: 4,
    borderRadius: 20,
    backgroundColor: Colors.limeSoft,
  },
  previewXp: { fontFamily: "Rubik_800ExtraBold", fontSize: 28, color: Colors.text },
  previewText: { fontFamily: "Rubik_400Regular", fontSize: 13, color: Colors.textSecondary },
  delete: { minHeight: 52, alignItems: "center", justifyContent: "center", marginTop: 8 },
  deleteText: { fontFamily: "Rubik_600SemiBold", fontSize: 16, color: Colors.error },
});
