// =====================================================================
//  ships.js — naves que o jogador pode ter.
//
//  Adicionar uma nave = adicionar uma entrada aqui (+ um modelo no
//  AssetRegistry). Nenhuma lógica precisa mudar.
//
//  Campos:
//   model          -> id do modelo em assets/AssetRegistry.js
//   starter        -> true = aparece na escolha inicial (jogo novo)
//   requires       -> id de missão que libera a nave na concessionária
//                     (sem o campo = à venda desde o começo)
//   stealth        -> { duration, cooldown } em segundos: a nave pode
//                     ficar invisível para os inimigos (systems/stealth.js)
//   defaultLoadout -> peças instaladas de fábrica (ids de parts.js):
//                     primary = arma do nariz, fireMod = modo de disparo,
//                     aimComputer = computador de mira (o Bastião, pesado e
//                     de tiro lento, já vem com a assistência de mira)
//                     (alternado ou duplo), secondary = canhões laterais,
//                     shield = escudo, engine = motor, missileMod = módulo
//                     do teleguiado, radar = radar (ver parts.js)
//   (o preço de cada nave fica em balance.js, SHIP_PRICES)
//   radius         -> raio da esfera de colisão (unidades)
//   stats:
//     hull            -> casco: NÃO regenera; zerou, a nave explode
//     shield          -> escudo: absorve dano antes do casco e regenera
//     shieldRegen     -> pontos de escudo por segundo
//     shieldRegenDelay-> segundos sem levar dano até o escudo voltar
//     energy          -> energia máxima (gasta por tiros e boost)
//     energyRegen     -> energia por segundo
//     cruiseSpeed     -> velocidade sem acelerar nem frear
//     maxSpeed        -> velocidade acelerando (W)
//     minSpeed        -> velocidade freando (S)
//     boostSpeed      -> velocidade no boost (Shift)
//     boostCost       -> energia por segundo no boost
//     acceleration    -> quão rápido muda de velocidade (unid/s²)
//     turnRate        -> velocidade de giro em arfagem/guinada (rad/s)
//     rollRate        -> velocidade de rolagem (rad/s)
//     grip            -> quão rápido a nave "obedece" à direção (maior =
//                        menos derrapagem)
// =====================================================================

// Upgrades (aba "Upgrades" do hangar): cada nível acima do 1 soma estas
// frações aos atributos. Ex.: nível 3 = +20% de casco. O custo de cada
// nível fica em balance.js (SHIP_UPGRADE_COSTS).
export const MAX_SHIP_LEVEL = 5;
export const LEVEL_BONUS = {
  hull: 0.1,
  shield: 0.1,
  speed: 0.03, // velocidades de cruzeiro, máxima e boost
  turn: 0.03, // curva e rolagem
  damage: 0.05, // dano da arma primária e do teleguiado
};

