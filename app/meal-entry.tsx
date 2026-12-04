import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  Platform,
  Image,
  Alert,
  ActivityIndicator,
} from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import * as Haptics from "expo-haptics";
import Colors from "@/constants/colors";
import { KeyboardAwareScrollViewCompat } from "@/components/KeyboardAwareScrollViewCompat";
import Icon from "@/components/Icon";
import TextField from "@/components/ui/TextField";
import { PrimaryButton, SecondaryButton } from "@/components/ui/Buttons";
import { BackButton } from "@/components/ui/Layout";
import { apiRequest } from "@/lib/query-client";
import { useMealActions, type MealDraft } from "@/hooks/useCalories";
import { getSelectedMeal } from "@/lib/mealSelection";
import { MEAL_TYPES, MEAL_TYPE_LABEL, mealTypeForHour } from "@/lib/meals";
import { formatDayLong, formatTime, keyToDate, todayKey } from "@/lib/dates";
import type { Meal, MealType } from "@/lib/storage";
import NutritionTable from "@/components/NutritionTable";
import FoodPicker, { type PickedFood } from "@/components/FoodPicker";
import { takeScannedProduct } from "@/lib/scanResult";
import { missingGrams, scale, summarize, withGrams, type NutritionItem } from "@/shared/nutrition";

type Mode = "photo" | "manual" | "edit";

interface Estimate {
  name: string;
  meal_type: MealType | null;
  kcal: number;
  items: NutritionItem[];
  confidence: number;
}

// Registros antigos guardavam só nome e kcal: viram itens sem tabela, marcados como estimativa
function toItems(items: Meal["items"]): NutritionItem[] {
  return (items || []).map((it: any) =>
    it && it.nutrients
      ? (it as NutritionItem)
      : {
          name: String(it?.name || "Alimento"),
          kcal: Number(it?.kcal) || 0,
          grams: null,
          per100g: null,
          nutrients: { kcal: Number(it?.kcal) || 0, carbs: null, sugars: null, protein: null, fat: null, satFat: null, fiber: null, sodiumMg: null },
          source: "estimativa_ia",
        },
  );
}

function foodToItem(food: PickedFood, grams: number): NutritionItem {
  const nutrients = scale(food.per100g, grams);
  const base = { name: food.name, kcal: nutrients.kcal, grams, per100g: food.per100g, nutrients };
  return food.source === "usda" ? { ...base, source: "usda", usdaId: food.id } : { ...base, source: "taco", tacoId: food.id };
}

