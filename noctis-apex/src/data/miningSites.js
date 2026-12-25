// =====================================================================
//  miningSites.js — destinos de mineração (aba "Mineração" do hangar).
//
//  Adicionar um local = adicionar uma entrada aqui. Nomes provisórios:
//  troque à vontade quando o planeta do jogo tiver nome.
//
//  Campos:
//   danger      -> 1 a 3 (estrelas na tela e quantos drones aparecem)
//   backdrop    -> corpo celeste ao fundo: 'grey' (lua cinza), 'volcanic'
//                  (lua vulcânica) ou 'gasGiant' (gigante gasoso com anéis)
//                  — ver environments/miningField.js
//   rockColor   -> cor das rochas (opcional; padrão: rocha cinza-marrom)
//   ores        -> { idDoMinério: peso }: chance relativa de cada nó ser
//                  daquele minério (ids em ores.js)
//   nodeCount   -> quantos nós de minério há no local
//   nodeUnits   -> [mínimo, máximo] de unidades em cada nó
//   rockCount   -> rochas grandes (decoração e obstáculo)
//   drifters    -> rochas pequenas à deriva, que causam dano ao bater
//   drones      -> null (sem piratas) ou { interval: [min, max] segundos
//                  entre ataques, count: [min, max] drones por ataque }
// =====================================================================

export const MINING_SITES = {
  vesper: {
    name: 'Lua Vésper',
    description: 'A lua cinzenta mais próxima. Ferro e titânio em abundância, e nenhum pirata por perto.',
    danger: 1,
    backdrop: 'grey',
    ores: { iron: 0.6, titanium: 0.4 },
    nodeCount: 18,
    nodeUnits: [3, 6],
    rockCount: 70,
    drifters: 6,
    drones: null,
  },

  belt: {
    name: 'Cinturão de Asteroides',
    description: 'Rochas densas com titânio e cristais de hélio-3. Drones piratas patrulham a região de vez em quando.',
    danger: 2,
    backdrop: 'grey',
    ores: { titanium: 0.55, helium3: 0.45 },
    nodeCount: 20,
    nodeUnits: [3, 6],
    rockCount: 110,
    drifters: 10,
    drones: { interval: [70, 100], count: [1, 2] },
  },

  volcanic: {
    name: 'Lua Vulcânica',
    description: 'Iridita, o minério mais valioso, brota perto dos vulcões. Os piratas sabem disso e atacam com frequência.',
    danger: 3,
    backdrop: 'volcanic',
    ores: { helium3: 0.55, iridite: 0.45 },
    nodeCount: 16,
    nodeUnits: [2, 5],
    rockCount: 90,
    drifters: 12,
    drones: { interval: [35, 55], count: [2, 3] },
  },

  // Fase 4: dentro dos anéis do gigante gasoso. Gelo e cristais, muito
  // hélio-3 e veios de iridita; mais nós que a Lua Vulcânica, mas longe
  // da base: os piratas aparecem em grupos.
  rings: {
    name: 'Anéis de Cristal',
    description: 'Os anéis do gigante gasoso: fragmentos de gelo cheios de hélio-3 e veios raros de iridita. Rende bem, mas os piratas caçam mineradores por aqui.',
    danger: 3,
    backdrop: 'gasGiant',
    rockColor: 0x9cc4d8,
    ores: { helium3: 0.65, iridite: 0.35 },
    nodeCount: 22,
    nodeUnits: [3, 6],
    rockCount: 130,
    drifters: 14,
    drones: { interval: [45, 70], count: [2, 3] },
  },
};
