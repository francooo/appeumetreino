import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { apiRequest, isAuthError } from "@/lib/query-client";
import { useApp } from "@/contexts/AppContext";
import { exerciseKey } from "@/shared/exercises";

export interface WorkoutSetItem {
  id: string;
  day: string;
  exerciseKey: string;
  exerciseName: string;
  setNumber: number;
  reps: number;
  weightKg: number | null;
  source: "manual" | "camera";
  score: number | null;
  analysis: unknown;
}

export interface NewSet {
  day: string;
  exerciseName: string;
  setNumber: number;
  reps: number;
  weightKg: number | null;
  source?: "manual" | "camera";
  score?: number | null;
  analysis?: unknown;
}

const base = (userId: string) => `/api/user/${userId}/sets`;

export const saveSet = (userId: string, set: NewSet): Promise<WorkoutSetItem> =>
  apiRequest("POST", base(userId), set).then((r) => r.json());

export const updateSet = (userId: string, id: string, n: { reps: number; weightKg: number | null }): Promise<WorkoutSetItem> =>
  apiRequest("PUT", `${base(userId)}/${id}`, n).then((r) => r.json());

export const deleteSet = (userId: string, id: string) => apiRequest("DELETE", `${base(userId)}/${id}`);

export const fetchLastSets = (userId: string, exercise: string): Promise<{ day: string | null; sets: WorkoutSetItem[] }> =>
  apiRequest("GET", `${base(userId)}/last?exercise=${encodeURIComponent(exerciseKey(exercise))}`).then((r) => r.json());

/** Diário do último ano. Recarrega ao voltar para a tela. */
export function useWorkoutSets() {
  const { user } = useApp();
  const userId = user?.id;
  const [sets, setSets] = useState<WorkoutSetItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!userId) return setIsLoading(false);
    setError(null);
    try {
      setSets(await apiRequest("GET", base(userId)).then((r) => r.json()));
    } catch (e) {
      setError(
        isAuthError(e)
          ? "Sua sessão venceu. Saia e entre de novo pelo Perfil para ver seu diário."
          : "Não foi possível carregar o diário. Verifique sua conexão.",
      );
    } finally {
      setIsLoading(false);
    }
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const remove = useCallback(
    async (id: string) => {
      if (!userId) return;
      await deleteSet(userId, id);
      setSets((list) => list.filter((s) => s.id !== id));
    },
    [userId],
  );

  const removeAnalysis = useCallback(async () => {
    if (!userId) return;
    await apiRequest("DELETE", `${base(userId)}/analysis`);
    setSets((list) => list.map((s) => ({ ...s, score: null, analysis: null })));
  }, [userId]);

  return { sets, isLoading, error, remove, removeAnalysis };
}
