// Detecção de pose em vídeo gravado (Android). Roda no aparelho com o MediaPipe Pose Landmarker.
import { requireOptionalNativeModule } from "expo";

export interface RawPoseVideo {
  width: number;
  height: number;
  durationMs: number;
  times: number[];
  /** base64 de Int16 LE: [x, y, z, visibilidade] x 33 por quadro, vezes 10000 */
  points: string;
  detected: number;
  elapsedMs: number;
}

export interface AnalyzeOptions {
  model?: "lite" | "full";
  maxFps?: number;
  maxSeconds?: number;
}

interface PoseVideoNative {
  analyzeVideo(uri: string, options: AnalyzeOptions): Promise<RawPoseVideo>;
  cancel(): void;
  addListener(event: "onProgress", cb: (e: { progress: number }) => void): { remove(): void };
}

const native = requireOptionalNativeModule<PoseVideoNative>("PoseVideo");

/** false na web, no Expo Go e em APKs antigos */
export const isPoseVideoAvailable = native !== null;

export async function analyzeVideo(uri: string, options: AnalyzeOptions = {}, onProgress?: (p: number) => void): Promise<RawPoseVideo> {
  if (!native) throw new Error("Análise de movimento indisponível neste aparelho");
  const sub = onProgress ? native.addListener("onProgress", (e: { progress: number }) => onProgress(e.progress)) : null;
  try {
    return await native.analyzeVideo(uri, options);
  } finally {
    sub?.remove();
  }
}

export const cancelAnalysis = () => native?.cancel();
