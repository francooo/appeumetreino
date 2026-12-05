import React, { useState } from "react";
import { ActivityIndicator, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Colors from "@/constants/colors";
import Medal from "@/components/Medal";
import { BackButton } from "@/components/ui/Layout";
import { PrimaryButton } from "@/components/ui/Buttons";
import { useActivity } from "@/hooks/useActivity";
import type { ProgressBadge } from "@/lib/activity";
import { BADGE_TIER_LABEL, GROUP_LABEL, type BadgeGroup } from "@/shared/badges";

const GROUP_ORDER: BadgeGroup[] = ["primeiros", "constancia", "volume", "variedade", "horario", "fim_de_semana", "treino_app", "desafio"];

const formatDate = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
};

export default function MedalsScreen() {
  const insets = useSafeAreaInsets();
  const { progress, isLoading } = useActivity();
  const [open, setOpen] = useState<ProgressBadge | null>(null);
  const badges = progress?.badges || [];
  const earnedCount = badges.filter((b) => b.tier).length;

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: Platform.OS === "web" ? 67 : insets.top + 12, paddingBottom: insets.bottom + 32 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <BackButton onPress={() => router.back()} shape="square" />
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Medalhas</Text>
            <Text style={styles.headerSub}>
              {earnedCount} de {badges.length} conquistadas
            </Text>
          </View>
        </View>

        {isLoading && !progress ? <ActivityIndicator color={Colors.secondary} style={{ marginTop: 40 }} /> : null}

        {GROUP_ORDER.map((g) => {
          const list = badges.filter((b) => b.group === g);
          if (!list.length) return null;
          return (
            <View key={g} style={styles.group}>
              <Text style={styles.groupTitle}>{GROUP_LABEL[g]}</Text>
              <View style={styles.grid}>
                {list.map((b) => {
                  const pct = b.next ? Math.min(b.value / b.next, 1) : 1;
                  return (
                    <Pressable
                      key={b.id}
                      onPress={() => setOpen(b)}
                      style={({ pressed }) => [styles.item, pressed && { opacity: 0.8 }]}
                      accessibilityRole="button"
                      accessibilityLabel={`${b.name}, ${b.tier ? BADGE_TIER_LABEL[b.tier] : "bloqueada"}`}
                    >
                      <Medal tier={b.tier} icon={b.icon} size={64} />
                      <Text style={[styles.name, !b.tier && styles.nameLocked]} numberOfLines={2}>
                        {b.name}
                      </Text>
                      {b.next ? (
                        <View style={styles.track}>
                          <View style={[styles.fill, { width: `${pct * 100}%` }]} />
                        </View>
                      ) : (
                        <Text style={styles.tier}>{b.tier ? BADGE_TIER_LABEL[b.tier] : ""}</Text>
                      )}
                    </Pressable>
                  );
                })}
              </View>
            </View>
          );
        })}
      </ScrollView>

      <Modal visible={!!open} transparent animationType="fade" onRequestClose={() => setOpen(null)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(null)}>
          {open ? (
            <Pressable style={styles.sheet} onPress={() => {}}>
              <View style={{ alignItems: "center" }}>
                <Medal tier={open.tier} icon={open.icon} size={112} />
              </View>
              <Text style={styles.sheetTitle}>{open.name}</Text>
              <Text style={styles.sheetTier}>
                {open.tier ? (open.tier === "unica" ? "Conquistada" : `Faixa ${BADGE_TIER_LABEL[open.tier]}`) : "Bloqueada"}
                {open.earnedAt ? ` em ${formatDate(open.earnedAt)}` : ""}
              </Text>
              <Text style={styles.sheetText}>
                {open.next ? `Próxima meta: ${open.criterion}` : open.criterion}
              </Text>
              {open.next ? (
                <View style={styles.sheetProgress}>
                  <View style={[styles.track, { flex: 1 }]}>
                    <View style={[styles.fill, { width: `${Math.min(open.value / open.next, 1) * 100}%` }]} />
                  </View>
                  <Text style={styles.sheetCount}>
                    {open.value} de {open.next} {open.unit}
                  </Text>
                </View>
              ) : null}
              <PrimaryButton label="Fechar" trailingIcon={null} onPress={() => setOpen(null)} />
            </Pressable>
          ) : null}
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { paddingHorizontal: 20 },
  header: { flexDirection: "row", alignItems: "center", gap: 16, marginBottom: 8 },
  headerTitle: { fontFamily: "Rubik_700Bold", fontSize: 22, color: Colors.text },
  headerSub: { fontFamily: "Rubik_400Regular", fontSize: 14, color: Colors.textSecondary },
  group: { marginTop: 20 },
  groupTitle: { fontFamily: "Rubik_800ExtraBold", fontSize: 18, color: Colors.text, marginBottom: 12 },
  grid: { flexDirection: "row", flexWrap: "wrap", rowGap: 16 },
  item: { width: "33.33%", alignItems: "center", gap: 6, paddingHorizontal: 4 },
  name: { fontFamily: "Rubik_600SemiBold", fontSize: 13, color: Colors.text, textAlign: "center" },
  nameLocked: { color: Colors.textSecondary },
  tier: { fontFamily: "Rubik_500Medium", fontSize: 12, color: Colors.primaryDark },
  track: { width: "80%", height: 6, borderRadius: 3, backgroundColor: Colors.progressTrack, overflow: "hidden" },
  fill: { height: "100%", borderRadius: 3, backgroundColor: Colors.secondary },
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(17,19,24,0.45)" },
  sheet: {
    padding: 24,
    paddingBottom: 36,
    gap: 12,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: Colors.background,
  },
  sheetTitle: { fontFamily: "Rubik_800ExtraBold", fontSize: 24, color: Colors.text, textAlign: "center" },
  sheetTier: { fontFamily: "Rubik_600SemiBold", fontSize: 15, color: Colors.primaryDark, textAlign: "center" },
  sheetText: { fontFamily: "Rubik_400Regular", fontSize: 15, color: Colors.textSecondary, textAlign: "center" },
  sheetProgress: { flexDirection: "row", alignItems: "center", gap: 12 },
  sheetCount: { fontFamily: "Rubik_600SemiBold", fontSize: 14, color: Colors.text },
});
