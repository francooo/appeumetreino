import React, { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import Colors from "@/constants/colors";
import Icon, { type IconName } from "@/components/Icon";
import AuthorAvatar from "@/components/community/AuthorAvatar";
import { PrimaryButton } from "@/components/ui/Buttons";
import { BackButton } from "@/components/ui/Layout";
import { apiErrorMessage } from "@/hooks/useActivity";
import { apiRequest, isAuthError } from "@/lib/query-client";
import { maybeAskNotifications } from "@/lib/notifications";
import { setEditingPost, type CommunityComment, type CommunityMe, type PostDetail } from "@/lib/community";
import { CANETAS_NOTICE, CATEGORIES, LIMITS, REPORT_REASONS, SALE_MESSAGE, categoryLabel, flagSale, timeAgo } from "@/shared/community";

type Target = { type: "post" | "comment"; id: string; isMine: boolean; canDelete: boolean; authorName: string };

export default function CommunityPostScreen() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [post, setPost] = useState<PostDetail | null>(null);
  const [comments, setComments] = useState<CommunityComment[]>([]);
  const [me, setMe] = useState<CommunityMe | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<{ id: string; name: string } | null>(null);
  const [sending, setSending] = useState(false);
  const [menu, setMenu] = useState<Target | null>(null);
  const [report, setReport] = useState<Target | null>(null);
  const [zoom, setZoom] = useState(false);
  const inputRef = useRef<TextInput>(null);
  const scrollRef = useRef<ScrollView>(null);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const [detail, m] = await Promise.all([
        apiRequest("GET", `/api/community/posts/${id}`).then((r) => r.json()),
        apiRequest("GET", "/api/community/me").then((r) => r.json()),
      ]);
      setPost(detail.post);
      setComments(detail.comments);
      setMe(m);
      setNotFound(null);
    } catch (e) {
      if (isAuthError(e)) setNotFound("Entre de novo pela aba Comunidade.");
      else if (String((e as any)?.message || "").startsWith("404")) setNotFound("Este tópico foi removido ou não está disponível.");
      else setNotFound("Não foi possível carregar o tópico. Verifique sua conexão.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const canWrite = !!me && me.accepted && !me.banned;

  // Curtida otimista no tópico ou num comentário
  const like = async (type: "post" | "comment", targetId: string, liked: boolean, count: number) => {
    if (!canWrite) return;
    const apply = (l: boolean, n: number) => {
      if (type === "post") setPost((p) => (p ? { ...p, likedByMe: l, likeCount: n } : p));
      else
        setComments((list) =>
          list.map((c) => ({
            ...(c.id === targetId ? { ...c, likedByMe: l, likeCount: n } : c),
            replies: c.replies?.map((r) => (r.id === targetId ? { ...r, likedByMe: l, likeCount: n } : r)),
          })),
        );
    };
    apply(!liked, count + (liked ? -1 : 1));
    try {
      const res = await apiRequest(liked ? "DELETE" : "POST", `/api/community/${type === "post" ? "posts" : "comments"}/${targetId}/like`);
      const out = await res.json();
      apply(out.liked, out.likeCount);
    } catch {
      apply(liked, count);
    }
  };

  const send = async () => {
    const body = text.trim();
    if (!body || sending || !post) return;
    const flag = flagSale(body);
    if (flag) {
      Alert.alert("Não dá para enviar", SALE_MESSAGE[flag]);
      return;
    }
    setSending(true);
    try {
      await apiRequest("POST", `/api/community/posts/${post.id}/comments`, { body, parentId: replyTo?.id });
      setText("");
      const wasReply = !!replyTo;
      setReplyTo(null);
      await load();
      maybeAskNotifications();
      if (!wasReply) setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 150);
    } catch (e) {
      Alert.alert("Não foi possível enviar", apiErrorMessage(e, "Verifique sua conexão e tente de novo."));
    } finally {
      setSending(false);
    }
  };

  const startReply = (c: CommunityComment) => {
    setReplyTo({ id: c.parentId ?? c.id, name: c.author.name });
    setTimeout(() => inputRef.current?.focus(), 50);
  };

  const remove = (t: Target) => {
    Alert.alert(t.type === "post" ? "Excluir tópico" : "Excluir comentário", "Essa ação não pode ser desfeita.", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Excluir",
        style: "destructive",
        onPress: async () => {
          try {
            await apiRequest("DELETE", `/api/community/${t.type === "post" ? "posts" : "comments"}/${t.id}`);
            if (t.type === "post") router.back();
            else load();
          } catch (e) {
            Alert.alert("Erro", apiErrorMessage(e, "Não foi possível excluir."));
          }
        },
      },
    ]);
  };

  const block = (t: Target) => {
    Alert.alert(
      `Bloquear ${t.authorName}?`,
      "Vocês deixam de ver os tópicos e comentários um do outro. Dá para desbloquear em Perfil > Usuários bloqueados.",
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Bloquear",
          style: "destructive",
          onPress: async () => {
            try {
              await apiRequest("POST", "/api/community/blocks", { targetType: t.type, targetId: t.id });
              if (t.type === "post") router.back();
              else load();
            } catch (e) {
              Alert.alert("Erro", apiErrorMessage(e, "Não foi possível bloquear."));
            }
          },
        },
      ],
    );
  };

  if (loading && !post) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator color={Colors.secondary} />
      </View>
    );
  }

  if (!post) {
    return (
      <View style={[styles.container, { paddingTop: insets.top + 12, paddingHorizontal: 20 }]}>
        <BackButton onPress={() => router.back()} shape="square" />
        <View style={[styles.center, { flex: 1, gap: 10 }]}>
          <Icon name="chat" size={36} color={Colors.textMuted} strokeWidth={2} />
          <Text style={styles.emptyText}>{notFound}</Text>
        </View>
      </View>
    );
  }

  const cat = CATEGORIES.find((c) => c.id === post.category);
  const postTarget: Target = { type: "post", id: post.id, isMine: post.isMine, canDelete: post.canDelete, authorName: post.author.name };

  const renderComment = (c: CommunityComment, isReply: boolean) => (
    <View key={c.id} style={[styles.comment, isReply && styles.reply]}>
      <AuthorAvatar author={c.author} size={isReply ? 28 : 34} />
      <View style={{ flex: 1, gap: 4 }}>
        {c.removed ? (
          <Text style={styles.removed}>Comentário removido</Text>
        ) : (
          <>
            <View style={styles.commentHead}>
              <Text style={styles.commentAuthor} numberOfLines={1}>
                {c.author.name}
                {c.isMine ? " (você)" : ""}
              </Text>
              <Text style={styles.commentMeta}>
                Nv {c.author.level} · {timeAgo(c.createdAt)}
                {c.editedAt ? " · editado" : ""}
              </Text>
            </View>
            {c.status === "hidden" ? <Text style={styles.reviewSmall}>Em revisão pela moderação</Text> : null}
            <Text style={styles.commentBody}>{c.body}</Text>
            <View style={styles.commentActions}>
              <Pressable
                onPress={() => like("comment", c.id, c.likedByMe, c.likeCount)}
                hitSlop={8}
                style={styles.smallAction}
                accessibilityRole="button"
                accessibilityLabel={c.likedByMe ? "Descurtir comentário" : "Curtir comentário"}
              >
                <Icon name={c.likedByMe ? "heart-filled" : "heart"} size={16} color={c.likedByMe ? Colors.error : Colors.textSecondary} strokeWidth={2} />
                <Text style={styles.smallActionText}>{c.likeCount || ""}</Text>
              </Pressable>
              {canWrite ? (
                <Pressable onPress={() => startReply(c)} hitSlop={8} style={styles.smallAction} accessibilityRole="button">
                  <Icon name="reply" size={16} color={Colors.textSecondary} strokeWidth={2} />
                  <Text style={styles.smallActionText}>Responder</Text>
                </Pressable>
              ) : null}
              <Pressable
                onPress={() => setMenu({ type: "comment", id: c.id, isMine: c.isMine, canDelete: c.canDelete, authorName: c.author.name })}
                hitSlop={8}
                style={styles.smallAction}
                accessibilityRole="button"
                accessibilityLabel="Mais opções do comentário"
              >
                <Icon name="more" size={18} color={Colors.textSecondary} strokeWidth={2.4} />
              </Pressable>
            </View>
          </>
        )}
      </View>
    </View>
  );

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.container}>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[styles.content, { paddingTop: Platform.OS === "web" ? 67 : insets.top + 12 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <BackButton onPress={() => router.back()} shape="square" />
          <View style={styles.cat}>
            {cat ? <Icon name={cat.icon as IconName} size={14} color={Colors.secondary} strokeWidth={2.2} /> : null}
            <Text style={styles.catText}>{categoryLabel(post.category)}</Text>
          </View>
          <View style={{ flex: 1 }} />
          <Pressable onPress={() => setMenu(postTarget)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Mais opções do tópico" style={styles.moreBtn}>
            <Icon name="more" size={24} color={Colors.text} strokeWidth={2.4} />
          </Pressable>
        </View>

        <View style={styles.authorRow}>
          <AuthorAvatar author={post.author} size={42} />
          <View style={{ flex: 1 }}>
            <Text style={styles.author}>
              {post.author.name}
              {post.isMine ? " (você)" : ""}
            </Text>
            <Text style={styles.meta}>
              Nível {post.author.level} · {timeAgo(post.createdAt)}
              {post.editedAt ? " · editado" : ""}
            </Text>
          </View>
        </View>

        {post.status === "hidden" ? (
          <View style={styles.notice}>
            <Icon name="eye-off" size={18} color={Colors.warning} strokeWidth={2.2} />
            <Text style={styles.noticeText}>Em revisão: este tópico recebeu denúncias e está oculto até a moderação revisar.</Text>
          </View>
        ) : null}

        <Text style={styles.title}>{post.title}</Text>
        <Text style={styles.body}>{post.body}</Text>
        {post.photo ? (
          <Pressable onPress={() => setZoom(true)} accessibilityRole="imagebutton" accessibilityLabel="Ampliar foto">
            <Image source={{ uri: post.photo }} style={styles.photo} resizeMode="cover" />
          </Pressable>
        ) : null}

        {post.category === "canetas" ? (
          <View style={styles.notice}>
            <Icon name="info" size={18} color={Colors.warning} strokeWidth={2.2} />
            <Text style={styles.noticeText}>{CANETAS_NOTICE}</Text>
          </View>
        ) : null}

        <View style={styles.postActions}>
          <Pressable
            onPress={() => like("post", post.id, post.likedByMe, post.likeCount)}
            hitSlop={8}
            style={styles.action}
            accessibilityRole="button"
            accessibilityLabel={post.likedByMe ? "Descurtir" : "Curtir"}
          >
            <Icon name={post.likedByMe ? "heart-filled" : "heart"} size={22} color={post.likedByMe ? Colors.error : Colors.text} strokeWidth={2} />
            <Text style={styles.actionText}>
              {post.likeCount} {post.likeCount === 1 ? "curtida" : "curtidas"}
            </Text>
          </Pressable>
          <View style={styles.action}>
            <Icon name="chat" size={22} color={Colors.text} strokeWidth={2} />
            <Text style={styles.actionText}>
              {post.commentCount} {post.commentCount === 1 ? "comentário" : "comentários"}
            </Text>
          </View>
        </View>

        <View style={{ gap: 4 }}>
          {comments.length === 0 ? <Text style={styles.emptyText}>Nenhum comentário ainda. Comece a conversa!</Text> : null}
          {comments.map((c) => (
            <View key={c.id}>
              {renderComment(c, false)}
              {c.replies?.map((r) => renderComment(r, true))}
            </View>
          ))}
        </View>
      </ScrollView>

      {/* Campo de comentário fixo */}
      {canWrite && post.status === "visible" ? (
        <View style={[styles.composer, { paddingBottom: insets.bottom + 8 }]}>
          {replyTo ? (
            <View style={styles.replying}>
              <Text style={styles.replyingText} numberOfLines={1}>
                Respondendo a {replyTo.name}
              </Text>
              <Pressable onPress={() => setReplyTo(null)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Cancelar resposta">
                <Icon name="close" size={18} color={Colors.textSecondary} strokeWidth={2.4} />
              </Pressable>
            </View>
          ) : null}
          <View style={styles.composerRow}>
            <TextInput
              ref={inputRef}
              value={text}
              onChangeText={setText}
              placeholder={replyTo ? "Escreva sua resposta" : "Escreva um comentário"}
              placeholderTextColor={Colors.textMuted}
              maxLength={LIMITS.commentMax}
              multiline
              style={styles.composerInput}
            />
            <Pressable
              onPress={send}
              disabled={!text.trim() || sending}
              style={[styles.sendBtn, (!text.trim() || sending) && { opacity: 0.4 }]}
              accessibilityRole="button"
              accessibilityLabel="Enviar"
            >
              {sending ? <ActivityIndicator color={Colors.primary} /> : <Icon name="send" size={20} color={Colors.primary} strokeWidth={2.4} />}
            </Pressable>
          </View>
        </View>
      ) : me?.banned ? (
        <View style={[styles.composer, { paddingBottom: insets.bottom + 12 }]}>
          <Text style={styles.emptyText}>Sua conta está suspensa na comunidade.</Text>
        </View>
      ) : null}

      {/* Menu ⋯ */}
      <Modal visible={!!menu} transparent animationType="fade" onRequestClose={() => setMenu(null)}>
        <Pressable style={styles.backdrop} onPress={() => setMenu(null)}>
          <Pressable style={[styles.sheet, { paddingBottom: insets.bottom + 24 }]} onPress={() => {}}>
            {menu?.isMine && menu.type === "post" && post.canEdit ? (
              <MenuItem
                icon="edit"
                label="Editar tópico"
                onPress={() => {
                  setMenu(null);
                  setEditingPost(post);
                  router.push({ pathname: "/community-new", params: { mode: "edit" } });
                }}
              />
            ) : null}
            {menu?.canDelete ? (
              <MenuItem
                icon="trash"
                label={menu.type === "post" ? "Excluir tópico" : "Excluir comentário"}
                danger
                onPress={() => {
                  const t = menu;
                  setMenu(null);
                  remove(t);
                }}
              />
            ) : null}
            {menu && !menu.isMine ? (
              <>
                <MenuItem
                  icon="flag"
                  label="Denunciar"
                  onPress={() => {
                    const t = menu;
                    setMenu(null);
                    setReport(t);
                  }}
                />
                <MenuItem
                  icon="ban"
                  label={`Bloquear ${menu.authorName}`}
                  danger
                  onPress={() => {
                    const t = menu;
                    setMenu(null);
                    block(t);
                  }}
                />
              </>
            ) : null}
            <MenuItem icon="close" label="Cancelar" onPress={() => setMenu(null)} />
          </Pressable>
        </Pressable>
      </Modal>

      <ReportSheet target={report} onClose={() => setReport(null)} bottom={insets.bottom} />

      {/* Foto ampliada */}
      <Modal visible={zoom} transparent animationType="fade" onRequestClose={() => setZoom(false)}>
        <Pressable style={styles.zoom} onPress={() => setZoom(false)} accessibilityLabel="Fechar foto">
          {post.photo ? <Image source={{ uri: post.photo }} style={{ width: "100%", height: "80%" }} resizeMode="contain" /> : null}
        </Pressable>
      </Modal>
    </KeyboardAvoidingView>
  );
}

function MenuItem({ icon, label, onPress, danger }: { icon: IconName; label: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.menuItem, pressed && { opacity: 0.6 }]} accessibilityRole="button">
      <Icon name={icon} size={22} color={danger ? Colors.error : Colors.text} strokeWidth={2} />
      <Text style={[styles.menuText, danger && { color: Colors.error }]}>{label}</Text>
    </Pressable>
  );
}

