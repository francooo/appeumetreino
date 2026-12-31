// Regras de cada exercício. Limites INICIAIS: calibrar com vídeos reais e revisar com um
// profissional de educação física antes de divulgar.
import type { FormExercise } from "../exercises";

/** Mude ao alterar limites ou pesos: fica salva com a análise para as notas serem comparáveis. */
export const RULES_VERSION = 1;

export type CheckId = "extensao" | "contracao" | "cotovelo" | "tronco" | "puxada" | "altura" | "balanco" | "profundidade" | "inclinacao" | "calcanhar" | "descida";
export type Unit = "graus" | "s" | "%";

export interface Rule {
  id: CheckId;
  label: string;
  /** "min": bom a partir do limite; "max": bom até o limite */
  kind: "min" | "max";
  limit: number;
  /** Faixa de "atenção" depois do limite, por causa do erro da câmera (perto de 7 graus) */
  tolerance: number;
  unit: Unit;
  weight: number;
  tip: string;
}

export interface ExerciseRules {
  view: "lado" | "costas";
  /** Menor movimento que conta como repetição (graus; na barra, % do tronco) */
  minAmplitude: number;
  /** No agachamento a descida vem antes da subida */
  lowersFirst: boolean;
  rules: Rule[];
}

const descida = (tip: string): Rule => ({ id: "descida", label: "Descida controlada", kind: "min", limit: 1.5, tolerance: 0.5, unit: "s", weight: 2, tip });

export const EXERCISE_RULES: Record<FormExercise, ExerciseRules> = {
  rosca: {
    view: "lado",
    minAmplitude: 35,
    lowersFirst: false,
    rules: [
      { id: "extensao", label: "Braço estendido embaixo", kind: "min", limit: 150, tolerance: 10, unit: "graus", weight: 2, tip: "Estenda mais o braço no fim da descida, antes de subir de novo." },
      { id: "contracao", label: "Subida completa", kind: "max", limit: 60, tolerance: 10, unit: "graus", weight: 2, tip: "Suba até o fim, aproximando mais a mão do ombro." },
      { id: "cotovelo", label: "Cotovelo parado", kind: "max", limit: 15, tolerance: 8, unit: "graus", weight: 2, tip: "Mantenha o cotovelo parado ao lado do corpo durante a subida." },
      { id: "tronco", label: "Tronco firme", kind: "max", limit: 10, tolerance: 7, unit: "graus", weight: 3, tip: "Evite balançar o tronco. Se precisar do impulso, diminua a carga." },
      descida("Desça mais devagar, controlando o peso até o fim."),
    ],
  },
  remada: {
    view: "lado",
    minAmplitude: 30,
    lowersFirst: false,
    rules: [
      { id: "extensao", label: "Braço estendido embaixo", kind: "min", limit: 150, tolerance: 10, unit: "graus", weight: 2, tip: "Estenda mais o braço embaixo antes de puxar de novo." },
      { id: "puxada", label: "Cotovelo passa do tronco", kind: "min", limit: 0, tolerance: 8, unit: "%", weight: 3, tip: "Puxe mais, levando o cotovelo para trás da linha das costas." },
      { id: "tronco", label: "Tronco firme", kind: "max", limit: 10, tolerance: 7, unit: "graus", weight: 3, tip: "Mantenha o tronco parado e puxe só com o braço. Se precisar, diminua a carga." },
      descida("Desça mais devagar, controlando o peso até estender o braço."),
    ],
  },
  barra: {
    view: "costas",
    minAmplitude: 25,
    lowersFirst: false,
    rules: [
      { id: "extensao", label: "Braços estendidos embaixo", kind: "min", limit: 150, tolerance: 10, unit: "graus", weight: 2, tip: "Desça até estender os braços antes de subir de novo." },
      { id: "altura", label: "Altura da subida", kind: "min", limit: 90, tolerance: 15, unit: "%", weight: 3, tip: "Suba até a mesma altura da primeira repetição. Se não der mais, encerre a série." },
      { id: "balanco", label: "Corpo sem balanço", kind: "max", limit: 15, tolerance: 10, unit: "%", weight: 2, tip: "Evite balançar o quadril. Firme o abdômen antes de subir." },
      descida("Desça mais devagar, sem soltar o corpo."),
    ],
  },
  agachamento: {
    view: "lado",
    minAmplitude: 30,
    lowersFirst: true,
    rules: [
      { id: "profundidade", label: "Profundidade", kind: "max", limit: 100, tolerance: 12, unit: "graus", weight: 3, tip: "Desça um pouco mais, até onde conseguir manter a postura e sem dor." },
      { id: "inclinacao", label: "Inclinação do tronco", kind: "max", limit: 50, tolerance: 8, unit: "graus", weight: 3, tip: "Mantenha o peito mais alto e incline menos o tronco na descida." },
      { id: "calcanhar", label: "Calcanhar no chão", kind: "max", limit: 8, tolerance: 7, unit: "%", weight: 2, tip: "Mantenha o calcanhar no chão durante todo o movimento." },
      descida("Desça mais devagar, controlando o movimento."),
    ],
  },
};
