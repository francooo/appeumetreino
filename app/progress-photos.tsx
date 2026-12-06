import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Colors from "@/constants/colors";
import Icon from "@/components/Icon";
import { BackButton } from "@/components/ui/Layout";
import { PrimaryButton, SecondaryButton } from "@/components/ui/Buttons";
import { useApp } from "@/contexts/AppContext";
import { apiErrorMessage } from "@/hooks/useActivity";
import { useProgressPhotos } from "@/hooks/useProgressPhotos";
import {
  formatKg,
  formatPhotoDay,
  hasPhotoConsent,
  savePhotoConsent,
  setComparePair,
} from "@/lib/progressPhotos";

// Linha do tempo das fotos de evolução: escolher duas para o comparativo, adicionar e apagar
export default function ProgressPhotosScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { user } = useApp();
  const { photos, isLoading, error, needsLogin, remove, removeAll } = useProgressPhotos();
  const [consent, setConsent] = useState<boolean | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);

  useEffect(() => {
    if (user?.id) hasPhotoConsent(user.id).then(setConsent);
  }, [user?.id]);

  // Já tem fotos (outro celular, por exemplo): o aceite foi dado antes
  useEffect(() => {
    if (photos.length && consent === false && user?.id) {
      savePhotoConsent(user.id);
      setConsent(true);
    }
  }, [photos.length, consent, user?.id]);

  // Padrão: a primeira (início) contra a mais recente
  const selection = useMemo(() => {
    const valid = picked.filter((id) => photos.some((p) => p.id === id));
    if (valid.length === 2) return valid;
    if (photos.length >= 2) return [photos[0].id, photos[photos.length - 1].id];
    return valid;
  }, [picked, photos]);

  const tileW = (Math.min(width, 520) - 40 - 16) / 3;

  const toggle = (id: string) => {
    const current = picked.filter((x) => photos.some((p) => p.id === x));
    if (current.includes(id)) setPicked(current.filter((x) => x !== id));
    else setPicked(current.length >= 2 ? [current[1], id] : [...current, id]);
  };

  const compare = () => {
    const chosen = photos.filter((p) => selection.includes(p.id)); // já em ordem de data
    if (chosen.length < 2) return;
    setComparePair([chosen[0].id, chosen[1].id]);
    router.push("/progress-compare");
  };

  const askDelete = (id: string, day: string) =>
    Alert.alert("Apagar foto?", `A foto de ${formatPhotoDay(day)} será apagada.`, [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Apagar",
        style: "destructive",
        onPress: () => remove(id).catch((e) => Alert.alert("Não foi possível apagar", apiErrorMessage(e, "Tente de novo."))),
      },
    ]);

  const askDeleteAll = () =>
    Alert.alert("Apagar todas as fotos?", "Todas as fotos de evolução serão apagadas do app. Isso não pode ser desfeito.", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Apagar todas",
        style: "destructive",
        onPress: () => removeAll().catch((e) => Alert.alert("Não foi possível apagar", apiErrorMessage(e, "Tente de novo."))),
      },
    ]);

  const accept = async () => {
    if (!user?.id) return;
    await savePhotoConsent(user.id);
    setConsent(true);
    router.push("/progress-camera");
  };

  let body: React.ReactNode;
  if (isLoading || consent === null) {
    body = <ActivityIndicator color={Colors.secondary} style={{ marginTop: 60 }} />;
  } else if (needsLogin) {
    body = <Text style={styles.error}>Sua sessão venceu. Saia e entre de novo pelo Perfil para ver suas fotos.</Text>;
  } else if (!photos.length && !consent) {
    body = (
      <View style={styles.card}>
        <View style={styles.intro}>
          <Icon name="camera" size={30} color={Colors.text} />
          <Text style={styles.cardTitle}>Compare seu antes e depois</Text>
        </View>
        <Text style={styles.text}>
          Tire uma foto de frente agora e outras ao longo dos treinos. O app coloca duas fotos uma sobre a outra e você
          arrasta a cortina para ver a diferença.
        </Text>
        <View style={styles.notice}>
          <Icon name="lock" size={20} color={Colors.secondary} />
          <Text style={styles.noticeText}>
            Suas fotos ficam guardadas com segurança e só você vê. Elas nunca aparecem na Comunidade nem no ranking, e
            você pode apagar todas quando quiser.
          </Text>
        </View>
        <Pressable onPress={() => setAccepted(!accepted)} style={styles.consent} accessibilityRole="checkbox" accessibilityState={{ checked: accepted }}>
          <View style={[styles.box, accepted && styles.boxOn]}>
            {accepted ? <Icon name="check" size={16} color={Colors.text} strokeWidth={2.8} /> : null}
          </View>
          <Text style={styles.consentText}>
            Autorizo o app a guardar minhas fotos de evolução (imagens do meu corpo) só para eu acompanhar meu progresso.
          </Text>
        </Pressable>
        <PrimaryButton label="Tirar minha primeira foto" leadingIcon="camera" trailingIcon={null} onPress={accept} disabled={!accepted} />
      </View>
    );
  } else {
    body = (
      <>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {photos.length === 0 ? (
          <View style={styles.empty}>
            <Icon name="camera" size={32} color={Colors.textMuted} />
            <Text style={styles.text}>Nenhuma foto ainda. Tire a primeira para marcar o seu início.</Text>
          </View>
        ) : (
          <>
            <Text style={styles.text}>
              {photos.length >= 2
                ? "Toque em duas fotos para escolher o que comparar. Segure uma foto para apagar."
                : "Tire outra foto mais para frente para comparar com esta."}
            </Text>
            <View style={styles.grid}>
              {photos.map((p, i) => {
                const order = selection.indexOf(p.id);
                return (
                  <Pressable
                    key={p.id}
                    onPress={() => toggle(p.id)}
                    onLongPress={() => askDelete(p.id, p.day)}
                    style={[styles.tile, { width: tileW }, order >= 0 && styles.tileOn]}
                    accessibilityRole="button"
                    accessibilityLabel={`Foto de ${formatPhotoDay(p.day)}${p.weightKg ? `, ${formatKg(p.weightKg)} quilos` : ""}${order >= 0 ? ", escolhida" : ""}`}
                  >
                    <Image source={{ uri: p.thumb }} style={{ width: "100%", aspectRatio: 3 / 4 }} contentFit="cover" />
                    {i === 0 ? (
                      <View style={styles.startTag}>
                        <Text style={styles.startTagText}>Início</Text>
                      </View>
                    ) : null}
                    {order >= 0 ? (
                      <View style={styles.pickTag}>
                        <Text style={styles.pickTagText}>{order === 0 ? "Antes" : "Atual"}</Text>
                      </View>
                    ) : null}
                    <View style={styles.tileInfo}>
                      <Text style={styles.tileDay}>{formatPhotoDay(p.day)}</Text>
                      {p.weightKg ? <Text style={styles.tileKg}>{formatKg(p.weightKg)} kg</Text> : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </>
        )}
        <View style={styles.actions}>
          {photos.length >= 2 ? (
            <PrimaryButton label="Comparar antes e depois" leadingIcon="eye" trailingIcon={null} onPress={compare} disabled={selection.length < 2} />
          ) : null}
          <SecondaryButton label="Nova foto" icon="camera" onPress={() => router.push("/progress-camera")} />
          {photos.length ? (
            <Pressable onPress={askDeleteAll} style={styles.deleteLink} accessibilityRole="button">
              <Icon name="trash" size={18} color={Colors.error} />
              <Text style={styles.deleteText}>Apagar todas as fotos</Text>
            </Pressable>
          ) : null}
        </View>
      </>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: Platform.OS === "web" ? 67 : insets.top + 12, paddingBottom: insets.bottom + 32 }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <BackButton onPress={() => router.back()} shape="square" />
          <Text style={styles.headerTitle}>Minha evolução</Text>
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
  headerTitle: { fontFamily: "Rubik_700Bold", fontSize: 22, color: Colors.text },
  card: { padding: 18, gap: 14, borderRadius: 24, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.card },
  intro: { flexDirection: "row", alignItems: "center", gap: 12 },
  cardTitle: { flex: 1, fontFamily: "Rubik_800ExtraBold", fontSize: 20, color: Colors.text },
  text: { fontFamily: "Rubik_400Regular", fontSize: 14, color: Colors.textSecondary, lineHeight: 20 },
  error: { fontFamily: "Rubik_500Medium", fontSize: 14, color: Colors.error },
  notice: { flexDirection: "row", gap: 10, padding: 14, borderRadius: 18, backgroundColor: Colors.cobaltSoft },
  noticeText: { flex: 1, fontFamily: "Rubik_400Regular", fontSize: 14, color: Colors.text, lineHeight: 20 },
  consent: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  box: {
    width: 26,
    height: 26,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: Colors.text,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  boxOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  consentText: { flex: 1, fontFamily: "Rubik_400Regular", fontSize: 15, color: Colors.text, lineHeight: 21 },
  empty: { alignItems: "center", gap: 10, paddingVertical: 40 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tile: { borderRadius: 16, overflow: "hidden", backgroundColor: Colors.card, borderWidth: 3, borderColor: "transparent" },
  tileOn: { borderColor: Colors.secondary },
  startTag: { position: "absolute", top: 6, left: 6, backgroundColor: Colors.primary, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  startTagText: { fontFamily: "Rubik_700Bold", fontSize: 11, color: Colors.text },
  pickTag: { position: "absolute", top: 6, right: 6, backgroundColor: Colors.secondary, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  pickTagText: { fontFamily: "Rubik_700Bold", fontSize: 11, color: "#FFFFFF" },
  tileInfo: { padding: 6, gap: 1 },
  tileDay: { fontFamily: "Rubik_600SemiBold", fontSize: 12, color: Colors.text },
  tileKg: { fontFamily: "Rubik_400Regular", fontSize: 12, color: Colors.textSecondary },
  actions: { gap: 12, marginTop: 6 },
  deleteLink: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 10 },
  deleteText: { fontFamily: "Rubik_500Medium", fontSize: 14, color: Colors.error },
});
