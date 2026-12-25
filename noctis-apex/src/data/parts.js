// =====================================================================
//  parts.js — peças que podem ser instaladas nas naves.
//
//  Encaixes (slot) de cada nave:
//   'primary'    -> arma do nariz
//   'secondary'  -> canhões laterais: laser teleguiado OU arma dupla
//   'missileMod' -> módulo que melhora o laser teleguiado
//   'shield'     -> escudo
//   'engine'     -> motor
//   'radar'      -> alcance do radar
//   'miningLaser'-> laser de mineração (só funciona nos locais de mineração)
//   'cargo'      -> compartimento de carga (capacidade de minério)
//
//  Peças à venda têm preço em balance.js (PART_PRICES). Peças "stock" são
//  as de fábrica: todo jogador tem, não se compram.
//
//  Peças de melhoria usam MULTIPLICADORES: 1.35 = +35%, 0.9 = −10%.
//  Porcentagem em vez de valor fixo para que a mesma peça melhore cada
//  nave na proporção dela (o Bastião continua pesado mesmo com um motor
//  melhor). A conta fica em systems/loadout.js.
//   modifiers        -> atributos da NAVE (escudo, velocidade, curva...)
//   missileModifiers -> atributos do LASER TELEGUIADO (dano, explosão...)
//   radarRange       -> alcance do radar, em metros (só peças de radar)
//
//  Campos de uma arma primária:
//   slot            -> 'primary'
//   damage          -> dano por projétil
//   fireRate        -> tiros por segundo
//   energyCost      -> energia gasta por tiro
//   projectileSpeed -> unidades por segundo
//   range           -> distância máxima do projétil
//   color           -> cor do projétil (hexadecimal)
//   size            -> espessura visual do projétil
//   hitRadius       -> raio extra de acerto (m), somado ao raio do alvo: o
//                      tiro pega quem passar a essa distância (bola de
//                      plasma larga). 0 / ausente = precisa tocar a nave
//   shieldDisrupt   -> segundos que o escudo do alvo fica sem regenerar
//                      depois de um acerto (o dano de tiros espaçados soma)
//   sound           -> som do disparo (receita em systems/audio/sounds.js);
//                      soundPitch muda a altura (1 = normal)
//   enemyOnly       -> true = só inimigos usam (não aparece na loja)
//   beam            -> FEIXE da boca do nariz (systems/beam.js): segurar o
//                      tiro carrega (chargeTime s); soltar carregado dispara
//                      um feixe contínuo por duration s, com dps de dano,
//                      width de raio de acerto (m), range (m) e cooldown (s)
//                      até carregar de novo
// =====================================================================

