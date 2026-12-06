import React, { useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Colors from "@/constants/colors";
import Icon, { type IconName } from "@/components/Icon";
import PostCard from "@/components/community/PostCard";
import Bell from "@/components/community/Bell";
import { PrimaryButton } from "@/components/ui/Buttons";
import { useApp } from "@/contexts/AppContext";
import { useCommunityFeed } from "@/hooks/useCommunity";
import { setEditingPost } from "@/lib/community";
import { CATEGORIES, RULES_TEXT } from "@/shared/community";

export default function CommunityScreen() {
  const insets = useSafeAreaInsets();
  const { logout } = useApp();
  const [category, setCategory] = useState<string | null>(null);
  const [sort, setSort] = useState<"recent" | "hot">("recent");
  const [accepting, setAccepting] = useState(false);
  const feed = useCommunityFeed(category, sort);
  const top = Platform.OS === "web" ? 67 : insets.top + 12;

  if (feed.needsLogin) {
    return (
      <View style={[styles.container, styles.center, { paddingTop: top }]}>
        <View style={[styles.iconCircle, { backgroundColor: Colors.limeSoft }]}>
          <Icon name="lock" size={26} color={Colors.text} strokeWidth={2.2} />
        </View>
        <Text style={styles.bigTitle}>Entre de novo para usar a comunidade</Text>
        <Text style={styles.text}>Por segurança, a comunidade precisa de um login novo nesta versão do app.</Text>
        <PrimaryButton
          label="Entrar de novo"
          onPress={async () => {
            await logout();
            router.replace("/(auth)/login");
          }}
          style={{ alignSelf: "stretch" }}
        />
      </View>
    );
  }

  if (feed.isLoading && !feed.me) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator color={Colors.secondary} />
      </View>
    );
  }

  // Primeira entrada: regras da comunidade
  if (feed.me && !feed.me.accepted) {
    return (
      <ScrollView
        style={styles.container}
        contentContainerStyle={{ padding: 20, paddingTop: top, paddingBottom: insets.bottom + 110, gap: 16 }}
      >
        <View style={[styles.iconCircle, { backgroundColor: Colors.cobaltSoft }]}>
          <Icon name="chat" size={28} color={Colors.secondary} strokeWidth={2.2} />
        </View>
        <Text style={styles.bigTitle}>Bem-vindo à comunidade</Text>
        <Text style={styles.text}>
          Um lugar para trocar experiências sobre treino, alimentação, emagrecimento e saúde. Antes de participar, leia
          as regras:
        </Text>
        <View style={styles.rules}>
          {RULES_TEXT.map((r, i) => (
            <View key={i} style={styles.rule}>
              <Text style={styles.ruleNum}>{i + 1}</Text>
              <Text style={styles.ruleText}>{r}</Text>
            </View>
          ))}
        </View>
        <Text style={styles.small}>
          Conteúdo com 3 denúncias fica oculto até a moderação revisar. Quem desrespeita as regras pode ser suspenso.
        </Text>
        <PrimaryButton
          label="Aceito as regras"
          loading={accepting}
          onPress={async () => {
            setAccepting(true);
            try {
              await feed.accept();
            } finally {
              setAccepting(false);
            }
          }}
        />
      </ScrollView>
    );
  }

  const header = (
    <View style={{ gap: 12, marginBottom: 12 }}>
      <View style={styles.titleRow}>
        <Text style={styles.title}>Comunidade</Text>
        <View style={{ flex: 1 }} />
        {feed.me?.isAdmin ? (
          <Pressable
            onPress={() => router.push("/community-admin")}
            style={styles.adminBtn}
            accessibilityRole="button"
            accessibilityLabel="Moderação"
          >
            <Icon name="shield" size={20} color={Colors.text} strokeWidth={2.2} />
            <Text style={styles.adminText}>Moderação</Text>
          </Pressable>
        ) : null}
        <Bell />
      </View>
      {feed.me?.banned ? (
        <View style={styles.banned}>
          <Icon name="ban" size={18} color={Colors.error} strokeWidth={2.2} />
          <Text style={styles.bannedText}>Sua conta está suspensa na comunidade. Você ainda pode ler os tópicos.</Text>
        </View>
      ) : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 20 }}>
        <Chip label="Todos" active={!category} onPress={() => setCategory(null)} />
        {CATEGORIES.map((c) => (
          <Chip
            key={c.id}
            label={c.label}
            icon={c.icon as IconName}
            active={category === c.id}
            onPress={() => setCategory(category === c.id ? null : c.id)}
          />
        ))}
      </ScrollView>
      <View style={styles.segment}>
        {(["recent", "hot"] as const).map((s) => (
          <Pressable
            key={s}
            onPress={() => setSort(s)}
            style={[styles.segmentItem, sort === s && styles.segmentActive]}
            accessibilityRole="tab"
            accessibilityState={{ selected: sort === s }}
          >
            <Text style={[styles.segmentText, sort === s && styles.segmentTextActive]}>
              {s === "recent" ? "Recentes" : "Em alta"}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );

  return (
    <View style={styles.container}>
      <FlatList
        data={feed.items}
        keyExtractor={(p) => p.id}
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: top, paddingBottom: insets.bottom + 170, gap: 12 }}
        ListHeaderComponent={header}
        renderItem={({ item }) => (
          <PostCard
            post={item}
            onPress={() => router.push({ pathname: "/community-post", params: { id: item.id } })}
            onLike={() => (feed.me?.banned ? undefined : feed.toggleLike(item))}
          />
        )}
        ListEmptyComponent={
          feed.isLoading ? (
            <ActivityIndicator color={Colors.secondary} style={{ marginTop: 40 }} />
          ) : (
            <View style={styles.empty}>
              <Icon name="chat" size={36} color={Colors.textMuted} strokeWidth={2} />
              <Text style={styles.emptyTitle}>{feed.error ? "Sem conexão" : "Nenhum tópico ainda"}</Text>
              <Text style={styles.text}>
                {feed.error ?? (category ? "Seja o primeiro a puxar assunto nesta categoria." : "Seja o primeiro a puxar assunto.")}
              </Text>
            </View>
          )
        }
        ListFooterComponent={feed.isLoadingMore ? <ActivityIndicator color={Colors.secondary} /> : null}
        onEndReached={feed.loadMore}
        onEndReachedThreshold={0.4}
        refreshControl={<RefreshControl refreshing={feed.isRefreshing} onRefresh={feed.reload} tintColor={Colors.secondary} />}
        showsVerticalScrollIndicator={false}
      />

      {!feed.me?.banned ? (
        <Pressable
          onPress={() => {
            setEditingPost(null);
            router.push({ pathname: "/community-new", params: category ? { category } : {} });
          }}
          style={({ pressed }) => [styles.fab, { bottom: insets.bottom + 90 }, pressed && { opacity: 0.85 }]}
          accessibilityRole="button"
          accessibilityLabel="Novo tópico"
        >
          <Icon name="plus" size={22} color={Colors.primary} strokeWidth={2.6} />
          <Text style={styles.fabText}>Novo tópico</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function Chip({ label, icon, active, onPress }: { label: string; icon?: IconName; active: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, active && styles.chipActive]}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
    >
      {icon ? <Icon name={icon} size={16} color={active ? Colors.onPrimary : Colors.text} strokeWidth={2.2} /> : null}
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  center: { alignItems: "center", justifyContent: "center", padding: 24, gap: 14 },
  iconCircle: { width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center" },
  bigTitle: { fontFamily: "Rubik_800ExtraBold", fontSize: 26, color: Colors.text },
  text: { fontFamily: "Rubik_400Regular", fontSize: 15, color: Colors.textSecondary, lineHeight: 21 },
  small: { fontFamily: "Rubik_400Regular", fontSize: 13, color: Colors.textSecondary },
  rules: { gap: 12, padding: 16, borderRadius: 20, backgroundColor: Colors.card, borderWidth: 1, borderColor: Colors.border },
  rule: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  ruleNum: {
    width: 26,
    height: 26,
    borderRadius: 13,
    textAlign: "center",
    lineHeight: 26,
    overflow: "hidden",
    backgroundColor: Colors.primary,
    fontFamily: "Rubik_700Bold",
    fontSize: 14,
    color: Colors.onPrimary,
  },
  ruleText: { flex: 1, fontFamily: "Rubik_500Medium", fontSize: 15, color: Colors.text, lineHeight: 21 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { fontFamily: "Rubik_800ExtraBold", fontSize: 32, color: Colors.text, flexShrink: 1 },
  adminBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    minHeight: 40,
    borderRadius: 20,
    backgroundColor: Colors.primaryLight,
  },
  adminText: { fontFamily: "Rubik_600SemiBold", fontSize: 14, color: Colors.text },
  banned: { flexDirection: "row", gap: 8, alignItems: "center", padding: 12, borderRadius: 14, backgroundColor: "#FBE9EA" },
  bannedText: { flex: 1, fontFamily: "Rubik_500Medium", fontSize: 14, color: Colors.text },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    minHeight: 38,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
  },
  chipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipText: { fontFamily: "Rubik_500Medium", fontSize: 14, color: Colors.text },
  chipTextActive: { fontFamily: "Rubik_700Bold", color: Colors.onPrimary },
  segment: { flexDirection: "row", padding: 4, borderRadius: 16, backgroundColor: Colors.backgroundLight },
  segmentItem: { flex: 1, minHeight: 36, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  segmentActive: { backgroundColor: Colors.card },
  segmentText: { fontFamily: "Rubik_500Medium", fontSize: 14, color: Colors.textSecondary },
  segmentTextActive: { fontFamily: "Rubik_700Bold", color: Colors.text },
  empty: { alignItems: "center", gap: 8, paddingVertical: 48 },
  emptyTitle: { fontFamily: "Rubik_700Bold", fontSize: 18, color: Colors.text },
  fab: {
    position: "absolute",
    right: 20,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 18,
    height: 52,
    borderRadius: 26,
    backgroundColor: Colors.heroDark,
    elevation: 4,
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
  },
  fabText: { fontFamily: "Rubik_700Bold", fontSize: 16, color: "#FFFFFF" },
});
