// =====================================================================
//  enemies.js — tipos de inimigo.
//
//  Os inimigos usam a MESMA classe Ship e o mesmo modelo de voo do
//  jogador; só os números e o "cérebro" (ai) mudam.
//
//  Campos de "ai" (lidos por systems/ai.js):
//   style            -> 'turn' (briga em curva fechada), 'energy' (boom &
//                       zoom: passa rápido e sobe) ou 'auto' (escolhe pelo
//                       ponto forte contra a nave do jogador)
//   minRange         -> abaixo desta distância, sem vantagem, abre espaço
//   mergeOffset      -> afastamento lateral ao cruzar de frente com o alvo
//   preferredRange   -> distância que tenta manter do alvo ao atacar
//   aimCone          -> só atira se o alvo estiver dentro deste ângulo
//                       (radianos) à frente do nariz
//   leadSkill        -> 0 = mira onde o alvo ESTÁ; 1 = mira onde o alvo
//                       VAI ESTAR (antecipação perfeita)
//   dodgeChance      -> chance (0 a 1) de desviar ao levar um tiro
//   retreatAtHull    -> recua quando o casco cai abaixo desta fração
//   retreatTime      -> segundos recuando antes de voltar ao ataque
//   reaction         -> segundos entre "decisões" (menor = mais esperto)
//   target           -> quem atacar por padrão: 'player' (sem o campo) ou
//                       'structure' (missões "Defender posição"; a onda
//                       pode trocar com { target } em missions.js)
//   distractible     -> false = mandado à estrutura, não larga o ataque
//                       mesmo levando tiro do jogador (bombardeiro)
// =====================================================================

