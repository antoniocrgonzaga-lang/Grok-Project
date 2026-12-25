// =====================================================================
//  missions.js — missões disponíveis no hangar.
//
//  Adicionar uma missão = adicionar uma entrada aqui. A recompensa vem de
//  balance.js pela dificuldade (opcionalmente ajustada por
//  rewardMultiplier).
//
//  Campos:
//   type        -> 'eliminate' (destruir as ondas) ou 'defend' (proteger
//                  uma estrutura; ver objectives/defend.js)
//   environment -> 'orbit' (espaço) ou 'atmosphere' (voo sobre o planeta)
//   backdrop    -> só na órbita: planeta ao fundo, 'volcanic' (padrão, o
//                  planeta da base), 'gasGiant' (o gigante com anéis) ou
//                  'moon' (a Lua Rochosa em Crescente)
//   structure   -> só em 'defend': id em structures.js
//   duration    -> só em 'defend': resistir X segundos (sem isto, vence ao
//                  destruir a última onda). waveInterval = segundos entre
//                  ondas; a lista de ondas recomeça quando acaba.
//   difficulty  -> 1 a 5
//   parTime     -> segundos para ganhar o bônus de tempo cheio
//   requires    -> id de missão que precisa estar concluída (ou null)
//   waves       -> lista de ondas; cada onda é uma lista de
//                  { enemy: id em enemies.js, count: quantidade,
//                    target: 'structure' | 'player' (opcional) }
//   spawnDistance -> distância do jogador em que as ondas aparecem
// =====================================================================

