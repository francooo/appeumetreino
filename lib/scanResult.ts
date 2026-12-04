// Produto lido pelo leitor de código de barras, entregue à tela de refeição ao voltar.
// Passado por memória, como lib/mealSelection.ts, para não pôr o produto inteiro na rota.
import type { Nutrients } from "@/shared/nutrition";

export interface ScannedProduct {
  barcode: string;
  name: string;
  brand: string | null;
  quantity: string | null;
  servingGrams: number | null;
  per100g: Nutrients;
}

let pending: ScannedProduct | null = null;

export function setScannedProduct(p: ScannedProduct | null) {
  pending = p;
}

/** Devolve o produto lido uma única vez. */
export function takeScannedProduct(): ScannedProduct | null {
  const p = pending;
  pending = null;
  return p;
}