export const ENEMIES = {
  // Drone pirata: aparece nos locais de mineração. Pequeno, fraco e
  // insistente; serve para a mineração não ficar monótona.
  pirate_drone: {
    name: 'Drone Pirata',
    model: 'enemy_drone',
    radius: 2,
    weapon: 'drone_zapper',
    stats: {
      hull: 18,
      shield: 0,
      shieldRegen: 0,
      shieldRegenDelay: 99,
      energy: 80,
      energyRegen: 25,
      cruiseSpeed: 55,
      maxSpeed: 80,
      minSpeed: 20,
      boostSpeed: 115,
      boostCost: 35,
      acceleration: 60,
      turnRate: 1.5,
      rollRate: 2.8,
      grip: 4,
    },
    ai: {
      style: 'auto',
      minRange: 40,
      mergeOffset: 50,
      preferredRange: 140,
      aimCone: 0.12,
      leadSkill: 0.3,
      dodgeChance: 0.3,
      retreatAtHull: 0,
      retreatTime: 0,
      reaction: 0.4,
    },
  },

  // Caça comum: rápido e pouco ágil. Contra as naves do jogador ele
  // costuma escolher boom & zoom (o "F-16" da comparação).
  pirate_fighter: {
    name: 'Caça Pirata',
    model: 'enemy_fighter', // Interceptor Pirata do Blender (models/interceptor_pirata.glb)
    // 3,3 (era 3): o modelo do usuário tem 7 m de comprimento e 5,4 m de envergadura.
    radius: 3.3,
    weapon: 'pirate_blaster',
    stats: {
      hull: 32,
      shield: 0,
      shieldRegen: 0,
      shieldRegenDelay: 99,
      energy: 100,
      energyRegen: 30,
      cruiseSpeed: 65,
      maxSpeed: 95,
      minSpeed: 20,
      boostSpeed: 150,
      boostCost: 35,
      acceleration: 60,
      turnRate: 1.25,
      rollRate: 2.5,
      grip: 3.5,
    },
    ai: {
      style: 'auto',
      minRange: 50,
      mergeOffset: 70,
      preferredRange: 160,
      aimCone: 0.13,
      leadSkill: 0.35,
      dodgeChance: 0.25,
      retreatAtHull: 0.3,
      retreatTime: 3,
      reaction: 0.35,
    },
  },

  // Ás: mais ágil que qualquer nave do jogador, mas não mais rápido.
  // Costuma escolher a briga em curva fechada (o "Su-27").
  pirate_ace: {
    name: 'Ás Pirata "Corvo"',
    model: 'enemy_ace', // Corvo do Blender (models/corvo.glb)
    // 4,5 (era 4): o modelo do usuário tem 11,6 m de envergadura.
    radius: 4.5,
    weapon: 'pirate_blaster_heavy',
    isAce: true, // o HUD destaca e anuncia
    stats: {
      hull: 140,
      shield: 90,
      shieldRegen: 12,
      shieldRegenDelay: 3,
      energy: 140,
      energyRegen: 35,
      cruiseSpeed: 62,
      maxSpeed: 88,
      minSpeed: 18,
      boostSpeed: 140,
      boostCost: 30,
      acceleration: 80,
      turnRate: 1.9,
      rollRate: 3,
      grip: 4.5,
    },
    ai: {
      style: 'auto',
      minRange: 40,
      mergeOffset: 60,
      preferredRange: 200,
      aimCone: 0.09,
      leadSkill: 0.75,
      dodgeChance: 0.55,
      retreatAtHull: 0.35,
      retreatTime: 4,
      reaction: 0.2,
    },
  },

  // Bombardeiro pirata (Fase 4): lento, resistente e teimoso. Vai direto
  // na estrutura defendida com torpedos de plasma e não se distrai com o
  // jogador: precisa ser derrubado antes de chegar. Pouco perigoso para
  // a nave do jogador (vira devagar e mal mira nela).
  pirate_bomber: {
    name: 'Bombardeiro Pirata',
    model: 'enemy_bomber', // Corvo Pesado do Blender (models/corvo_pesado.glb)
    // 8,5 (era 5): o modelo do usuário tem 19,5 m de casco e 17,1 m de envergadura.
    radius: 8.5,
    weapon: 'pirate_torpedo',
    stats: {
      hull: 90,
      shield: 30,
      shieldRegen: 6,
      shieldRegenDelay: 4,
      energy: 100,
      energyRegen: 25,
      cruiseSpeed: 52,
      maxSpeed: 72,
      minSpeed: 25,
      boostSpeed: 110,
      boostCost: 30,
      acceleration: 45,
      turnRate: 0.95,
      rollRate: 1.8,
      grip: 3.5,
    },
    ai: {
      style: 'turn',
      target: 'structure',
      distractible: false,
      minRange: 60,
      mergeOffset: 80,
      preferredRange: 220,
      aimCone: 0.12,
      leadSkill: 0.2,
      dodgeChance: 0.15,
      retreatAtHull: 0,
      retreatTime: 0,
      reaction: 0.45,
    },
  },

  // Segundo ás (missão de dificuldade 3): o oposto do Corvo. Rápido e
  // menos ágil, tende ao boom & zoom — juntos, um "Su-27" e um "F-16".
  pirate_ace_gralha: {
    name: 'Ás Pirata "Gralha"',
    model: 'enemy_ace_gralha', // Gralha do Blender (models/gralha.glb)
    // 4,5 (era 4): o modelo do usuário tem 9 m de casco e 6,4 m de envergadura.
    radius: 4.5,
    weapon: 'pirate_blaster_heavy',
    isAce: true,
    stats: {
      hull: 120,
      shield: 80,
      shieldRegen: 12,
      shieldRegenDelay: 3,
      energy: 150,
      energyRegen: 40,
      cruiseSpeed: 75,
      maxSpeed: 110,
      minSpeed: 25,
      boostSpeed: 165,
      boostCost: 28,
      acceleration: 95,
      turnRate: 1.4,
      rollRate: 3,
      grip: 4.5,
    },
    ai: {
      style: 'auto',
      minRange: 45,
      mergeOffset: 65,
      preferredRange: 220,
      aimCone: 0.1,
      leadSkill: 0.7,
      dodgeChance: 0.5,
      retreatAtHull: 0.3,
      retreatTime: 3.5,
      reaction: 0.22,
    },
  },

  // ---------- Missão na Lua Crescente ----------

  // Lanceiro: o caça comum do esquadrão da lua. Parecido com o Caça Pirata,
  // um pouco mais rápido e com um fio de escudo; prefere atirar de mais longe
  // (o canhão comprido) e mira um pouco melhor.
  pirate_lanceiro: {
    name: 'Lanceiro Pirata',
    model: 'enemy_lanceiro', // Lanceiro do Blender (models/lanceiro.glb)
    // 3,6: o modelo do usuário tem 8 m de comprimento e 6 m de envergadura.
    radius: 3.6,
    weapon: 'pirate_blaster',
    stats: {
      hull: 36,
      shield: 10,
      shieldRegen: 4,
      shieldRegenDelay: 5,
      energy: 100,
      energyRegen: 30,
      cruiseSpeed: 68,
      maxSpeed: 100,
      minSpeed: 22,
      boostSpeed: 155,
      boostCost: 35,
      acceleration: 64,
      turnRate: 1.3,
      rollRate: 2.7,
      grip: 3.6,
    },
    ai: {
      style: 'auto',
      minRange: 55,
      mergeOffset: 70,
      preferredRange: 185,
      aimCone: 0.12,
      leadSkill: 0.4,
      dodgeChance: 0.25,
      retreatAtHull: 0.3,
      retreatTime: 3,
      reaction: 0.33,
    },
  },

  // Ás "Carcará": elite no nível do Corvo e no mesmo estilo de luta, mas
  // com personalidade própria: mais blindado e com tiro mais pesado e de
  // longo alcance, em troca de virar um pouco menos (ave de rapina que
  // mergulha e bate forte).
  pirate_ace_carcara: {
    name: 'Ás Pirata "Carcará"',
    model: 'enemy_ace_carcara', // Carcará do Blender (models/carcara.glb)
    // 5,2: o modelo do usuário tem 10 m de comprimento e 12 m de envergadura.
    radius: 5.2,
    weapon: 'pirate_cannon_carcara',
    isAce: true,
    stats: {
      hull: 170,
      shield: 100,
      shieldRegen: 12,
      shieldRegenDelay: 3.5,
      energy: 150,
      energyRegen: 38,
      cruiseSpeed: 64,
      maxSpeed: 92,
      minSpeed: 20,
      boostSpeed: 145,
      boostCost: 30,
      acceleration: 82,
      turnRate: 1.75,
      rollRate: 2.8,
      grip: 4.5,
    },
    ai: {
      style: 'auto',
      minRange: 45,
      mergeOffset: 60,
      preferredRange: 215,
      aimCone: 0.085,
      leadSkill: 0.8,
      dodgeChance: 0.45,
      retreatAtHull: 0.3,
      retreatTime: 3.5,
      reaction: 0.2,
    },
  },

  // Semi-chefe do meio da missão na lua: o "Corvo" volta numa nave
  // reforçada (o mesmo modelo, 1,25x maior). Pedido do usuário: o Corvo já
  // vira muito rápido, então a agilidade NÃO sobe (vira e rola um pouco
  // menos que o pirate_ace); ele fica difícil pelo casco, escudo e arma.
  pirate_boss_corvo: {
    name: 'Corvo-Rei',
    model: 'enemy_ace_boss',
    // 5,6 = 4,5 do Corvo x 1,25 (escala do modelo).
    radius: 5.6,
    weapon: 'pirate_blaster_boss',
    isAce: true,
    // Anúncio da onda (objectives/eliminate.js -> MissionScene).
    bossAnnounce: 'O CORVO VOLTOU: CORVO-REI À VISTA',
    stats: {
      hull: 420,
      shield: 220,
      shieldRegen: 15,
      shieldRegenDelay: 4,
      energy: 220,
      energyRegen: 45,
      cruiseSpeed: 62,
      maxSpeed: 88,
      minSpeed: 18,
      boostSpeed: 140,
      boostCost: 30,
      acceleration: 78,
      turnRate: 1.8,
      rollRate: 2.8,
      grip: 4.5,
    },
    ai: {
      style: 'auto',
      minRange: 40,
      mergeOffset: 60,
      preferredRange: 200,
      aimCone: 0.09,
      leadSkill: 0.8,
      dodgeChance: 0.5,
      retreatAtHull: 0.2,
      retreatTime: 3,
      reaction: 0.2,
    },
  },
};
