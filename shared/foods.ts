// Catálogo de alimentos do plano alimentar. GERADO por um script a partir da TACO (4ª ed., NEPA/UNICAMP)
// e, quando a TACO não tem o alimento pronto (leite fluido, macarrão e grão-de-bico cozidos, PTS), da USDA.
// Nutrientes por 100 g. Não editar os números à mão: são a fonte das calorias do plano.

export type FoodGroup =
  | "cereais"
  | "tuberculos"
  | "leguminosas"
  | "carnes"
  | "peixes"
  | "ovos"
  | "laticinios"
  | "proteinas_vegetais"
  | "frutas"
  | "verduras"
  | "gorduras";

/** Papel do alimento na refeição (o molde da refeição pede papéis). */
export type FoodRole = "carb" | "bcarb" | "protein" | "bprotein" | "legume" | "veg_raw" | "veg_cooked" | "fruit" | "fat" | "bfat" | "nuts";

export interface Per100g {
  kcal: number;
  carbs: number;
  protein: number;
  fat: number;
  fiber: number;
  sodiumMg: number;
}

export interface Food {
  id: string;
  name: string;
  group: FoodGroup;
  roles: FoodRole[];
  n: Per100g;
  /** medida caseira: singular, plural e gramas */
  unit: { s: string; p: string; g: number };
  /** arredondamento da porção em gramas (0 = porção fixa) */
  step: number;
  min: number;
  max: number;
  /** meat | fish | seafood | egg | dairy | lactose | gluten | gluten_free */
  tags: string[];
  allergens: string[];
  /** 1 barato, 2 médio, 3 caro */
  cost: number;
  /** 1 pronto, 2 rápido, 3 elaborado */
  prep: number;
  source: string;
}

