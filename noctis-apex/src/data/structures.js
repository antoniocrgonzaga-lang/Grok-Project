// =====================================================================
//  structures.js — estruturas que o jogador DEFENDE (missões "Defender
//  posição", Fase 4).
//
//  Uma estrutura é parada, tem casco e escudo próprios e fica no time do
//  jogador: os tiros dele passam por ela, os dos piratas a atingem. Se o
//  casco zerar, a missão falha.
//
//  Campos:
//   model   -> id do modelo em assets/AssetRegistry.js
//   radius  -> esfera de colisão (tiros e naves). Generosa de propósito:
//              num jogo arcade, um tiro "quase na estação" deve contar.
//   stats   -> hull, shield, shieldRegen (pontos/s), shieldRegenDelay (s)
//   onGround-> true = fica apoiada no terreno (atmosfera); o ambiente
//              diz a altura do chão.
//   turrets -> (opcional) torretas que ATIRAM nos atacantes (systems/turrets.js).
//              Veja o bloco "turrets" de surface_base: ali ficam todos os numeros
//              de equilibrio (dano, cadencia, alcance, precisao).
//   obstacles -> (opcional) [[x, y, z, raio]] esferas de colisão de NAVE que
//              SUBSTITUEM a esfera única (0,8 x radius). São relativas à origem
//              da estrutura (x, altura sobre o chão, z) e seguem o contorno
//              das peças: uma esfera só de 50 m criaria um "campo invisível"
//              muito maior que a base. O raio de TIRO continua sendo `radius`.
// =====================================================================

export const STRUCTURES = {
  // Refinaria de hélio-3 em órbita do gigante gasoso: anel habitado,
  // núcleo central e painéis solares.
  refinery_station: {
    name: 'Refinaria Áurea',
    model: 'structure_station',
    radius: 46,
    // Vida aumentada a pedido do usuário (era 900 / 400): jogando de verdade,
    // a refinaria caía rápido demais enquanto ele caçava os caças. Primeiro
    // 2× (1800 / 800); depois +20% (o ás distrai o jogador enquanto os
    // bombardeiros atacam a estação).
    stats: { hull: 2160, shield: 960, shieldRegen: 10, shieldRegenDelay: 5 },
  },

  // Base de superfície no planeta: o complexo do próprio hangar do
  // jogador (galpão 07, pátio de pouso com 4 torres de defesa, torre de
  // controle, radar, tanques no teto e anexo; ver models/hangar_base.glb).
  // radius 62: esfera de TIRO/IA; cobre o galpão (64 x 48 x 28 m) e a torre
  // de controle (a 45 m do centro, 38 m de altura). A colisão de NAVE segue
  // o contorno das peças (obstacles abaixo). O pátio e as torres de defesa
  // não têm colisão de propósito: dá para sobrevoar a pista sem bater num
  // "campo invisível".
  surface_base: {
    name: 'Base Hangar Orbital',
    model: 'structure_base',
    radius: 62,
    onGround: true,
    // Coordenadas do jogo (x, altura, z; +z = frente do galpão/pátio).
    obstacles: [
      // galpão (64 x 48 x 28 m): 4 esferas nos cantos + uma no cume
      [-16, 12, -12, 24], [16, 12, -12, 24], [-16, 12, 12, 24], [16, 12, 12, 24], [0, 18, 0, 18],
      // tanques no teto (x = -22, -11, 0; topo a ~40 m)
      [-22, 34, 0, 6], [-11, 34, 0, 6], [0, 34, 0, 6],
      // torre de controle (40, 0, 20), radar (-46, 0, -8), anexo (-39, 0, 12)
      [40, 10, 20, 8], [40, 30, 20, 8],
      [-46, 8, -8, 5], [-46, 20, -8, 8],
      [-39, 5, 12, 10],
    ],
    stats: { hull: 2200, shield: 300, shieldRegen: 8, shieldRegenDelay: 6 }, // casco dobrado (era 1100) a pedido do usuario
    // 4 torres de defesa do pátio (cabeças "Torreta_Cabeca_*" do hangar_base.glb,
    // mantidas separadas pelo AssetRegistry para poderem girar). Atiram nos
    // atacantes mais próximos; param quando a base cai. AJUSTE O EQUILÍBRIO AQUI.
    turrets: {
      heads: ['Torreta_Cabeca_0f', 'Torreta_Cabeca_1f', 'Torreta_Cabeca_0b', 'Torreta_Cabeca_1b'],
      // eixo de giro em relação ao centro da malha da cabeça (m) e bocas dos 2 canos,
      // medidos do eixo, na direção da mira (x direita, y cima, z frente)
      pivotOffset: [0, 0, -2.134],
      muzzles: [[-0.85, 0.6, 5.94], [0.85, 0.6, 5.94]],
      range: 700, // m: alcance de busca de alvo
      retargetEvery: 0.4, // s entre trocas de alvo (alvo mais próximo)
      turnRate: 2.2, // rad/s da cabeça (lenta: o caça cruza mais rápido)
      aimTolerance: 0.07, // rad: só atira com a cabeça quase alinhada
      minPitch: -0.05,
      maxPitch: 1.45,
      leadSkill: 0.5, // 0 = mira onde o alvo está; 1 = antecipação perfeita
      spread: 0.012, // dispersão (rad, cone): ~5 m a 400 m
      weapon: {
        damage: 4,
        fireRate: 1.6, // tiros/s POR torre (os 2 canos se revezam)
        projectileSpeed: 520,
        range: 720,
        color: 0x5cf0ff,
        size: 0.5,
        sound: 'laser',
        soundPitch: 0.6,
      },
    },
  },
};
