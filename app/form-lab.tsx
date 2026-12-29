import React, { useState } from "react";
import { Alert, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { router } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Colors from "@/constants/colors";
import { BackButton } from "@/components/ui/Layout";
import { PrimaryButton, SecondaryButton } from "@/components/ui/Buttons";
import PosePlayer from "@/components/form/PosePlayer";
import { analyzeVideo, cancelAnalysis, isPoseVideoAvailable } from "@/modules/pose-video";
import { decodePoseVideo, type PoseVideo } from "@/shared/form/pose";

// PROVISÓRIA (Fase 0): mede tempo de análise e quadros aproveitados no celular. Sai antes da 1.7.0 oficial.
export default function FormLabScreen() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [progress, setProgress] = useState<number | null>(null);
  const [result, setResult] = useState<{ uri: string; pose: PoseVideo; lines: string[]; ok: boolean } | null>(null);

  const run = async (model: "lite" | "full", maxFps: number) => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["videos"] });
    const uri = res.canceled ? null : res.assets[0]?.uri;
    if (!uri) return;
    setResult(null);
    setProgress(0);
    try {
      const raw = await analyzeVideo(uri, { model, maxFps }, setProgress);
      const pose = decodePoseVideo(raw);
      const video = raw.durationMs / 1000;
      const spent = raw.elapsedMs / 1000;
      const used = (raw.detected / raw.times.length) * 100;
      setResult({
        uri,
        pose,
        ok: spent <= video * 2 && used >= 80,
        lines: [
          `Modelo ${model}, até ${maxFps} quadros por segundo`,
          `Vídeo: ${video.toFixed(1)} s, ${raw.width}x${raw.height}`,
          `Análise: ${spent.toFixed(1)} s (${(spent / video).toFixed(2)}x a duração; limite 2x)`,
          `Quadros: ${raw.times.length} (${(raw.times.length / video).toFixed(1)} por segundo)`,
          `Com pessoa detectada: ${used.toFixed(0)}% (mínimo 80%)`,
        ],
      });
    } catch (e: any) {
      Alert.alert("Análise falhou", String(e?.message || e));
    } finally {
      setProgress(null);
    }
  };

  return (
    <ScrollView
      style={{ backgroundColor: Colors.background }}
      contentContainerStyle={{ padding: 20, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32, gap: 14 }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
        <BackButton onPress={() => router.back()} shape="square" />
        <Text style={styles.title}>Teste da análise</Text>
      </View>
      {!isPoseVideoAvailable ? <Text style={styles.text}>O módulo de análise não está neste APK.</Text> : null}
      {progress !== null ? (
        <>
          <Text style={styles.title}>Analisando: {Math.round(progress * 100)}%</Text>
          <SecondaryButton label="Cancelar" onPress={cancelAnalysis} />
        </>
      ) : (
        <>
          <Text style={styles.text}>Teste provisório: mede se o seu celular dá conta da análise. Ainda não conta repetições nem dá nota. Escolha um vídeo de até 60 segundos, com o corpo inteiro aparecendo; ele não sai do celular. Depois, toque no vídeo para ver o esqueleto acompanhando o movimento.</Text>
          <PrimaryButton label="Escolher vídeo e analisar" onPress={() => run("full", 15)} disabled={!isPoseVideoAvailable} />
          <SecondaryButton label="Comparar: completo, 30 quadros/s" onPress={() => run("full", 30)} disabled={!isPoseVideoAvailable} />
          <SecondaryButton label="Comparar: leve, 15 quadros/s" onPress={() => run("lite", 15)} disabled={!isPoseVideoAvailable} />
        </>
      )}
      {result ? (
        <>
          <View style={styles.card}>
            <Text style={[styles.title, { color: result.ok ? Colors.success : Colors.error }]}>{result.ok ? "Passou no critério" : "Fora do critério"}</Text>
            {result.lines.map((l) => (
              <Text key={l} style={styles.text}>
                {l}
              </Text>
            ))}
          </View>
          <PosePlayer key={result.uri} uri={result.uri} pose={result.pose} maxWidth={width - 40} maxHeight={height * 0.6} />
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: "Rubik_700Bold", fontSize: 20, color: Colors.text },
  text: { fontFamily: "Rubik_400Regular", fontSize: 15, lineHeight: 21, color: Colors.textSecondary },
  card: { padding: 16, gap: 6, borderRadius: 20, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.card },
});
