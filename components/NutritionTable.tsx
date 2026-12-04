import React from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Colors from "@/constants/colors";
import Icon from "@/components/Icon";
import type { Nutrients, NutritionItem, NutritionSource } from "@/shared/nutrition";

// As linhas da tabela, na ordem do rótulo brasileiro
const ROWS: { key: keyof Nutrients; label: string; unit: string; indent?: boolean }[] = [
  { key: "kcal", label: "Valor energético", unit: "kcal" },
  { key: "carbs", label: "Carboidratos", unit: "g" },
  { key: "sugars", label: "Açúcares", unit: "g", indent: true },
  { key: "protein", label: "Proteínas", unit: "g" },
  { key: "fat", label: "Gorduras totais", unit: "g" },
  { key: "satFat", label: "Gorduras saturadas", unit: "g", indent: true },
  { key: "fiber", label: "Fibras", unit: "g" },
  { key: "sodiumMg", label: "Sódio", unit: "mg" },
];

export const SOURCE_LABEL: Record<NutritionSource, string> = {
  taco: "Tabela TACO",
  usda: "Tabela USDA",
  rotulo_off: "Rótulo (Open Food Facts)",
  rotulo_foto: "Rótulo lido na foto",
  estimativa_ia: "Estimativa da IA",
  manual: "Ajuste manual",
};

// fontes oficiais em verde; estimativa e ajuste em âmbar, para o usuário saber o que conferir
const isOfficial = (s: NutritionSource) => s === "taco" || s === "usda" || s === "rotulo_off" || s === "rotulo_foto";

const fmt = (v: number | null | undefined, unit: string) =>
  v === null || v === undefined ? "—" : `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} ${unit}`;

export function SourceBadge({ source }: { source: NutritionSource }) {
  const official = isOfficial(source);
  return (
    <View style={[styles.badge, official ? styles.badgeOfficial : styles.badgeEstimate]}>
      <Text style={[styles.badgeText, official ? styles.badgeTextOfficial : styles.badgeTextEstimate]}>
        {SOURCE_LABEL[source]}
      </Text>
    </View>
  );
}

interface Props {
  totals: Nutrients;
  items: NutritionItem[];
  editable?: boolean;
  onChangeGrams?: (index: number, grams: number) => void;
  onReplace?: (index: number) => void;
  onRemove?: (index: number) => void;
}

