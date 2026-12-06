import React, { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import Colors from "@/constants/colors";
import Icon from "@/components/Icon";
import { apiRequest } from "@/lib/query-client";
import { useApp } from "@/contexts/AppContext";

// Sininho com o número de avisos não lidos da comunidade. Atualiza toda vez que a tela ganha foco.
export default function Bell({ size = 44 }: { size?: number }) {
  const { user } = useApp();
  const [unread, setUnread] = useState(0);

  useFocusEffect(
    useCallback(() => {
      if (!user?.token) return;
      let alive = true;
      // since no futuro: não traz itens, só o total de não lidos
      const future = new Date(Date.now() + 60_000).toISOString();
      apiRequest("GET", `/api/community/notifications/new?since=${encodeURIComponent(future)}`)
        .then((r) => r.json())
        .then((j) => alive && setUnread(j.unread || 0))
        .catch(() => {});
      return () => {
        alive = false;
      };
    }, [user?.token]),
  );

  return (
    <Pressable
      onPress={() => router.push("/notifications")}
      style={({ pressed }) => [styles.btn, { width: size, height: size, borderRadius: size / 2 }, pressed && { opacity: 0.7 }]}
      accessibilityRole="button"
      accessibilityLabel={unread ? `Avisos, ${unread} não lidos` : "Avisos"}
    >
      <Icon name="bell" size={24} color={Colors.text} strokeWidth={2} />
      {unread > 0 ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{unread > 9 ? "9+" : unread}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  badge: {
    position: "absolute",
    top: -2,
    right: -2,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 10,
    backgroundColor: Colors.error,
    borderWidth: 2,
    borderColor: Colors.background,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: { fontFamily: "Rubik_700Bold", fontSize: 11, color: "#FFFFFF" },
});
