import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Colors from "@/constants/colors";
import Icon from "@/components/Icon";
import { BackButton } from "@/components/ui/Layout";
import { useApp } from "@/contexts/AppContext";
import { apiErrorMessage } from "@/hooks/useActivity";
import { apiRequest, isAuthError } from "@/lib/query-client";
import { setCachedPlan, type ChatMessage } from "@/lib/nutritionPlan";
import { DISCLAIMER } from "@/shared/mealplan";

const SUGGESTIONS = ["Trocar o jantar de hoje", "Não gosto de peixe", "Quero 4 refeições por dia", "Por que essa meta de calorias?"];

// Conversa com a assistente de nutrição: dúvidas e ajustes no plano (o servidor valida cada mudança)
export default function NutritionChatScreen() {
  const insets = useSafeAreaInsets();
  const { user } = useApp();
  const base = `/api/user/${user?.id}/nutrition`;
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const scroll = useRef<ScrollView>(null);

  const load = useCallback(async () => {
    try {
      const list = await apiRequest("GET", `${base}/chat`).then((r) => r.json());
      setMessages(list);
    } catch (e) {
      setError(isAuthError(e) ? "Sua sessão venceu. Entre de novo pelo Perfil." : "Não foi possível carregar a conversa.");
    } finally {
      setLoading(false);
    }
  }, [base]);

  useEffect(() => {
    load();
  }, [load]);

  const send = async (raw: string) => {
    const message = raw.trim();
    if (!message || sending) return;
    setSending(true);
    setError(null);
    setText("");
    const now = new Date().toISOString();
    setMessages((m) => [...m, { id: `tmp-${now}`, role: "user", content: message, action: null, createdAt: now }]);
    try {
      const j = await apiRequest("POST", `${base}/chat`, { message }).then((r) => r.json());
      setMessages((m) => [
        ...m,
        { id: `tmp-a-${now}`, role: "assistant", content: j.reply, action: j.applied, createdAt: new Date().toISOString() },
      ]);
      if (j.plan) setCachedPlan(j.plan);
    } catch (e) {
      setMessages((m) => m.filter((x) => x.id !== `tmp-${now}`));
      setText(message);
      setError(apiErrorMessage(e, "Não foi possível enviar. Verifique sua conexão."));
    } finally {
      setSending(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <View style={[styles.header, { paddingTop: Platform.OS === "web" ? 67 : insets.top + 12 }]}>
        <BackButton onPress={() => router.back()} shape="square" />
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Assistente de nutrição</Text>
          <Text style={styles.headerSub}>Inteligência artificial · não é nutricionista</Text>
        </View>
      </View>

      <ScrollView
        ref={scroll}
        contentContainerStyle={styles.list}
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
        keyboardShouldPersistTaps="handled"
      >
        {loading ? <ActivityIndicator color={Colors.secondary} style={{ marginTop: 40 }} /> : null}
        {!loading && messages.length === 0 ? (
          <View style={styles.bubbleAssistant}>
            <Text style={styles.bubbleText}>
              Oi! Posso explicar seu plano, tirar dúvidas e fazer ajustes: trocar um alimento, refazer um dia ou mudar o
              número de refeições. O que você quer?
            </Text>
          </View>
        ) : null}
        {messages.map((m) => (
          <View key={m.id} style={m.role === "user" ? styles.bubbleUser : styles.bubbleAssistant}>
            <Text style={[styles.bubbleText, m.role === "user" && { color: "#FFFFFF" }]}>{m.content}</Text>
            {m.action ? (
              <Pressable onPress={() => router.back()} style={styles.applied} accessibilityRole="button">
                <Icon name="check-circle" size={18} color={Colors.success} />
                <Text style={styles.appliedText}>Plano atualizado: {m.action.label}</Text>
              </Pressable>
            ) : null}
          </View>
        ))}
        {sending ? (
          <View style={styles.bubbleAssistant}>
            <ActivityIndicator color={Colors.secondary} />
          </View>
        ) : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Text style={styles.disclaimer}>{DISCLAIMER}</Text>
      </ScrollView>

      {messages.length < 2 && !loading ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.suggestions}>
          {SUGGESTIONS.map((s) => (
            <Pressable key={s} onPress={() => send(s)} style={styles.suggestion} disabled={sending} accessibilityRole="button">
              <Text style={styles.suggestionText}>{s}</Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}

      <View style={[styles.inputRow, { paddingBottom: Platform.OS === "web" ? 20 : insets.bottom + 10 }]}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Escreva para a assistente"
          placeholderTextColor={Colors.textMuted}
          style={styles.input}
          multiline
          maxLength={600}
          accessibilityLabel="Mensagem para a assistente"
        />
        <Pressable
          onPress={() => send(text)}
          disabled={!text.trim() || sending}
          style={[styles.sendBtn, (!text.trim() || sending) && { opacity: 0.4 }]}
          accessibilityRole="button"
          accessibilityLabel="Enviar"
        >
          <Icon name="send" size={22} color={Colors.text} />
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 20, paddingBottom: 10 },
  headerTitle: { fontFamily: "Rubik_700Bold", fontSize: 20, color: Colors.text },
  headerSub: { fontFamily: "Rubik_400Regular", fontSize: 12, color: Colors.textSecondary },
  list: { paddingHorizontal: 16, paddingVertical: 8, gap: 10 },
  bubbleAssistant: {
    alignSelf: "flex-start",
    maxWidth: "88%",
    padding: 14,
    borderRadius: 20,
    borderTopLeftRadius: 6,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 8,
  },
  bubbleUser: {
    alignSelf: "flex-end",
    maxWidth: "85%",
    padding: 14,
    borderRadius: 20,
    borderTopRightRadius: 6,
    backgroundColor: Colors.secondary,
  },
  bubbleText: { fontFamily: "Rubik_400Regular", fontSize: 15, color: Colors.text, lineHeight: 21 },
  applied: { flexDirection: "row", alignItems: "center", gap: 6 },
  appliedText: { flex: 1, fontFamily: "Rubik_600SemiBold", fontSize: 13, color: Colors.success },
  error: { fontFamily: "Rubik_500Medium", fontSize: 14, color: Colors.error, textAlign: "center" },
  disclaimer: { fontFamily: "Rubik_400Regular", fontSize: 11, color: Colors.textMuted, textAlign: "center", marginTop: 6 },
  suggestions: { gap: 8, paddingHorizontal: 16, paddingVertical: 8 },
  suggestion: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: Colors.limeSoft,
    borderWidth: 1,
    borderColor: Colors.primaryLight,
  },
  suggestionText: { fontFamily: "Rubik_500Medium", fontSize: 14, color: Colors.text },
  inputRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    backgroundColor: Colors.background,
  },
  input: {
    flex: 1,
    minHeight: 46,
    maxHeight: 120,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 23,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    fontFamily: "Rubik_400Regular",
    fontSize: 15,
    color: Colors.text,
  },
  sendBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: Colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
});
