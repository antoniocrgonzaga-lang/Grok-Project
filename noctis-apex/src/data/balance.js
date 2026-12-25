// =====================================================================
//  balance.js — TODOS os números de economia do jogo ficam aqui.
//
//  Convenção: qualquer valor em CRÉDITOS (recompensas, preços, custos)
//  mora neste arquivo. Atributos de nave/arma (velocidade, dano, vida)
//  ficam nos arquivos de dados de cada coisa (ships.js, parts.js...).
//
//  Meta de ritmo (para guiar ajustes):
//   - Missão de combate: ~600 a 900 créditos por minuto, com risco.
//   - Mineração (Fase 3): ~300 a 450 créditos por minuto, sem risco real.
// =====================================================================

// Créditos com que o jogador começa um jogo novo.
export const STARTING_CREDITS = 1000;

// Recompensa base de uma missão vencida, pela dificuldade (1 a 5).
// A missão pode ter "rewardMultiplier" em missions.js para ajuste fino.
// Por que por dificuldade e não por missão: adicionar uma missão nova
// não exige mexer neste arquivo — ela herda o valor da faixa.
export const MISSION_REWARD_BY_DIFFICULTY = {
  1: 1500,
  2: 2600,
  3: 4000,
  4: 6000,
  5: 9000,
};

// Bônus de vitória, como fração da recompensa base.
export const MISSION_BONUS = {
  // Tempo: bônus cheio se terminar até o "parTime" da missão, caindo
  // linearmente até zero em 2x o parTime.
  timeFraction: 0.25,

  // Precisão (tiros que acertaram / tiros disparados): zero abaixo de
  // accuracyMin, cresce até o bônus cheio em accuracyFull.
  accuracyFraction: 0.2,
  accuracyMin: 0.25,
  accuracyFull: 0.6,

  // Sem dano: terminar sem perder NENHUM ponto de casco (escudo pode).
  noDamageFraction: 0.3,

  // "Defender posição": bônus proporcional ao que sobrou da estrutura
  // (escudo + casco). Estrutura intacta = fração cheia.
  structureFraction: 0.3,
};

// Preço das naves na concessionária. A nave escolhida no jogo novo é
// de graça; as outras se compram aqui.
export const SHIP_PRICES = {
  vespa: 9000,
  falcao: 10000,
  bastiao: 12000,
  sombria: 30000, // nave de luxo: não é inicial
  corvo: 18000, // nave do ás: só depois do "Ninho dos Corvos" (ships.js, requires)
  cv_ace: 80000, // stealth + feixe; o usuário sugeriu 80 a 100 mil
  carcere: 120000, // Cárcere XV: a mais avançada, bem acima do CV-ACE-01
  noctis_imperator: 130000, // Noctis Imperator: +10.000 sobre o Cárcere XV
  ariete: 45000, // canhoneira de assalto: só depois da "Refinaria sob Ataque" (ships.js, requires)
};

// Preço das peças na loja. Peça sem preço aqui não é vendida (as de
// fábrica, marcadas "stock" em parts.js, todo jogador já tem).
// Uma peça comprada vale para TODAS as naves do jogador.
export const PART_PRICES = {
  // armas primárias
  plasma_cannon_mk1: 2500,
  laser_mk2: 4000,
  ion_repeater: 5500,
  railgun: 8000,
  // modo de disparo (Disparo Duplo: os dois canhões do nariz juntos)
  dual_cannons: 6000,
  // computador de mira (de fábrica no Bastião)
  aim_assist: 5000,
  // secundárias
  missile_fox2_mk2: 7000,
  // módulos do teleguiado
  missile_mod_warhead: 4500,
  missile_mod_seeker: 4500,
  missile_mod_lock: 3500,
  // radares
  radar_long: 2500,
  radar_military: 4500,
  // mineração
  mining_laser_mk2: 4000,
  mining_laser_cooled: 3500,
  cargo_large: 3000,
  cargo_industrial: 6000,
  // escudos
  shield_reinforced: 3000,
  shield_fast: 3500,
  shield_heavy: 5000,
  // motores
  engine_turbo: 3000,
  engine_agile: 3500,
  engine_military: 6000,
};

// Preço de venda de cada unidade de minério (ids em ores.js). A carga é
// vendida sozinha ao voltar ao hangar.
// Medido com piloto de teste (carga de 20, laser padrão): Vésper ~¤ 330/min,
// Cinturão ~¤ 520/min, Lua Vulcânica ~¤ 680/min — abaixo das missões
// (~¤ 1.500/min com o mesmo piloto), como pede o equilíbrio do jogo.
export const ORE_PRICES = {
  iron: 15,
  titanium: 30,
  helium3: 40,
  iridite: 80,
};

// Fração da carga PERDIDA se a nave for destruída na mineração (a nave
// não é perdida, só parte do minério).
export const MINING_DEATH_CARGO_LOSS = 0.5;

// Custo para subir a nave para cada nível (chave = nível de destino).
// O que cada nível melhora fica em ships.js (LEVEL_BONUS).
export const SHIP_UPGRADE_COSTS = {
  2: 3000,
  3: 6000,
  4: 10000,
  5: 15000,
};

// Pagamento de consolação quando a missão falha (nave destruída).
// Proporcional aos abates para que se destruir de propósito logo no
// início não renda nada. Abandonar pelo menu de pausa paga zero.
export const MISSION_CONSOLATION = {
  perKill: 60,
  maxFractionOfReward: 0.25, // teto: 25% da recompensa base
};
