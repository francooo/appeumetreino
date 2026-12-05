import React, { useCallback, useState } from "react";
import { ActivityIndicator, Alert, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Colors from "@/constants/colors";
import Icon, { type IconName } from "@/components/Icon";
import AuthorAvatar from "@/components/community/AuthorAvatar";
import { BackButton } from "@/components/ui/Layout";
import { apiErrorMessage } from "@/hooks/useActivity";
import { apiRequest } from "@/lib/query-client";
import type { QueueItem } from "@/lib/community";
import { REPORT_REASONS, timeAgo } from "@/shared/community";

const reasonLabel = (id: string) => REPORT_REASONS.find((r) => r.id === id)?.label ?? id;

// Fila de moderação: conteúdo denunciado ou oculto. Só para ADMIN_EMAILS (o servidor confere).
export default function CommunityAdminScreen() {
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<QueueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiRequest("GET", "/api/community/admin/queue");
      setItems(await res.json());
      setError(null);
    } catch (e) {
      setError(apiErrorMessage(e, "Não foi possível carregar a moderação."));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const resolve = (it: QueueItem, action: "restore" | "remove" | "ban_user") => {
    const run = async () => {
      setBusy(it.id);
      try {
        await apiRequest("POST", "/api/community/admin/resolve", { targetType: it.type, targetId: it.id, action });
        setItems((list) => list.filter((x) => x.id !== it.id));
      } catch (e) {
        Alert.alert("Erro", apiErrorMessage(e, "Não foi possível moderar."));
      } finally {
        setBusy(null);
      }
    };
    if (action === "restore") return run();
    Alert.alert(
      action === "remove" ? "Remover conteúdo" : `Suspender ${it.author.name}`,
      action === "remove"
        ? "O conteúdo some para todos."
        : "O conteúdo é removido e a pessoa passa a só ler a comunidade. Tudo o que ela publicou deixa de aparecer.",
      [
        { text: "Cancelar", style: "cancel" },
        { text: action === "remove" ? "Remover" : "Suspender", style: "destructive", onPress: run },
      ],
    );
  };

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: Platform.OS === "web" ? 67 : insets.top + 12, paddingBottom: insets.bottom + 32 }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => (setRefreshing(true), load())} tintColor={Colors.secondary} />}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <BackButton onPress={() => router.back()} shape="square" />
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Moderação</Text>
            <Text style={styles.headerSub}>{items.length} {items.length === 1 ? "item para revisar" : "itens para revisar"}</Text>
          </View>
        </View>

        {loading ? <ActivityIndicator color={Colors.secondary} style={{ marginTop: 40 }} /> : null}
        {error ? <Text style={styles.empty}>{error}</Text> : null}
        {!loading && !error && items.length === 0 ? (
          <View style={styles.emptyBox}>
            <Icon name="check-circle" size={36} color={Colors.success} strokeWidth={2} />
            <Text style={styles.empty}>Nada para revisar.</Text>
          </View>
        ) : null}

        {items.map((it) => (
          <View key={it.id} style={styles.card}>
            <View style={styles.row}>
              <AuthorAvatar author={it.author} size={32} />
              <View style={{ flex: 1 }}>
                <Text style={styles.author}>{it.author.name}</Text>
                <Text style={styles.meta}>
                  {it.type === "post" ? "Tópico" : "Comentário"} · {timeAgo(it.createdAt)}
                  {it.status === "hidden" ? " · oculto" : ""}
                </Text>
              </View>
              <View style={styles.badge}>
                <Icon name="flag" size={14} color={Colors.error} strokeWidth={2.4} />
                <Text style={styles.badgeText}>{it.reports}</Text>
              </View>
            </View>
            {it.title ? <Text style={styles.title}>{it.title}</Text> : null}
            <Text style={styles.text} numberOfLines={8}>
              {it.text}
            </Text>
            {Object.entries(it.reasons).map(([r, n]) => (
              <Text key={r} style={styles.reason}>
                • {reasonLabel(r)}: {n}
              </Text>
            ))}
            {it.notes.map((n, i) => (
              <Text key={i} style={styles.note}>
                “{n}”
              </Text>
            ))}
            <Pressable onPress={() => router.push({ pathname: "/community-post", params: { id: it.postId } })} style={styles.link}>
              <Text style={styles.linkText}>Abrir tópico</Text>
            </Pressable>
            {busy === it.id ? (
              <ActivityIndicator color={Colors.secondary} />
            ) : (
              <View style={styles.actions}>
                <Action icon="check" label="Restaurar" color={Colors.success} onPress={() => resolve(it, "restore")} />
                <Action icon="trash" label="Remover" color={Colors.error} onPress={() => resolve(it, "remove")} />
                <Action icon="ban" label="Suspender" color={Colors.error} onPress={() => resolve(it, "ban_user")} />
              </View>
            )}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

function Action({ icon, label, color, onPress }: { icon: IconName; label: string; color: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.action, pressed && { opacity: 0.6 }]} accessibilityRole="button">
      <Icon name={icon} size={18} color={color} strokeWidth={2.4} />
      <Text style={[styles.actionText, { color }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { paddingHorizontal: 20, gap: 12 },
  header: { flexDirection: "row", alignItems: "center", gap: 16, marginBottom: 4 },
  headerTitle: { fontFamily: "Rubik_700Bold", fontSize: 22, color: Colors.text },
  headerSub: { fontFamily: "Rubik_400Regular", fontSize: 14, color: Colors.textSecondary },
  emptyBox: { alignItems: "center", gap: 8, paddingVertical: 40 },
  empty: { fontFamily: "Rubik_400Regular", fontSize: 15, color: Colors.textSecondary, textAlign: "center" },
  card: { padding: 16, gap: 8, borderRadius: 20, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.card },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  author: { fontFamily: "Rubik_700Bold", fontSize: 15, color: Colors.text },
  meta: { fontFamily: "Rubik_400Regular", fontSize: 12, color: Colors.textSecondary },
  badge: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10, backgroundColor: "#FBE9EA" },
  badgeText: { fontFamily: "Rubik_700Bold", fontSize: 13, color: Colors.error },
  title: { fontFamily: "Rubik_700Bold", fontSize: 16, color: Colors.text },
  text: { fontFamily: "Rubik_400Regular", fontSize: 14, color: Colors.text, lineHeight: 20 },
  reason: { fontFamily: "Rubik_500Medium", fontSize: 13, color: Colors.textSecondary },
  note: { fontFamily: "Rubik_400Regular", fontStyle: "italic", fontSize: 13, color: Colors.textSecondary },
  link: { minHeight: 32, justifyContent: "center" },
  linkText: { fontFamily: "Rubik_600SemiBold", fontSize: 14, color: Colors.secondary },
  actions: { flexDirection: "row", justifyContent: "space-between", borderTopWidth: 1, borderTopColor: Colors.border, paddingTop: 8 },
  action: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 40, paddingHorizontal: 4 },
  actionText: { fontFamily: "Rubik_600SemiBold", fontSize: 14 },
});
