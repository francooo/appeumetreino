import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Colors from "@/constants/colors";
import Icon, { type IconName } from "@/components/Icon";
import TextField from "@/components/ui/TextField";
import { PrimaryButton } from "@/components/ui/Buttons";
import { SelectionRow, StepHeader } from "@/components/ui/Layout";
import { useApp } from "@/contexts/AppContext";
import { apiErrorMessage } from "@/hooks/useActivity";
import { fetchNutritionProfile, saveNutritionProfile } from "@/hooks/useNutritionPlan";
import { requestGenerate, type StoredProfile } from "@/lib/nutritionPlan";
import { FOODS, GROUP_LABEL, GROUP_ORDER } from "@/shared/foods";
import {
  ACTIVITY_LABEL,
  ALLERGIES,
  CONDITIONS,
  DISCLAIMER,
  RESTRICTIONS,
  isExcluded,
  type Activity,
  type Budget,
  type Goal,
  type Prep,
} from "@/shared/mealplan";

const TOTAL = 9;

const GOALS: { id: Goal; title: string; description: string; icon: IconName }[] = [
  { id: "perder", title: "Perder peso", description: "Comer um pouco abaixo do que você gasta, sem passar fome.", icon: "arrow-down" },
  { id: "manter", title: "Manter o peso", description: "Comer bem, no equilíbrio do que você gasta.", icon: "target" },
  { id: "ganhar", title: "Ganhar peso", description: "Comer um pouco acima do gasto, com mais proteína.", icon: "arrow-up" },
];

const ACTIVITY_ICON: Record<Activity, IconName> = {
  sedentario: "home",
  leve: "walk",
  moderado: "run",
  intenso: "dumbbell",
  muito_intenso: "bolt",
};

const BUDGETS: { id: Budget; label: string }[] = [
  { id: "economico", label: "Econômico" },
  { id: "medio", label: "Médio" },
  { id: "livre", label: "Sem limite" },
];
const PREPS: { id: Prep; label: string }[] = [
  { id: "rapido", label: "Rápido e prático" },
  { id: "normal", label: "Normal" },
  { id: "livre", label: "Gosto de cozinhar" },
];

interface Draft {
  goal: Goal | null;
  sex: "f" | "m" | null;
  birthYear: string;
  heightCm: string;
  weightKg: string;
  targetKg: string;
  activity: Activity | null;
  pregnant: boolean;
  conditions: string[];
  restrictions: string[];
  allergies: string[];
  budget: Budget;
  prep: Prep;
  mealsPerDay: number;
  liked: string[];
  disliked: string[];
}

const EMPTY: Draft = {
  goal: null,
  sex: null,
  birthYear: "",
  heightCm: "",
  weightKg: "",
  targetKg: "",
  activity: null,
  pregnant: false,
  conditions: [],
  restrictions: [],
  allergies: [],
  budget: "medio",
  prep: "normal",
  mealsPerDay: 4,
  liked: [],
  disliked: [],
};

const num = (s: string) => Number(s.replace(",", ".").trim());
const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

function Chip({
  label,
  selected,
  onPress,
  tone = "on",
  icon,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  tone?: "on" | "off";
  icon?: IconName;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        selected && (tone === "on" ? styles.chipOn : styles.chipOff),
        pressed && { opacity: 0.8 },
      ]}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={label}
    >
      {icon ? <Icon name={icon} size={16} color={tone === "off" && selected ? Colors.error : Colors.text} strokeWidth={2.4} /> : null}
      <Text style={[styles.chipText, tone === "off" && selected && { color: Colors.error }]}>{label}</Text>
    </Pressable>
  );
}

