import React, { useState } from "react";
import { ActivityIndicator, Alert, Image, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import Colors from "@/constants/colors";
import Icon, { type IconName } from "@/components/Icon";
import { KeyboardAwareScrollViewCompat } from "@/components/KeyboardAwareScrollViewCompat";
import { PrimaryButton, SecondaryButton } from "@/components/ui/Buttons";
import { BackButton } from "@/components/ui/Layout";
import { apiErrorMessage } from "@/hooks/useActivity";
import { apiRequest } from "@/lib/query-client";
import { getEditingPost } from "@/lib/community";
import { maybeAskNotifications } from "@/lib/notifications";
import { CANETAS_NOTICE, CATEGORIES, LIMITS, SALE_MESSAGE, flagSale } from "@/shared/community";

async function toJpeg(uri: string, width: number, compress: number) {
  const out = await manipulateAsync(uri, [{ resize: { width } }], { compress, format: SaveFormat.JPEG, base64: true });
  if (!out.base64) throw new Error("sem base64");
  return `data:image/jpeg;base64,${out.base64}`;
}

// Novo tópico ou edição (mode=edit lê o tópico aberto em getEditingPost)
export default function CommunityNewScreen() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ mode?: string; category?: string }>();
  const editing = params.mode === "edit" ? getEditingPost() : null;
  const [category, setCategory] = useState<string | null>(editing?.category ?? params.category ?? null);
  const [title, setTitle] = useState(editing?.title ?? "");
  const [body, setBody] = useState(editing?.body ?? "");
  const [photo, setPhoto] = useState<string | null>(null);
  const [thumb, setThumb] = useState<string | null>(null);
  const [existingPhoto, setExistingPhoto] = useState<string | null>(editing?.photo ?? null);
  const [processing, setProcessing] = useState(false);
  const [saving, setSaving] = useState(false);

  const pickPhoto = async (source: "camera" | "library") => {
    const permission =
      source === "camera"
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        "Permissão necessária",
        source === "camera" ? "Permita o acesso à câmera para tirar a foto." : "Permita o acesso às fotos para escolher uma imagem.",
      );
      return;
    }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 1 };
    const res =
      source === "camera" ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    if (res.canceled || !res.assets[0]?.uri) return;
    setProcessing(true);
    try {
      const uri = res.assets[0].uri;
      let full = await toJpeg(uri, 960, 0.6);
      if (full.length > LIMITS.photoMax) full = await toJpeg(uri, 720, 0.5);
      if (full.length > LIMITS.photoMax) throw new Error("grande");
      setPhoto(full);
      setThumb(await toJpeg(uri, 240, 0.6));
    } catch {
      Alert.alert("Erro", "Não foi possível usar esta foto.");
    } finally {
      setProcessing(false);
    }
  };

  const titleLen = title.trim().length;
  const valid = !!category && titleLen >= LIMITS.titleMin && titleLen <= LIMITS.titleMax && body.trim().length >= LIMITS.bodyMin;
  const saleHint = flagSale(`${title}\n${body}`);

  const save = async () => {
    if (!valid || saving) return;
    if (saleHint) {
      Alert.alert("Não dá para publicar", SALE_MESSAGE[saleHint]);
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await apiRequest("PUT", `/api/community/posts/${editing.id}`, {
          category,
          title,
          body,
          removePhoto: !!editing.photo && !existingPhoto,
        });
        router.back();
      } else {
        const res = await apiRequest("POST", "/api/community/posts", { category, title, body, photo, thumb });
        const { id } = await res.json();
        router.replace({ pathname: "/community-post", params: { id } });
        setTimeout(() => maybeAskNotifications(), 800);
      }
    } catch (e) {
      Alert.alert("Não foi possível publicar", apiErrorMessage(e, "Verifique sua conexão e tente de novo."));
    } finally {
      setSaving(false);
    }
  };

  const shownPhoto = editing ? existingPhoto : photo;

  return (
    <View style={styles.container}>
      <KeyboardAwareScrollViewCompat
        contentContainerStyle={[
          styles.content,
          { paddingTop: Platform.OS === "web" ? 67 : insets.top + 12, paddingBottom: insets.bottom + 32 },
        ]}
        bottomOffset={24}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <BackButton onPress={() => router.back()} shape="square" />
          <Text style={styles.headerTitle}>{editing ? "Editar tópico" : "Novo tópico"}</Text>
        </View>

        <Text style={styles.label}>Categoria</Text>
        <View style={styles.chips}>
          {CATEGORIES.map((c) => {
            const active = category === c.id;
            return (
              <Pressable
                key={c.id}
                onPress={() => setCategory(c.id)}
                style={[styles.chip, active && styles.chipActive]}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
              >
                <Icon name={c.icon as IconName} size={16} color={active ? Colors.onPrimary : Colors.text} strokeWidth={2.2} />
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{c.label}</Text>
              </Pressable>
            );
          })}
        </View>

        {category === "canetas" ? (
          <View style={styles.notice}>
            <Icon name="info" size={18} color={Colors.warning} strokeWidth={2.2} />
            <Text style={styles.noticeText}>{CANETAS_NOTICE}</Text>
          </View>
        ) : null}

        <Text style={styles.label}>Título</Text>
        <TextInput
          value={title}
          onChangeText={setTitle}
          placeholder="Sobre o que você quer conversar?"
          placeholderTextColor={Colors.textMuted}
          maxLength={LIMITS.titleMax}
          style={styles.input}
        />
        <Text style={styles.counter}>
          {titleLen}/{LIMITS.titleMax}
        </Text>

        <Text style={styles.label}>Texto</Text>
        <TextInput
          value={body}
          onChangeText={setBody}
          placeholder="Conte sua experiência ou faça sua pergunta"
          placeholderTextColor={Colors.textMuted}
          maxLength={LIMITS.bodyMax}
          multiline
          textAlignVertical="top"
          style={[styles.input, styles.textarea]}
        />
        <Text style={styles.counter}>
          {body.length}/{LIMITS.bodyMax}
        </Text>

        {saleHint ? (
          <View style={[styles.notice, { backgroundColor: "#FBE9EA" }]}>
            <Icon name="ban" size={18} color={Colors.error} strokeWidth={2.2} />
            <Text style={styles.noticeText}>{SALE_MESSAGE[saleHint]}</Text>
          </View>
        ) : null}

        <Text style={styles.label}>Foto (opcional)</Text>
        {processing ? <ActivityIndicator color={Colors.secondary} /> : null}
        {shownPhoto ? (
          <View>
            <Image source={{ uri: shownPhoto }} style={styles.photo} />
            <Pressable
              onPress={() => (editing ? setExistingPhoto(null) : (setPhoto(null), setThumb(null)))}
              style={styles.removePhoto}
              accessibilityRole="button"
              accessibilityLabel="Remover foto"
            >
              <Icon name="close" size={18} color="#FFFFFF" strokeWidth={2.6} />
            </Pressable>
          </View>
        ) : editing ? (
          <Text style={styles.small}>Na edição dá para remover a foto, mas não trocar.</Text>
        ) : (
          <View style={{ gap: 10 }}>
            <SecondaryButton label="Tirar foto" icon="camera" iconColor={Colors.secondary} onPress={() => pickPhoto("camera")} disabled={processing} />
            <SecondaryButton
              label="Escolher da galeria"
              icon="gallery"
              iconColor={Colors.secondary}
              onPress={() => pickPhoto("library")}
              disabled={processing}
            />
          </View>
        )}

        <Text style={styles.small}>Seu tópico fica visível para todos os usuários do app, com seu nome curto e foto de perfil.</Text>

        <PrimaryButton
          label={editing ? "Salvar" : "Publicar"}
          trailingIcon={editing ? null : "send"}
          onPress={save}
          loading={saving}
          disabled={!valid || processing}
        />
      </KeyboardAwareScrollViewCompat>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { paddingHorizontal: 20, gap: 10 },
  header: { flexDirection: "row", alignItems: "center", gap: 16, marginBottom: 8 },
  headerTitle: { fontFamily: "Rubik_700Bold", fontSize: 22, color: Colors.text },
  label: { fontFamily: "Rubik_700Bold", fontSize: 16, color: Colors.text, marginTop: 8 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    minHeight: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
  },
  chipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipText: { fontFamily: "Rubik_500Medium", fontSize: 14, color: Colors.text },
  chipTextActive: { fontFamily: "Rubik_700Bold", color: Colors.onPrimary },
  notice: { flexDirection: "row", gap: 8, padding: 12, borderRadius: 14, backgroundColor: "#FFF4E0", alignItems: "flex-start" },
  noticeText: { flex: 1, fontFamily: "Rubik_500Medium", fontSize: 14, color: Colors.text, lineHeight: 20 },
  input: {
    minHeight: 52,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.inputBorder,
    backgroundColor: Colors.inputBg,
    fontFamily: "Rubik_400Regular",
    fontSize: 16,
    color: Colors.text,
  },
  textarea: { minHeight: 160 },
  counter: { alignSelf: "flex-end", fontFamily: "Rubik_400Regular", fontSize: 12, color: Colors.textMuted },
  photo: { width: "100%", aspectRatio: 4 / 3, borderRadius: 18, backgroundColor: Colors.backgroundLight },
  removePhoto: {
    position: "absolute",
    top: 10,
    right: 10,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(17,19,24,0.7)",
    alignItems: "center",
    justifyContent: "center",
  },
  small: { fontFamily: "Rubik_400Regular", fontSize: 13, color: Colors.textSecondary, marginTop: 6 },
});