export const MISSIONS = {
  m01_perimetro: {
    name: 'Limpeza de Perímetro',
    type: 'eliminate',
    environment: 'orbit',
    difficulty: 1,
    briefing:
      'Um esquadrão pirata está atacando cargueiros na órbita baixa. ' +
      'Elimine as três ondas. Relatos indicam que o líder deles, "Corvo", ' +
      'aparece quando o grupo começa a perder.',
    parTime: 210,
    requires: null,
    spawnDistance: 650,
    waves: [
      [{ enemy: 'pirate_fighter', count: 3 }],
      [{ enemy: 'pirate_fighter', count: 4 }],
      [
        { enemy: 'pirate_fighter', count: 3 },
        { enemy: 'pirate_ace', count: 1 },
      ],
    ],
  },

  m02_emboscada: {
    name: 'Emboscada no Cinturão',
    type: 'eliminate',
    environment: 'orbit',
    difficulty: 2,
    briefing:
      'Depois do golpe no perímetro, os piratas reagruparam entre os destroços. ' +
      'São quatro ondas, cada vez maiores, e o "Corvo" voltou para se vingar. ' +
      'Use as rochas para quebrar a mira deles.',
    parTime: 270,
    requires: 'm01_perimetro',
    spawnDistance: 650,
    waves: [
      [{ enemy: 'pirate_fighter', count: 4 }],
      [{ enemy: 'pirate_fighter', count: 5 }],
      [{ enemy: 'pirate_fighter', count: 6 }],
      [
        { enemy: 'pirate_fighter', count: 4 },
        { enemy: 'pirate_ace', count: 1 },
      ],
    ],
  },

  m03_ninho: {
    name: 'Ninho dos Corvos',
    type: 'eliminate',
    environment: 'orbit',
    difficulty: 3,
    briefing:
      'Rastreamos a base de lançamento dos piratas. Eles vão defender o ninho com ' +
      'tudo: o "Corvo" luta colado e em curva fechada; a "Gralha" passa rápido e ' +
      'sobe. Os dois juntos na última onda. Leve a melhor nave que puder pagar.',
    parTime: 330,
    requires: 'm02_emboscada',
    spawnDistance: 700,
    waves: [
      [{ enemy: 'pirate_fighter', count: 5 }],
      [
        { enemy: 'pirate_fighter', count: 4 },
        { enemy: 'pirate_ace_gralha', count: 1 },
      ],
      [{ enemy: 'pirate_fighter', count: 6 }],
      [
        { enemy: 'pirate_fighter', count: 3 },
        { enemy: 'pirate_ace', count: 1 },
        { enemy: 'pirate_ace_gralha', count: 1 },
      ],
    ],
  },

  // ---------- Fase 4 ----------

  // Primeira defesa: a refinaria de hélio-3 em órbita do gigante gasoso.
  m04_refinaria: {
    name: 'Refinaria sob Ataque',
    type: 'defend',
    environment: 'orbit',
    backdrop: 'gasGiant',
    structure: 'refinery_station',
    difficulty: 2,
    briefing:
      'Os piratas descobriram a Refinaria Áurea, na órbita do gigante gasoso. ' +
      'Bombardeiros vão direto na estação: derrube-os antes que cheguem. ' +
      'Caças mandados contra a refinaria largam o ataque se você atirar neles.',
    parTime: 300,
    requires: 'm01_perimetro',
    spawnDistance: 900,
    waves: [
      [{ enemy: 'pirate_fighter', count: 3, target: 'structure' }],
      [
        { enemy: 'pirate_bomber', count: 2 },
        { enemy: 'pirate_fighter', count: 2 },
      ],
      [
        { enemy: 'pirate_bomber', count: 3 },
        { enemy: 'pirate_fighter', count: 3, target: 'structure' },
      ],
      [
        { enemy: 'pirate_bomber', count: 2 },
        { enemy: 'pirate_fighter', count: 3 },
        { enemy: 'pirate_ace', count: 1 },
      ],
    ],
  },

  // Primeira missão na atmosfera: dogfight baixo, entre os morros.
  m05_canions: {
    name: 'Caçada nos Cânions',
    type: 'eliminate',
    environment: 'atmosphere',
    difficulty: 2,
    briefing:
      'Um esquadrão pirata desceu à atmosfera para saquear a superfície. ' +
      'Aqui embaixo há gravidade: mergulhar dá velocidade, subir custa, e o chão não perdoa. ' +
      'A "Gralha" lidera o grupo — e no ar ela fica ainda mais rápida.',
    parTime: 270,
    requires: 'm01_perimetro',
    spawnDistance: 650,
    waves: [
      [{ enemy: 'pirate_fighter', count: 4 }],
      [{ enemy: 'pirate_fighter', count: 5 }],
      [
        { enemy: 'pirate_fighter', count: 4 },
        { enemy: 'pirate_ace_gralha', count: 1 },
      ],
    ],
  },

  // Defesa por tempo: a base do próprio jogador, na superfície.
  m06_cerco: {
    name: 'Cerco ao Hangar',
    type: 'defend',
    environment: 'atmosphere',
    structure: 'surface_base',
    difficulty: 3,
    briefing:
      'É a nossa casa. Os piratas cercaram a base do Hangar Orbital e as ondas não param. ' +
      'Resista por 4 minutos até os reforços chegarem. Se a base cair, acabou.',
    parTime: 240,
    duration: 240,
    waveInterval: 50,
    requires: 'm05_canions',
    spawnDistance: 1000,
    waves: [
      [
        { enemy: 'pirate_bomber', count: 2 },
        { enemy: 'pirate_fighter', count: 2 },
      ],
      [{ enemy: 'pirate_fighter', count: 4, target: 'structure' }],
      [
        { enemy: 'pirate_bomber', count: 3 },
        { enemy: 'pirate_fighter', count: 2 },
      ],
      [
        { enemy: 'pirate_bomber', count: 2 },
        { enemy: 'pirate_fighter', count: 2 },
        { enemy: 'pirate_ace', count: 1 },
      ],
    ],
  },

  // Esquadrão na Lua Crescente: dogfight em órbita de uma lua rochosa, com
  // os caças novos (Lanceiros), o semi-chefe "Corvo-Rei" no meio e os ases
  // "Carcará" no fim. Um degrau acima do "Ninho dos Corvos".
  m07_lua: {
    name: 'Sombra da Lua Crescente',
    type: 'eliminate',
    environment: 'orbit',
    backdrop: 'moon',
    difficulty: 4,
    briefing:
      'Os piratas que fugiram do cerco se esconderam na sombra de uma lua rochosa. ' +
      'Eles trouxeram caças novos, os Lanceiros: rápidos e de canhão comprido. ' +
      'No meio da luta, o "Corvo" volta numa nave reforçada, bem mais dura de derrubar. ' +
      'E se você chegar ao fim, os Carcarás, a guarda de elite da frota, vêm em pessoa.',
    parTime: 420,
    requires: 'm06_cerco',
    spawnDistance: 750,
    waves: [
      [{ enemy: 'pirate_lanceiro', count: 5 }],
      [
        { enemy: 'pirate_lanceiro', count: 4 },
        { enemy: 'pirate_fighter', count: 3 },
      ],
      [
        { enemy: 'pirate_boss_corvo', count: 1 },
        { enemy: 'pirate_lanceiro', count: 3 },
      ],
      [
        { enemy: 'pirate_lanceiro', count: 5 },
        { enemy: 'pirate_fighter', count: 2 },
      ],
      [
        { enemy: 'pirate_ace_carcara', count: 2 },
        { enemy: 'pirate_lanceiro', count: 3 },
      ],
    ],
  },

  // Esquadrão no Horizonte de Eventos: o mesmo formato de "Sombra da Lua
  // Crescente" (5 ondas, semi-chefe no meio, ases no fim), um degrau acima,
  // com o Buraco Negro do usuário ao fundo (backdrop 'blackHole').
  m08_buraco_negro: {
    name: 'Horizonte de Eventos',
    type: 'eliminate',
    environment: 'orbit',
    backdrop: 'blackHole',
    difficulty: 5,
    rewardMultiplier: 0.85, // 9.000 x 0,85 = 7.650 (Lua: 6.000)
    briefing:
      'Depois da derrota na lua, a frota pirata recuou para onde ninguém ousa ir: a beira de um buraco negro. ' +
      'A luz do disco de acreção cega os radares e esconde os caças até a última hora. ' +
      'O "Corvo" voltou a se reerguer com bombardeiros de escolta, e os Carcarás juraram vingança. ' +
      'Lute sem olhar para o abismo por muito tempo.',
    parTime: 480,
    requires: 'm07_lua',
    spawnDistance: 780,
    waves: [
      [
        { enemy: 'pirate_lanceiro', count: 5 },
        { enemy: 'pirate_fighter', count: 2 },
      ],
      [
        { enemy: 'pirate_lanceiro', count: 4 },
        { enemy: 'pirate_bomber', count: 2 },
        { enemy: 'pirate_fighter', count: 2 },
      ],
      [
        { enemy: 'pirate_boss_corvo', count: 1 },
        { enemy: 'pirate_lanceiro', count: 3 },
        { enemy: 'pirate_ace', count: 1 },
      ],
      [
        { enemy: 'pirate_lanceiro', count: 6 },
        { enemy: 'pirate_fighter', count: 2 },
      ],
      [
        { enemy: 'pirate_ace_carcara', count: 2 },
        { enemy: 'pirate_ace', count: 1 },
        { enemy: 'pirate_lanceiro', count: 3 },
      ],
    ],
  },
};
