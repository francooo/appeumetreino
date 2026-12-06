import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { router, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Colors from "@/constants/colors";
import Icon, { type IconName } from "@/components/Icon";
import AuthorAvatar from "@/components/community/AuthorAvatar";
import { BackButton } from "@/components/ui/Layout";
import { apiRequest, isAuthError } from "@/lib/query-client";
import type { CommunityAuthor } from "@/lib/community";
import {
  disableNotifications,
  enableNotifications,
  getNotificationState,
  markSeenNow,
  type NotifState,
} from "@/lib/notifications";
import { timeAgo } from "@/shared/community";

interface Item {
  id: string;
  type: "comment" | "reply" | "like_post";
  postId: string;
  title: string;
  text: string;
  actor: CommunityAuthor;
  createdAt: string;
  read: boolean;
}

const TYPE_ICON: Record<string, IconName> = { comment: "chat", reply: "reply", like_post: "heart-filled" };

// Sininho: avisos da comunidade e a chave para receber notificações no celular
export default function NotificationsScreen() {
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<NotifState | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiRequest("GET", "/api/community/notifications");
      const j = await res.json();
      setItems(j.items);
      setError(null);
      await markSeenNow(); // o que já apareceu aqui não vira notificação depois
      if (j.unread > 0) apiRequest("POST", "/api/community/notifications/read", { all: true }).catch(() => {});
    } catch (e) {
      setError(isAuthError(e) ? "Entre de novo pela aba Comunidade para ver os avisos." : "Não foi possível carregar os avisos.");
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

  useEffect(() => {
    getNotificationState().then(setState);
  }, []);

  const toggle = async (on: boolean) => {
    if (on) {
      const s = await enableNotifications();
      setState(s);
      if (s === "denied") {
        Alert.alert(
          "Notificações bloqueadas",
          "Para receber avisos, permita as notificações do Eu me treino nas configurações do celular.",
          [
            { text: "Agora não", style: "cancel" },
            { text: "Abrir configurações", onPress: () => Linking.openSettings() },
          ],
        );
      }
    } else {
      await disableNotifications();
      setState("off");
    }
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
          <Text style={styles.headerTitle}>Avisos</Text>
        </View>

        <View style={styles.settings}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.settingsTitle}>Notificações no celular</Text>
            <Text style={styles.settingsText}>
              {state === "denied"
                ? "Bloqueadas nas configurações do celular."
                : "Comentários, respostas e curtidas nos seus tópicos. Podem chegar com alguns minutos ou horas de atraso."}
            </Text>
          </View>
          <Switch
            value={state === "on"}
            onValueChange={toggle}
            disabled={state === null}
            trackColor={{ true: Colors.primary, false: Colors.border }}
            thumbColor={Colors.card}
            accessibilityLabel="Notificações no celular"
          />
        </View>

        {loading ? <ActivityIndicator color={Colors.secondary} style={{ marginTop: 32 }} /> : null}
        {error ? <Text style={styles.empty}>{error}</Text> : null}
        {!loading && !error && items.length === 0 ? (
          <View style={styles.emptyBox}>
            <Icon name="bell" size={36} color={Colors.textMuted} strokeWidth={2} />
            <Text style={styles.emptyTitle}>Nenhum aviso ainda</Text>
            <Text style={styles.empty}>Quando comentarem, responderem ou curtirem seus tópicos, aparece aqui.</Text>
          </View>
        ) : null}

        {items.map((n) => (
          <Pressable
            key={n.id}
            onPress={() => router.push({ pathname: "/community-post", params: { id: n.postId } })}
            style={({ pressed }) => [styles.item, !n.read && styles.itemUnread, pressed && { opacity: 0.8 }]}
            accessibilityRole="button"
          >
            <View>
              <AuthorAvatar author={n.actor} size={44} />
              <View style={styles.typeIcon}>
                <Icon
                  name={TYPE_ICON[n.type] ?? "bell"}
                  size={12}
                  color={n.type === "like_post" ? Colors.error : Colors.secondary}
                  strokeWidth={2.4}
                />
              </View>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.itemTitle}>{n.title}</Text>
              <Text style={styles.itemText} numberOfLines={2}>
                {n.text}
              </Text>
              <Text style={styles.itemTime}>{timeAgo(n.createdAt)}</Text>
            </View>
            {!n.read ? <View style={styles.dot} /> : null}
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { paddingHorizontal: 20, gap: 10 },
  header: { flexDirection: "row", alignItems: "center", gap: 16, marginBottom: 6 },
  headerTitle: { fontFamily: "Rubik_700Bold", fontSize: 22, color: Colors.text },
  settings: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 16,
    borderRadius: 20,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 6,
  },
  settingsTitle: { fontFamily: "Rubik_700Bold", fontSize: 16, color: Colors.text },
  settingsText: { fontFamily: "Rubik_400Regular", fontSize: 13, color: Colors.textSecondary, lineHeight: 18 },
  emptyBox: { alignItems: "center", gap: 8, paddingVertical: 40 },
  emptyTitle: { fontFamily: "Rubik_700Bold", fontSize: 18, color: Colors.text },
  empty: { fontFamily: "Rubik_400Regular", fontSize: 15, color: Colors.textSecondary, textAlign: "center" },
  item: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 18 },
  itemUnread: { backgroundColor: Colors.cobaltSoft },
  typeIcon: {
    position: "absolute",
    right: -4,
    bottom: -4,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  itemTitle: { fontFamily: "Rubik_600SemiBold", fontSize: 15, color: Colors.text },
  itemText: { fontFamily: "Rubik_400Regular", fontSize: 14, color: Colors.textSecondary },
  itemTime: { fontFamily: "Rubik_400Regular", fontSize: 12, color: Colors.textMuted },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: Colors.secondary },
});
