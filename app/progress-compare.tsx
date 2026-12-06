import React, { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Platform, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import Colors from "@/constants/colors";
import Icon from "@/components/Icon";
import { BackButton } from "@/components/ui/Layout";
import { PrimaryButton, SecondaryButton } from "@/components/ui/Buttons";
import ShareSheet from "@/components/share/ShareSheet";
import type { ShareContent } from "@/components/share/ShareCard";
import { useApp } from "@/contexts/AppContext";
import { fetchFullPhoto } from "@/hooks/useProgressPhotos";
import { formatKg, formatPhotoDay, formatSpan, getComparePair, type ProgressPhotoFull } from "@/lib/progressPhotos";

// Antes e atual sobrepostos: arraste a cortina para revelar a diferença
export default function ProgressCompareScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { user } = useApp();
  const [photos, setPhotos] = useState<[ProgressPhotoFull, ProgressPhotoFull] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [share, setShare] = useState<ShareContent | null>(null);

  const W = Math.min(width - 40, 480);
  const H = Math.round((W * 4) / 3);
  const pos = useSharedValue(W / 2);
  const start = useSharedValue(0);

  useEffect(() => {
    const pair = getComparePair();
    if (!pair || !user?.id) {
      setError("Escolha duas fotos para comparar.");
      return;
    }
    Promise.all(pair.map((id) => fetchFullPhoto(user.id, id)))
      .then(([a, b]) => setPhotos([a, b]))
      .catch(() => setError("Não foi possível carregar as fotos. Verifique sua conexão."));
  }, [user?.id]);

  // Mostra que a cortina se mexe: vai, volta e para no meio
  useEffect(() => {
    if (!photos) return;
    pos.value = withDelay(
      400,
      withSequence(withTiming(W * 0.75, { duration: 500 }), withTiming(W * 0.25, { duration: 700 }), withTiming(W / 2, { duration: 500 })),
    );
  }, [photos, W, pos]);

  const clamp = (x: number) => {
    "worklet";
    return Math.max(0, Math.min(W, x));
  };

  const pan = Gesture.Pan()
    .onBegin((e) => {
      start.value = clamp(e.x);
      pos.value = start.value;
    })
    .onUpdate((e) => {
      pos.value = clamp(start.value + e.translationX);
    });

  const beforeStyle = useAnimatedStyle(() => ({ width: pos.value }));
  const handleStyle = useAnimatedStyle(() => ({ transform: [{ translateX: pos.value - 22 }] }));

  const openShare = () => {
    if (!photos) return;
    Alert.alert("Compartilhar suas fotos?", "Esta imagem mostra seu corpo. Confira antes de publicar.", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Continuar",
        onPress: () =>
          setShare({
            kind: "compare",
            before: { photo: photos[0].photo, day: photos[0].day, weightKg: photos[0].weightKg },
            after: { photo: photos[1].photo, day: photos[1].day, weightKg: photos[1].weightKg },
          }),
      },
    ]);
  };

  const [before, after] = photos ?? [null, null];
  const diff = before?.weightKg != null && after?.weightKg != null ? after.weightKg - before.weightKg : null;

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: Platform.OS === "web" ? 67 : insets.top + 12, paddingBottom: insets.bottom + 32 }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <BackButton onPress={() => router.back()} shape="square" />
          <Text style={styles.headerTitle}>Antes e depois</Text>
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}
        {!photos && !error ? <ActivityIndicator color={Colors.secondary} style={{ marginTop: 80 }} /> : null}

        {before && after ? (
          <>
            <GestureDetector gesture={pan}>
              <View style={[styles.frame, { width: W, height: H }]} accessibilityLabel="Comparativo. Arraste para os lados para ver o antes e o atual.">
                {/* atual embaixo, inteira */}
                <Image source={{ uri: after.photo }} style={{ width: W, height: H }} contentFit="cover" />
                {/* antes por cima, cortada pela cortina (a imagem mantém a largura total) */}
                <Animated.View style={[styles.beforeClip, beforeStyle]}>
                  <Image source={{ uri: before.photo }} style={{ width: W, height: H }} contentFit="cover" />
                </Animated.View>
                <View style={[styles.tag, { left: 10 }]} pointerEvents="none">
                  <Text style={styles.tagText}>Antes</Text>
                </View>
                <View style={[styles.tag, styles.tagAfter, { right: 10 }]} pointerEvents="none">
                  <Text style={[styles.tagText, { color: Colors.text }]}>Atual</Text>
                </View>
                <Animated.View style={[styles.handleWrap, { height: H }, handleStyle]} pointerEvents="none">
                  <View style={styles.handleLine} />
                  <View style={styles.handleKnob}>
                    <Icon name="arrow-left" size={14} color={Colors.text} strokeWidth={3} />
                    <Icon name="arrow-right" size={14} color={Colors.text} strokeWidth={3} />
                  </View>
                </Animated.View>
              </View>
            </GestureDetector>

            <View style={styles.legend}>
              <View style={{ flex: 1 }}>
                <Text style={styles.legendLabel}>Antes</Text>
                <Text style={styles.legendDay}>{formatPhotoDay(before.day)}</Text>
                {before.weightKg != null ? <Text style={styles.legendKg}>{formatKg(before.weightKg)} kg</Text> : null}
              </View>
              <View style={{ flex: 1, alignItems: "flex-end" }}>
                <Text style={styles.legendLabel}>Atual</Text>
                <Text style={styles.legendDay}>{formatPhotoDay(after.day)}</Text>
                {after.weightKg != null ? <Text style={styles.legendKg}>{formatKg(after.weightKg)} kg</Text> : null}
              </View>
            </View>

            <View style={styles.summary}>
              <Text style={styles.summaryText}>
                {diff !== null && Math.abs(diff) >= 0.1
                  ? `${diff < 0 ? "−" : "+"}${formatKg(Math.abs(diff))} kg em ${formatSpan(before.day, after.day)}`
                  : `${formatSpan(before.day, after.day)} entre as fotos`}
              </Text>
              {diff === null ? <Text style={styles.summaryHint}>Registre seu peso no Medidor de calorias para ver a diferença aqui.</Text> : null}
            </View>

            <PrimaryButton label="Compartilhar" leadingIcon="send" trailingIcon={null} onPress={openShare} />
            <SecondaryButton label="Trocar fotos" icon="gallery" onPress={() => router.back()} />
          </>
        ) : null}
      </ScrollView>

      <ShareSheet content={share} onClose={() => setShare(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { paddingHorizontal: 20, gap: 14, alignItems: "stretch" },
  header: { flexDirection: "row", alignItems: "center", gap: 16, marginBottom: 4 },
  headerTitle: { fontFamily: "Rubik_700Bold", fontSize: 22, color: Colors.text },
  error: { fontFamily: "Rubik_500Medium", fontSize: 14, color: Colors.error },
  frame: { alignSelf: "center", borderRadius: 24, overflow: "hidden", backgroundColor: Colors.heroDark },
  beforeClip: { position: "absolute", left: 0, top: 0, bottom: 0, overflow: "hidden" },
  tag: { position: "absolute", top: 10, backgroundColor: "rgba(17,19,24,0.75)", borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 },
  tagAfter: { backgroundColor: Colors.primary },
  tagText: { fontFamily: "Rubik_700Bold", fontSize: 13, color: "#FFFFFF" },
  handleWrap: { position: "absolute", left: 0, top: 0, width: 44, alignItems: "center", justifyContent: "center" },
  handleLine: { position: "absolute", top: 0, bottom: 0, width: 3, backgroundColor: Colors.primary },
  handleKnob: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.primary,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 3,
    borderColor: "#FFFFFF",
  },
  legend: { flexDirection: "row", gap: 12 },
  legendLabel: { fontFamily: "Rubik_600SemiBold", fontSize: 12, color: Colors.textSecondary, textTransform: "uppercase" },
  legendDay: { fontFamily: "Rubik_700Bold", fontSize: 16, color: Colors.text },
  legendKg: { fontFamily: "Rubik_500Medium", fontSize: 14, color: Colors.textSecondary },
  summary: { padding: 16, borderRadius: 20, backgroundColor: Colors.heroDark, gap: 4 },
  summaryText: { fontFamily: "Rubik_800ExtraBold", fontSize: 20, color: Colors.primary },
  summaryHint: { fontFamily: "Rubik_400Regular", fontSize: 13, color: "#C9CCD3" },
});