export const SHIPS = {
  vespa: {
    name: 'Vespa',
    class: 'Interceptador',
    description: 'Rápida e ágil, mas frágil. Para quem prefere não ser atingido.',
    model: 'ship_vespa', // VX-04 (public/models/vx04.glb)
    starter: true,
    radius: 3.5,
    defaultLoadout: { primary: 'laser_mk1', fireMod: 'fire_single', aimComputer: 'aim_manual', secondary: 'missile_fox2', shield: 'shield_std', engine: 'engine_std', missileMod: 'missile_mod_std', radar: 'radar_std',
      miningLaser: 'mining_laser_std', cargo: 'cargo_std' },
    stats: {
      hull: 70,
      shield: 60,
      shieldRegen: 12,
      shieldRegenDelay: 2.5,
      energy: 100,
      energyRegen: 28,
      cruiseSpeed: 70,
      maxSpeed: 100,
      minSpeed: 20,
      boostSpeed: 170,
      boostCost: 30,
      acceleration: 90,
      turnRate: 2.0,
      rollRate: 3.2,
      grip: 4.5,
    },
  },

  falcao: {
    name: 'Falcão',
    class: 'Caça multifunção',
    description: 'Equilibrada em tudo. Boa escolha para começar.',
    model: 'ship_falcao', // Nexus Descent (public/models/nexus.glb)
    starter: true,
    radius: 3.8,
    defaultLoadout: { primary: 'laser_mk1', fireMod: 'fire_single', aimComputer: 'aim_manual', secondary: 'missile_fox2', shield: 'shield_std', engine: 'engine_std', missileMod: 'missile_mod_std', radar: 'radar_std',
      miningLaser: 'mining_laser_std', cargo: 'cargo_std' },
    stats: {
      hull: 100,
      shield: 80,
      shieldRegen: 10,
      shieldRegenDelay: 3,
      energy: 110,
      energyRegen: 26,
      cruiseSpeed: 60,
      maxSpeed: 88,
      minSpeed: 15,
      boostSpeed: 150,
      boostCost: 30,
      acceleration: 75,
      turnRate: 1.8, // era 1,7: subiu junto com o Bastião (pedido do usuário)
      rollRate: 2.8,
      grip: 4,
    },
  },

  bastiao: {
    name: 'Bastião',
    class: 'Caça pesado',
    description: 'Lenta, mas aguenta muito castigo. Canhão de plasma de fábrica.',
    model: 'ship_bastiao', // CR-09 Obsidian (public/models/cr09.glb)
    starter: true,
    radius: 4.6,
    defaultLoadout: { primary: 'plasma_cannon_mk1', fireMod: 'fire_single', aimComputer: 'aim_assist', secondary: 'missile_fox2', shield: 'shield_std', engine: 'engine_std', missileMod: 'missile_mod_std', radar: 'radar_std',
      miningLaser: 'mining_laser_std', cargo: 'cargo_std' },
    stats: {
      // +25% de casco e escudo (eram 150 e 110): pedido do usuário para
      // compensar o peso — o Bastião é alvo maior e mais lento, leva mais tiro.
      hull: 188,
      shield: 138,
      shieldRegen: 9,
      shieldRegenDelay: 3.5,
      energy: 120,
      energyRegen: 24,
      cruiseSpeed: 50,
      maxSpeed: 75,
      minSpeed: 12,
      boostSpeed: 125,
      boostCost: 32,
      acceleration: 55,
      // Curva 1,7 (era 1,35): pesado, mas precisa acompanhar o ás "Corvo"
      // (1,9) — um jogador humano não antecipa a curva dele como o piloto de
      // teste, e ainda leva tiro dos outros caças se desacelerar demais.
      // Continua abaixo do Falcão (1,8) e da Vespa (2,0). Pedido do usuário.
      turnRate: 1.7,
      rollRate: 2.5,
      grip: 3.5,
    },
  },

  // Nave de luxo (modelo "Nave Sombria V2 - Imperial" do usuário): não é
  // inicial, só se compra na concessionária (preço em balance.js). Pedido
  // do usuário: ter vantagem sobre TODAS as iniciais — casco, escudo,
  // velocidade, boost e curva acima das três. Vem de fábrica com o Laser
  // Mk2 e o teleguiado exclusivo Mini-Nuke.
  sombria: {
    name: 'Sombria',
    class: 'Caça de superioridade',
    description: 'Caça imperial furtivo, cinco motores e quatro canhões, com o teleguiado exclusivo "Mini-Nuke". A curva mais fechada do hangar, ao lado do Corvo CV-ACE-01.',
    model: 'ship_sombria', // Nave Sombria V2 - Imperial (public/models/nave_sombria.glb)
    starter: false,
    radius: 7.7, // nave grande (20 m, 1,4× a versão anterior): o alvo também é maior
    defaultLoadout: {
      primary: 'laser_mk2', fireMod: 'fire_single', aimComputer: 'aim_manual', secondary: 'missile_nuke', shield: 'shield_std', engine: 'engine_std',
      missileMod: 'missile_mod_std', radar: 'radar_std',
      miningLaser: 'mining_laser_std', cargo: 'cargo_std',
    },
    stats: {
      // 1,25× o Bastião (eram 165 e 120): continua acima de todas as
      // iniciais mesmo depois do reforço do Bastião, e é um alvo grande.
      hull: 235,
      shield: 172,
      shieldRegen: 13,
      shieldRegenDelay: 2.5,
      energy: 140,
      energyRegen: 32,
      cruiseSpeed: 70,
      maxSpeed: 106,
      minSpeed: 18,
      boostSpeed: 178,
      boostCost: 28,
      acceleration: 95,
      turnRate: 2.15, // a melhor curva do hangar (empatada com o CV-ACE-01), acima do ás Corvo
      rollRate: 3.5,
      grip: 4.8,
    },
  },

  // Corvo: a nave do ás pirata, recuperada (modelo do usuário, arte do
  // ChatGPT), com os destaques pintados de ciano (ver ship_corvo no
  // AssetRegistry). Troféu: só aparece depois do "Ninho dos Corvos".
  // Caça de piloto habilidoso: a 2ª melhor curva, blindagem leve (perto
  // da Vespa) e Disparo Duplo de fábrica.
  corvo: {
    name: 'Corvo',
    class: 'Caça de ás',
    description: 'A nave do ás pirata, recuperada e repintada. Curva fechadíssima e Disparo Duplo de fábrica, mas blindagem leve: ganha manobrando, não aguentando tiro.',
    model: 'ship_corvo', // Corvo (public/models/corvo.glb, repintado)
    starter: false,
    requires: 'm03_ninho',
    radius: 4.5, // 9,3 m, 11,6 m de envergadura
    defaultLoadout: {
      primary: 'laser_mk1', fireMod: 'dual_cannons', aimComputer: 'aim_manual', secondary: 'missile_fox2', shield: 'shield_std', engine: 'engine_std',
      missileMod: 'missile_mod_std', radar: 'radar_std',
      miningLaser: 'mining_laser_std', cargo: 'cargo_std',
    },
    stats: {
      hull: 78,
      shield: 66,
      shieldRegen: 12,
      shieldRegenDelay: 2.5,
      energy: 115, // o Disparo Duplo gasta o dobro de energia
      energyRegen: 30,
      cruiseSpeed: 70,
      maxSpeed: 102,
      minSpeed: 16,
      boostSpeed: 172,
      boostCost: 30,
      acceleration: 92,
      turnRate: 2.1, // logo abaixo da Sombria (2,15), acima do ás inimigo (1,9)
      rollRate: 3.4,
      grip: 4.7,
    },
  },

  // Corvo CV-ACE-01 (modelo do usuário, arte do Grok): a nave mais
  // avançada do hangar, só do jogador (nunca inimiga). Pedido do usuário:
  // grande como o Bastião (12 m), agilidade da Sombria, acima da Sombria e
  // com STEALTH ativável por um tempo (campo stealth; ver systems/stealth.js).
  // Valores ainda provisórios: o usuário vai decidir preço e habilidades.
  cv_ace: {
    name: 'Corvo CV-ACE-01',
    class: 'Caça furtivo avançado',
    description: 'Protótipo furtivo: stealth por alguns segundos, Plasma Mk2 com feixe da boca do nariz e assistência de mira. Grande como o Bastião e ágil como a Sombria.',
    model: 'ship_cv_ace', // Corvo CV-ACE-01 (public/models/cv_ace_01.glb)
    starter: false,
    radius: 6, // 12 m de comprimento e ~16 m de envergadura
    stealth: { duration: 10, cooldown: 40 },
    defaultLoadout: {
      // Plasma Mk2 (com o feixe) e assistência de mira de fábrica.
      primary: 'plasma_cannon_mk2', fireMod: 'fire_single', aimComputer: 'aim_assist', secondary: 'missile_fox2', shield: 'shield_std', engine: 'engine_std',
      missileMod: 'missile_mod_std', radar: 'radar_std',
      miningLaser: 'mining_laser_std', cargo: 'cargo_std',
    },
    stats: {
      // Casco acima da Sombria (235); escudo igual ao do Bastião (pedido
      // do usuário).
      hull: 245,
      shield: 138,
      shieldRegen: 14,
      shieldRegenDelay: 2.5,
      energy: 150,
      energyRegen: 34,
      cruiseSpeed: 72,
      maxSpeed: 110,
      minSpeed: 18,
      boostSpeed: 185,
      boostCost: 28,
      acceleration: 98,
      turnRate: 2.15, // igual à Sombria (pedido do usuário)
      rollRate: 3.5,
      grip: 4.8,
    },
  },
  // Aríete (modelo do Grok no Blender, arte do Buba): canhoneira de assalto
  // da defesa orbital. Decisão do usuário: a MESMA arma do Bastião (Plasma
  // Mk1 com assistência de mira e Fox 2 comum), casco e escudo 1,3× os do
  // Bastião e a MESMA agilidade dele. Só à venda depois da Refinaria.
  ariete: {
    name: 'Aríete',
    class: 'Canhoneira de assalto',
    description: 'Canhoneira pesada da defesa orbital: o casco e o escudo mais grossos do hangar, com o canhão de plasma e a mira assistida do Bastião. Feita para segurar uma posição.',
    model: 'ship_ariete', // Aríete (public/models/ariete.glb)
    starter: false,
    requires: 'm04_refinaria',
    radius: 6.6, // 16 m de comprimento e ~17 m de envergadura
    defaultLoadout: {
      // Igual ao Bastião (pedido do usuário).
      primary: 'plasma_cannon_mk1', fireMod: 'fire_single', aimComputer: 'aim_assist', secondary: 'missile_fox2', shield: 'shield_std', engine: 'engine_std',
      missileMod: 'missile_mod_std', radar: 'radar_std',
      miningLaser: 'mining_laser_std', cargo: 'cargo_std',
    },
    stats: {
      // 1,3× o Bastião (188 e 138); o LEVEL_BONUS mantém a proporção nos níveis.
      hull: 244,
      shield: 179,
      shieldRegen: 11,
      shieldRegenDelay: 3.2,
      energy: 175,
      energyRegen: 30,
      // Agilidade idêntica à do Bastião (pedido do usuário).
      cruiseSpeed: 50,
      maxSpeed: 75,
      minSpeed: 12,
      boostSpeed: 125,
      boostCost: 32,
      acceleration: 55,
      turnRate: 1.7,
      rollRate: 2.5,
      grip: 3.5,
    },
  },
  // Cárcere XV (modelo do usuário no Blender): nave de batalha avançada, a
  // mais avançada do jogo. O arquivo tem 300 m; no jogo fica com 17 m de
  // comprimento e ~8 m de largura. Pedido do usuário: voo, energia e
  // stealth iguais ao Corvo CV-ACE-01 (curva 2,15; 110 m/s), vida 1,7× a
  // do Bastião (casco 320, escudo 235), Plasma Rubro com feixe da bocarra
  // e o Fox 2 "Singularidade" (mini buraco negro de 4 s).
  carcere: {
    name: 'Cárcere XV',
    class: 'Nave de batalha avançada',
    description: 'A nave mais avançada: casco blindado 1,7× o do Bastião, stealth, Plasma Rubro com feixe da bocarra e o Fox 2 "Singularidade", que abre um mini buraco negro.',
    model: 'ship_carcere', // Cárcere XV (public/models/carcere_xv.glb)
    starter: false,
    radius: 7, // 17 m de comprimento e ~8 m de largura
    stealth: { duration: 10, cooldown: 40 },
    defaultLoadout: {
      primary: 'plasma_cannon_rubro',
      fireMod: 'fire_single',
      aimComputer: 'aim_assist',
      secondary: 'missile_singularity',
      shield: 'shield_std',
      engine: 'engine_std',
      missileMod: 'missile_mod_std',
      radar: 'radar_std',
      miningLaser: 'mining_laser_std',
      cargo: 'cargo_std',
    },
    stats: {
      hull: 320, // 1,7× Bastião (188)
      shield: 235, // 1,7× Bastião (138)
      shieldRegen: 14,
      shieldRegenDelay: 2.5,
      energy: 150,
      energyRegen: 34,
      // Voo idêntico ao do Corvo CV-ACE-01.
      cruiseSpeed: 72,
      maxSpeed: 110,
      minSpeed: 18,
      boostSpeed: 185,
      boostCost: 28,
      acceleration: 98,
      turnRate: 2.15,
      rollRate: 3.5,
      grip: 4.8,
    },
  },

  // Noctis Imperator (modelo do usuário no Blender): cópia compactada para
  // 19 m no jogo (o arquivo original de 96 m não é alterado). Pedido do
  // usuário: +10.000 no preço (130.000), +15% de casco (368) e escudo (270)
  // sobre o Cárcere XV, voo/manobra/energia/stealth iguais aos do Cárcere XV,
  // 16 canhões laterais disparando juntos, feixe na boca e Fox 2 Singularidade.
  noctis_imperator: {
    name: 'Noctis Imperator',
    class: 'Nave de batalha avançada',
    description: 'Encouraçado dracônico de 19 m: casco e escudo 15% acima do Cárcere XV, 16 canhões laterais em salva simultânea, feixe na boca, stealth e Fox 2 "Singularidade".',
    model: 'ship_noctis_imperator', // Noctis Imperator (public/models/noctis_imperator.glb)
    starter: false,
    radius: 7.5, // 19 m de comprimento e ~5,4 m de largura
    stealth: { duration: 10, cooldown: 40 },
    defaultLoadout: {
      primary: 'plasma_cannon_imperator',
      fireMod: 'fire_single',
      aimComputer: 'aim_assist',
      secondary: 'missile_singularity',
      shield: 'shield_std',
      engine: 'engine_std',
      missileMod: 'missile_mod_std',
      radar: 'radar_std',
      miningLaser: 'mining_laser_std',
      cargo: 'cargo_std',
    },
    stats: {
      hull: 368, // +15% sobre Cárcere XV (320)
      shield: 270, // +15% sobre Cárcere XV (235)
      shieldRegen: 14,
      shieldRegenDelay: 2.5,
      energy: 150,
      energyRegen: 34,
      // Velocidade e manobra idênticas às do Cárcere XV.
      cruiseSpeed: 72,
      maxSpeed: 110,
      minSpeed: 18,
      boostSpeed: 185,
      boostCost: 28,
      acceleration: 98,
      turnRate: 2.15,
      rollRate: 3.5,
      grip: 4.8,
    },
  },
};
