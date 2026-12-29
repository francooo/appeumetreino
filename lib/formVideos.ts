// Vídeos de análise de movimento: ficam só no celular, na pasta privada do app, separados por usuário.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Directory, File, Paths } from "expo-file-system";
import { apiRequest } from "@/lib/query-client";
import type { RawPoseVideo } from "@/modules/pose-video";

/** Guarda só as mais recentes para não encher o celular */
export const MAX_VIDEOS = 20;

export interface FormVideoMeta {
  id: string;
  exerciseName: string;
  createdAt: number;
  heightCm: number | null;
  score: number | null;
  reps: number;
  /** Série já salva no diário a partir deste vídeo */
  savedSetId?: string;
}

const root = (userId: string) => new Directory(Paths.document, "movimento", userId);
const folder = (userId: string, id: string) => new Directory(root(userId), id);

export const videoUri = (userId: string, id: string) => new File(folder(userId, id), "video.mp4").uri;

function readMeta(dir: Directory): FormVideoMeta | null {
  try {
    return JSON.parse(new File(dir, "meta.json").textSync());
  } catch {
    return null; // gravação interrompida no meio: ignorada na lista e apagada na próxima gravação
  }
}

export function listFormVideos(userId: string): FormVideoMeta[] {
  const dir = root(userId);
  if (!dir.exists) return [];
  return dir
    .list()
    .flatMap((d) => (d instanceof Directory ? [readMeta(d)] : []))
    .filter((m): m is FormVideoMeta => m !== null)
    .sort((a, b) => b.createdAt - a.createdAt);
}

export const usedBytes = (userId: string) => {
  const dir = root(userId);
  return dir.exists ? (dir.size ?? 0) : 0;
};

/** Copia o vídeo para a pasta do app com os pontos do corpo. Passou do limite, apaga os mais antigos. */
export function saveFormVideo(userId: string, sourceUri: string, raw: RawPoseVideo, info: Omit<FormVideoMeta, "id" | "createdAt">): FormVideoMeta {
  const meta: FormVideoMeta = { ...info, id: String(Date.now()), createdAt: Date.now() };
  const dir = folder(userId, meta.id);
  dir.create({ intermediates: true, idempotent: true });
  try {
    new File(sourceUri).copy(new File(dir, "video.mp4"));
    new File(dir, "pose.json").write(JSON.stringify(raw));
    new File(dir, "meta.json").write(JSON.stringify(meta)); // por último: só entra na lista se deu tudo certo
  } catch (e) {
    dir.delete();
    throw e;
  }
  const keep = new Set(listFormVideos(userId).slice(0, MAX_VIDEOS).map((m) => m.id));
  for (const d of root(userId).list()) {
    if (d instanceof Directory && !keep.has(readMeta(d)?.id ?? "")) d.delete();
  }
  return meta;
}

export function loadFormVideo(userId: string, id: string): { meta: FormVideoMeta; raw: RawPoseVideo } | null {
  try {
    const dir = folder(userId, id);
    const meta = readMeta(dir);
    return meta ? { meta, raw: JSON.parse(new File(dir, "pose.json").textSync()) } : null;
  } catch {
    return null;
  }
}

export function updateFormVideo(userId: string, meta: FormVideoMeta) {
  new File(folder(userId, meta.id), "meta.json").write(JSON.stringify(meta));
}

export function deleteFormVideo(userId: string, id: string) {
  const dir = folder(userId, id);
  if (dir.exists) dir.delete();
}

export function deleteAllFormVideos(userId: string) {
  const dir = root(userId);
  if (dir.exists) dir.delete();
}

/** Apaga o arquivo temporário da câmera ou da galeria. */
export function discardTemp(uri: string) {
  try {
    const f = new File(uri);
    if (uri.startsWith(Paths.cache.uri) && f.exists) f.delete();
  } catch {}
}

export const formatSize = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0).replace(".", ",")} MB`;

// Consentimento (LGPD): análise de imagens do corpo, por usuário
const consentKey = (userId: string) => `form_consent_${userId}`;
export const hasFormConsent = async (userId: string) => (await AsyncStorage.getItem(consentKey(userId))) === "1";
export const saveFormConsent = (userId: string) => AsyncStorage.setItem(consentKey(userId), "1");

// Altura para estimar distância e velocidade: a informada aqui ou a do questionário de alimentação
const heightKey = (userId: string) => `form_height_${userId}`;
export const saveHeight = (userId: string, cm: number | null) =>
  cm ? AsyncStorage.setItem(heightKey(userId), String(cm)) : AsyncStorage.removeItem(heightKey(userId));
export async function loadHeight(userId: string): Promise<number | null> {
  const local = Number(await AsyncStorage.getItem(heightKey(userId)));
  if (local) return local;
  try {
    const { profile } = await apiRequest("GET", `/api/user/${userId}/nutrition/profile`).then((r) => r.json());
    const cm = Number(profile?.heightCm);
    return cm >= 120 && cm <= 230 ? cm : null;
  } catch {
    return null; // sem questionário ou sem internet: a pessoa informa se quiser
  }
}

// Série salva pela câmera, para o treino em andamento marcar a linha certa ao voltar
export interface CameraSet {
  exerciseKey: string;
  setNumber: number;
  savedId: string;
  reps: number;
  weightKg: number | null;
}
let pending: CameraSet | null = null;
export const setPendingSet = (s: CameraSet) => {
  pending = s;
};
export function takePendingSet(exerciseKey: string): CameraSet | null {
  if (pending?.exerciseKey !== exerciseKey) return null;
  const s = pending;
  pending = null;
  return s;
}
