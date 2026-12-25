import { SHIPS, LEVEL_BONUS } from '../data/ships.js';
import { PARTS } from '../data/parts.js';

// =====================================================================
//  loadout.js — a "ficha" final de uma nave com as peças instaladas.
//
//  Por que um módulo só para isso: a mesma conta é usada em três lugares
//  (a missão, as barras do hangar e a prévia da loja). Se cada um
//  calculasse do seu jeito, a loja poderia mostrar "+35% de escudo" e a
//  missão aplicar outra coisa.
//
//  As peças trazem multiplicadores em parts.js:
//    modifiers        -> atributos finais da nave = base × multiplicadores
//    missileModifiers -> atributos do laser teleguiado (cópia modificada)
//    radarRange       -> alcance do radar
//  E o NÍVEL da nave (aba Upgrades) soma bônus de LEVEL_BONUS (ships.js).
// =====================================================================

// Encaixes que toda nave tem, na ordem em que aparecem nas telas.
export const SLOTS = ['primary', 'fireMod', 'aimComputer', 'secondary', 'missileMod', 'shield', 'engine', 'radar', 'miningLaser', 'cargo'];

export const SLOT_LABELS = {
  primary: 'Arma primária',
  fireMod: 'Modo de disparo',
  aimComputer: 'Computador de mira',
  secondary: 'Arma secundária',
  missileMod: 'Módulo do teleguiado',
  shield: 'Escudo',
  engine: 'Motor',
  radar: 'Radar',
  miningLaser: 'Laser de mineração',
  cargo: 'Compartimento de carga',
};

// Peças de fábrica para encaixes vazios (naves de saves muito antigos ou
// adicionadas antes de um encaixe existir).
const DEFAULT_PARTS = {
  fireMod: 'fire_single',
  aimComputer: 'aim_manual',
  shield: 'shield_std',
  engine: 'engine_std',
  missileMod: 'missile_mod_std',
  radar: 'radar_std',
  miningLaser: 'mining_laser_std',
  cargo: 'cargo_std',
};

// Atributos finais de uma nave (shipId) no nível "level", com um
// conjunto de peças (equipped = { primary, secondary, ..., cargo }).
// Retorna { stats, primary, secondary, dualFire, aimAssist, radarRange, miningLaser,
// cargoCapacity }. Arma primária e teleguiado são CÓPIAS já com as
// melhorias (o dado original em parts.js nunca é alterado).
export function computeLoadout(shipId, equipped, level = 1) {
  const ship = SHIPS[shipId];
  const parts = SLOTS.map((slot) => PARTS[equipped[slot] || DEFAULT_PARTS[slot]]).filter(Boolean);

  const stats = { ...ship.stats }; // cópia: nunca alterar o dado original
  const primary = { ...PARTS[equipped.primary] };
  let secondary = PARTS[equipped.secondary] || null;
  if (secondary && secondary.type === 'missile') secondary = { ...secondary };
  let radarRange = 700;
  const miningLaser = PARTS[equipped.miningLaser || DEFAULT_PARTS.miningLaser];
  const cargo = PARTS[equipped.cargo || DEFAULT_PARTS.cargo];
  // Disparo Duplo: os dois canhões do nariz atiram juntos (weapons.js).
  const dualFire = !!PARTS[equipped.fireMod || DEFAULT_PARTS.fireMod]?.dualFire;
  // Assistência de mira (encaixe 'aimComputer', systems/aimAssist.js).
  const aimAssist = !!PARTS[equipped.aimComputer || DEFAULT_PARTS.aimComputer]?.aimAssist;

  // Bônus de nível: nível 1 = nada; cada nível acima soma LEVEL_BONUS.
  const steps = Math.max(0, level - 1);
  const levelFactor = (fraction) => 1 + fraction * steps;
  stats.hull *= levelFactor(LEVEL_BONUS.hull);
  stats.shield *= levelFactor(LEVEL_BONUS.shield);
  for (const key of ['cruiseSpeed', 'maxSpeed', 'boostSpeed']) stats[key] *= levelFactor(LEVEL_BONUS.speed);
  for (const key of ['turnRate', 'rollRate']) stats[key] *= levelFactor(LEVEL_BONUS.turn);
  primary.damage *= levelFactor(LEVEL_BONUS.damage);
  // O feixe (Plasma Mk2) também cresce com o nível da nave.
  if (primary.beam) primary.beam = { ...primary.beam, dps: primary.beam.dps * levelFactor(LEVEL_BONUS.damage) };
  if (secondary && secondary.type === 'missile') secondary.damage *= levelFactor(LEVEL_BONUS.damage);

  for (const part of parts) {
    for (const [stat, multiplier] of Object.entries(part.modifiers || {})) {
      if (stat in stats) stats[stat] *= multiplier;
    }
    if (secondary && secondary.type === 'missile') {
      for (const [stat, multiplier] of Object.entries(part.missileModifiers || {})) {
        if (stat in secondary) secondary[stat] *= multiplier;
      }
    }
    if (part.radarRange) radarRange = part.radarRange;
  }
  return { stats, primary, secondary, dualFire, aimAssist, radarRange, miningLaser, cargoCapacity: cargo.capacity };
}

// Mesmo cálculo, mas trocando UMA peça (prévia da loja: "como ficaria
// se eu instalasse isto?").
export function previewLoadout(shipId, equipped, partId, level = 1) {
  const part = PARTS[partId];
  return computeLoadout(shipId, { ...equipped, [part.slot]: partId }, level);
}

// Poder de fogo aproximado (dano por segundo) de uma ficha, contando o
// Disparo Duplo, que dobra a arma primária.
export function firepowerOf(loadout) {
  const weapon = loadout.primary;
  const barrels = weapon.salvoAll ? (weapon.salvoCount || 16) : (loadout.dualFire ? 2 : 1);
  return weapon.damage * weapon.fireRate * barrels;
}
