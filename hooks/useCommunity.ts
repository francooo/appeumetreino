import { useCallback, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import { apiRequest, isAuthError } from "@/lib/query-client";
import type { CommunityMe, FeedPost } from "@/lib/community";

// Situação do usuário (aceitou as regras, suspenso, admin) e o feed paginado.
export function useCommunityFeed(category: string | null, sort: "recent" | "hot") {
  const [me, setMe] = useState<CommunityMe | null>(null);
  const [items, setItems] = useState<FeedPost[]>([]);
  const [cursor, setCursor] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsLogin, setNeedsLogin] = useState(false);
  const reqId = useRef(0);

  const query = useCallback(
    (offset: number) => {
      const params = new URLSearchParams({ sort, cursor: String(offset) });
      if (category) params.set("category", category);
      return apiRequest("GET", `/api/community/posts?${params}`).then((r) => r.json());
    },
    [category, sort],
  );

  const load = useCallback(
    async (mode: "initial" | "refresh" = "initial") => {
      const id = ++reqId.current;
      if (mode === "refresh") setIsRefreshing(true);
      setError(null);
      try {
        const [m, page] = await Promise.all([
          apiRequest("GET", "/api/community/me").then((r) => r.json()),
          query(0),
        ]);
        if (id !== reqId.current) return; // filtro trocado no meio
        setMe(m);
        setItems(page.items);
        setCursor(page.nextCursor);
        setNeedsLogin(false);
      } catch (e) {
        if (id !== reqId.current) return;
        if (isAuthError(e)) setNeedsLogin(true);
        else setError("Não foi possível carregar a comunidade. Verifique sua conexão.");
      } finally {
        if (id === reqId.current) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [query],
  );

  const loadMore = useCallback(async () => {
    if (cursor === null || isLoadingMore) return;
    setIsLoadingMore(true);
    try {
      const page = await query(cursor);
      setItems((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...page.items.filter((p: FeedPost) => !seen.has(p.id))];
      });
      setCursor(page.nextCursor);
    } catch {
      // mantém o que já carregou; o usuário pode puxar para atualizar
    } finally {
      setIsLoadingMore(false);
    }
  }, [cursor, isLoadingMore, query]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // Curtida otimista no feed: muda na hora e desfaz se o servidor recusar
  const toggleLike = useCallback(async (post: FeedPost) => {
    const on = !post.likedByMe;
    const patch = (liked: boolean, count: number) =>
      setItems((prev) => prev.map((p) => (p.id === post.id ? { ...p, likedByMe: liked, likeCount: count } : p)));
    patch(on, post.likeCount + (on ? 1 : -1));
    try {
      const res = await apiRequest(on ? "POST" : "DELETE", `/api/community/posts/${post.id}/like`);
      const out = await res.json();
      patch(out.liked, out.likeCount);
    } catch {
      patch(post.likedByMe, post.likeCount);
    }
  }, []);

  const accept = useCallback(async () => {
    await apiRequest("POST", "/api/community/accept");
    setMe((m) => (m ? { ...m, accepted: true } : m));
  }, []);

  return {
    me,
    items,
    hasMore: cursor !== null,
    isLoading,
    isRefreshing,
    isLoadingMore,
    error,
    needsLogin,
    reload: () => load("refresh"),
    loadMore,
    toggleLike,
    accept,
  };
}
