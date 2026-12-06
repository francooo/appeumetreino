import { useCallback, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import { apiRequest, isAuthError } from "@/lib/query-client";
import { useApp } from "@/contexts/AppContext";
import { getCachedPlan, setCachedPlan, type ActivePlan, type StoredProfile } from "@/lib/nutritionPlan";
import type { Slot } from "@/shared/mealplan";

// Plano alimentar ativo, direto do servidor. Recarrega ao voltar para a tela (a conversa pode ter mudado o plano).
export function useNutritionPlan() {
  const { user } = useApp();
  const userId = user?.id;
  const base = `/api/user/${userId}/nutrition`;
  const [plan, setPlan] = useState<ActivePlan | null>(getCachedPlan());
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [needsLogin, setNeedsLogin] = useState(false);
  // cada mudança feita aqui avança a versão: uma leitura que começou antes é descartada
  const version = useRef(0);

  const keep = useCallback((p: ActivePlan | null) => {
    version.current++;
    setCachedPlan(p);
    setPlan(p);
  }, []);

  const load = useCallback(async () => {
    if (!userId) return;
    setError(null);
    const started = version.current;
    try {
      const j = await apiRequest("GET", `${base}/plan`).then((r) => r.json());
      if (version.current === started) keep(j.plan ? j : null);
      setNeedsLogin(false);
    } catch (e) {
      if (isAuthError(e)) setNeedsLogin(true);
      else setError("Não foi possível carregar o plano. Verifique sua conexão.");
    } finally {
      setIsLoading(false);
    }
  }, [userId, base, keep]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  /** Gera um plano novo. Devolve o motivo do bloqueio, se houver. */
  const generate = useCallback(async (): Promise<{ blocked: string | null }> => {
    version.current++;
    const j = await apiRequest("POST", `${base}/plan`).then((r) => r.json());
    if (j.blocked) return { blocked: j.blocked };
    keep(j);
    return { blocked: null };
  }, [base, keep]);

  const swap = useCallback(
    async (day: number, slot: Slot, itemIndex: number, foodId: string) => {
      const j = await apiRequest("POST", `${base}/plan/swap`, { day, slot, itemIndex, foodId }).then((r) => r.json());
      keep(j);
    },
    [base, keep],
  );

  const deleteAll = useCallback(async () => {
    await apiRequest("DELETE", base);
    keep(null);
  }, [base, keep]);

  return { plan, isLoading, error, needsLogin, reload: load, generate, swap, deleteAll, setPlan: keep };
}

export async function fetchNutritionProfile(userId: string): Promise<{ profile: StoredProfile | null; weightKg: number | null }> {
  return apiRequest("GET", `/api/user/${userId}/nutrition/profile`).then((r) => r.json());
}

export async function saveNutritionProfile(userId: string, profile: StoredProfile, weightKg: number) {
  await apiRequest("PUT", `/api/user/${userId}/nutrition/profile`, { profile, weightKg, consent: true });
}