export const PARTS = {
  laser_mk1: {
    name: 'Laser Pulsante Mk1',
    slot: 'primary',
    stock: true,
    description: 'Cadência alta, dano baixo. Fácil de acertar.',
    damage: 7,
    fireRate: 9,
    energyCost: 3.2,
    projectileSpeed: 520,
    range: 900,
    color: 0x44e0ff,
    size: 0.35,
    sound: 'laser', // som da arma (audio/sounds.js)
  },

  laser_mk2: {
    name: 'Laser Pulsante Mk2',
    slot: 'primary',
    description: 'O Mk1 refinado: mesma cadência, bem mais dano.',
    damage: 10,
    fireRate: 9,
    energyCost: 3.6,
    projectileSpeed: 560,
    range: 950,
    color: 0x7af0ff,
    size: 0.38,
    sound: 'laser', // som da arma (audio/sounds.js)
    soundPitch: 1.12,
  },

  ion_repeater: {
    name: 'Repetidor de Íons',
    slot: 'primary',
    description: 'Cadência altíssima e dano baixo. Fácil de acertar, mas esvazia a energia rápido.',
    damage: 4,
    fireRate: 18,
    energyCost: 2.6,
    projectileSpeed: 500,
    range: 750,
    color: 0xa58aff,
    size: 0.28,
    sound: 'ion', // som da arma (audio/sounds.js)
  },

  railgun: {
    name: 'Canhão Ferroviário',
    slot: 'primary',
    description: 'Um tiro raro, muito rápido e devastador, de longo alcance. Errar custa caro.',
    damage: 60,
    fireRate: 1.1,
    energyCost: 22,
    projectileSpeed: 1100,
    range: 1400,
    color: 0xe8f4ff,
    size: 0.5,
    sound: 'railgun', // som da arma (audio/sounds.js)
  },

  plasma_cannon_mk1: {
    name: 'Canhão de Plasma Mk1',
    slot: 'primary',
    description: 'Bolas de plasma pesadas e largas: pegam o alvo de raspão e travam a recarga do escudo dele.',
    damage: 22,
    fireRate: 3,
    energyCost: 8,
    // Pedido do usuário: com cadência baixa, o Bastião quase não acertava o
    // ás (que regenera o escudo entre um acerto e outro). Bola de plasma
    // larga (hitRadius), mais rápida (menos antecipação) e que segura a
    // recarga do escudo (shieldDisrupt), para jogadores casuais conseguirem.
    projectileSpeed: 470,
    range: 850,
    color: 0xffa040,
    size: 1.3,
    hitRadius: 5,
    shieldDisrupt: 6,
    sound: 'plasma', // som da arma (audio/sounds.js)
  },

  // Plasma Rubro (exclusivo do Cárcere XV). Pedido do usuário: o mesmo
  // Plasma Mk2 do Corvo CV-ACE-01 (números idênticos, com o feixe), mas
  // VERMELHO. O feixe sai da bocarra, de dentro das mandíbulas (vazio
  // beam_mouth em carcere_xv.glb).
  plasma_cannon_rubro: {
    name: 'Plasma Rubro',
    slot: 'primary',
    exclusiveTo: ['carcere'],
    description: 'Plasma vermelho largo do Cárcere XV. Segure o tiro para carregar e solte para disparar o feixe da bocarra (3 s de dano concentrado).',
    damage: 22,
    fireRate: 4.5,
    energyCost: 8,
    projectileSpeed: 500,
    range: 900,
    color: 0xff3a2a,
    size: 1.3,
    hitRadius: 5,
    shieldDisrupt: 6,
    sound: 'plasma',
    soundPitch: 1.05,
    beam: {
      chargeTime: 1.5,
      duration: 3,
      dps: 60,
      width: 6,
      range: 750,
      cooldown: 10,
      color: 0xff3a2a,
    },
  },

  // Bateria Imperator (exclusivo da Noctis Imperator). Dispara todos os
  // 16 canhões laterais juntos com o tiro de plasma violeta do Corvo
  // CV-ACE-01, mais o feixe rubro carregado saindo da boca do dragão
  // (vazio beam_mouth em noctis_imperator.glb).
  plasma_cannon_imperator: {
    name: 'Bateria Imperator (16× Plasma)',
    slot: 'primary',
    exclusiveTo: ['noctis_imperator'],
    salvoAll: true,
    salvoCount: 16,
    description: 'Salva simultânea dos 16 canhões laterais com o plasma violeta do Corvo CV-ACE-01. Segure o tiro para carregar e solte para disparar o feixe da boca do dragão (3 s).',
    damage: 2.2, // 16 × 2,2 = 35,2 por salva (~158/s no máximo)
    fireRate: 4.5,
    energyCost: 8, // por salva completa
    projectileSpeed: 500,
    range: 900,
    color: 0xb066ff,
    size: 0.9,
    hitRadius: 5,
    shieldDisrupt: 6,
    sound: 'plasma',
    soundPitch: 1.15,
    beam: {
      chargeTime: 1.5,
      duration: 3,
      dps: 60,
      width: 6,
      range: 750,
      cooldown: 10,
      color: 0xff3a2a,
    },
  },

  // Plasma Mk2 (exclusivo do Corvo CV-ACE-01). Pedido do usuário: a
  // evolução do plasma do Bastião — mesma bola larga e mesmo dano, mas
  // cadência maior, na cor dos motores do CV-ACE-01 (violeta) e com o
  // FEIXE da boca do nariz (campo beam).
  plasma_cannon_mk2: {
    name: 'Canhão de Plasma Mk2 "Corvo"',
    slot: 'primary',
    exclusiveTo: ['cv_ace'],
    description: 'Plasma violeta largo, 50% mais rápido que o Mk1. Segure o tiro para carregar e solte para disparar o feixe da boca do nariz (3 s de dano concentrado).',
    damage: 22,
    fireRate: 4.5, // Mk1: 3
    energyCost: 8,
    projectileSpeed: 500,
    range: 900,
    color: 0xb066ff,
    size: 1.3,
    hitRadius: 5,
    shieldDisrupt: 6,
    sound: 'plasma',
    soundPitch: 1.15,
    beam: {
      chargeTime: 1.5, // segurando o tiro
      duration: 3,
      dps: 60, // 180 de dano se ficar os 3 s no alvo
      width: 6, // feixe "grosso": pega quem passar a 6 m da linha
      range: 750,
      cooldown: 10,
      color: 0xb066ff,
    },
  },

  // --- Laser teleguiado (slot 'secondary') ---
  //  Um raio de plasma que persegue o alvo travado (o código chama de
  //  "míssil": a mecânica é a de um míssil guiado por calor, o "Fox 2").
  //  Sai dos canhões laterais (par "dual" dos modelos, ver Ship.js).
  //   type        -> 'missile' (laser teleguiado)
  //   ammo        -> quantos mísseis (um por lado)
  //   reloadTime  -> segundos para CADA míssil recarregar depois de disparado
  //   lockTime    -> segundos mantendo o alvo na mira para travar
  //   lockCone    -> ângulo máximo (radianos) entre o nariz e o alvo para travar
  //   lockRange   -> distância máxima para travar
  //   speed       -> velocidade máxima; acceleration -> quanto ganha por segundo
  //   turnRate    -> giro máximo do míssil (rad/s): maior que o das naves,
  //                  mas uma curva forte na hora certa ainda pode despistá-lo
  //   seekerCone  -> se o alvo sair deste ângulo do nariz do míssil, ele
  //                  perde o calor e segue reto (despistado)
  //   lifetime    -> segundos até se autodestruir
  //   fuse        -> raio extra da espoleta de proximidade
  //   blastRadius -> raio da explosão no impacto: naves inimigas dentro
  //                  dele também levam dano, menor quanto mais longe
  missile_fox2: {
    name: 'Laser Teleguiado "Fox 2"',
    slot: 'secondary',
    type: 'missile',
    stock: true,
    description: 'Raio de plasma que persegue o alvo. Só dispara com o alvo travado; cada carga recarrega em 30 s.',
    damage: 70,
    ammo: 2,
    reloadTime: 30,
    lockTime: 1,
    lockCone: 0.21,
    lockRange: 800,
    speed: 320,
    acceleration: 260,
    turnRate: 2.4,
    seekerCone: 0.9,
    lifetime: 6,
    fuse: 3,
    blastRadius: 22,
    color: 0xff7a2a,
  },

  missile_fox2_mk2: {
    name: 'Laser Teleguiado "Fox 2" Mk2',
    slot: 'secondary',
    type: 'missile',
    description: 'Trava em 0,6 s e cada carga recarrega em 18 s.',
    damage: 70,
    ammo: 2,
    reloadTime: 18,
    lockTime: 0.6,
    lockCone: 0.21,
    lockRange: 850,
    speed: 340,
    acceleration: 280,
    turnRate: 2.5,
    seekerCone: 0.9,
    lifetime: 6,
    fuse: 3,
    blastRadius: 22,
    color: 0xffb02a,
  },

  // Teleguiado exclusivo da Sombria: o Fox 2 com ogiva de "mini-nuke".
  // Dano dobrado e explosão quase 3× maior, com clarão e onda de choque.
  //   exclusiveTo -> só estas naves podem instalar (não aparece na loja
  //                  para as outras)
  //   shockwave   -> efeito visual da onda de choque e tremor de câmera
  missile_nuke: {
    name: 'Fox 2 "Mini-Nuke"',
    slot: 'secondary',
    type: 'missile',
    exclusiveTo: ['sombria'],
    description: 'Exclusivo da Sombria. Ogiva de plasma condensado: dano dobrado e uma explosão enorme que atinge todos por perto.',
    damage: 140,
    ammo: 2,
    reloadTime: 30,
    lockTime: 1,
    lockCone: 0.21,
    lockRange: 800,
    speed: 300,
    acceleration: 240,
    turnRate: 2.4,
    seekerCone: 0.9,
    lifetime: 6,
    fuse: 4,
    blastRadius: 60,
    shockwave: true,
    color: 0xfff0a0,
  },
  // Fox 2 "Singularidade" (exclusivo do Cárcere XV). Ao detonar (acerto,
  // rocha ou fim do tempo — sempre detona, como a Mini-Nuke) abre um mini
  // buraco negro por 4 s no ponto do impacto (systems/singularity.js):
  //   - puxa as naves inimigas a até 70 m para o centro: 12 m/s na borda,
  //     subindo até 40 m/s no meio (somado ao voo delas);
  //   - dano contínuo de 25/s (pulsos de 6,25 a cada 0,25 s) SÓ enquanto a
  //     nave está dentro dos 70 m — no máximo ~100 em quem ficar os 4 s.
  //   - o impacto em si é fraco (45, área de 14 m): o forte é o buraco.
  missile_singularity: {
    name: 'Fox 2 "Singularidade"',
    slot: 'secondary',
    type: 'missile',
    exclusiveTo: ['carcere', 'noctis_imperator'],
    description: 'Exclusivo do Cárcere XV e da Noctis Imperator. Ao detonar, abre um mini buraco negro por 4 s: puxa os inimigos próximos (70 m) e causa dano contínuo enquanto estiverem presos.',
    damage: 45,
    ammo: 2,
    reloadTime: 30,
    lockTime: 1,
    lockCone: 0.21,
    lockRange: 800,
    speed: 320,
    acceleration: 260,
    turnRate: 2.4,
    seekerCone: 0.9,
    lifetime: 6,
    fuse: 3,
    blastRadius: 14,
    color: 0xff4a1e,
    singularity: {
      duration: 4, // s
      radius: 70, // m: raio de sucção E de dano
      pullEdge: 12, // m/s na borda
      pullCenter: 40, // m/s no centro
      dps: 25, // dano por segundo dentro do raio
      coreRadius: 3.2, // m: esfera preta visível
      color: 0xff4a1e,
    },
  },


  // --- Modo de disparo (slot 'fireMod') ---
  //  Uma melhoria da arma primária, com encaixe próprio: não toma o lugar
  //  do teleguiado (decisão do usuário; a Sombria fica com o Mini-Nuke E o
  //  disparo duplo). Todas as naves têm dois canhões no nariz.
  //   dualFire -> os DOIS canhões do nariz disparam juntos, com a arma
  //               primária instalada (qualquer uma): dobro de dano, dobro
  //               de energia. Sem energia para os dois, sai um tiro só.
  fire_single: {
    name: 'Disparo Alternado',
    slot: 'fireMod',
    stock: true,
    description: 'De fábrica: os canhões do nariz se revezam, um tiro de cada vez.',
  },
  // id mantido de quando era a "Arma Dupla" (encaixe secundário), para os
  // saves antigos continuarem com a peça que compraram.
  dual_cannons: {
    name: 'Disparo Duplo',
    slot: 'fireMod',
    dualFire: true,
    description: 'Os dois canhões do nariz disparam juntos, com a arma instalada: dobro de dano e de energia. Não ocupa o lugar do teleguiado.',
  },

  // --- Computador de mira (encaixe 'aimComputer') ---
  //  aimAssist: true -> os tiros puxam para o inimigo perto do centro da
  //  mira (systems/aimAssist.js). Decisão do usuário: vem de fábrica só no
  //  Bastião (curva lenta, tiro lento); as outras naves compram, por nave.
  aim_manual: {
    name: 'Mira Manual',
    slot: 'aimComputer',
    stock: true,
    description: 'De fábrica: os tiros saem retos pelo nariz da nave.',
  },
  aim_assist: {
    name: 'Assistência de Mira',
    slot: 'aimComputer',
    aimAssist: true,
    description: 'Com um inimigo perto do centro da mira, os tiros saem já antecipando onde ele vai estar. Ótima no teclado. A mira fica laranja quando está ajudando.',
  },

  // --- Módulos do laser teleguiado ---
  //  Só fazem efeito com um laser teleguiado instalado.
  missile_mod_std: {
    name: 'Módulo Padrão',
    slot: 'missileMod',
    stock: true,
    description: 'Sem melhorias no teleguiado.',
    missileModifiers: {},
  },
  missile_mod_warhead: {
    name: 'Ogiva Ampliada',
    slot: 'missileMod',
    description: 'Mais dano e uma explosão bem maior no impacto.',
    missileModifiers: { damage: 1.35, blastRadius: 1.7 },
  },
  missile_mod_seeker: {
    name: 'Buscador Avançado',
    slot: 'missileMod',
    description: 'Persegue melhor: curva mais forte, campo de visão maior e mais velocidade. Difícil de despistar.',
    missileModifiers: { turnRate: 1.3, seekerCone: 1.35, speed: 1.1 },
  },
  missile_mod_lock: {
    name: 'Computador de Trava',
    slot: 'missileMod',
    description: 'Trava quase na metade do tempo, de mais longe e com um cone de mira maior.',
    missileModifiers: { lockTime: 0.55, lockRange: 1.3, lockCone: 1.3 },
  },

  // --- Radares ---
  //  O alcance define até onde os inimigos aparecem na posição certa no
  //  radar; além disso, aparecem só como um ponto apagado na borda.
  radar_std: {
    name: 'Radar Padrão',
    slot: 'radar',
    stock: true,
    description: 'Alcance de 700 m.',
    radarRange: 700,
  },
  radar_long: {
    name: 'Radar de Longo Alcance',
    slot: 'radar',
    description: 'Alcance de 1.200 m: veja as ondas chegando antes.',
    radarRange: 1200,
  },
  radar_military: {
    name: 'Radar Militar',
    slot: 'radar',
    description: 'Alcance de 1.800 m e integração com o teleguiado: trava de 20% mais longe.',
    radarRange: 1800,
    missileModifiers: { lockRange: 1.2 },
  },

  // --- Lasers de mineração ---
  //   range     -> distância máxima até o cristal
  //   power     -> velocidade de extração (1 = normal; 2 = o dobro)
  //   heatRate  -> % de temperatura por segundo extraindo
  //   coolRate  -> % de temperatura perdida por segundo parado
  //   overheatLockout -> segundos travado ao chegar em 100%
  mining_laser_std: {
    name: 'Laser de Mineração Padrão',
    slot: 'miningLaser',
    stock: true,
    description: 'Extrai devagar e esquenta rápido.',
    range: 130,
    power: 1,
    heatRate: 22,
    coolRate: 30,
    overheatLockout: 3,
    color: 0x7dff7a,
  },
  mining_laser_mk2: {
    name: 'Laser de Mineração Mk2',
    slot: 'miningLaser',
    description: 'Extrai 60% mais rápido, mas esquenta um pouco mais.',
    range: 140,
    power: 1.6,
    heatRate: 27,
    coolRate: 30,
    overheatLockout: 3,
    color: 0xb4ff4a,
  },
  mining_laser_cooled: {
    name: 'Laser de Mineração Refrigerado',
    slot: 'miningLaser',
    description: 'Esquenta metade do normal e esfria mais rápido: dá para extrair quase sem parar.',
    range: 130,
    power: 1.15,
    heatRate: 11,
    coolRate: 40,
    overheatLockout: 2,
    color: 0x4affd8,
  },

  // --- Compartimentos de carga ---
  //   capacity -> quantas unidades de minério cabem
  cargo_std: {
    name: 'Compartimento Padrão',
    slot: 'cargo',
    stock: true,
    description: 'Cabem 20 unidades de minério.',
    capacity: 20,
  },
  cargo_large: {
    name: 'Compartimento Ampliado',
    slot: 'cargo',
    description: 'Cabem 35 unidades de minério.',
    capacity: 35,
  },
  cargo_industrial: {
    name: 'Porão Industrial',
    slot: 'cargo',
    description: 'Cabem 55 unidades, mas o peso deixa a nave mais lenta.',
    capacity: 55,
    modifiers: { cruiseSpeed: 0.92, maxSpeed: 0.92, boostSpeed: 0.92 },
  },

  // --- Escudos ---
  //  modifiers: multiplicadores dos atributos (ver o topo do arquivo).
  shield_std: {
    name: 'Escudo Padrão',
    slot: 'shield',
    stock: true,
    description: 'O escudo de fábrica.',
    modifiers: {},
  },
  shield_reinforced: {
    name: 'Escudo Reforçado',
    slot: 'shield',
    description: 'Mais capacidade de escudo.',
    modifiers: { shield: 1.35 },
  },
  shield_fast: {
    name: 'Escudo de Recarga Rápida',
    slot: 'shield',
    description: 'Recarrega bem mais rápido e começa a voltar mais cedo.',
    modifiers: { shieldRegen: 1.6, shieldRegenDelay: 0.65 },
  },
  shield_heavy: {
    name: 'Escudo Pesado',
    slot: 'shield',
    description: 'Escudo enorme, mas o peso deixa a nave mais lenta.',
    modifiers: { shield: 1.7, cruiseSpeed: 0.9, maxSpeed: 0.9, boostSpeed: 0.9 },
  },

  // --- Motores ---
  engine_std: {
    name: 'Motor Padrão',
    slot: 'engine',
    stock: true,
    description: 'O motor de fábrica.',
    modifiers: {},
  },
  engine_turbo: {
    name: 'Motor Turbo',
    slot: 'engine',
    description: 'Mais velocidade máxima e um boost bem mais forte.',
    modifiers: { cruiseSpeed: 1.12, maxSpeed: 1.12, boostSpeed: 1.2 },
  },
  engine_agile: {
    name: 'Motor de Manobra',
    slot: 'engine',
    description: 'Vetoração de empuxo: curvas e rolagens mais rápidas.',
    modifiers: { turnRate: 1.15, rollRate: 1.15 },
  },
  engine_military: {
    name: 'Motor Militar',
    slot: 'engine',
    description: 'Um pouco de tudo: velocidade, curva e muita aceleração.',
    modifiers: {
      cruiseSpeed: 1.08, maxSpeed: 1.08, boostSpeed: 1.08,
      turnRate: 1.08, rollRate: 1.08, acceleration: 1.15,
    },
  },

  // --- Armas dos inimigos ---
  pirate_blaster: {
    name: 'Blaster Pirata',
    slot: 'primary',
    enemyOnly: true,
    damage: 6,
    fireRate: 3.5,
    energyCost: 0,
    projectileSpeed: 330,
    range: 700,
    color: 0xff3355,
    size: 0.4,
    sound: 'enemyBlaster', // som da arma (audio/sounds.js)
  },

  drone_zapper: {
    name: 'Disparador de Drone',
    slot: 'primary',
    enemyOnly: true,
    damage: 3,
    fireRate: 3,
    energyCost: 0,
    projectileSpeed: 300,
    range: 600,
    color: 0xffd040,
    size: 0.3,
    sound: 'enemyBlaster', // som da arma (audio/sounds.js)
    soundPitch: 1.45,
  },

  // Torpedo de plasma do bombardeiro: lento e pesado, feito para alvos
  // grandes e parados (estruturas). Contra uma nave em manobra quase
  // nunca acerta.
  pirate_torpedo: {
    name: 'Torpedo de Plasma',
    slot: 'primary',
    enemyOnly: true,
    damage: 16,
    fireRate: 1.4,
    energyCost: 0,
    projectileSpeed: 240,
    range: 900,
    color: 0x9dff40,
    size: 1.1,
    sound: 'torpedo', // som da arma (audio/sounds.js)
  },

  pirate_blaster_heavy: {
    name: 'Blaster Pirata Pesado',
    slot: 'primary',
    enemyOnly: true,
    damage: 8,
    fireRate: 5,
    energyCost: 0,
    projectileSpeed: 380,
    range: 800,
    color: 0xff40d0,
    size: 0.5,
    sound: 'enemyBlaster', // som da arma (audio/sounds.js)
    soundPitch: 0.78,
  },

  // Canhão do ás "Carcará": tiro mais pesado, rápido e de longo alcance,
  // com cadência menor (dano por segundo parecido com o Blaster Pesado).
  pirate_cannon_carcara: {
    name: 'Canhão do Carcará',
    slot: 'primary',
    enemyOnly: true,
    damage: 11,
    fireRate: 3.5,
    energyCost: 0,
    projectileSpeed: 430,
    range: 880,
    color: 0xffa030,
    size: 0.6,
    sound: 'enemyBlaster', // som da arma (audio/sounds.js)
    soundPitch: 0.65,
  },

  // Arma do semi-chefe "Corvo-Rei": o Blaster Pesado com mais dano e cadência.
  pirate_blaster_boss: {
    name: 'Blaster do Corvo-Rei',
    slot: 'primary',
    enemyOnly: true,
    damage: 10,
    fireRate: 5.5,
    energyCost: 0,
    projectileSpeed: 400,
    range: 850,
    color: 0xff2a90,
    size: 0.6,
    sound: 'enemyBlaster', // som da arma (audio/sounds.js)
    soundPitch: 0.7,
  },
};