// A Groq gratuita tem cota por minuto: com 429 o servidor diz quantos segundos esperar
const MAX_AUTO_RETRIES = 2;
const MAX_WAIT_S = 30;
const retryAfterOf = (e: any): number | null => {
  const msg = String(e?.message || "");
  if (!msg.startsWith("429")) return null;
  const s = Number(msg.match(/"retryAfter":\s*(\d+)/)?.[1]);
  return Number.isFinite(s) && s > 0 ? s : 20;
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const TIME_RE = /^([01]?\d|2[0-3]):([0-5]\d)$/;

export default function MealEntryScreen() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ mode?: Mode; day?: string }>();
  const mode: Mode = params.mode === "edit" || params.mode === "photo" ? params.mode : "manual";
  const editing = mode === "edit" ? getSelectedMeal() : null;
  const day = editing?.day || params.day || todayKey();
  const { addMeal, updateMeal, deleteMeal } = useMealActions();

  const now = new Date();
  const [name, setName] = useState(editing?.name || "");
  const [mealType, setMealType] = useState<MealType>(editing?.mealType || mealTypeForHour(now.getHours()));
  const [kcalText, setKcalText] = useState(editing ? String(editing.kcal) : "");
  const [timeText, setTimeText] = useState(editing ? formatTime(editing.eatenAt) : formatTime(now.toISOString()));
  const [photo, setPhoto] = useState<string | null>(editing?.photo || null);
  const [items, setItems] = useState<NutritionItem[]>(toItems(editing?.items || null));
  // kcal digitada à mão vale sobre a soma dos itens (e fica marcada como ajuste manual)
  const [kcalManual, setKcalManual] = useState(
    !!editing && editing.items?.length ? editing.kcal !== summarize(toItems(editing.items)).totals.kcal : false,
  );
  const [picker, setPicker] = useState<{ mode: "add" | "replace"; index: number; query: string } | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzingText, setAnalyzingText] = useState("Analisando a foto...");
  const [lowConfidence, setLowConfidence] = useState(false);
  const [saving, setSaving] = useState(false);
  const autoOpened = useRef(false);

  const updateItems = (next: NutritionItem[]) => {
    setItems(next);
    if (!kcalManual) setKcalText(next.length ? String(summarize(next).totals.kcal) : "");
  };

  // produto lido no leitor de código de barras (volta de app/barcode-scan.tsx)
  useFocusEffect(
    useCallback(() => {
      const product = takeScannedProduct();
      if (!product) return;
      const grams = product.servingGrams || 100;
      const nutrients = scale(product.per100g, grams);
      const item: NutritionItem = {
        name: [product.name, product.brand].filter(Boolean).join(" · "),
        kcal: nutrients.kcal,
        grams,
        per100g: product.per100g,
        nutrients,
        source: "rotulo_off",
        barcode: product.barcode,
      };
      setName((n) => n || product.name);
      setItems((prev) => {
        const next = [...prev, item];
        if (!kcalManual) setKcalText(String(summarize(next).totals.kcal));
        return next;
      });
    }, [kcalManual]),
  );

  const analyzePhoto = async (uri: string) => {
    setIsAnalyzing(true);
    setLowConfidence(false);
    try {
      // Miniatura pequena para guardar no banco e versao maior para a IA
      const [thumb, forAi] = await Promise.all([
        manipulateAsync(uri, [{ resize: { width: 300 } }], { compress: 0.6, format: SaveFormat.JPEG, base64: true }),
        manipulateAsync(uri, [{ resize: { width: 1024 } }], { compress: 0.7, format: SaveFormat.JPEG, base64: true }),
      ]);
      if (!thumb.base64 || !forAi.base64) throw new Error("Falha ao processar a imagem");
      setPhoto(`data:image/jpeg;base64,${thumb.base64}`);

      let res: Response | null = null;
      for (let attempt = 0; ; attempt++) {
        setAnalyzingText("Analisando a foto...");
        try {
          res = await apiRequest("POST", "/api/vision/meal", { image: `data:image/jpeg;base64,${forAi.base64}` });
          break;
        } catch (err) {
          const wait = retryAfterOf(err);
          if (wait === null || wait > MAX_WAIT_S || attempt >= MAX_AUTO_RETRIES) throw err;
          // IA ocupada: espera o tempo pedido e tenta de novo sozinho, mostrando a contagem
          for (let left = wait; left > 0; left--) {
            setAnalyzingText(`A IA está ocupada. Tentando de novo em ${left}s...`);
            await sleep(1000);
          }
        }
      }
      const estimate: Estimate = await res!.json();
      setName(estimate.name);
      setKcalManual(false);
      setItems(estimate.items || []);
      setKcalText(String(estimate.kcal));
      if (estimate.meal_type) setMealType(estimate.meal_type);
      setLowConfidence(estimate.confidence < 50);
      if (Platform.OS !== "web") {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
    } catch (e: any) {
      console.error("Meal photo error:", e);
      Alert.alert(
        "Erro",
        String(e?.message || "").startsWith("429")
          ? "A IA está ocupada com muitas análises. Tente de novo em um minuto ou preencha os dados manualmente."
          : "Não foi possível analisar a foto. Preencha os dados manualmente.",
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const pickPhoto = async (source: "camera" | "library") => {
    const permission =
      source === "camera"
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        "Permissão necessária",
        source === "camera"
          ? "Permita o acesso à câmera para fotografar a refeição."
          : "Permita o acesso às fotos para escolher uma imagem.",
      );
      return;
    }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 1 };
    const result =
      source === "camera"
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);
    if (!result.canceled && result.assets[0]?.uri) {
      await analyzePhoto(result.assets[0].uri);
    }
  };

  // No modo foto, abre a camera direto ao entrar
  useEffect(() => {
    if (mode === "photo" && !autoOpened.current) {
      autoOpened.current = true;
      pickPhoto("camera");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSave = async () => {
    const kcal = Number(kcalText.replace(/\D/g, ""));
    if (!name.trim()) {
      Alert.alert("Erro", "Informe o nome da refeição.");
      return;
    }
    if (!kcalText.trim() || !Number.isInteger(kcal) || kcal > 5000) {
      Alert.alert("Erro", "Informe as calorias (0 a 5000 kcal).");
      return;
    }
    const time = timeText.trim().match(TIME_RE);
    if (!time) {
      Alert.alert("Erro", "Informe o horário no formato HH:MM.");
      return;
    }
    const pending = missingGrams(items);
    if (pending.length) {
      Alert.alert("Informe os gramas", `Falta a porção de: ${pending.map((i) => i.name).join(", ")}.`);
      return;
    }
    const eatenAt = keyToDate(day);
    eatenAt.setHours(Number(time[1]), Number(time[2]), 0, 0);

    let nutrition = items.length ? summarize(items) : null;
    if (nutrition && kcal !== nutrition.totals.kcal) {
      nutrition = { totals: { ...nutrition.totals, kcal }, sources: [...new Set([...nutrition.sources, "manual" as const])] };
    }
    const draft: MealDraft = {
      day,
      eatenAt: eatenAt.toISOString(),
      mealType,
      name: name.trim(),
      kcal,
      photo,
      items: items.length ? items : null,
      nutrition,
    };
    setSaving(true);
    try {
      if (editing) {
        await updateMeal(editing.id, draft);
      } else {
        await addMeal(draft);
      }
      router.back();
    } catch (e) {
      console.error("Save meal error:", e);
      Alert.alert("Erro", "Não foi possível salvar a refeição. Verifique sua conexão.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = () => {
    if (!editing) return;
    Alert.alert("Excluir refeição", "Deseja excluir esta refeição?", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Excluir",
        style: "destructive",
        onPress: async () => {
          try {
            await deleteMeal(editing.id);
            router.back();
          } catch {
            Alert.alert("Erro", "Não foi possível excluir a refeição.");
          }
        },
      },
    ]);
  };

  const title = editing ? "Editar refeição" : mode === "photo" ? "Fotografar refeição" : "Registrar refeição";
  const showPhotoArea = mode === "photo" || !!photo;

  return (
    <View style={styles.container}>
      <KeyboardAwareScrollViewCompat
        bottomOffset={24}
        contentContainerStyle={[
          styles.content,
          { paddingTop: Platform.OS === "web" ? 67 : insets.top + 12 },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <BackButton onPress={() => router.back()} shape="square" />
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>{title}</Text>
            <Text style={styles.headerDay}>{formatDayLong(day)}</Text>
          </View>
        </View>

        {showPhotoArea && (
          <View style={styles.photoArea}>
            {photo ? (
              <Image source={{ uri: photo }} style={StyleSheet.absoluteFill} resizeMode="cover" />
            ) : (
              <View style={styles.photoEmpty}>
                <Icon name="plate" size={44} color={Colors.textSecondary} />
                <Text style={styles.photoEmptyText}>Fotografe o prato para estimar as calorias</Text>
              </View>
            )}
            {isAnalyzing && (
              <View style={styles.analyzing}>
                <ActivityIndicator size="large" color={Colors.primary} />
                <Text style={styles.analyzingText}>{analyzingText}</Text>
              </View>
            )}
          </View>
        )}

        {mode !== "edit" && showPhotoArea && (
          <View style={styles.photoActions}>
            <PrimaryButton
              label={photo ? "Tirar outra foto" : "Tirar foto"}
              leadingIcon="camera"
              trailingIcon={null}
              onPress={() => pickPhoto("camera")}
              disabled={isAnalyzing}
            />
            <SecondaryButton
              label="Escolher da galeria"
              icon="gallery"
              iconColor={Colors.secondary}
              onPress={() => pickPhoto("library")}
              disabled={isAnalyzing}
            />
          </View>
        )}

        {lowConfidence && (
          <View style={styles.warning}>
            <Icon name="info" size={20} color={Colors.warning} />
            <Text style={styles.warningText}>
              Não temos certeza desta estimativa. Confira o nome e as calorias antes de salvar.
            </Text>
          </View>
        )}

        <Text style={styles.sectionLabel}>Refeição</Text>
        <View style={styles.chips} accessibilityRole="radiogroup">
          {MEAL_TYPES.map((t) => (
            <Pressable
              key={t}
              onPress={() => setMealType(t)}
              style={[styles.chip, mealType === t && styles.chipSelected]}
              accessibilityRole="radio"
              accessibilityState={{ selected: mealType === t }}
            >
              <Text style={[styles.chipText, mealType === t && styles.chipTextSelected]}>
                {MEAL_TYPE_LABEL[t]}
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.form}>
          <TextField
            icon="utensils"
            label="O que você comeu"
            placeholder="Ex.: Frango grelhado com arroz"
            value={name}
            onChangeText={setName}
            maxLength={80}
          />
          <TextField
            icon="fire"
            label="Calorias (kcal)"
            placeholder="Ex.: 620"
            value={kcalText}
            onChangeText={(t) => {
              setKcalText(t);
              setKcalManual(true);
            }}
            keyboardType="number-pad"
            maxLength={4}
          />
          <TextField
            icon="clock"
            label="Horário"
            placeholder="HH:MM"
            value={timeText}
            onChangeText={setTimeText}
            keyboardType="numbers-and-punctuation"
            maxLength={5}
          />
        </View>

        {kcalManual && items.length > 0 && (
          <Pressable
            onPress={() => {
              setKcalManual(false);
              setKcalText(String(summarize(items).totals.kcal));
            }}
            style={styles.resetKcal}
            accessibilityRole="button"
          >
            <Text style={styles.resetKcalText}>Usar a soma da tabela ({summarize(items).totals.kcal} kcal)</Text>
          </Pressable>
        )}

        <View style={styles.addRow}>
          <SecondaryButton
            label="Escanear código de barras"
            icon="scan"
            iconColor={Colors.secondary}
            onPress={() => router.push("/barcode-scan")}
            disabled={isAnalyzing}
          />
          <Pressable
            onPress={() => setPicker({ mode: "add", index: -1, query: "" })}
            style={styles.addFood}
            accessibilityRole="button"
          >
            <Icon name="plus" size={18} color={Colors.secondary} />
            <Text style={styles.addFoodText}>Adicionar alimento das tabelas oficiais</Text>
          </Pressable>
        </View>

        {items.length > 0 && (
          <NutritionTable
            totals={summarize(items).totals}
            items={items}
            editable
            onChangeGrams={(i, g) => updateItems(items.map((it, k) => (k === i ? withGrams(it, g) : it)))}
            onReplace={(i) => setPicker({ mode: "replace", index: i, query: items[i].name })}
            onRemove={(i) => updateItems(items.filter((_, k) => k !== i))}
          />
        )}

        {editing && (
          <Pressable onPress={handleDelete} style={styles.delete} accessibilityRole="button">
            <Text style={styles.deleteText}>Excluir refeição</Text>
          </Pressable>
        )}
      </KeyboardAwareScrollViewCompat>

      <FoodPicker
        visible={!!picker}
        title={picker?.mode === "replace" ? "Trocar alimento" : "Adicionar alimento"}
        initialQuery={picker?.query || ""}
        onClose={() => setPicker(null)}
        onPick={(food) => {
          if (picker?.mode === "replace") {
            const old = items[picker.index];
            updateItems(items.map((it, k) => (k === picker.index ? foodToItem(food, old?.grams || 100) : it)));
          } else {
            updateItems([...items, foodToItem(food, 100)]);
          }
          setPicker(null);
        }}
      />

      <View style={[styles.footer, { paddingBottom: Platform.OS === "web" ? 34 : insets.bottom + 16 }]}>
        <PrimaryButton
          label="Salvar refeição"
          trailingIcon="check"
          onPress={handleSave}
          loading={saving}
          disabled={isAnalyzing}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  content: {
    paddingHorizontal: 20,
    paddingBottom: 24,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    marginBottom: 20,
  },
  headerTitle: {
    fontFamily: "Rubik_700Bold",
    fontSize: 22,
    color: Colors.text,
  },
  headerDay: {
    fontFamily: "Rubik_400Regular",
    fontSize: 14,
    color: Colors.textSecondary,
  },
  photoArea: {
    height: 220,
    borderRadius: 24,
    overflow: "hidden",
    backgroundColor: Colors.backgroundLight,
  },
  photoEmpty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    padding: 24,
  },
  photoEmptyText: {
    fontFamily: "Rubik_400Regular",
    fontSize: 15,
    color: Colors.textSecondary,
    textAlign: "center",
  },
  analyzing: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: Colors.overlay,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  analyzingText: {
    fontFamily: "Rubik_600SemiBold",
    fontSize: 16,
    color: "#FFFFFF",
    textAlign: "center",
    paddingHorizontal: 24,
  },
  photoActions: {
    gap: 10,
    marginTop: 14,
  },
  warning: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 14,
    padding: 12,
    borderRadius: 14,
    backgroundColor: "#FFF4E0",
  },
  warningText: {
    flex: 1,
    fontFamily: "Rubik_400Regular",
    fontSize: 14,
    color: Colors.text,
  },
  sectionLabel: {
    fontFamily: "Rubik_700Bold",
    fontSize: 16,
    color: Colors.text,
    marginTop: 20,
    marginBottom: 10,
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  chip: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 16,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
  },
  chipSelected: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  chipText: {
    fontFamily: "Rubik_500Medium",
    fontSize: 15,
    color: Colors.text,
  },
  chipTextSelected: {
    fontFamily: "Rubik_700Bold",
    color: Colors.onPrimary,
  },
  form: {
    gap: 12,
    marginTop: 16,
  },
  resetKcal: {
    marginTop: 8,
    minHeight: 36,
    justifyContent: "center",
  },
  resetKcalText: {
    fontFamily: "Rubik_500Medium",
    fontSize: 14,
    color: Colors.secondary,
  },
  addRow: {
    marginTop: 16,
    gap: 8,
  },
  addFood: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    minHeight: 44,
  },
  addFoodText: {
    fontFamily: "Rubik_600SemiBold",
    fontSize: 15,
    color: Colors.secondary,
  },
  delete: {
    alignItems: "center",
    justifyContent: "center",
    minHeight: 52,
    marginTop: 16,
  },
  deleteText: {
    fontFamily: "Rubik_700Bold",
    fontSize: 16,
    color: Colors.error,
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
  },
});