export const FOODS: Food[] = [
  { id: "arroz_branco", name: "Arroz branco", group: "cereais", roles: ["carb"], n: { kcal: 128, carbs: 28.1, protein: 2.5, fat: 0.2, fiber: 1.6, sodiumMg: 1 }, unit: {"s":"colher de servir","p":"colheres de servir","g":25}, step: 25, min: 50, max: 450, tags: ["gluten_free"], allergens: [], cost: 1, prep: 2, source: "TACO 3" },
  { id: "arroz_integral", name: "Arroz integral", group: "cereais", roles: ["carb"], n: { kcal: 124, carbs: 25.8, protein: 2.6, fat: 1, fiber: 2.7, sodiumMg: 1 }, unit: {"s":"colher de servir","p":"colheres de servir","g":25}, step: 25, min: 50, max: 450, tags: [], allergens: [], cost: 1, prep: 2, source: "TACO 1" },
  { id: "macarrao", name: "Macarrão cozido", group: "cereais", roles: ["carb"], n: { kcal: 158, carbs: 30.9, protein: 5.8, fat: 0.9, fiber: 1.8, sodiumMg: 1 }, unit: {"s":"pegador","p":"pegadores","g":60}, step: 20, min: 60, max: 400, tags: ["gluten"], allergens: ["trigo"], cost: 1, prep: 2, source: "USDA" },
  { id: "cuscuz", name: "Cuscuz de milho", group: "cereais", roles: ["carb","bcarb"], n: { kcal: 113, carbs: 25.3, protein: 2.2, fat: 0.7, fiber: 2.1, sodiumMg: 248 }, unit: {"s":"fatia","p":"fatias","g":60}, step: 20, min: 40, max: 360, tags: [], allergens: [], cost: 1, prep: 2, source: "TACO 533" },
  { id: "pao_frances", name: "Pão francês", group: "cereais", roles: ["bcarb"], n: { kcal: 300, carbs: 58.6, protein: 8, fat: 3.1, fiber: 2.3, sodiumMg: 648 }, unit: {"s":"unidade","p":"unidades","g":50}, step: 25, min: 25, max: 150, tags: ["gluten"], allergens: ["trigo"], cost: 1, prep: 1, source: "TACO 53" },
  { id: "pao_integral", name: "Pão integral de forma", group: "cereais", roles: ["bcarb"], n: { kcal: 253, carbs: 49.9, protein: 9.4, fat: 3.7, fiber: 6.9, sodiumMg: 506 }, unit: {"s":"fatia","p":"fatias","g":25}, step: 25, min: 25, max: 125, tags: ["gluten"], allergens: ["trigo"], cost: 2, prep: 1, source: "TACO 52" },
  { id: "tapioca", name: "Tapioca (goma)", group: "cereais", roles: ["bcarb"], n: { kcal: 331, carbs: 81.1, protein: 0.5, fat: 0.3, fiber: 0.6, sodiumMg: 2 }, unit: {"s":"colher de sopa","p":"colheres de sopa","g":15}, step: 15, min: 15, max: 120, tags: [], allergens: [], cost: 1, prep: 2, source: "TACO 124" },
  { id: "aveia", name: "Aveia em flocos", group: "cereais", roles: ["bcarb"], n: { kcal: 394, carbs: 66.6, protein: 13.9, fat: 8.5, fiber: 9.1, sodiumMg: 5 }, unit: {"s":"colher de sopa","p":"colheres de sopa","g":15}, step: 5, min: 10, max: 80, tags: ["gluten"], allergens: [], cost: 1, prep: 1, source: "TACO 7" },
  { id: "torrada", name: "Torrada", group: "cereais", roles: ["bcarb"], n: { kcal: 377, carbs: 74.6, protein: 10.5, fat: 3.3, fiber: 3.4, sodiumMg: 829 }, unit: {"s":"unidade","p":"unidades","g":10}, step: 10, min: 10, max: 60, tags: ["gluten"], allergens: ["trigo"], cost: 1, prep: 1, source: "TACO 63" },
  { id: "batata_doce", name: "Batata-doce cozida", group: "tuberculos", roles: ["carb"], n: { kcal: 77, carbs: 18.4, protein: 0.6, fat: 0.1, fiber: 2.2, sodiumMg: 3 }, unit: {"s":"colher de servir","p":"colheres de servir","g":40}, step: 20, min: 60, max: 600, tags: [], allergens: [], cost: 1, prep: 2, source: "TACO 88" },
  { id: "batata_inglesa", name: "Batata cozida", group: "tuberculos", roles: ["carb"], n: { kcal: 52, carbs: 11.9, protein: 1.2, fat: 0, fiber: 1.3, sodiumMg: 2 }, unit: {"s":"colher de servir","p":"colheres de servir","g":40}, step: 20, min: 60, max: 600, tags: [], allergens: [], cost: 1, prep: 2, source: "TACO 91" },
  { id: "mandioca", name: "Mandioca cozida", group: "tuberculos", roles: ["carb"], n: { kcal: 125, carbs: 30.1, protein: 0.6, fat: 0.3, fiber: 1.6, sodiumMg: 1 }, unit: {"s":"pedaço médio","p":"pedaços médios","g":60}, step: 20, min: 40, max: 400, tags: [], allergens: [], cost: 1, prep: 2, source: "TACO 129" },
  { id: "mandioquinha", name: "Mandioquinha cozida", group: "tuberculos", roles: ["carb"], n: { kcal: 80, carbs: 18.9, protein: 0.9, fat: 0.2, fiber: 1.8, sodiumMg: 2 }, unit: {"s":"colher de servir","p":"colheres de servir","g":40}, step: 20, min: 60, max: 500, tags: [], allergens: [], cost: 2, prep: 2, source: "TACO 86" },
  { id: "inhame", name: "Inhame (cará) cozido", group: "tuberculos", roles: ["carb"], n: { kcal: 78, carbs: 18.9, protein: 1.5, fat: 0.1, fiber: 2.6, sodiumMg: 1 }, unit: {"s":"colher de servir","p":"colheres de servir","g":40}, step: 20, min: 60, max: 500, tags: [], allergens: [], cost: 1, prep: 2, source: "TACO 102" },
  { id: "feijao_carioca", name: "Feijão carioca", group: "leguminosas", roles: ["legume"], n: { kcal: 76, carbs: 13.6, protein: 4.8, fat: 0.5, fiber: 8.5, sodiumMg: 2 }, unit: {"s":"concha","p":"conchas","g":85}, step: 0, min: 85, max: 170, tags: [], allergens: [], cost: 1, prep: 2, source: "TACO 561" },
  { id: "feijao_preto", name: "Feijão preto", group: "leguminosas", roles: ["legume"], n: { kcal: 77, carbs: 14, protein: 4.5, fat: 0.5, fiber: 8.4, sodiumMg: 2 }, unit: {"s":"concha","p":"conchas","g":85}, step: 0, min: 85, max: 170, tags: [], allergens: [], cost: 1, prep: 2, source: "TACO 567" },
  { id: "feijao_fradinho", name: "Feijão-fradinho", group: "leguminosas", roles: ["legume"], n: { kcal: 78, carbs: 13.5, protein: 5.1, fat: 0.6, fiber: 7.5, sodiumMg: 1 }, unit: {"s":"concha","p":"conchas","g":85}, step: 0, min: 85, max: 170, tags: [], allergens: [], cost: 1, prep: 2, source: "TACO 563" },
  { id: "lentilha", name: "Lentilha", group: "leguminosas", roles: ["legume"], n: { kcal: 93, carbs: 16.3, protein: 6.3, fat: 0.5, fiber: 7.9, sodiumMg: 1 }, unit: {"s":"concha","p":"conchas","g":85}, step: 0, min: 85, max: 170, tags: [], allergens: [], cost: 2, prep: 2, source: "TACO 577" },
  { id: "grao_de_bico", name: "Grão-de-bico cozido", group: "leguminosas", roles: ["legume"], n: { kcal: 164, carbs: 27.4, protein: 8.9, fat: 2.6, fiber: 7.6, sodiumMg: 7 }, unit: {"s":"colher de servir","p":"colheres de servir","g":40}, step: 0, min: 80, max: 160, tags: [], allergens: [], cost: 2, prep: 2, source: "USDA" },
  { id: "ervilha", name: "Ervilha", group: "leguminosas", roles: ["legume"], n: { kcal: 74, carbs: 13.4, protein: 4.6, fat: 0.4, fiber: 5.1, sodiumMg: 372 }, unit: {"s":"colher de servir","p":"colheres de servir","g":40}, step: 0, min: 80, max: 160, tags: [], allergens: [], cost: 1, prep: 1, source: "TACO 560" },
  { id: "frango_grelhado", name: "Peito de frango grelhado", group: "carnes", roles: ["protein"], n: { kcal: 159, carbs: 0, protein: 32, fat: 2.5, fiber: 0, sodiumMg: 50 }, unit: {"s":"filé médio","p":"filés médios","g":100}, step: 10, min: 60, max: 300, tags: ["meat"], allergens: [], cost: 1, prep: 2, source: "TACO 410" },
  { id: "frango_desfiado", name: "Frango desfiado", group: "carnes", roles: ["protein"], n: { kcal: 163, carbs: 0, protein: 31.5, fat: 3.2, fiber: 0, sodiumMg: 36 }, unit: {"s":"colher de sopa","p":"colheres de sopa","g":25}, step: 10, min: 50, max: 300, tags: ["meat"], allergens: [], cost: 1, prep: 2, source: "TACO 408" },
  { id: "sobrecoxa", name: "Sobrecoxa assada sem pele", group: "carnes", roles: ["protein"], n: { kcal: 233, carbs: 0, protein: 29.2, fat: 12, fiber: 0, sodiumMg: 106 }, unit: {"s":"sobrecoxa","p":"sobrecoxas","g":90}, step: 10, min: 60, max: 300, tags: ["meat"], allergens: [], cost: 1, prep: 2, source: "TACO 413" },
  { id: "carne_moida", name: "Carne moída (acém)", group: "carnes", roles: ["protein"], n: { kcal: 212, carbs: 0, protein: 26.7, fat: 10.9, fiber: 0, sodiumMg: 52 }, unit: {"s":"colher de sopa","p":"colheres de sopa","g":25}, step: 10, min: 50, max: 300, tags: ["meat"], allergens: [], cost: 2, prep: 2, source: "TACO 326" },
  { id: "patinho", name: "Bife de patinho grelhado", group: "carnes", roles: ["protein"], n: { kcal: 219, carbs: 0, protein: 35.9, fat: 7.3, fiber: 0, sodiumMg: 60 }, unit: {"s":"bife médio","p":"bifes médios","g":100}, step: 10, min: 60, max: 300, tags: ["meat"], allergens: [], cost: 2, prep: 2, source: "TACO 377" },
  { id: "alcatra", name: "Alcatra grelhada", group: "carnes", roles: ["protein"], n: { kcal: 241, carbs: 0, protein: 31.9, fat: 11.6, fiber: 0, sodiumMg: 52 }, unit: {"s":"bife médio","p":"bifes médios","g":100}, step: 10, min: 60, max: 300, tags: ["meat"], allergens: [], cost: 3, prep: 2, source: "TACO 370" },
  { id: "carne_panela", name: "Carne de panela (coxão mole)", group: "carnes", roles: ["protein"], n: { kcal: 219, carbs: 0, protein: 32.4, fat: 8.9, fiber: 0, sodiumMg: 44 }, unit: {"s":"pedaço médio","p":"pedaços médios","g":80}, step: 10, min: 60, max: 300, tags: ["meat"], allergens: [], cost: 2, prep: 3, source: "TACO 351" },
  { id: "lagarto", name: "Lagarto cozido", group: "carnes", roles: ["protein"], n: { kcal: 222, carbs: 0, protein: 32.9, fat: 9.1, fiber: 0, sodiumMg: 48 }, unit: {"s":"fatia","p":"fatias","g":50}, step: 10, min: 60, max: 300, tags: ["meat"], allergens: [], cost: 2, prep: 3, source: "TACO 363" },
  { id: "figado", name: "Fígado bovino grelhado", group: "carnes", roles: ["protein"], n: { kcal: 225, carbs: 4.2, protein: 29.9, fat: 9, fiber: 0, sodiumMg: 82 }, unit: {"s":"bife médio","p":"bifes médios","g":100}, step: 10, min: 60, max: 200, tags: ["meat"], allergens: [], cost: 1, prep: 2, source: "TACO 356" },
  { id: "lombo", name: "Lombo de porco assado", group: "carnes", roles: ["protein"], n: { kcal: 210, carbs: 0, protein: 35.7, fat: 6.4, fiber: 0, sodiumMg: 39 }, unit: {"s":"fatia","p":"fatias","g":50}, step: 10, min: 60, max: 300, tags: ["meat"], allergens: [], cost: 2, prep: 3, source: "TACO 432" },
  { id: "pernil", name: "Pernil assado", group: "carnes", roles: ["protein"], n: { kcal: 262, carbs: 0, protein: 32.1, fat: 13.9, fiber: 0, sodiumMg: 62 }, unit: {"s":"fatia","p":"fatias","g":50}, step: 10, min: 60, max: 300, tags: ["meat"], allergens: [], cost: 2, prep: 3, source: "TACO 435" },
  { id: "peito_peru", name: "Peito de peru", group: "carnes", roles: ["bprotein"], n: { kcal: 163, carbs: 0, protein: 26.2, fat: 5.7, fiber: 0, sodiumMg: 628 }, unit: {"s":"fatia","p":"fatias","g":20}, step: 10, min: 20, max: 100, tags: ["meat"], allergens: [], cost: 2, prep: 1, source: "TACO 425" },
  { id: "peixe_branco", name: "Peixe branco assado (merluza)", group: "peixes", roles: ["protein"], n: { kcal: 122, carbs: 0, protein: 26.6, fat: 0.9, fiber: 0, sodiumMg: 120 }, unit: {"s":"filé médio","p":"filés médios","g":100}, step: 10, min: 60, max: 300, tags: ["fish"], allergens: ["peixe"], cost: 2, prep: 2, source: "TACO 301" },
  { id: "abadejo", name: "Abadejo grelhado", group: "peixes", roles: ["protein"], n: { kcal: 130, carbs: 0, protein: 27.6, fat: 1.3, fiber: 0, sodiumMg: 305 }, unit: {"s":"filé médio","p":"filés médios","g":100}, step: 10, min: 60, max: 300, tags: ["fish"], allergens: ["peixe"], cost: 2, prep: 2, source: "TACO 276" },
  { id: "salmao", name: "Salmão grelhado", group: "peixes", roles: ["protein"], n: { kcal: 243, carbs: 0, protein: 26.1, fat: 14.5, fiber: 0, sodiumMg: 96 }, unit: {"s":"posta média","p":"postas médias","g":100}, step: 10, min: 60, max: 250, tags: ["fish"], allergens: ["peixe"], cost: 3, prep: 2, source: "TACO 317" },
  { id: "sardinha", name: "Sardinha assada", group: "peixes", roles: ["protein"], n: { kcal: 164, carbs: 0, protein: 32.2, fat: 3, fiber: 0, sodiumMg: 74 }, unit: {"s":"unidade","p":"unidades","g":40}, step: 10, min: 40, max: 240, tags: ["fish"], allergens: ["peixe"], cost: 1, prep: 2, source: "TACO 318" },
  { id: "atum", name: "Atum em conserva (drenado)", group: "peixes", roles: ["protein","bprotein"], n: { kcal: 166, carbs: 0, protein: 26.2, fat: 6, fiber: 0, sodiumMg: 362 }, unit: {"s":"colher de sopa","p":"colheres de sopa","g":20}, step: 10, min: 40, max: 160, tags: ["fish"], allergens: ["peixe"], cost: 2, prep: 1, source: "TACO 277" },
  { id: "camarao", name: "Camarão cozido", group: "peixes", roles: ["protein"], n: { kcal: 90, carbs: 0, protein: 19, fat: 1, fiber: 0, sodiumMg: 367 }, unit: {"s":"colher de sopa","p":"colheres de sopa","g":20}, step: 10, min: 60, max: 300, tags: ["seafood"], allergens: ["frutos_do_mar"], cost: 3, prep: 2, source: "TACO 284" },
  { id: "ovo", name: "Ovo cozido", group: "ovos", roles: ["protein","bprotein"], n: { kcal: 146, carbs: 0.6, protein: 13.3, fat: 9.5, fiber: 0, sodiumMg: 146 }, unit: {"s":"unidade","p":"unidades","g":50}, step: 50, min: 50, max: 200, tags: ["egg"], allergens: ["ovo"], cost: 1, prep: 1, source: "TACO 488" },
  { id: "leite_desnatado", name: "Leite desnatado", group: "laticinios", roles: ["bprotein"], n: { kcal: 35, carbs: 4.9, protein: 3.4, fat: 0.2, fiber: 0, sodiumMg: 51 }, unit: {"s":"copo","p":"copos","g":200}, step: 50, min: 100, max: 400, tags: ["dairy","lactose"], allergens: ["leite"], cost: 1, prep: 1, source: "USDA" },
  { id: "leite_integral", name: "Leite integral", group: "laticinios", roles: ["bprotein"], n: { kcal: 61, carbs: 4.7, protein: 3.2, fat: 3.3, fiber: 0, sodiumMg: 43 }, unit: {"s":"copo","p":"copos","g":200}, step: 50, min: 100, max: 400, tags: ["dairy","lactose"], allergens: ["leite"], cost: 1, prep: 1, source: "USDA" },
  { id: "leite_sem_lactose", name: "Leite sem lactose desnatado", group: "laticinios", roles: ["bprotein"], n: { kcal: 35, carbs: 4.9, protein: 3.4, fat: 0.2, fiber: 0, sodiumMg: 51 }, unit: {"s":"copo","p":"copos","g":200}, step: 50, min: 100, max: 400, tags: ["dairy"], allergens: ["leite"], cost: 2, prep: 1, source: "USDA" },
  { id: "iogurte_natural", name: "Iogurte natural", group: "laticinios", roles: ["bprotein"], n: { kcal: 51, carbs: 1.9, protein: 4.1, fat: 3, fiber: 0, sodiumMg: 52 }, unit: {"s":"pote","p":"potes","g":170}, step: 10, min: 100, max: 340, tags: ["dairy","lactose"], allergens: ["leite"], cost: 1, prep: 1, source: "TACO 448" },
  { id: "iogurte_desnatado", name: "Iogurte natural desnatado", group: "laticinios", roles: ["bprotein"], n: { kcal: 41, carbs: 5.8, protein: 3.8, fat: 0.3, fiber: 0, sodiumMg: 60 }, unit: {"s":"pote","p":"potes","g":170}, step: 10, min: 100, max: 340, tags: ["dairy","lactose"], allergens: ["leite"], cost: 2, prep: 1, source: "TACO 449" },
  { id: "queijo_minas", name: "Queijo minas frescal", group: "laticinios", roles: ["bprotein"], n: { kcal: 264, carbs: 3.2, protein: 17.4, fat: 20.2, fiber: 0, sodiumMg: 31 }, unit: {"s":"fatia","p":"fatias","g":30}, step: 10, min: 20, max: 90, tags: ["dairy","lactose"], allergens: ["leite"], cost: 2, prep: 1, source: "TACO 461" },
  { id: "mussarela", name: "Queijo muçarela", group: "laticinios", roles: ["bprotein"], n: { kcal: 330, carbs: 3, protein: 22.6, fat: 25.2, fiber: 0, sodiumMg: 581 }, unit: {"s":"fatia","p":"fatias","g":15}, step: 15, min: 15, max: 60, tags: ["dairy","lactose"], allergens: ["leite"], cost: 2, prep: 1, source: "TACO 463" },
  { id: "ricota", name: "Ricota", group: "laticinios", roles: ["bprotein"], n: { kcal: 121, carbs: 18.5, protein: 5.8, fat: 2.8, fiber: 0, sodiumMg: 412 }, unit: {"s":"fatia","p":"fatias","g":30}, step: 10, min: 30, max: 120, tags: ["dairy","lactose"], allergens: ["leite"], cost: 2, prep: 1, source: "TACO 466" },
  { id: "bebida_soja", name: "Bebida de soja", group: "laticinios", roles: ["bprotein"], n: { kcal: 39, carbs: 4.3, protein: 2.4, fat: 1.6, fiber: 0.4, sodiumMg: 57 }, unit: {"s":"copo","p":"copos","g":200}, step: 50, min: 100, max: 400, tags: [], allergens: ["soja"], cost: 2, prep: 1, source: "TACO 582" },
  { id: "tofu", name: "Tofu", group: "proteinas_vegetais", roles: ["protein","bprotein"], n: { kcal: 64, carbs: 2.1, protein: 6.6, fat: 4, fiber: 0.8, sodiumMg: 1 }, unit: {"s":"fatia","p":"fatias","g":50}, step: 10, min: 50, max: 400, tags: [], allergens: ["soja"], cost: 2, prep: 2, source: "TACO 584" },
  { id: "pts", name: "Proteína de soja (PTS, peso seco)", group: "proteinas_vegetais", roles: ["protein"], n: { kcal: 330, carbs: 30, protein: 52, fat: 1, fiber: 16, sodiumMg: 10 }, unit: {"s":"colher de sopa (seca)","p":"colheres de sopa (secas)","g":10}, step: 5, min: 20, max: 80, tags: [], allergens: ["soja"], cost: 1, prep: 2, source: "USDA" },
  { id: "banana", name: "Banana-prata", group: "frutas", roles: ["fruit"], n: { kcal: 98, carbs: 26, protein: 1.3, fat: 0.1, fiber: 2, sodiumMg: 0 }, unit: {"s":"unidade","p":"unidades","g":70}, step: 70, min: 70, max: 70, tags: [], allergens: [], cost: 1, prep: 1, source: "TACO 182" },
  { id: "maca", name: "Maçã", group: "frutas", roles: ["fruit"], n: { kcal: 56, carbs: 15.2, protein: 0.3, fat: 0, fiber: 1.3, sodiumMg: 0 }, unit: {"s":"unidade","p":"unidades","g":130}, step: 130, min: 130, max: 130, tags: [], allergens: [], cost: 1, prep: 1, source: "TACO 222" },
  { id: "mamao", name: "Mamão papaia", group: "frutas", roles: ["fruit"], n: { kcal: 40, carbs: 10.4, protein: 0.5, fat: 0.1, fiber: 1, sodiumMg: 2 }, unit: {"s":"fatia média","p":"fatias médias","g":150}, step: 150, min: 150, max: 150, tags: [], allergens: [], cost: 1, prep: 1, source: "TACO 226" },
  { id: "laranja", name: "Laranja-pera", group: "frutas", roles: ["fruit"], n: { kcal: 37, carbs: 8.9, protein: 1, fat: 0.1, fiber: 0.8, sodiumMg: 0 }, unit: {"s":"unidade","p":"unidades","g":140}, step: 140, min: 140, max: 140, tags: [], allergens: [], cost: 1, prep: 1, source: "TACO 214" },
  { id: "tangerina", name: "Tangerina (poncã)", group: "frutas", roles: ["fruit"], n: { kcal: 38, carbs: 9.6, protein: 0.8, fat: 0.1, fiber: 0.9, sodiumMg: 0 }, unit: {"s":"unidade","p":"unidades","g":135}, step: 135, min: 135, max: 135, tags: [], allergens: [], cost: 1, prep: 1, source: "TACO 251" },
  { id: "abacaxi", name: "Abacaxi", group: "frutas", roles: ["fruit"], n: { kcal: 48, carbs: 12.3, protein: 0.9, fat: 0.1, fiber: 1, sodiumMg: 0 }, unit: {"s":"fatia","p":"fatias","g":75}, step: 150, min: 150, max: 150, tags: [], allergens: [], cost: 1, prep: 1, source: "TACO 164" },
  { id: "melancia", name: "Melancia", group: "frutas", roles: ["fruit"], n: { kcal: 33, carbs: 8.1, protein: 0.9, fat: 0, fiber: 0.1, sodiumMg: 0 }, unit: {"s":"fatia","p":"fatias","g":200}, step: 200, min: 200, max: 200, tags: [], allergens: [], cost: 1, prep: 1, source: "TACO 235" },
  { id: "melao", name: "Melão", group: "frutas", roles: ["fruit"], n: { kcal: 29, carbs: 7.5, protein: 0.7, fat: 0, fiber: 0.3, sodiumMg: 11 }, unit: {"s":"fatia","p":"fatias","g":90}, step: 180, min: 180, max: 180, tags: [], allergens: [], cost: 1, prep: 1, source: "TACO 236" },
  { id: "morango", name: "Morango", group: "frutas", roles: ["fruit"], n: { kcal: 30, carbs: 6.8, protein: 0.9, fat: 0.3, fiber: 1.7, sodiumMg: 0 }, unit: {"s":"xícara","p":"xícaras","g":150}, step: 150, min: 150, max: 150, tags: [], allergens: [], cost: 2, prep: 1, source: "TACO 239" },
  { id: "uva", name: "Uva", group: "frutas", roles: ["fruit"], n: { kcal: 53, carbs: 13.6, protein: 0.7, fat: 0.2, fiber: 0.9, sodiumMg: 0 }, unit: {"s":"cacho pequeno","p":"cachos pequenos","g":100}, step: 100, min: 100, max: 100, tags: [], allergens: [], cost: 2, prep: 1, source: "TACO 256" },
  { id: "manga", name: "Manga", group: "frutas", roles: ["fruit"], n: { kcal: 51, carbs: 12.8, protein: 0.9, fat: 0.2, fiber: 2.1, sodiumMg: 0 }, unit: {"s":"unidade pequena","p":"unidades pequenas","g":140}, step: 140, min: 140, max: 140, tags: [], allergens: [], cost: 1, prep: 1, source: "TACO 231" },
  { id: "goiaba", name: "Goiaba", group: "frutas", roles: ["fruit"], n: { kcal: 54, carbs: 13, protein: 1.1, fat: 0.4, fiber: 6.2, sodiumMg: 0 }, unit: {"s":"unidade","p":"unidades","g":150}, step: 150, min: 150, max: 150, tags: [], allergens: [], cost: 1, prep: 1, source: "TACO 200" },
  { id: "kiwi", name: "Kiwi", group: "frutas", roles: ["fruit"], n: { kcal: 51, carbs: 11.5, protein: 1.3, fat: 0.6, fiber: 2.7, sodiumMg: 0 }, unit: {"s":"unidade","p":"unidades","g":75}, step: 150, min: 150, max: 150, tags: [], allergens: [], cost: 2, prep: 1, source: "TACO 207" },
  { id: "pera", name: "Pera", group: "frutas", roles: ["fruit"], n: { kcal: 53, carbs: 14, protein: 0.6, fat: 0.1, fiber: 3, sodiumMg: 0 }, unit: {"s":"unidade","p":"unidades","g":130}, step: 130, min: 130, max: 130, tags: [], allergens: [], cost: 2, prep: 1, source: "TACO 243" },
  { id: "acai", name: "Açaí (polpa sem açúcar)", group: "frutas", roles: ["fruit"], n: { kcal: 58, carbs: 6.2, protein: 0.8, fat: 3.9, fiber: 2.6, sodiumMg: 5 }, unit: {"s":"polpa","p":"polpas","g":100}, step: 100, min: 100, max: 100, tags: [], allergens: [], cost: 2, prep: 1, source: "TACO 168" },
  { id: "alface", name: "Alface", group: "verduras", roles: ["veg_raw"], n: { kcal: 11, carbs: 1.7, protein: 1.3, fat: 0.2, fiber: 1.8, sodiumMg: 3 }, unit: {"s":"prato de sobremesa","p":"pratos de sobremesa","g":40}, step: 40, min: 40, max: 40, tags: [], allergens: [], cost: 1, prep: 1, source: "TACO 78" },
  { id: "tomate", name: "Tomate", group: "verduras", roles: ["veg_raw"], n: { kcal: 15, carbs: 3.1, protein: 1.1, fat: 0.2, fiber: 1.2, sodiumMg: 1 }, unit: {"s":"unidade","p":"unidades","g":80}, step: 80, min: 80, max: 80, tags: [], allergens: [], cost: 1, prep: 1, source: "TACO 157" },
  { id: "pepino", name: "Pepino", group: "verduras", roles: ["veg_raw"], n: { kcal: 10, carbs: 2, protein: 0.9, fat: 0, fiber: 1.1, sodiumMg: 0 }, unit: {"s":"porção","p":"porções","g":60}, step: 60, min: 60, max: 60, tags: [], allergens: [], cost: 1, prep: 1, source: "TACO 142" },
  { id: "rucula", name: "Rúcula", group: "verduras", roles: ["veg_raw"], n: { kcal: 13, carbs: 2.2, protein: 1.8, fat: 0.1, fiber: 1.7, sodiumMg: 9 }, unit: {"s":"prato de sobremesa","p":"pratos de sobremesa","g":30}, step: 30, min: 30, max: 30, tags: [], allergens: [], cost: 2, prep: 1, source: "TACO 152" },
  { id: "agriao", name: "Agrião", group: "verduras", roles: ["veg_raw"], n: { kcal: 17, carbs: 2.3, protein: 2.7, fat: 0.2, fiber: 2.1, sodiumMg: 7 }, unit: {"s":"prato de sobremesa","p":"pratos de sobremesa","g":30}, step: 30, min: 30, max: 30, tags: [], allergens: [], cost: 2, prep: 1, source: "TACO 75" },
  { id: "cenoura_crua", name: "Cenoura ralada", group: "verduras", roles: ["veg_raw"], n: { kcal: 34, carbs: 7.7, protein: 1.3, fat: 0.2, fiber: 3.2, sodiumMg: 3 }, unit: {"s":"colher de sopa","p":"colheres de sopa","g":12}, step: 36, min: 36, max: 36, tags: [], allergens: [], cost: 1, prep: 1, source: "TACO 110" },
  { id: "repolho", name: "Repolho", group: "verduras", roles: ["veg_raw"], n: { kcal: 17, carbs: 3.9, protein: 0.9, fat: 0.1, fiber: 1.9, sodiumMg: 4 }, unit: {"s":"colher de sopa","p":"colheres de sopa","g":15}, step: 45, min: 45, max: 45, tags: [], allergens: [], cost: 1, prep: 1, source: "TACO 149" },
  { id: "brocolis", name: "Brócolis cozido", group: "verduras", roles: ["veg_cooked"], n: { kcal: 25, carbs: 4.4, protein: 2.1, fat: 0.5, fiber: 3.4, sodiumMg: 2 }, unit: {"s":"colher de servir","p":"colheres de servir","g":30}, step: 60, min: 60, max: 60, tags: [], allergens: [], cost: 1, prep: 2, source: "TACO 100" },
  { id: "couve_flor", name: "Couve-flor cozida", group: "verduras", roles: ["veg_cooked"], n: { kcal: 19, carbs: 3.9, protein: 1.2, fat: 0.3, fiber: 2.1, sodiumMg: 2 }, unit: {"s":"colher de servir","p":"colheres de servir","g":30}, step: 60, min: 60, max: 60, tags: [], allergens: [], cost: 1, prep: 2, source: "TACO 118" },
  { id: "abobrinha", name: "Abobrinha refogada", group: "verduras", roles: ["veg_cooked"], n: { kcal: 24, carbs: 4.2, protein: 1.1, fat: 0.8, fiber: 1.4, sodiumMg: 2 }, unit: {"s":"colher de servir","p":"colheres de servir","g":30}, step: 60, min: 60, max: 60, tags: [], allergens: [], cost: 1, prep: 2, source: "TACO 72" },
  { id: "cenoura_cozida", name: "Cenoura cozida", group: "verduras", roles: ["veg_cooked"], n: { kcal: 30, carbs: 6.7, protein: 0.8, fat: 0.2, fiber: 2.6, sodiumMg: 8 }, unit: {"s":"colher de servir","p":"colheres de servir","g":30}, step: 60, min: 60, max: 60, tags: [], allergens: [], cost: 1, prep: 2, source: "TACO 109" },
  { id: "chuchu", name: "Chuchu cozido", group: "verduras", roles: ["veg_cooked"], n: { kcal: 19, carbs: 4.8, protein: 0.4, fat: 0, fiber: 1, sodiumMg: 2 }, unit: {"s":"colher de servir","p":"colheres de servir","g":30}, step: 60, min: 60, max: 60, tags: [], allergens: [], cost: 1, prep: 2, source: "TACO 112" },
  { id: "abobora", name: "Abóbora cabotiá cozida", group: "verduras", roles: ["veg_cooked"], n: { kcal: 48, carbs: 10.8, protein: 1.4, fat: 0.7, fiber: 2.5, sodiumMg: 1 }, unit: {"s":"colher de servir","p":"colheres de servir","g":30}, step: 60, min: 60, max: 60, tags: [], allergens: [], cost: 1, prep: 2, source: "TACO 64" },
  { id: "berinjela", name: "Berinjela cozida", group: "verduras", roles: ["veg_cooked"], n: { kcal: 19, carbs: 4.5, protein: 0.7, fat: 0.1, fiber: 2.5, sodiumMg: 1 }, unit: {"s":"colher de servir","p":"colheres de servir","g":30}, step: 60, min: 60, max: 60, tags: [], allergens: [], cost: 1, prep: 2, source: "TACO 95" },
  { id: "beterraba", name: "Beterraba cozida", group: "verduras", roles: ["veg_cooked"], n: { kcal: 32, carbs: 7.2, protein: 1.3, fat: 0.1, fiber: 1.9, sodiumMg: 23 }, unit: {"s":"colher de sopa","p":"colheres de sopa","g":20}, step: 60, min: 60, max: 60, tags: [], allergens: [], cost: 1, prep: 2, source: "TACO 97" },
  { id: "vagem", name: "Vagem", group: "verduras", roles: ["veg_cooked"], n: { kcal: 25, carbs: 5.3, protein: 1.8, fat: 0.2, fiber: 2.4, sodiumMg: 0 }, unit: {"s":"colher de servir","p":"colheres de servir","g":30}, step: 60, min: 60, max: 60, tags: [], allergens: [], cost: 1, prep: 2, source: "TACO 162" },
  { id: "couve", name: "Couve refogada", group: "verduras", roles: ["veg_cooked"], n: { kcal: 90, carbs: 8.7, protein: 1.7, fat: 6.6, fiber: 5.7, sodiumMg: 11 }, unit: {"s":"colher de servir","p":"colheres de servir","g":20}, step: 40, min: 40, max: 40, tags: [], allergens: [], cost: 1, prep: 2, source: "TACO 116" },
  { id: "azeite", name: "Azeite de oliva", group: "gorduras", roles: ["fat"], n: { kcal: 884, carbs: 0, protein: 0, fat: 100, fiber: 0, sodiumMg: 0 }, unit: {"s":"colher de chá","p":"colheres de chá","g":4}, step: 4, min: 4, max: 12, tags: [], allergens: [], cost: 2, prep: 1, source: "TACO 260" },
  { id: "manteiga", name: "Manteiga", group: "gorduras", roles: ["bfat"], n: { kcal: 726, carbs: 0.1, protein: 0.4, fat: 82.4, fiber: 0, sodiumMg: 579 }, unit: {"s":"ponta de faca","p":"pontas de faca","g":5}, step: 5, min: 5, max: 5, tags: ["dairy","lactose"], allergens: ["leite"], cost: 1, prep: 1, source: "TACO 261" },
  { id: "castanha_para", name: "Castanha-do-pará", group: "gorduras", roles: ["nuts"], n: { kcal: 643, carbs: 15.1, protein: 14.5, fat: 63.5, fiber: 7.9, sodiumMg: 1 }, unit: {"s":"unidade","p":"unidades","g":4}, step: 4, min: 8, max: 24, tags: [], allergens: ["castanhas"], cost: 3, prep: 1, source: "TACO 589" },
  { id: "castanha_caju", name: "Castanha de caju", group: "gorduras", roles: ["nuts"], n: { kcal: 570, carbs: 29.1, protein: 18.5, fat: 46.3, fiber: 3.7, sodiumMg: 125 }, unit: {"s":"colher de sopa","p":"colheres de sopa","g":10}, step: 5, min: 10, max: 60, tags: [], allergens: ["castanhas"], cost: 3, prep: 1, source: "TACO 588" },
  { id: "amendoim", name: "Amendoim torrado", group: "gorduras", roles: ["nuts"], n: { kcal: 606, carbs: 18.7, protein: 22.5, fat: 54, fiber: 7.8, sodiumMg: 376 }, unit: {"s":"colher de sopa","p":"colheres de sopa","g":15}, step: 5, min: 10, max: 60, tags: [], allergens: ["amendoim"], cost: 1, prep: 1, source: "TACO 558" },
  { id: "nozes", name: "Nozes", group: "gorduras", roles: ["nuts"], n: { kcal: 620, carbs: 18.4, protein: 14, fat: 59.4, fiber: 7.2, sodiumMg: 5 }, unit: {"s":"unidade","p":"unidades","g":5}, step: 5, min: 10, max: 60, tags: [], allergens: ["castanhas"], cost: 3, prep: 1, source: "TACO 597" },
  { id: "amendoas", name: "Amêndoas", group: "gorduras", roles: ["nuts"], n: { kcal: 581, carbs: 29.5, protein: 18.6, fat: 47.3, fiber: 11.6, sodiumMg: 279 }, unit: {"s":"colher de sopa","p":"colheres de sopa","g":10}, step: 5, min: 10, max: 60, tags: [], allergens: ["castanhas"], cost: 3, prep: 1, source: "TACO 587" },
];

export const FOOD_BY_ID = new Map(FOODS.map((f) => [f.id, f]));

export const GROUP_LABEL: Record<FoodGroup, string> = {
  cereais: "Cereais e pães",
  tuberculos: "Batatas e raízes",
  leguminosas: "Feijões e leguminosas",
  carnes: "Carnes",
  peixes: "Peixes e frutos do mar",
  ovos: "Ovos",
  laticinios: "Leite, iogurte e queijos",
  proteinas_vegetais: "Proteínas vegetais",
  frutas: "Frutas",
  verduras: "Verduras e legumes",
  gorduras: "Azeite e castanhas",
};

export const GROUP_ORDER: FoodGroup[] = [
  "carnes",
  "peixes",
  "ovos",
  "proteinas_vegetais",
  "laticinios",
  "cereais",
  "tuberculos",
  "leguminosas",
  "verduras",
  "frutas",
  "gorduras",
];