function ReportSheet({ target, onClose, bottom }: { target: Target | null; onClose: () => void; bottom: number }) {
  const [reason, setReason] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);

  const close = () => {
    setReason(null);
    setNote("");
    onClose();
  };

  const submit = async () => {
    if (!target || !reason) return;
    setSending(true);
    try {
      await apiRequest("POST", "/api/community/report", { targetType: target.type, targetId: target.id, reason, note });
      close();
      Alert.alert("Denúncia enviada", "Obrigado. A moderação vai revisar. Se quiser, você também pode bloquear o autor.");
    } catch (e) {
      Alert.alert("Erro", apiErrorMessage(e, "Não foi possível enviar a denúncia."));
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal visible={!!target} transparent animationType="slide" onRequestClose={close}>
      <Pressable style={styles.backdrop} onPress={close}>
        <Pressable style={[styles.sheet, { paddingBottom: bottom + 24, gap: 10 }]} onPress={() => {}}>
          <Text style={styles.sheetTitle}>Por que você está denunciando?</Text>
          {REPORT_REASONS.map((r) => (
            <Pressable
              key={r.id}
              onPress={() => setReason(r.id)}
              style={[styles.reason, reason === r.id && styles.reasonActive]}
              accessibilityRole="radio"
              accessibilityState={{ selected: reason === r.id }}
            >
              <View style={[styles.radio, reason === r.id && styles.radioOn]} />
              <Text style={styles.reasonText}>{r.label}</Text>
            </Pressable>
          ))}
          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder="Detalhes (opcional)"
            placeholderTextColor={Colors.textMuted}
            maxLength={LIMITS.reportNoteMax}
            style={styles.noteInput}
          />
          <PrimaryButton label="Enviar denúncia" trailingIcon={null} onPress={submit} loading={sending} disabled={!reason} />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  center: { alignItems: "center", justifyContent: "center" },
  content: { paddingHorizontal: 20, paddingBottom: 24, gap: 14 },
  header: { flexDirection: "row", alignItems: "center", gap: 12 },
  moreBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  cat: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: Colors.cobaltSoft,
  },
  catText: { fontFamily: "Rubik_500Medium", fontSize: 13, color: Colors.secondary },
  authorRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  author: { fontFamily: "Rubik_700Bold", fontSize: 16, color: Colors.text },
  meta: { fontFamily: "Rubik_400Regular", fontSize: 13, color: Colors.textSecondary },
  title: { fontFamily: "Rubik_800ExtraBold", fontSize: 24, color: Colors.text },
  body: { fontFamily: "Rubik_400Regular", fontSize: 16, color: Colors.text, lineHeight: 24 },
  photo: { width: "100%", aspectRatio: 4 / 3, borderRadius: 18, backgroundColor: Colors.backgroundLight },
  notice: { flexDirection: "row", gap: 8, padding: 12, borderRadius: 14, backgroundColor: "#FFF4E0", alignItems: "flex-start" },
  noticeText: { flex: 1, fontFamily: "Rubik_500Medium", fontSize: 14, color: Colors.text, lineHeight: 20 },
  postActions: {
    flexDirection: "row",
    gap: 20,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: Colors.border,
  },
  action: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 32 },
  actionText: { fontFamily: "Rubik_500Medium", fontSize: 15, color: Colors.text },
  emptyText: { fontFamily: "Rubik_400Regular", fontSize: 15, color: Colors.textSecondary, textAlign: "center", paddingVertical: 12 },
  comment: { flexDirection: "row", gap: 10, paddingVertical: 10 },
  reply: { marginLeft: 44, paddingVertical: 6 },
  removed: { fontFamily: "Rubik_400Regular", fontStyle: "italic", fontSize: 14, color: Colors.textMuted, paddingVertical: 6 },
  commentHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  commentAuthor: { fontFamily: "Rubik_700Bold", fontSize: 14, color: Colors.text, flexShrink: 1 },
  commentMeta: { fontFamily: "Rubik_400Regular", fontSize: 12, color: Colors.textSecondary },
  reviewSmall: { fontFamily: "Rubik_500Medium", fontSize: 12, color: Colors.warning },
  commentBody: { fontFamily: "Rubik_400Regular", fontSize: 15, color: Colors.text, lineHeight: 21 },
  commentActions: { flexDirection: "row", alignItems: "center", gap: 18 },
  smallAction: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 28 },
  smallActionText: { fontFamily: "Rubik_500Medium", fontSize: 13, color: Colors.textSecondary },
  composer: {
    paddingHorizontal: 16,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    backgroundColor: Colors.card,
    gap: 6,
  },
  replying: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  replyingText: { flex: 1, fontFamily: "Rubik_500Medium", fontSize: 13, color: Colors.secondary },
  composerRow: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  composerInput: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 22,
    backgroundColor: Colors.backgroundLight,
    fontFamily: "Rubik_400Regular",
    fontSize: 15,
    color: Colors.text,
  },
  sendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: Colors.heroDark, alignItems: "center", justifyContent: "center" },
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(17,19,24,0.45)" },
  sheet: { padding: 20, borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: Colors.background },
  sheetTitle: { fontFamily: "Rubik_800ExtraBold", fontSize: 20, color: Colors.text, marginBottom: 4 },
  menuItem: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 56 },
  menuText: { fontFamily: "Rubik_500Medium", fontSize: 17, color: Colors.text },
  reason: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    minHeight: 52,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
  },
  reasonActive: { borderColor: Colors.secondary, borderWidth: 2 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: Colors.border },
  radioOn: { borderColor: Colors.secondary, borderWidth: 6 },
  reasonText: { flex: 1, fontFamily: "Rubik_500Medium", fontSize: 15, color: Colors.text },
  noteInput: {
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.inputBorder,
    backgroundColor: Colors.inputBg,
    fontFamily: "Rubik_400Regular",
    fontSize: 15,
    color: Colors.text,
  },
  zoom: { flex: 1, backgroundColor: "rgba(0,0,0,0.92)", alignItems: "center", justifyContent: "center" },
});
