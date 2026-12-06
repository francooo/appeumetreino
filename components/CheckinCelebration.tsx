import React, { useEffect, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeInDown, ZoomIn } from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Colors from "@/constants/colors";
import Icon from "@/components/Icon";
import Medal from "@/components/Medal";
import { PrimaryButton, SecondaryButton } from "@/components/ui/Buttons";
import ShareSheet from "@/components/share/ShareSheet";
import type { ShareContent } from "@/components/share/ShareCard";
import { BADGE_TIER_LABEL } from "@/shared/badges";
import { TIER_COLORS, TIER_LABEL } from "@/shared/gamification";
import type { CheckinResult } from "@/lib/activity";

// Comemoração depois do check-in: XP ganho e bônus, subida de nível e as medalhas novas,
// uma por vez. Vibra a cada etapa.
export default function CheckinCelebration({ result, onClose }: { result: CheckinResult | null; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  // etapa 0 = XP; 1..n = medalhas novas
  const [step, setStep] = useState(0);
  const [share, setShare] = useState<ShareContent | null>(null);

  useEffect(() => {
    if (!result) return;
    setStep(0);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  }, [result]);

  if (!result) return null;
  const badges = result.newBadges;
  const badge = step > 0 ? badges[step - 1] : null;
  const isLast = step >= badges.length;

  const next = () => {
    if (isLast) return onClose();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setStep(step + 1);
  };

  return (
    <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={[styles.screen, { paddingTop: insets.top + 32, paddingBottom: insets.bottom + 24 }]}>
        {badge ? (
          <View key={badge.id} style={styles.body}>
            <Animated.Text entering={FadeIn.duration(300)} style={styles.kicker}>
              Medalha nova
            </Animated.Text>
            <Animated.View entering={ZoomIn.springify().damping(12)}>
              <Medal tier={badge.tier} icon={badge.icon} size={168} />
            </Animated.View>
            <Animated.View entering={FadeInDown.delay(250).duration(400)} style={styles.center}>
              <Text style={styles.badgeName}>{badge.name}</Text>
              {badge.tier && badge.tier !== "unica" ? (
                <Text style={styles.badgeTier}>{BADGE_TIER_LABEL[badge.tier]}</Text>
              ) : null}
              <Text style={styles.text}>
                {badge.group === "desafio" ? badge.criterion : `${badge.value} ${badge.unit}`}
              </Text>
            </Animated.View>
          </View>
        ) : (
          <View style={styles.body}>
            <Animated.View entering={ZoomIn.springify().damping(12)} style={styles.checkCircle}>
              <Icon name="check" size={64} color={Colors.onPrimary} strokeWidth={3} />
            </Animated.View>
            <Animated.Text entering={FadeInDown.delay(150).duration(400)} style={styles.kicker}>
              Check-in feito
            </Animated.Text>
            <Animated.Text entering={FadeInDown.delay(250).duration(400)} style={styles.xp}>
              +{result.xpGained} XP
            </Animated.Text>
            <Animated.View entering={FadeInDown.delay(350).duration(400)} style={styles.lines}>
              <Text style={styles.text}>Atividade: +{result.xp} XP</Text>
              {result.bonuses.map((b, i) => (
                <Text key={i} style={styles.text}>
                  Bônus {b.reason === "meta_semanal" ? "da meta semanal" : "de dias seguidos"} ({b.detail}): +{b.xp} XP
                </Text>
              ))}
              {result.xp === 0 ? (
                <Text style={styles.text}>Você já chegou ao limite de XP de hoje. O check-in conta na sequência.</Text>
              ) : null}
            </Animated.View>
            {result.levelUp ? (
              <Animated.View
                entering={FadeInDown.delay(500).duration(400)}
                style={[styles.levelUp, { borderColor: TIER_COLORS[result.levelUp.tier] }]}
              >
                <Icon name="trend-up" size={24} color={Colors.primary} strokeWidth={2.4} />
                <Text style={styles.levelUpText}>
                  Você subiu para o nível {result.levelUp.to} · Faixa {TIER_LABEL[result.levelUp.tier]}
                </Text>
              </Animated.View>
            ) : null}
            <Animated.View entering={FadeInDown.delay(600).duration(400)} style={styles.streaks}>
              <Text style={styles.text}>
                {result.streaks.day} {result.streaks.day === 1 ? "dia seguido" : "dias seguidos"} ·{" "}
                {result.streaks.week} {result.streaks.week === 1 ? "semana na meta" : "semanas na meta"}
              </Text>
            </Animated.View>
          </View>
        )}

        <View style={styles.footer}>
          {badges.length > 0 ? (
            <Text style={styles.counter}>
              {step === 0 ? `${badges.length} ${badges.length === 1 ? "medalha nova" : "medalhas novas"}` : `${step} de ${badges.length}`}
            </Text>
          ) : null}
          {step === 0 ? (
            <SecondaryButton
              label="Compartilhar"
              icon="send"
              onPress={() =>
                setShare({
                  kind: "checkin",
                  day: result.checkin.day,
                  activity: result.checkin.activity,
                  activityLabel: result.checkin.activityLabel,
                  minutes: result.checkin.minutes,
                  xp: result.xpGained,
                  photo: result.checkin.photo,
                  dayStreak: result.streaks.day,
                  weekActive: result.progress.week.activeDays,
                  weeklyGoal: result.progress.weeklyGoal,
                  level: result.progress.level,
                })
              }
            />
          ) : null}
          <PrimaryButton
            label={isLast ? "Concluir" : step === 0 ? "Ver medalhas" : "Próxima medalha"}
            trailingIcon={isLast ? null : "arrow-right"}
            onPress={next}
          />
          {!isLast ? (
            <Pressable onPress={onClose} style={styles.skip} accessibilityRole="button">
              <Text style={styles.skipText}>Fechar</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
      <ShareSheet content={share} onClose={() => setShare(null)} />
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.heroDark, paddingHorizontal: 24 },
  body: { flex: 1, alignItems: "center", justifyContent: "center", gap: 16 },
  center: { alignItems: "center", gap: 6 },
  checkCircle: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: Colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  kicker: { fontFamily: "Rubik_600SemiBold", fontSize: 16, color: Colors.primary, letterSpacing: 0.5 },
  xp: { fontFamily: "Rubik_800ExtraBold", fontSize: 64, color: "#FFFFFF" },
  lines: { alignItems: "center", gap: 4 },
  text: { fontFamily: "Rubik_400Regular", fontSize: 15, color: "#C9CCD3", textAlign: "center" },
  levelUp: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 18,
    borderWidth: 2,
    backgroundColor: "#1C1F26",
  },
  levelUpText: { fontFamily: "Rubik_700Bold", fontSize: 15, color: "#FFFFFF", flexShrink: 1 },
  streaks: { marginTop: 4 },
  badgeName: { fontFamily: "Rubik_800ExtraBold", fontSize: 28, color: "#FFFFFF", textAlign: "center" },
  badgeTier: { fontFamily: "Rubik_700Bold", fontSize: 16, color: Colors.primary },
  footer: { gap: 10 },
  counter: { fontFamily: "Rubik_500Medium", fontSize: 14, color: "#9DA2AC", textAlign: "center" },
  skip: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  skipText: { fontFamily: "Rubik_600SemiBold", fontSize: 16, color: "#C9CCD3" },
});