export default function NutritionTable({ totals, items, editable, onChangeGrams, onReplace, onRemove }: Props) {
  return (
    <View style={styles.card} accessibilityLabel="Tabela nutricional">
      <Text style={styles.title}>Tabela nutricional</Text>
      <Text style={styles.subtitle}>Total da refeição</Text>
      <View style={styles.rule} />
      {ROWS.map((r) => (
        <View key={r.key} style={[styles.row, r.key === "kcal" && styles.rowStrong]}>
          <Text style={[styles.rowLabel, r.indent && styles.rowIndent, r.key === "kcal" && styles.strong]}>{r.label}</Text>
          <Text style={[styles.rowValue, r.key === "kcal" && styles.strong]}>{fmt(totals[r.key], r.unit)}</Text>
        </View>
      ))}
      <Text style={styles.note}>"—" = a fonte não informa esse nutriente.</Text>

      <Text style={styles.itemsTitle}>Alimentos</Text>
      {items.map((item, i) => (
        <View
          key={`${item.name}-${i}`}
          style={[styles.item, i > 0 && styles.itemBorder, editable && item.per100g && !item.grams && styles.itemNeedsGrams]}
        >
          <View style={styles.itemHead}>
            <Text style={styles.itemName}>{item.name}</Text>
            <Text style={styles.itemKcal}>{item.kcal} kcal</Text>
          </View>
          <View style={styles.itemMeta}>
            <SourceBadge source={item.source} />
            {editable && item.per100g ? (
              <View style={styles.gramsBox}>
                <TextInput
                  style={[styles.gramsInput, !item.grams && styles.gramsInputEmpty]}
                  placeholder="0"
                  placeholderTextColor={Colors.textMuted}
                  value={item.grams ? String(item.grams) : ""}
                  onChangeText={(t) => {
                    const g = Number(t.replace(",", ".").replace(/[^\d.]/g, ""));
                    if (Number.isFinite(g)) onChangeGrams?.(i, Math.min(g, 3000));
                  }}
                  keyboardType="decimal-pad"
                  maxLength={5}
                  accessibilityLabel={`Gramas de ${item.name}`}
                />
                <Text style={styles.gramsUnit}>g</Text>
              </View>
            ) : item.grams ? (
              <Text style={styles.gramsText}>{item.grams} g</Text>
            ) : null}
          </View>
          {editable && item.per100g && !item.grams ? (
            <Text style={styles.needsGramsText}>Informe os gramas: a foto não permitiu estimar a porção.</Text>
          ) : null}
          <Text style={styles.itemMacros}>
            C {fmt(item.nutrients.carbs, "g")} · P {fmt(item.nutrients.protein, "g")} · G {fmt(item.nutrients.fat, "g")}
          </Text>
          {editable && (
            <View style={styles.itemActions}>
              {onReplace && (
                <Pressable onPress={() => onReplace(i)} hitSlop={8} style={styles.action} accessibilityRole="button">
                  <Icon name="refresh" size={16} color={Colors.secondary} />
                  <Text style={styles.actionText}>Trocar alimento</Text>
                </Pressable>
              )}
              {onRemove && (
                <Pressable onPress={() => onRemove(i)} hitSlop={8} style={styles.action} accessibilityRole="button">
                  <Text style={[styles.actionText, { color: Colors.error }]}>Remover</Text>
                </Pressable>
              )}
            </View>
          )}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: 16,
    padding: 16,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: Colors.text,
    backgroundColor: Colors.card,
  },
  title: { fontFamily: "Rubik_800ExtraBold", fontSize: 20, color: Colors.text },
  subtitle: { fontFamily: "Rubik_400Regular", fontSize: 13, color: Colors.textSecondary, marginTop: 2 },
  rule: { height: 6, backgroundColor: Colors.text, marginTop: 10, marginBottom: 4 },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  rowStrong: { borderBottomWidth: 3, borderBottomColor: Colors.text },
  rowLabel: { fontFamily: "Rubik_400Regular", fontSize: 15, color: Colors.text },
  rowIndent: { paddingLeft: 16, color: Colors.textSecondary },
  rowValue: { fontFamily: "Rubik_500Medium", fontSize: 15, color: Colors.text },
  strong: { fontFamily: "Rubik_700Bold" },
  note: { fontFamily: "Rubik_400Regular", fontSize: 12, color: Colors.textMuted, marginTop: 6 },
  itemsTitle: { fontFamily: "Rubik_700Bold", fontSize: 16, color: Colors.text, marginTop: 18, marginBottom: 4 },
  item: { paddingVertical: 10, gap: 6 },
  itemBorder: { borderTopWidth: 1, borderTopColor: Colors.border },
  itemHead: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  itemName: { flex: 1, fontFamily: "Rubik_500Medium", fontSize: 15, color: Colors.text },
  itemKcal: { fontFamily: "Rubik_700Bold", fontSize: 15, color: Colors.text },
  itemMeta: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  itemMacros: { fontFamily: "Rubik_400Regular", fontSize: 13, color: Colors.textSecondary },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  badgeOfficial: { backgroundColor: "#E3F4E8" },
  badgeEstimate: { backgroundColor: "#FFF1DA" },
  badgeText: { fontFamily: "Rubik_500Medium", fontSize: 12 },
  badgeTextOfficial: { color: "#1F6B3A" },
  badgeTextEstimate: { color: "#8A5300" },
  gramsBox: { flexDirection: "row", alignItems: "center", gap: 4 },
  gramsInput: {
    minWidth: 64,
    minHeight: 40,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: Colors.border,
    fontFamily: "Rubik_500Medium",
    fontSize: 15,
    color: Colors.text,
    textAlign: "right",
  },
  gramsInputEmpty: { borderColor: "#D98A00", backgroundColor: "#FFF8EC" },
  itemNeedsGrams: { marginHorizontal: -8, paddingHorizontal: 8, borderRadius: 12, backgroundColor: "#FFF8EC" },
  needsGramsText: { fontFamily: "Rubik_500Medium", fontSize: 13, color: "#8A5300" },
  gramsUnit: { fontFamily: "Rubik_400Regular", fontSize: 14, color: Colors.textSecondary },
  gramsText: { fontFamily: "Rubik_400Regular", fontSize: 14, color: Colors.textSecondary },
  itemActions: { flexDirection: "row", gap: 20 },
  action: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 32 },
  actionText: { fontFamily: "Rubik_500Medium", fontSize: 14, color: Colors.secondary },
});