// Questionário do plano alimentar (primeira vez ou "refazer questionário")
export default function NutritionSetupScreen() {
  const insets = useSafeAreaInsets();
  const { user } = useApp();
  // Aberto pela tela do plano: volta para ela; senão, abre o plano no lugar do questionário
  const { from } = useLocalSearchParams<{ from?: string }>();
  const [step, setStep] = useState(1);
  const [d, setD] = useState<Draft>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [consent, setConsent] = useState(false);
  const set = (patch: Partial<Draft>) => setD((prev) => ({ ...prev, ...patch }));

  // Preenche com as respostas anteriores e o último peso registrado
  useEffect(() => {
    if (!user?.id) return;
    fetchNutritionProfile(user.id)
      .then(({ profile, weightKg }) => {
        setD((prev) => ({
          ...prev,
          ...(profile
            ? {
                ...profile,
                birthYear: String(profile.birthYear),
                heightCm: String(profile.heightCm),
                targetKg: profile.targetKg ? String(profile.targetKg).replace(".", ",") : "",
              }
            : {}),
          weightKg: weightKg ? String(weightKg).replace(".", ",") : "",
        }));
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [user?.id]);

  const year = new Date().getFullYear();

  // Erro do passo atual (null = pode seguir)
  const stepError = useMemo((): string | null => {
    if (step === 1) return d.goal ? null : "";
    if (step === 2) {
      if (!d.sex) return "";
      const by = num(d.birthYear);
      if (!Number.isInteger(by) || by < year - 100 || by > year - 10) return "Informe o ano de nascimento (ex.: 1990).";
      const h = num(d.heightCm);
      if (!(h >= 120 && h <= 230)) return "Informe a altura em centímetros (ex.: 165).";
      const w = num(d.weightKg);
      if (!(w >= 30 && w <= 300)) return "Informe o peso atual em kg (ex.: 72,5).";
      if (d.goal !== "manter" && d.targetKg.trim()) {
        const t = num(d.targetKg);
        if (!(t >= 30 && t <= 300)) return "Peso desejado inválido.";
        if (d.goal === "perder" && t >= w) return "Para perder peso, o peso desejado precisa ser menor que o atual.";
        if (d.goal === "ganhar" && t <= w) return "Para ganhar peso, o peso desejado precisa ser maior que o atual.";
      }
      return null;
    }
    if (step === 3) return d.activity ? null : "";
    return null;
  }, [step, d, year]);

  // Alimentos que fazem sentido mostrar (sem os vetados por restrição e alergia)
  const visibleFoods = useMemo(() => {
    const p = {
      ...d,
      goal: d.goal ?? "manter",
      sex: d.sex ?? "f",
      activity: d.activity ?? "leve",
      birthYear: 1990,
      heightCm: 170,
      weightKg: 70,
      targetKg: null,
      liked: [],
      disliked: [],
    };
    return FOODS.filter((f) => !isExcluded(f, p));
  }, [d]);

  const likedProteins = visibleFoods.filter((f) => d.liked.includes(f.id) && f.roles.includes("protein")).length;

  const cycleFood = (id: string) => {
    if (d.liked.includes(id)) set({ liked: d.liked.filter((x) => x !== id), disliked: [...d.disliked, id] });
    else if (d.disliked.includes(id)) set({ disliked: d.disliked.filter((x) => x !== id) });
    else set({ liked: [...d.liked, id] });
  };

  const back = () => (step === 1 ? router.back() : setStep(step - 1));

  const submit = async () => {
    if (!user?.id || !d.goal || !d.sex || !d.activity) return;
    const visible = new Set(visibleFoods.map((f) => f.id));
    const profile: StoredProfile = {
      goal: d.goal,
      sex: d.sex,
      birthYear: num(d.birthYear),
      heightCm: Math.round(num(d.heightCm)),
      targetKg: d.goal !== "manter" && d.targetKg.trim() ? num(d.targetKg) : null,
      activity: d.activity,
      mealsPerDay: d.mealsPerDay,
      pregnant: d.sex === "f" && d.pregnant,
      conditions: d.conditions,
      restrictions: d.restrictions,
      allergies: d.allergies,
      budget: d.budget,
      prep: d.prep,
      liked: d.liked.filter((id) => visible.has(id)),
      disliked: d.disliked,
    };
    setSaving(true);
    try {
      await saveNutritionProfile(user.id, profile, num(d.weightKg));
      requestGenerate();
      if (from === "plan") router.back();
      else router.replace("/nutrition-plan");
    } catch (e) {
      Alert.alert("Não foi possível salvar", apiErrorMessage(e, "Verifique sua conexão e tente de novo."));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <View style={[styles.container, { alignItems: "center", justifyContent: "center" }]}>
        <ActivityIndicator color={Colors.secondary} />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: Platform.OS === "web" ? 67 : insets.top + 12 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <StepHeader step={step} total={TOTAL} onBack={back} />

        {step === 1 ? (
          <>
            <Text style={styles.title}>Qual é o seu objetivo?</Text>
            <Text style={styles.subtitle}>A assistente de nutrição monta um cardápio da semana para você.</Text>
            <View style={styles.options}>
              {GOALS.map((g) => (
                <SelectionRow
                  key={g.id}
                  icon={g.icon}
                  iconColor={Colors.text}
                  iconBg={Colors.limeSoft}
                  title={g.title}
                  description={g.description}
                  selected={d.goal === g.id}
                  onPress={() => set({ goal: g.id })}
                />
              ))}
            </View>
          </>
        ) : null}

        {step === 2 ? (
          <>
            <Text style={styles.title}>Sobre você</Text>
            <Text style={styles.subtitle}>Usamos esses dados só para calcular quanto você gasta por dia.</Text>
            <Text style={styles.label}>Sexo biológico</Text>
            <View style={styles.chips}>
              <Chip label="Feminino" selected={d.sex === "f"} onPress={() => set({ sex: "f" })} />
              <Chip label="Masculino" selected={d.sex === "m"} onPress={() => set({ sex: "m" })} />
            </View>
            <View style={styles.fields}>
              <TextField icon="calendar" label="Ano de nascimento" placeholder="1990" keyboardType="number-pad" maxLength={4} value={d.birthYear} onChangeText={(v) => set({ birthYear: v })} />
              <TextField icon="aim" label="Altura (cm)" placeholder="165" keyboardType="number-pad" maxLength={3} value={d.heightCm} onChangeText={(v) => set({ heightCm: v })} />
              <TextField icon="scale" label="Peso atual (kg)" placeholder="72,5" keyboardType="decimal-pad" maxLength={5} value={d.weightKg} onChangeText={(v) => set({ weightKg: v })} />
              {d.goal !== "manter" ? (
                <TextField icon="target" label="Peso desejado (kg, opcional)" placeholder="68" keyboardType="decimal-pad" maxLength={5} value={d.targetKg} onChangeText={(v) => set({ targetKg: v })} />
              ) : null}
            </View>
            {stepError ? <Text style={styles.error}>{stepError}</Text> : null}
          </>
        ) : null}

        {step === 3 ? (
          <>
            <Text style={styles.title}>Quanto você se movimenta?</Text>
            <Text style={styles.subtitle}>Conte treinos, caminhadas e o trabalho do dia a dia.</Text>
            <View style={styles.options}>
              {(Object.keys(ACTIVITY_LABEL) as Activity[]).map((a) => {
                const [title, rest] = ACTIVITY_LABEL[a].split(" (");
                return (
                  <SelectionRow
                    key={a}
                    icon={ACTIVITY_ICON[a]}
                    iconColor={Colors.text}
                    iconBg={Colors.cobaltSoft}
                    title={title}
                    description={rest ? rest.replace(")", "") : ""}
                    selected={d.activity === a}
                    onPress={() => set({ activity: a })}
                  />
                );
              })}
            </View>
          </>
        ) : null}

        {step === 4 ? (
          <>
            <Text style={styles.title}>Sua saúde</Text>
            <Text style={styles.subtitle}>
              Em alguns casos o plano precisa ser feito por um profissional. Marque o que se aplica.
            </Text>
            {d.sex === "f" ? (
              <>
                <Text style={styles.label}>Gestação</Text>
                <View style={styles.chips}>
                  <Chip label="Estou gestante ou amamentando" selected={d.pregnant} onPress={() => set({ pregnant: !d.pregnant })} />
                </View>
              </>
            ) : null}
            <Text style={styles.label}>Condições de saúde</Text>
            <View style={styles.chips}>
              <Chip label="Nenhuma" selected={d.conditions.length === 0} onPress={() => set({ conditions: [] })} />
              {CONDITIONS.map((c) => (
                <Chip key={c.id} label={c.label} selected={d.conditions.includes(c.id)} onPress={() => set({ conditions: toggle(d.conditions, c.id) })} />
              ))}
            </View>
          </>
        ) : null}

        {step === 5 ? (
          <>
            <Text style={styles.title}>Restrições e alergias</Text>
            <Text style={styles.subtitle}>O cardápio não vai ter nada do que você marcar aqui.</Text>
            <Text style={styles.label}>Restrições</Text>
            <View style={styles.chips}>
              {RESTRICTIONS.map((r) => (
                <Chip key={r.id} label={r.label} selected={d.restrictions.includes(r.id)} onPress={() => set({ restrictions: toggle(d.restrictions, r.id) })} />
              ))}
            </View>
            <Text style={styles.label}>Alergias</Text>
            <View style={styles.chips}>
              {ALLERGIES.map((a) => (
                <Chip key={a.id} label={a.label} tone="off" icon={d.allergies.includes(a.id) ? "ban" : undefined} selected={d.allergies.includes(a.id)} onPress={() => set({ allergies: toggle(d.allergies, a.id) })} />
              ))}
            </View>
          </>
        ) : null}

        {step === 6 ? (
          <>
            <Text style={styles.title}>Orçamento e praticidade</Text>
            <Text style={styles.subtitle}>Assim o cardápio cabe no seu bolso e na sua rotina.</Text>
            <Text style={styles.label}>Orçamento</Text>
            <View style={styles.chips}>
              {BUDGETS.map((b) => (
                <Chip key={b.id} label={b.label} selected={d.budget === b.id} onPress={() => set({ budget: b.id })} />
              ))}
            </View>
            <Text style={styles.label}>Preparo</Text>
            <View style={styles.chips}>
              {PREPS.map((p) => (
                <Chip key={p.id} label={p.label} selected={d.prep === p.id} onPress={() => set({ prep: p.id })} />
              ))}
            </View>
          </>
        ) : null}

        {step === 7 ? (
          <>
            <Text style={styles.title}>Quantas refeições por dia?</Text>
            <Text style={styles.subtitle}>Escolha o que combina com a sua rotina.</Text>
            <View style={styles.chips}>
              {[3, 4, 5, 6].map((n) => (
                <Chip key={n} label={`${n} refeições`} selected={d.mealsPerDay === n} onPress={() => set({ mealsPerDay: n })} />
              ))}
            </View>
            <Text style={styles.hint}>
              {d.mealsPerDay === 3
                ? "Café da manhã, almoço e jantar."
                : d.mealsPerDay === 4
                  ? "Café da manhã, almoço, lanche da tarde e jantar."
                  : d.mealsPerDay === 5
                    ? "Café, lanche da manhã, almoço, lanche da tarde e jantar."
                    : "Café, lanche da manhã, almoço, lanche da tarde, jantar e ceia."}
            </Text>
          </>
        ) : null}

        {step === 8 ? (
          <>
            <Text style={styles.title}>O que você gosta de comer?</Text>
            <Text style={styles.subtitle}>
              Toque uma vez para "gosto" e de novo para "não como". Sem marcação, a assistente pode usar.
            </Text>
            <View style={styles.legend}>
              <View style={[styles.legendDot, { backgroundColor: Colors.primary }]} />
              <Text style={styles.hint}>Gosto</Text>
              <View style={[styles.legendDot, { backgroundColor: Colors.error }]} />
              <Text style={styles.hint}>Não como</Text>
            </View>
            {GROUP_ORDER.map((g) => {
              const foods = visibleFoods.filter((f) => f.group === g);
              if (!foods.length) return null;
              const allLiked = foods.every((f) => d.liked.includes(f.id));
              return (
                <View key={g} style={styles.group}>
                  <View style={styles.groupHeader}>
                    <Text style={styles.groupTitle}>{GROUP_LABEL[g]}</Text>
                    <Pressable
                      hitSlop={8}
                      onPress={() => {
                        const ids = foods.map((f) => f.id);
                        set(
                          allLiked
                            ? { liked: d.liked.filter((x) => !ids.includes(x)) }
                            : { liked: [...new Set([...d.liked, ...ids])], disliked: d.disliked.filter((x) => !ids.includes(x)) },
                        );
                      }}
                      accessibilityRole="button"
                    >
                      <Text style={styles.groupAll}>{allLiked ? "Limpar" : "Gosto de todos"}</Text>
                    </Pressable>
                  </View>
                  <View style={styles.chips}>
                    {foods.map((f) => {
                      const liked = d.liked.includes(f.id);
                      const disliked = d.disliked.includes(f.id);
                      return (
                        <Pressable
                          key={f.id}
                          onPress={() => cycleFood(f.id)}
                          style={[styles.chip, liked && styles.chipOn, disliked && styles.chipOff]}
                          accessibilityRole="button"
                          accessibilityLabel={`${f.name}: ${liked ? "gosto" : disliked ? "não como" : "sem marcação"}`}
                        >
                          {liked ? <Icon name="check" size={16} color={Colors.text} strokeWidth={2.6} /> : null}
                          {disliked ? <Icon name="ban" size={16} color={Colors.error} strokeWidth={2.4} /> : null}
                          <Text style={[styles.chipText, disliked && { color: Colors.error, textDecorationLine: "line-through" }]}>
                            {f.name}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              );
            })}
            {d.liked.length > 0 && likedProteins < 3 ? (
              <Text style={styles.warn}>Marque pelo menos 3 proteínas (carnes, ovos, feijões...) para o cardápio variar.</Text>
            ) : null}
          </>
        ) : null}

        {step === 9 ? (
          <>
            <Text style={styles.title}>Tudo pronto</Text>
            <Text style={styles.subtitle}>Antes de montar o plano, leia com atenção:</Text>
            <View style={styles.notice}>
              <Icon name="info" size={22} color={Colors.secondary} />
              <Text style={styles.noticeText}>
                A assistente de nutrição do app não é nutricionista. O cardápio é uma sugestão educativa calculada
                a partir das suas respostas e não substitui consulta com um profissional.
              </Text>
            </View>
            <Pressable
              onPress={() => setConsent(!consent)}
              style={styles.consent}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: consent }}
            >
              <View style={[styles.box, consent && styles.boxOn]}>
                {consent ? <Icon name="check" size={16} color={Colors.text} strokeWidth={2.8} /> : null}
              </View>
              <Text style={styles.consentText}>
                Autorizo o uso dos meus dados de saúde (peso, altura, condições e alergias) só para montar o meu plano.
                Posso apagar tudo quando quiser no próprio plano.
              </Text>
            </Pressable>
            <Text style={styles.hint}>{DISCLAIMER}</Text>
          </>
        ) : null}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Platform.OS === "web" ? 34 : insets.bottom + 20 }]}>
        {step < TOTAL ? (
          <PrimaryButton label="Continuar" onPress={() => setStep(step + 1)} disabled={stepError !== null} />
        ) : (
          <PrimaryButton label="Montar meu plano" onPress={submit} disabled={!consent} loading={saving} trailingIcon="check" />
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { paddingHorizontal: 20, paddingBottom: 24 },
  title: { fontFamily: "Rubik_800ExtraBold", fontSize: 32, lineHeight: 38, color: Colors.text, marginTop: 24 },
  subtitle: { fontFamily: "Rubik_400Regular", fontSize: 16, color: Colors.textSecondary, marginTop: 8, marginBottom: 20, lineHeight: 22 },
  options: { gap: 12 },
  label: { fontFamily: "Rubik_700Bold", fontSize: 15, color: Colors.text, marginTop: 8, marginBottom: 10 },
  fields: { gap: 12, marginTop: 18 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
  },
  chipOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipOff: { backgroundColor: "#FBE9EA", borderColor: Colors.error },
  chipText: { fontFamily: "Rubik_500Medium", fontSize: 14, color: Colors.text },
  hint: { fontFamily: "Rubik_400Regular", fontSize: 13, color: Colors.textSecondary, lineHeight: 18 },
  error: { fontFamily: "Rubik_500Medium", fontSize: 14, color: Colors.error, marginTop: 12 },
  warn: { fontFamily: "Rubik_500Medium", fontSize: 14, color: Colors.warning, marginTop: 8 },
  legend: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 8 },
  legendDot: { width: 12, height: 12, borderRadius: 6, marginLeft: 6 },
  group: { marginTop: 12 },
  groupHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  groupTitle: { fontFamily: "Rubik_700Bold", fontSize: 16, color: Colors.text },
  groupAll: { fontFamily: "Rubik_600SemiBold", fontSize: 13, color: Colors.secondary },
  notice: {
    flexDirection: "row",
    gap: 10,
    padding: 14,
    borderRadius: 18,
    backgroundColor: Colors.cobaltSoft,
  },
  noticeText: { flex: 1, fontFamily: "Rubik_400Regular", fontSize: 14, color: Colors.text, lineHeight: 20 },
  consent: { flexDirection: "row", gap: 12, alignItems: "flex-start", marginVertical: 18 },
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
  footer: { paddingHorizontal: 20, paddingTop: 8 },
});
