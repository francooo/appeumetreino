import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { apiRequest, isAuthError } from "@/lib/query-client";
import { useApp } from "@/contexts/AppContext";
import { addDays, todayBR } from "@/shared/gamification";
import {
  setLastProgress,
  type CheckinDraft,
  type CheckinItem,
  type CheckinResult,
  type Progress,
} from "@/lib/activity";

// Progresso (XP, nível, semana, medalhas) e check-ins dos últimos 30 dias, direto do servidor.
// withCheckins: false carrega só o progresso (Início e Perfil).
export function useActivity({ withCheckins = true }: { withCheckins?: boolean } = {}) {
  const { user } = useApp();
  const userId = user?.id;
  const [progress, setProgress] = useState<Progress | null>(null);
  const [checkins, setCheckins] = useState<CheckinItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // sem token (app atualizado de uma versão antiga) ou token vencido: precisa entrar de novo
  const [needsLogin, setNeedsLogin] = useState(false);

  const load = useCallback(async () => {
    if (!userId) return;
    setError(null);
    try {
      const to = todayBR();
      const from = addDays(to, -29);
      const [p, list] = await Promise.all([
        apiRequest("GET", `/api/user/${userId}/progress`).then((r) => r.json()),
        withCheckins
          ? apiRequest("GET", `/api/user/${userId}/checkins?from=${from}&to=${to}`).then((r) => r.json())
          : Promise.resolve([]),
      ]);
      setProgress(p);
      setLastProgress(p);
      setCheckins(list);
      setNeedsLogin(false);
    } catch (e) {
      if (isAuthError(e)) {
        setNeedsLogin(true);
      } else {
        console.error("Load activity error:", e);
        setError("Não foi possível carregar sua atividade. Verifique sua conexão.");
      }
    } finally {
      setIsLoading(false);
    }
  }, [userId, withCheckins]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  return { progress, checkins, isLoading, error, needsLogin, reload: load };
}

// Operações usadas pela tela de check-in
export function useCheckinActions() {
  const { user } = useApp();
  const userId = user?.id;

  const addCheckin = useCallback(
    async (draft: CheckinDraft): Promise<CheckinResult> => {
      const res = await apiRequest("POST", `/api/user/${userId}/checkins`, draft);
      const result: CheckinResult = await res.json();
      setLastProgress(result.progress);
      return result;
    },
    [userId],
  );

  const updateCheckin = useCallback(
    async (id: string, data: { note: string | null; photo: string | null }) => {
      const res = await apiRequest("PUT", `/api/user/${userId}/checkins/${id}`, data);
      const out = await res.json();
      setLastProgress(out.progress);
      return out as { checkin: CheckinItem; newBadges: CheckinResult["newBadges"]; progress: Progress };
    },
    [userId],
  );

  const deleteCheckin = useCallback(
    async (id: string) => {
      const res = await apiRequest("DELETE", `/api/user/${userId}/checkins/${id}`);
      const out = await res.json();
      setLastProgress(out.progress);
    },
    [userId],
  );

  return { addCheckin, updateCheckin, deleteCheckin };
}

/** Mensagem do servidor num erro "400: {json}" do apiRequest. */
export function apiErrorMessage(e: unknown, fallback: string): string {
  const msg = String((e as any)?.message || "");
  const m = msg.match(/^\d{3}: (.*)$/s);
  if (m) {
    try {
      const j = JSON.parse(m[1]);
      if (j?.message) return j.message;
    } catch {}
  }
  return fallback;
}
