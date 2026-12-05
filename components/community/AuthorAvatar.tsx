import React from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import Colors from "@/constants/colors";
import { initials, type CommunityAuthor } from "@/lib/community";

// Foto de perfil do autor, ou as iniciais num círculo azul-claro
export default function AuthorAvatar({ author, size = 40 }: { author: CommunityAuthor; size?: number }) {
  const box = { width: size, height: size, borderRadius: size / 2 };
  if (author.avatar) return <Image source={{ uri: author.avatar }} style={box} />;
  return (
    <View style={[box, styles.empty]}>
      <Text style={[styles.text, { fontSize: Math.round(size * 0.36) }]}>{initials(author.name)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { backgroundColor: Colors.cobaltSoft, alignItems: "center", justifyContent: "center" },
  text: { fontFamily: "Rubik_700Bold", color: Colors.secondary },
});
