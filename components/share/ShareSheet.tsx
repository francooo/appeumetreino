import React, { useRef, useState } from "react";
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { captureRef } from "react-native-view-shot";
import * as Sharing from "expo-sharing";
import * as MediaLibrary from "expo-media-library";
import Colors from "@/constants/colors";
import { PrimaryButton, SecondaryButton } from "@/components/ui/Buttons";
import { useApp } from "@/contexts/AppContext";
import ShareCard, { CARD_W, cardHeight, type ShareContent, type ShareFormat } from "./ShareCard";

const firstNameOf = (name?: string | null) => (name || "").trim().split(/\s+/)[0] || null;

// Escolhe o formato (Stories ou Feed), mostra a prévia e gera a imagem para compartilhar ou salvar
export default function ShareSheet({ content, onClose }: { content: ShareContent | null; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { user } = useApp();
  const card = useRef<View>(null);
  const [format, setFormat] = useState<ShareFormat>("story");
  const [showName, setShowName] = useState(true);
  const [usePhoto, setUsePhoto] = useState(true);
  const [showWeight, setShowWeight] = useState(false);
  const [busy, setBusy] = useState<"share" | "save" | null>(null);

  if (!content) return null;
  const firstName = firstNameOf(user?.name);
  const H = cardHeight(format);
  const scale = Math.min(1, (width - 40) / CARD_W, (height * 0.5) / H);
  const options = { firstName: showName ? firstName : null, usePhoto, showWeight };

  const capture = () =>
    captureRef(card, { format: "jpg", quality: 0.92, width: CARD_W * 3, height: H * 3, result: "tmpfile" });

  const share = async () => {
    setBusy("share");
    try {
      if (!(await Sharing.isAvailableAsync())) {
        Alert.alert("Indisponível", "Este celular não permite compartilhar imagens por aqui. Use \"Salvar na galeria\".");
        return;
      }
      const uri = await capture();
      await Sharing.shareAsync(uri, { mimeType: "image/jpeg", dialogTitle: "Compartilhar", UTI: "public.jpeg" });
    } catch {
      Alert.alert("Não foi possível compartilhar", "Tente de novo.");
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    setBusy("save");
    try {
      const perm = await MediaLibrary.requestPermissionsAsync(true, ["photo"]);
      if (!perm.granted) {
        Alert.alert("Permissão necessária", "Permita salvar fotos nas configurações do celular para guardar a imagem.");
        return;
      }
      await MediaLibrary.saveToLibraryAsync(await capture());
      Alert.alert("Imagem salva", "A imagem está na galeria do celular.");
    } catch {
      Alert.alert("Não foi possível salvar", "Tente de novo.");
    } finally {
      setBusy(null);
    }
  };

  const hasPhoto = content.kind === "checkin" && !!content.photo;
  const hasWeight = content.kind === "compare" && (content.before.weightKg !== null || content.after.weightKg !== null);

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.overlay}>
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 20, maxHeight: height - insets.top - 20 }]}>
          <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
            <Text style={styles.title}>Compartilhar</Text>

            <View style={styles.tabs}>
              {(["story", "feed"] as ShareFormat[]).map((f) => (
                <Pressable
                  key={f}
                  onPress={() => setFormat(f)}
                  style={[styles.tab, format === f && styles.tabOn]}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: format === f }}
                >
                  <Text style={[styles.tabText, format === f && styles.tabTextOn]}>{f === "story" ? "Stories" : "Feed"}</Text>
                </Pressable>
              ))}
            </View>

            {/* Prévia: o cartão é desenhado em 360 px e reduzido para caber; a captura sai em 1080 px */}
            <View style={{ width: CARD_W * scale, height: H * scale, alignSelf: "center", borderRadius: 16, overflow: "hidden" }}>
              <View style={{ width: CARD_W, height: H, transform: [{ scale }], transformOrigin: "top left" }}>
                <View ref={card} collapsable={false}>
                  <ShareCard content={content} format={format} options={options} />
                </View>
              </View>
            </View>

            {firstName ? (
              <View style={styles.option}>
                <Text style={styles.optionText}>Mostrar meu nome</Text>
                <Switch value={showName} onValueChange={setShowName} trackColor={{ true: Colors.secondary }} />
              </View>
            ) : null}
            {hasPhoto ? (
              <View style={styles.option}>
                <Text style={styles.optionText}>Usar a foto do check-in</Text>
                <Switch value={usePhoto} onValueChange={setUsePhoto} trackColor={{ true: Colors.secondary }} />
              </View>
            ) : null}
            {hasWeight ? (
              <View style={styles.option}>
                <Text style={styles.optionText}>Mostrar meu peso</Text>
                <Switch value={showWeight} onValueChange={setShowWeight} trackColor={{ true: Colors.secondary }} />
              </View>
            ) : null}

            <PrimaryButton label="Compartilhar" leadingIcon="send" trailingIcon={null} onPress={share} loading={busy === "share"} disabled={!!busy} />
            <SecondaryButton label="Salvar na galeria" icon="gallery" onPress={save} disabled={!!busy} />
            <Pressable onPress={onClose} style={styles.close} accessibilityRole="button">
              <Text style={styles.closeText}>Fechar</Text>
            </Pressable>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: Colors.overlay, justifyContent: "flex-end" },
  sheet: { backgroundColor: Colors.background, borderTopLeftRadius: 28, borderTopRightRadius: 28 },
  content: { padding: 20, gap: 14 },
  title: { fontFamily: "Rubik_800ExtraBold", fontSize: 22, color: Colors.text },
  tabs: { flexDirection: "row", gap: 8, alignSelf: "center" },
  tab: { paddingHorizontal: 18, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.card },
  tabOn: { backgroundColor: Colors.heroDark, borderColor: Colors.heroDark },
  tabText: { fontFamily: "Rubik_600SemiBold", fontSize: 14, color: Colors.text },
  tabTextOn: { color: "#FFFFFF" },
  option: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  optionText: { fontFamily: "Rubik_500Medium", fontSize: 15, color: Colors.text },
  close: { alignItems: "center", paddingVertical: 8 },
  closeText: { fontFamily: "Rubik_600SemiBold", fontSize: 15, color: Colors.textSecondary },
});
