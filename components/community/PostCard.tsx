import React, { memo } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import Colors from "@/constants/colors";
import Icon, { type IconName } from "@/components/Icon";
import AuthorAvatar from "@/components/community/AuthorAvatar";
import { CATEGORIES, categoryLabel, timeAgo } from "@/shared/community";
import type { FeedPost } from "@/lib/community";

interface Props {
  post: FeedPost;
  onPress: () => void;
  onLike: () => void;
}

// Cartão de tópico no feed: autor, categoria, título, trecho, miniatura, curtidas e comentários
function PostCard({ post, onPress, onLike }: Props) {
  const cat = CATEGORIES.find((c) => c.id === post.category);
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]}
      accessibilityRole="button"
      accessibilityLabel={`${post.title}, por ${post.author.name}. ${post.commentCount} comentários`}
    >
      <View style={styles.head}>
        <AuthorAvatar author={post.author} size={36} />
        <View style={{ flex: 1 }}>
          <Text style={styles.author} numberOfLines={1}>
            {post.author.name}
            {post.isMine ? " (você)" : ""}
          </Text>
          <Text style={styles.meta}>
            Nível {post.author.level} · {timeAgo(post.createdAt)}
          </Text>
        </View>
        <View style={styles.cat}>
          {cat ? <Icon name={cat.icon as IconName} size={14} color={Colors.secondary} strokeWidth={2.2} /> : null}
          <Text style={styles.catText}>{categoryLabel(post.category)}</Text>
        </View>
      </View>

      {post.status === "hidden" ? (
        <View style={styles.review}>
          <Icon name="eye-off" size={16} color={Colors.warning} strokeWidth={2.2} />
          <Text style={styles.reviewText}>Em revisão: só você vê este tópico até a moderação</Text>
        </View>
      ) : null}

      <View style={styles.body}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={styles.title} numberOfLines={2}>
            {post.title}
          </Text>
          <Text style={styles.excerpt} numberOfLines={3}>
            {post.excerpt}
          </Text>
        </View>
        {post.thumb ? <Image source={{ uri: post.thumb }} style={styles.thumb} /> : null}
      </View>

      <View style={styles.actions}>
        <Pressable
          onPress={onLike}
          hitSlop={10}
          style={styles.action}
          accessibilityRole="button"
          accessibilityLabel={post.likedByMe ? "Descurtir" : "Curtir"}
          accessibilityState={{ selected: post.likedByMe }}
        >
          <Icon
            name={post.likedByMe ? "heart-filled" : "heart"}
            size={20}
            color={post.likedByMe ? Colors.error : Colors.textSecondary}
            strokeWidth={2}
          />
          <Text style={styles.actionText}>{post.likeCount}</Text>
        </Pressable>
        <View style={styles.action}>
          <Icon name="chat" size={20} color={Colors.textSecondary} strokeWidth={2} />
          <Text style={styles.actionText}>{post.commentCount}</Text>
        </View>
      </View>
    </Pressable>
  );
}

export default memo(PostCard);

const styles = StyleSheet.create({
  card: {
    padding: 16,
    gap: 12,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
  },
  head: { flexDirection: "row", alignItems: "center", gap: 10 },
  author: { fontFamily: "Rubik_700Bold", fontSize: 15, color: Colors.text },
  meta: { fontFamily: "Rubik_400Regular", fontSize: 12, color: Colors.textSecondary },
  cat: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: Colors.cobaltSoft,
    maxWidth: 150,
  },
  catText: { fontFamily: "Rubik_500Medium", fontSize: 12, color: Colors.secondary, flexShrink: 1 },
  review: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    padding: 8,
    borderRadius: 12,
    backgroundColor: "#FFF4E0",
  },
  reviewText: { fontFamily: "Rubik_500Medium", fontSize: 13, color: Colors.text, flex: 1 },
  body: { flexDirection: "row", gap: 12 },
  title: { fontFamily: "Rubik_700Bold", fontSize: 17, color: Colors.text },
  excerpt: { fontFamily: "Rubik_400Regular", fontSize: 14, color: Colors.textSecondary, lineHeight: 20 },
  thumb: { width: 76, height: 76, borderRadius: 14, backgroundColor: Colors.backgroundLight },
  actions: { flexDirection: "row", gap: 20 },
  action: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 28 },
  actionText: { fontFamily: "Rubik_500Medium", fontSize: 14, color: Colors.textSecondary },
});
