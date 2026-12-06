// Fotos de evolução: tipos, cache das fotos grandes e formatação para o comparativo.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";

export interface ProgressPhotoItem {
  id: string;
  day: string;
  weightKg: number | null;
  thumb: string;
}

export interface ProgressPhotoFull {
  id: string;
  day: string;
  weightKg: number | null;
  photo: string;
}

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** "12 mar 2026" */
export function formatPhotoDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

export const formatKg = (kg: number) => kg.toFixed(1).replace(".", ",");

/** Diferença entre duas datas em texto: "12 dias", "5 semanas", "8 meses". */
export function formatSpan(from: string, to: string): string {
  const days = Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86400000);
  if (days < 21) return `${days} ${days === 1 ? "dia" : "dias"}`;
  if (days < 120) return `${Math.round(days / 7)} semanas`;
  const months = Math.round(days / 30.4);
  return `${months} ${months === 1 ? "mês" : "meses"}`;
}

// Fotos grandes já baixadas nesta sessão (não ficam salvas no celular)
const fullCache = new Map<string, ProgressPhotoFull>();
export const getCachedFull = (id: string) => fullCache.get(id);
export const setCachedFull = (p: ProgressPhotoFull) => fullCache.set(p.id, p);
export const forgetFull = (id?: string) => (id ? fullCache.delete(id) : fullCache.clear());

// Par escolhido na linha do tempo para o comparativo
let pair: [string, string] | null = null;
export const setComparePair = (p: [string, string] | null) => {
  pair = p;
};
export const getComparePair = () => pair;

// Consentimento (LGPD) para guardar fotos do corpo, por usuário
const consentKey = (userId: string) => `progress_photos_consent_${userId}`;
export const hasPhotoConsent = async (userId: string) => (await AsyncStorage.getItem(consentKey(userId))) === "1";
export const savePhotoConsent = (userId: string) => AsyncStorage.setItem(consentKey(userId), "1");

/**
 * Prepara a foto: recorte 3:4 no centro, 1080 px de altura (qualidade 0,7) e a miniatura de 240 px.
 */
export async function preparePhoto(uri: string, width: number, height: number): Promise<{ photo: string; thumb: string }> {
  // recorte 3:4 (retrato) centralizado
  let cw = width;
  let ch = Math.round((width * 4) / 3);
  if (ch > height) {
    ch = height;
    cw = Math.round((height * 3) / 4);
  }
  const crop = { originX: Math.round((width - cw) / 2), originY: Math.round((height - ch) / 2), width: cw, height: ch };
  const big = await manipulateAsync(uri, [{ crop }, { resize: { height: Math.min(1080, ch) } }], {
    compress: 0.7,
    format: SaveFormat.JPEG,
    base64: true,
  });
  const small = await manipulateAsync(big.uri, [{ resize: { width: 240 } }], {
    compress: 0.6,
    format: SaveFormat.JPEG,
    base64: true,
  });
  if (!big.base64 || !small.base64) throw new Error("sem base64");
  return { photo: `data:image/jpeg;base64,${big.base64}`, thumb: `data:image/jpeg;base64,${small.base64}` };
}
