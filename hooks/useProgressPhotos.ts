import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { apiRequest, isAuthError } from "@/lib/query-client";
import { useApp } from "@/contexts/AppContext";
import {
  forgetFull,
  getCachedFull,
  setCachedFull,
  type ProgressPhotoFull,
  type ProgressPhotoItem,
} from "@/lib/progressPhotos";

// Linha do tempo das fotos de evolução (só miniaturas). Recarrega ao voltar para a tela.
export function useProgressPhotos() {
  const { user } = useApp();
  const userId = user?.id;
  const base = `/api/user/${userId}/progress-photos`;
  const [photos, setPhotos] = useState<ProgressPhotoItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [needsLogin, setNeedsLogin] = useState(false);

  const load = useCallback(async () => {
    if (!userId) return;
    setError(null);
    try {
      const list = await apiRequest("GET", base).then((r) => r.json());
      setPhotos(list);
      setNeedsLogin(false);
    } catch (e) {
      if (isAuthError(e)) setNeedsLogin(true);
      else setError("Não foi possível carregar as fotos. Verifique sua conexão.");
    } finally {
      setIsLoading(false);
    }
  }, [userId, base]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const remove = useCallback(
    async (id: string) => {
      await apiRequest("DELETE", `${base}/${id}`);
      forgetFull(id);
      setPhotos((list) => list.filter((p) => p.id !== id));
    },
    [base],
  );

  const removeAll = useCallback(async () => {
    await apiRequest("DELETE", base);
    forgetFull();
    setPhotos([]);
  }, [base]);

  return { photos, isLoading, error, needsLogin, reload: load, remove, removeAll };
}

export async function uploadProgressPhoto(userId: string, data: { day: string; photo: string; thumb: string }): Promise<ProgressPhotoItem> {
  return apiRequest("POST", `/api/user/${userId}/progress-photos`, data).then((r) => r.json());
}

/** Foto grande (busca uma vez por sessão). */
export async function fetchFullPhoto(userId: string, id: string): Promise<ProgressPhotoFull> {
  const cached = getCachedFull(id);
  if (cached) return cached;
  const p: ProgressPhotoFull = await apiRequest("GET", `/api/user/${userId}/progress-photos/${id}`).then((r) => r.json());
  setCachedFull(p);
  return p;
}
