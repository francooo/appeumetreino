import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { router, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Colors from "@/constants/colors";
import Icon from "@/components/Icon";
import { BackButton } from "@/components/ui/Layout";
import { PrimaryButton, SecondaryButton } from "@/components/ui/Buttons";
import { useApp } from "@/contexts/AppContext";
import { apiErrorMessage } from "@/hooks/useActivity";
import { useMealActions } from "@/hooks/useCalories";
import { useNutritionPlan } from "@/hooks/useNutritionPlan";
import { planMealToDraft, takeGenerateRequest } from "@/lib/nutritionPlan";
import { DISCLAIMER, WEEKDAYS, type PlanItem, type PlanMeal } from "@/shared/mealplan";

const GOAL_TITLE = { perder: "Perder peso", manter: "Manter o peso", ganhar: "Ganhar peso" } as const;

// Cardápio da semana montado pela assistente de nutrição
export default function NutritionPlanScreen() {
  const insets = useSafeAreaInsets();
  const { user, updateCalorieGoal } = useApp();
  const { plan, isLoading, error, needsLogin, generate, swap, deleteAll } = useNutritionPlan();
  const { addMeal } = useMealActions();
  const [generating, setGenerating] = useState(false);
  const [blocked, setBlocked] = useState<string | null>(null);
  const [day, setDay] = useState<number | null>(null);
  const [swapping, setSwapping] = useState<{ meal: PlanMeal; index: number; item: PlanItem } | null>(null);
  const [busy, setBusy] = useState(false);

  const runGenerate = async () => {
    setGenerating(true);
    setBlocked(null);
    try {
      const r = await generate();
      setBlocked(r.blocked);
    } catch (e) {
      Alert.alert("Não foi possível montar o plano", apiErrorMessage(e, "Verifique sua conexão e tente de novo."));
    } finally {
      setGenerating(false);
    }
  };

  // Vindo do questionário: monta o plano com as respostas novas
  useFocusEffect(
    useCallback(() => {
      if (takeGenerateRequest()) runGenerate();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  const selectedDay = day ?? plan?.today ?? 0;
  const dayPlan = plan?.plan.days[selectedDay];
  const isGoalApplied = plan ? user?.calorieGoal === plan.targets.kcal : false;

  const confirmRegenerate = () =>
    Alert.alert("Gerar outra semana?", "A assistente monta um cardápio novo com as mesmas respostas.", [
      { text: "Cancelar", style: "cancel" },
      { text: "Gerar", onPress: runGenerate },
    ]);

  const confirmDelete = () =>
    Alert.alert(
      "Apagar meu plano?",
      "Apaga o questionário, os planos e a conversa com a assistente. Seu peso e suas refeições continuam salvos.",
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Apagar",
          style: "destructive",
          onPress: async () => {
            try {
              await deleteAll();
              router.back();
            } catch (e) {
              Alert.alert("Não foi possível apagar", apiErrorMessage(e, "Tente de novo."));
            }
          },
        },
      ],
    );

  const applyGoal = async () => {
    if (!plan) return;
    setBusy(true);
    try {
      await updateCalorieGoal(plan.targets.kcal);
      Alert.alert("Meta atualizada", `Sua meta diária agora é de ${plan.targets.kcal} kcal.`);
    } catch (e) {
      Alert.alert("Não foi possível salvar a meta", apiErrorMessage(e, "Tente de novo."));
    } finally {
      setBusy(false);
    }
  };

  const registerMeal = (meal: PlanMeal) =>
    Alert.alert(
      `Registrar ${meal.label.toLowerCase()}?`,
      `Entra no consumo de hoje com ${meal.totals.kcal} kcal. Depois você pode editar no Medidor de calorias.`,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Registrar",
          onPress: async () => {
            try {
              await addMeal(planMealToDraft(meal));
              Alert.alert("Refeição registrada", "Ela já aparece no consumo de hoje.");
            } catch (e) {
              Alert.alert("Não foi possível registrar", apiErrorMessage(e, "Tente de novo."));
            }
          },
        },
      ],
    );

  const doSwap = async (foodId: string) => {
    if (!swapping) return;
    setBusy(true);
    try {
      await swap(selectedDay, swapping.meal.slot, swapping.index, foodId);
      setSwapping(null);
    } catch (e) {
      Alert.alert("Não foi possível trocar", apiErrorMessage(e, "Tente de novo."));
    } finally {
      setBusy(false);
    }
  };

  const header = (
    <View style={styles.header}>
      <BackButton onPress={() => router.back()} shape="square" />
      <Text style={styles.headerTitle}>Plano alimentar</Text>
      {plan && !generating ? (
        <Pressable
          onPress={() => router.push("/nutrition-chat")}
          style={({ pressed }) => [styles.chatBtn, pressed && { opacity: 0.8 }]}
          accessibilityRole="button"
          accessibilityLabel="Conversar com a assistente"
        >
          <Icon name="chat" size={22} color={Colors.text} />
        </Pressable>
      ) : null}
    </View>
  );

  let body: React.ReactNode;
  if (generating) {
    body = (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={Colors.secondary} />
        <Text style={styles.centerTitle}>A assistente está montando seu cardápio…</Text>
        <Text style={styles.centerText}>Calculando suas calorias e escolhendo os alimentos da semana.</Text>
      </View>
    );
  } else if (blocked) {
    body = (
      <View style={styles.card}>
        <View style={styles.row}>
          <Icon name="shield" size={26} color={Colors.secondary} />
          <Text style={styles.cardTitle}>Procure um profissional</Text>
        </View>
        <Text style={styles.text}>{blocked}</Text>
        <Text style={styles.text}>
          Por segurança, a assistente não monta plano automático neste caso. Você pode continuar registrando suas
          refeições e seu peso normalmente.
        </Text>
        <SecondaryButton label="Revisar minhas respostas" icon="edit" onPress={() => router.replace("/nutrition-setup")} />
      </View>
    );
  } else if (isLoading && !plan) {
    body = <ActivityIndicator color={Colors.secondary} style={{ marginTop: 60 }} />;
  } else if (needsLogin) {
    body = <Text style={styles.error}>Sua sessão venceu. Saia e entre de novo pelo Perfil para ver o plano.</Text>;
  } else if (!plan) {
    body = (
      <View style={styles.card}>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Text style={styles.cardTitle}>Monte seu plano com a assistente</Text>
        <Text style={styles.text}>
          Responda algumas perguntas (objetivo, rotina, o que você gosta de comer) e receba um cardápio da semana com
          porções em medidas caseiras.
        </Text>
        <PrimaryButton label="Começar" onPress={() => router.replace("/nutrition-setup")} />
      </View>
    );
  } else {
    const t = plan.targets;
    body = (
      <>
        {/* Avaliação e meta */}
        <View style={[styles.card, styles.heroCard]}>
          <Text style={styles.heroKicker}>{GOAL_TITLE[plan.goal]}</Text>
          <Text style={styles.heroKcal}>
            {t.kcal} <Text style={styles.heroUnit}>kcal por dia</Text>
          </Text>
          <View style={styles.macros}>
            <Text style={styles.macro}>Proteína {t.protein} g</Text>
            <Text style={styles.macro}>Carboidrato {t.carbs} g</Text>
            <Text style={styles.macro}>Gordura {t.fat} g</Text>
          </View>
          {t.etaWeeks ? (
            <Text style={styles.heroText}>
              Peso desejado em {t.etaWeeks[0]} a {t.etaWeeks[1]} semanas, no ritmo do plano.
            </Text>
          ) : null}
          {plan.assessment ? <Text style={styles.heroText}>{plan.assessment.summary}</Text> : null}
        </View>

        {plan.assessment?.tips.length ? (
          <View style={styles.card}>
            <View style={styles.row}>
              <Icon name="lightbulb" size={22} color={Colors.text} />
              <Text style={styles.cardTitleSm}>Dicas da assistente</Text>
            </View>
            {plan.assessment.tips.map((tip, i) => (
              <Text key={i} style={styles.text}>
                • {tip}
              </Text>
            ))}
          </View>
        ) : null}

        {plan.plan.warnings.length ? (
          <View style={styles.warnBox}>
            {plan.plan.warnings.map((w, i) => (
              <Text key={i} style={styles.warnText}>
                {w}
              </Text>
            ))}
          </View>
        ) : null}

        {/* Dias da semana */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.days}>
          {WEEKDAYS.map((label, i) => (
            <Pressable
              key={label}
              onPress={() => setDay(i)}
              style={[styles.dayChip, selectedDay === i && styles.dayChipOn]}
              accessibilityRole="tab"
              accessibilityState={{ selected: selectedDay === i }}
            >
              <Text style={[styles.dayText, selectedDay === i && styles.dayTextOn]}>{label.slice(0, 3)}</Text>
              {i === plan.today ? <View style={[styles.todayDot, selectedDay === i && { backgroundColor: Colors.primary }]} /> : null}
            </Pressable>
          ))}
        </ScrollView>

        {dayPlan ? (
          <>
            <Text style={styles.dayTotal}>
              {dayPlan.label}
              {selectedDay === plan.today ? " (hoje)" : ""}: {dayPlan.totals.kcal} kcal · {dayPlan.totals.protein} g de proteína
            </Text>
            {dayPlan.meals.map((meal) => (
              <View key={meal.slot} style={styles.card}>
                <View style={styles.mealHeader}>
                  <Text style={styles.cardTitleSm}>{meal.label}</Text>
                  <Text style={styles.mealKcal}>
                    {meal.totals.kcal} kcal · {meal.totals.protein} g prot.
                  </Text>
                </View>
                {meal.items.map((item, idx) => (
                  <Pressable
                    key={`${item.foodId}-${idx}`}
                    onPress={() => (item.swaps.length ? setSwapping({ meal, index: idx, item }) : undefined)}
                    style={({ pressed }) => [styles.item, pressed && item.swaps.length > 0 && { opacity: 0.7 }]}
                    accessibilityRole="button"
                    accessibilityLabel={`${item.name}, ${item.measure}, ${item.kcal} quilocalorias${item.swaps.length ? ". Tocar para trocar" : ""}`}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemName}>{item.name}</Text>
                      <Text style={styles.itemMeasure}>{item.measure}</Text>
                    </View>
                    <Text style={styles.itemKcal}>{item.kcal} kcal</Text>
                    {item.swaps.length ? <Icon name="refresh" size={18} color={Colors.textMuted} /> : null}
                  </Pressable>
                ))}
                {selectedDay === plan.today ? (
                  <Pressable onPress={() => registerMeal(meal)} style={styles.registerLink} accessibilityRole="button">
                    <Icon name="plus" size={20} color={Colors.secondary} />
                    <Text style={styles.registerText}>Registrar esta refeição</Text>
                  </Pressable>
                ) : null}
              </View>
            ))}
          </>
        ) : null}

        <View style={styles.actions}>
          <PrimaryButton
            label={isGoalApplied ? "Já é sua meta de calorias" : `Usar ${t.kcal} kcal como minha meta`}
            leadingIcon="target"
            trailingIcon={isGoalApplied ? "check" : null}
            onPress={applyGoal}
            disabled={isGoalApplied}
            loading={busy && !swapping}
          />
          <SecondaryButton label="Conversar com a assistente" icon="chat" onPress={() => router.push("/nutrition-chat")} />
          <SecondaryButton label="Gerar outra semana" icon="refresh" onPress={confirmRegenerate} />
          <SecondaryButton label="Refazer questionário" icon="edit" onPress={() => router.push({ pathname: "/nutrition-setup", params: { from: "plan" } })} />
          <Pressable onPress={confirmDelete} style={styles.deleteLink} accessibilityRole="button">
            <Icon name="trash" size={18} color={Colors.error} />
            <Text style={styles.deleteText}>Apagar meus dados do plano</Text>
          </Pressable>
        </View>
      </>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: Platform.OS === "web" ? 67 : insets.top + 12, paddingBottom: insets.bottom + 32 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {header}
        {body}
        <Text style={styles.disclaimer}>{plan?.disclaimer ?? DISCLAIMER}</Text>
      </ScrollView>

      {/* Trocas de um item */}
      <Modal visible={!!swapping} transparent animationType="fade" onRequestClose={() => setSwapping(null)}>
        <Pressable style={styles.overlay} onPress={() => (busy ? undefined : setSwapping(null))}>
          <Pressable style={styles.sheet}>
            <Text style={styles.cardTitleSm}>Trocar {swapping?.item.name.toLowerCase()}</Text>
            <Text style={styles.text}>
              Hoje: {swapping?.item.measure} · {swapping?.item.kcal} kcal. As opções têm calorias parecidas.
            </Text>
            {swapping?.item.swaps.map((s) => (
              <Pressable
                key={s.foodId}
                onPress={() => doSwap(s.foodId)}
                disabled={busy}
                style={({ pressed }) => [styles.swapRow, pressed && { opacity: 0.7 }]}
                accessibilityRole="button"
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.itemName}>{s.name}</Text>
                  <Text style={styles.itemMeasure}>
                    {s.measure} · {s.kcal} kcal · {s.protein} g prot.
                  </Text>
                </View>
                <Icon name="chevron-right" size={20} color={Colors.textMuted} />
              </Pressable>
            ))}
            {busy ? <ActivityIndicator color={Colors.secondary} /> : null}
            <SecondaryButton label="Cancelar" onPress={() => setSwapping(null)} disabled={busy} />
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { paddingHorizontal: 20, gap: 12 },
  header: { flexDirection: "row", alignItems: "center", gap: 16, marginBottom: 6 },
  headerTitle: { flex: 1, fontFamily: "Rubik_700Bold", fontSize: 22, color: Colors.text },
  chatBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  center: { alignItems: "center", gap: 12, paddingVertical: 80, paddingHorizontal: 20 },
  centerTitle: { fontFamily: "Rubik_700Bold", fontSize: 18, color: Colors.text, textAlign: "center" },
  centerText: { fontFamily: "Rubik_400Regular", fontSize: 15, color: Colors.textSecondary, textAlign: "center" },
  card: {
    padding: 16,
    gap: 10,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
  },
  heroCard: { backgroundColor: Colors.heroDark, borderColor: Colors.heroDark },
  heroKicker: { fontFamily: "Rubik_600SemiBold", fontSize: 14, color: Colors.primary, textTransform: "uppercase" },
  heroKcal: { fontFamily: "Rubik_800ExtraBold", fontSize: 38, color: "#FFFFFF" },
  heroUnit: { fontFamily: "Rubik_500Medium", fontSize: 16, color: "#C9CCD3" },
  heroText: { fontFamily: "Rubik_400Regular", fontSize: 14, color: "#E5E7EB", lineHeight: 20 },
  macros: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  macro: {
    fontFamily: "Rubik_500Medium",
    fontSize: 13,
    color: Colors.text,
    backgroundColor: Colors.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    overflow: "hidden",
  },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  cardTitle: { fontFamily: "Rubik_800ExtraBold", fontSize: 19, color: Colors.text },
  cardTitleSm: { fontFamily: "Rubik_700Bold", fontSize: 17, color: Colors.text },
  text: { fontFamily: "Rubik_400Regular", fontSize: 14, color: Colors.textSecondary, lineHeight: 20 },
  error: { fontFamily: "Rubik_500Medium", fontSize: 14, color: Colors.error },
  warnBox: { padding: 14, gap: 6, borderRadius: 18, backgroundColor: "#FFF4E0" },
  warnText: { fontFamily: "Rubik_400Regular", fontSize: 13, color: Colors.text, lineHeight: 19 },
  days: { gap: 8, paddingVertical: 4 },
  dayChip: {
    minWidth: 54,
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
    gap: 4,
  },
  dayChipOn: { backgroundColor: Colors.heroDark, borderColor: Colors.heroDark },
  dayText: { fontFamily: "Rubik_600SemiBold", fontSize: 14, color: Colors.text },
  dayTextOn: { color: "#FFFFFF" },
  todayDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: Colors.secondary },
  dayTotal: { fontFamily: "Rubik_600SemiBold", fontSize: 15, color: Colors.text },
  mealHeader: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 8 },
  mealKcal: { fontFamily: "Rubik_500Medium", fontSize: 13, color: Colors.textSecondary },
  item: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: Colors.progressTrack,
  },
  itemName: { fontFamily: "Rubik_600SemiBold", fontSize: 15, color: Colors.text },
  itemMeasure: { fontFamily: "Rubik_400Regular", fontSize: 13, color: Colors.textSecondary },
  itemKcal: { fontFamily: "Rubik_500Medium", fontSize: 13, color: Colors.textSecondary },
  registerLink: { flexDirection: "row", alignItems: "center", gap: 6, paddingTop: 4 },
  registerText: { fontFamily: "Rubik_600SemiBold", fontSize: 14, color: Colors.secondary },
  actions: { gap: 12, marginTop: 8 },
  deleteLink: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 10 },
  deleteText: { fontFamily: "Rubik_500Medium", fontSize: 14, color: Colors.error },
  disclaimer: {
    fontFamily: "Rubik_400Regular",
    fontSize: 12,
    color: Colors.textMuted,
    textAlign: "center",
    marginTop: 8,
    lineHeight: 17,
  },
  overlay: { flex: 1, backgroundColor: Colors.overlay, justifyContent: "flex-end" },
  sheet: {
    backgroundColor: Colors.background,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 20,
    paddingBottom: 36,
    gap: 12,
  },
  swapRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 14,
    borderRadius: 18,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
  },
});
