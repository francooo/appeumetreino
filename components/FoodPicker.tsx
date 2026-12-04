import React, { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Colors from "@/constants/colors";
import TextField from "@/components/ui/TextField";
import { apiRequest } from "@/lib/query-client";
import type { Nutrients } from "@/shared/nutrition";
import { SourceBadge } from "@/components/NutritionTable";

/** Alimento de uma tabela oficial: TACO (português) ou USDA (nome em inglês). */
export interface PickedFood {
  id: number;
  name: string;
  group: string;
  per100g: Nutrients;
  source: "taco" | "usda";
}

interface Props {
  visible: boolean;
  title: string;
  initialQuery?: string;
  onClose: () => void;
  onPick: (food: PickedFood) => void;
}

// Busca nas tabelas oficiais (TACO e, para o que faltar, USDA) para trocar ou adicionar um alimento
export default function FoodPicker({ visible, title, initialQuery = "", onClose, onPick }: Props) {
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<PickedFood[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (visible) setQuery(initialQuery);
  }, [visible, initialQuery]);

  useEffect(() => {
    if (!visible || query.trim().length < 2) {
      setResults([]);
      return;
    }
    let alive = true;
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await apiRequest("GET", `/api/nutrition/search?q=${encodeURIComponent(query.trim())}`);
        const data: PickedFood[] = await res.json();
        if (alive) setResults(data);
      } catch {
        if (alive) setResults([]);
      } finally {
        if (alive) setLoading(false);
      }
    }, 300);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [query, visible]);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View style={[styles.container, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }]}>
        <View style={styles.head}>
          <Text style={styles.title}>{title}</Text>
          <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button">
            <Text style={styles.close}>Fechar</Text>
          </Pressable>
        </View>
        <TextField icon="plate" label="Alimento" placeholder="Ex.: feijão preto cozido" value={query} onChangeText={setQuery} autoFocus />
        <Text style={styles.hint}>
          Valores por 100 g. Tabela TACO (Unicamp) primeiro; o que ela não tem vem da tabela USDA (EUA), com o nome em inglês.
        </Text>
        {loading ? <ActivityIndicator color={Colors.secondary} style={{ marginTop: 24 }} /> : null}
        <FlatList
          data={results}
          keyExtractor={(f) => `${f.source}-${f.id}`}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            !loading && query.trim().length >= 2 ? <Text style={styles.empty}>Nenhum alimento encontrado.</Text> : null
          }
          renderItem={({ item }) => (
            <Pressable
              onPress={() => onPick(item)}
              style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
              accessibilityRole="button"
            >
              <Text style={styles.rowName}>{item.name}</Text>
              <View style={styles.rowMeta}>
                <Text style={styles.rowKcal}>{item.per100g.kcal} kcal/100 g</Text>
                <SourceBadge source={item.source || "taco"} />
              </View>
            </Pressable>
          )}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background, paddingHorizontal: 20, gap: 12 },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: { fontFamily: "Rubik_800ExtraBold", fontSize: 22, color: Colors.text },
  close: { fontFamily: "Rubik_600SemiBold", fontSize: 16, color: Colors.secondary },
  hint: { fontFamily: "Rubik_400Regular", fontSize: 13, color: Colors.textSecondary },
  empty: { fontFamily: "Rubik_400Regular", fontSize: 15, color: Colors.textSecondary, marginTop: 24 },
  row: {
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    gap: 2,
  },
  rowName: { fontFamily: "Rubik_500Medium", fontSize: 16, color: Colors.text },
  rowMeta: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  rowKcal: { fontFamily: "Rubik_400Regular", fontSize: 14, color: Colors.textSecondary },
});
