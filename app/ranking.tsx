import React, { useCallback, useState } from "react";
import { ActivityIndicator, Alert, Image, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Colors from "@/constants/colors";
import Icon from "@/components/Icon";
import TextField from "@/components/ui/TextField";
import { BackButton } from "@/components/ui/Layout";
import { PrimaryButton } from "@/components/ui/Buttons";
import { useApp } from "@/contexts/AppContext";
import { apiRequest, isAuthError } from "@/lib/query-client";
import { formatRelativeDay } from "@/lib/dates";

interface RankingRow {
  position: number;
  name: string;
  avatar: string | null;
  level: number;
  weekXp: number;
  activeDays: number;
  isMe: boolean;
}
interface Ranking {
  weekStart: string;
  resetsOn: string;
  participants: number;
  optedIn: boolean;
  top: RankingRow[];
  me: RankingRow | null;
}

const fmt = (n: number) => n.toLocaleString("pt-BR");
const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");

function Row({ r }: { r: RankingRow }) {
  return (
    <View style={[styles.row, r.isMe && styles.rowMe]}>
      <Text style={[styles.pos, r.position <= 3 && styles.posTop]}>{r.position}</Text>
      {r.avatar ? (
        <Image source={{ uri: r.avatar }} style={styles.avatar} />
      ) : (
        <View style={[styles.avatar, styles.avatarEmpty]}>
          <Text style={styles.avatarText}>{initials(r.name)}</Text>
        </View>
      )}
      <View style={{ flex: 1 }}>
        <Text style={styles.name} numberOfLines={1}>
          {r.name}
          {r.isMe ? " (você)" : ""}
        </Text>
        <Text style={styles.meta}>
          Nível {r.level} · {r.activeDays} {r.activeDays === 1 ? "dia ativo" : "dias ativos"}
        </Text>
      </View>
      <Text style={styles.xp}>{fmt(r.weekXp)} XP</Text>
    </View>
  );
}

export default function RankingScreen() {
  const insets = useSafeAreaInsets();
  const { user, updateCheckinSettings } = useApp();
  const [data, setData] = useState<Ranking | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [nick, setNick] = useState(user?.rankingName ?? "");

  const load = useCallback(async () => {
    try {
      const res = await apiRequest("GET", "/api/ranking/week");
      setData(await res.json());
    } catch (e) {
      Alert.alert(
        "Erro",
        isAuthError(e) ? "Entre de novo pela aba Atividade para ver o ranking." : "Não foi possível carregar o ranking.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const setOptIn = async (optIn: boolean) => {
    setSaving(true);
    try {
      await updateCheckinSettings(optIn ? { rankingOptIn: true, rankingName: nick.trim() || null } : { rankingOptIn: false });
      await load();
    } catch {
      Alert.alert("Erro", "Não foi possível salvar. Verifique sua conexão.");
    } finally {
      setSaving(false);
    }
  };

  const confirmLeave = () =>
    Alert.alert("Sair do ranking", "Seu nome deixa de aparecer para os outros participantes.", [
      { text: "Cancelar", style: "cancel" },
      { text: "Sair", style: "destructive", onPress: () => setOptIn(false) },
    ]);

  const firstName = (user?.name || "").trim().split(/\s+/);
  const defaultName = firstName.length > 1 ? `${firstName[0]} ${firstName[firstName.length - 1][0]?.toUpperCase()}.` : firstName[0] || "";
  const meOutsideTop = data?.me && data.me.position > data.top.length;

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: Platform.OS === "web" ? 67 : insets.top + 12, paddingBottom: insets.bottom + 32 },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <BackButton onPress={() => router.back()} shape="square" />
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Ranking da semana</Text>
            {data ? (
              <Text style={styles.headerSub}>
                Zera na segunda, {formatRelativeDay(data.resetsOn)} · {data.participants}{" "}
                {data.participants === 1 ? "participante" : "participantes"}
              </Text>
            ) : null}
          </View>
        </View>

        {loading && !data ? <ActivityIndicator color={Colors.secondary} style={{ marginTop: 40 }} /> : null}

        {data && !data.optedIn ? (
          <View style={styles.card}>
            <View style={[styles.iconCircle, { backgroundColor: Colors.cobaltSoft }]}>
              <Icon name="trophy" size={28} color={Colors.secondary} strokeWidth={2.2} />
            </View>
            <Text style={styles.cardTitle}>Participe do ranking</Text>
            <Text style={styles.text}>Os outros participantes vão ver só:</Text>
            <View style={{ gap: 6 }}>
              {["Seu apelido ou primeiro nome com a inicial", "Sua foto de perfil", "Seu nível e o XP da semana"].map((t) => (
                <View key={t} style={styles.bullet}>
                  <Icon name="check" size={18} color={Colors.success} strokeWidth={2.6} />
                  <Text style={styles.bulletText}>{t}</Text>
                </View>
              ))}
            </View>
            <Text style={styles.text}>Seu e-mail e as fotos dos check-ins nunca aparecem. Você pode sair quando quiser.</Text>
            <TextField
              icon="user"
              label="Apelido (opcional)"
              placeholder={defaultName}
              value={nick}
              onChangeText={setNick}
              maxLength={24}
            />
            <PrimaryButton label="Participar do ranking" trailingIcon={null} onPress={() => setOptIn(true)} loading={saving} disabled={saving} />
          </View>
        ) : null}

        {data && data.optedIn ? (
          <>
            <View style={{ gap: 8, marginTop: 8 }}>
              {data.top.map((r) => (
                <Row key={`${r.position}-${r.name}`} r={r} />
              ))}
            </View>
            {meOutsideTop && data.me ? (
              <View style={{ marginTop: 16 }}>
                <Text style={styles.text}>Sua posição</Text>
                <Row r={data.me} />
              </View>
            ) : null}
            <Pressable onPress={confirmLeave} style={styles.leave} accessibilityRole="button" disabled={saving}>
              <Text style={styles.leaveText}>Sair do ranking</Text>
            </Pressable>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { paddingHorizontal: 20 },
  header: { flexDirection: "row", alignItems: "center", gap: 16, marginBottom: 16 },
  headerTitle: { fontFamily: "Rubik_700Bold", fontSize: 22, color: Colors.text },
  headerSub: { fontFamily: "Rubik_400Regular", fontSize: 14, color: Colors.textSecondary },
  card: {
    padding: 20,
    gap: 12,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
  },
  iconCircle: { width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center" },
  cardTitle: { fontFamily: "Rubik_800ExtraBold", fontSize: 22, color: Colors.text },
  text: { fontFamily: "Rubik_400Regular", fontSize: 15, color: Colors.textSecondary },
  bullet: { flexDirection: "row", alignItems: "center", gap: 8 },
  bulletText: { fontFamily: "Rubik_500Medium", fontSize: 15, color: Colors.text, flex: 1 },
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
  rowMe: { borderColor: Colors.primary, borderWidth: 2, backgroundColor: "#F6FBE5" },
  pos: { width: 28, textAlign: "center", fontFamily: "Rubik_700Bold", fontSize: 17, color: Colors.textSecondary },
  posTop: { color: Colors.text, fontFamily: "Rubik_800ExtraBold" },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  avatarEmpty: { backgroundColor: Colors.cobaltSoft, alignItems: "center", justifyContent: "center" },
  avatarText: { fontFamily: "Rubik_700Bold", fontSize: 15, color: Colors.secondary },
  name: { fontFamily: "Rubik_700Bold", fontSize: 16, color: Colors.text },
  meta: { fontFamily: "Rubik_400Regular", fontSize: 13, color: Colors.textSecondary },
  xp: { fontFamily: "Rubik_800ExtraBold", fontSize: 16, color: Colors.text },
  leave: { minHeight: 52, alignItems: "center", justifyContent: "center", marginTop: 16 },
  leaveText: { fontFamily: "Rubik_600SemiBold", fontSize: 16, color: Colors.error },
});
