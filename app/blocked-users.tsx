import React, { useCallback, useState } from "react";
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Colors from "@/constants/colors";
import AuthorAvatar from "@/components/community/AuthorAvatar";
import { BackButton } from "@/components/ui/Layout";
import { apiErrorMessage } from "@/hooks/useActivity";
import { apiRequest } from "@/lib/query-client";

interface Blocked {
  id: string;
  name: string;
  avatar: string | null;
}

// Usuários bloqueados na comunidade, com a opção de desbloquear
export default function BlockedUsersScreen() {
  const insets = useSafeAreaInsets();
  const [list, setList] = useState<Blocked[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiRequest("GET", "/api/community/blocks");
      setList(await res.json());
      setError(null);
    } catch (e) {
      setError(apiErrorMessage(e, "Não foi possível carregar. Se o erro continuar, entre de novo na conta."));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const unblock = (b: Blocked) =>
    Alert.alert(`Desbloquear ${b.name}?`, "Vocês voltam a ver os tópicos e comentários um do outro.", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Desbloquear",
        onPress: async () => {
          try {
            await apiRequest("DELETE", `/api/community/blocks/${b.id}`);
            setList((l) => l.filter((x) => x.id !== b.id));
          } catch (e) {
            Alert.alert("Erro", apiErrorMessage(e, "Não foi possível desbloquear."));
          }
        },
      },
    ]);

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: Platform.OS === "web" ? 67 : insets.top + 12, paddingBottom: insets.bottom + 32 }]}
      >
        <View style={styles.header}>
          <BackButton onPress={() => router.back()} shape="square" />
          <Text style={styles.headerTitle}>Usuários bloqueados</Text>
        </View>
        {loading ? <ActivityIndicator color={Colors.secondary} style={{ marginTop: 40 }} /> : null}
        {error ? <Text style={styles.empty}>{error}</Text> : null}
        {!loading && !error && list.length === 0 ? <Text style={styles.empty}>Você não bloqueou ninguém.</Text> : null}
        {list.map((b) => (
          <View key={b.id} style={styles.row}>
            <AuthorAvatar author={{ name: b.name, avatar: b.avatar, level: 1 }} size={40} />
            <Text style={styles.name} numberOfLines={1}>
              {b.name}
            </Text>
            <Pressable onPress={() => unblock(b)} style={styles.btn} accessibilityRole="button">
              <Text style={styles.btnText}>Desbloquear</Text>
            </Pressable>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { paddingHorizontal: 20, gap: 10 },
  header: { flexDirection: "row", alignItems: "center", gap: 16, marginBottom: 8 },
  headerTitle: { fontFamily: "Rubik_700Bold", fontSize: 22, color: Colors.text },
  empty: { fontFamily: "Rubik_400Regular", fontSize: 15, color: Colors.textSecondary, textAlign: "center", marginTop: 32 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
  },
  name: { flex: 1, fontFamily: "Rubik_700Bold", fontSize: 16, color: Colors.text },
  btn: { paddingHorizontal: 14, minHeight: 40, borderRadius: 20, borderWidth: 1, borderColor: Colors.border, justifyContent: "center" },
  btnText: { fontFamily: "Rubik_600SemiBold", fontSize: 14, color: Colors.text },
});
