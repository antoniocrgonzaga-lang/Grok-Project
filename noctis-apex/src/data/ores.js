// =====================================================================
//  ores.js — tipos de minério.
//
//  Preço de venda fica em balance.js (ORE_PRICES), como todo valor em
//  créditos. Aqui ficam só nome, aparência e dificuldade.
//
//   color    -> cor do cristal no asteroide (e da carga no HUD)
//   hardness -> quão difícil de extrair: multiplica o tempo para tirar
//               cada unidade (1 = normal; 2 = leva o dobro)
//   rare     -> destaque visual (brilho mais forte) e no resumo de venda
// =====================================================================

export const ORES = {
  iron: {
    name: 'Ferro',
    color: 0x8fa3b8,
    hardness: 1,
  },
  titanium: {
    name: 'Titânio',
    color: 0xe8eef5,
    hardness: 1.3,
  },
  helium3: {
    name: 'Cristal de Hélio-3',
    color: 0x40e8ff,
    hardness: 1.6,
  },
  iridite: {
    name: 'Iridita',
    color: 0xc050ff,
    hardness: 2.2,
    rare: true,
  },
};
