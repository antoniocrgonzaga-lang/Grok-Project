import {
  MISSION_REWARD_BY_DIFFICULTY,
  MISSION_BONUS,
  MISSION_CONSOLATION,
  SHIP_PRICES,
  PART_PRICES,
  ORE_PRICES,
  SHIP_UPGRADE_COSTS,
} from '../data/balance.js';
import { SHIPS, MAX_SHIP_LEVEL } from '../data/ships.js';
import { ORES } from '../data/ores.js';
import { PARTS } from '../data/parts.js';

// =====================================================================
//  economy.js — todas as contas de créditos.
//
//  Regra: só este módulo altera state.credits. Cenas e UI pedem
//  "aplique este resultado" e a economia decide quanto vale, usando os
//  números de balance.js. Assim, para entender de onde veio cada
//  crédito, só é preciso ler este arquivo.
// =====================================================================

// Recompensa base de uma missão (usada na lista do hangar e no cálculo).
export function getMissionBaseReward(mission) {
  const base = MISSION_REWARD_BY_DIFFICULTY[mission.difficulty] || 0;
  const multiplier = mission.rewardMultiplier ?? 1;
  return Math.round(base * multiplier);
}

// Calcula o pagamento de uma missão SEM alterar o save.
//   outcome: 'victory' | 'failed' | 'abandoned'
//   stats:   { time, kills, shotsFired, shotsHit, hullDamageTaken }
// Retorna { lines: [{ label, detail, amount }], total }, para a tela de
// resultado mostrar linha a linha de onde veio o dinheiro.
export function computeMissionPayout(mission, outcome, stats) {
  const base = getMissionBaseReward(mission);
  const lines = [];

  if (outcome === 'victory') {
    lines.push({ label: 'Recompensa da missão', detail: '', amount: base });

    // Bônus de tempo: cheio até parTime, cai a zero em 2x parTime. Não
    // existe em missões de "resistir X minutos" (o tempo é fixo).
    if (!mission.duration) {
      const par = mission.parTime;
      const timeFactor = clamp01((2 * par - stats.time) / par);
      const timeBonus = Math.round(base * MISSION_BONUS.timeFraction * timeFactor);
      lines.push({
        label: 'Bônus de tempo',
        detail: `${formatTime(stats.time)} (meta ${formatTime(par)})`,
        amount: timeBonus,
      });
    }

    // "Defender posição": bônus pelo que sobrou da estrutura.
    if (stats.structureHealth !== undefined) {
      lines.push({
        label: 'Bônus da estrutura',
        detail: `${Math.round(stats.structureHealth * 100)}% preservada`,
        amount: Math.round(base * MISSION_BONUS.structureFraction * stats.structureHealth),
      });
    }

    // Bônus de precisão.
    const accuracy = stats.shotsFired > 0 ? stats.shotsHit / stats.shotsFired : 0;
    const { accuracyMin, accuracyFull } = MISSION_BONUS;
    const accFactor = clamp01((accuracy - accuracyMin) / (accuracyFull - accuracyMin));
    const accBonus = Math.round(base * MISSION_BONUS.accuracyFraction * accFactor);
    lines.push({
      label: 'Bônus de precisão',
      detail: `${Math.round(accuracy * 100)}% de acertos`,
      amount: accBonus,
    });

    // Bônus sem dano no casco.
    const noDamage = stats.hullDamageTaken <= 0;
    lines.push({
      label: 'Bônus sem dano',
      detail: noDamage ? 'casco intacto' : `${Math.round(stats.hullDamageTaken)} de dano no casco`,
      amount: noDamage ? Math.round(base * MISSION_BONUS.noDamageFraction) : 0,
    });
  } else if (outcome === 'failed') {
    const cap = base * MISSION_CONSOLATION.maxFractionOfReward;
    const amount = Math.round(Math.min(stats.kills * MISSION_CONSOLATION.perKill, cap));
    lines.push({
      label: 'Pagamento de consolação',
      detail: `${stats.kills} abate(s)`,
      amount,
    });
  } else {
    lines.push({ label: 'Missão abandonada', detail: 'sem pagamento', amount: 0 });
  }

  const total = lines.reduce((sum, line) => sum + line.amount, 0);
  return { lines, total };
}

// Aplica o resultado no save (créditos + missão concluída).
export function applyMissionResult(state, missionId, outcome, payout) {
  state.credits += payout.total;
  if (outcome === 'victory' && !state.completedMissions.includes(missionId)) {
    state.completedMissions.push(missionId);
  }
}

// Uma missão está liberada se não exige nada ou se o requisito foi feito.
export function isMissionUnlocked(state, mission) {
  return !mission.requires || state.completedMissions.includes(mission.requires);
}

// ---------- Loja de peças ----------
//
// Peças são POR NAVE (decisão do usuário, revendo a da Fase 2): comprar o
// Laser Mk2 para a Vespa não o dá ao Falcão. Cada nave do jogador
// (instância em state.ownedShips) "tem" uma peça se:
//   - ela é de fábrica para todas (stock), ou
//   - foi comprada para ESTA nave (ownedShip.ownedParts), ou
//   - veio de fábrica no modelo desta nave (defaultLoadout). Por isso a
//     Sombria, nave de luxo, traz o Laser Mk2 e o Mini-Nuke só para ela;
//     antes essas peças "vazavam" para as naves iniciais.

export function getPartPrice(partId) {
  return PART_PRICES[partId] ?? null; // null = não está à venda
}

// ownedShip = a instância da nave ({ uid, shipId, ownedParts, ... }).
export function ownsPart(ownedShip, partId) {
  const part = PARTS[partId];
  if (!part || !ownedShip) return false;
  if (part.stock) return true;
  if ((ownedShip.ownedParts || []).includes(partId)) return true;
  return Object.values(SHIPS[ownedShip.shipId].defaultLoadout).includes(partId);
}

// Uma peça pode ser instalada nesta nave? (peças "exclusiveTo" só nas
// naves listadas, como o Mini-Nuke da Sombria).
export function fitsShip(partId, shipId) {
  const part = PARTS[partId];
  return !part.exclusiveTo || part.exclusiveTo.includes(shipId);
}

// Peças que aparecem na loja para um encaixe, para a nave "ownedShip": as
// à venda, as de fábrica e as que esta nave já tem — menos as de inimigos
// e as exclusivas de outra nave.
export function shopPartsForSlot(slot, ownedShip) {
  return Object.keys(PARTS).filter((id) => {
    const part = PARTS[id];
    if (part.slot !== slot || part.enemyOnly || !fitsShip(id, ownedShip.shipId)) return false;
    return part.stock || getPartPrice(id) !== null || ownsPart(ownedShip, id);
  });
}

// Compra uma peça para UMA nave (a instância shipUid). Retorna
// { ok: true } ou { ok: false, reason }.
export function buyPart(state, shipUid, partId) {
  const owned = state.ownedShips.find((s) => s.uid === shipUid);
  const price = getPartPrice(partId);
  if (!owned) return { ok: false, reason: 'Nave não encontrada.' };
  if (price === null) return { ok: false, reason: 'Esta peça não está à venda.' };
  if (!fitsShip(partId, owned.shipId)) return { ok: false, reason: 'Esta peça é exclusiva de outra nave.' };
  if (ownsPart(owned, partId)) return { ok: false, reason: 'Esta nave já tem esta peça.' };
  if (state.credits < price) return { ok: false, reason: 'Créditos insuficientes.' };
  state.credits -= price;
  owned.ownedParts = owned.ownedParts || [];
  owned.ownedParts.push(partId);
  return { ok: true };
}

// Instala uma peça (que a nave tem) numa das naves do jogador.
export function equipPart(state, shipUid, partId) {
  const owned = state.ownedShips.find((s) => s.uid === shipUid);
  const part = PARTS[partId];
  if (!owned || !part || !ownsPart(owned, partId)) return { ok: false, reason: 'Peça indisponível.' };
  if (!fitsShip(partId, owned.shipId)) return { ok: false, reason: 'Esta peça é exclusiva de outra nave.' };
  owned.equipped[part.slot] = partId;
  return { ok: true };
}

// ---------- Concessionária ----------

export function getShipPrice(shipId) {
  return SHIP_PRICES[shipId] ?? null;
}

export function ownsShip(state, shipId) {
  return state.ownedShips.some((owned) => owned.shipId === shipId);
}

// A nave já foi liberada? (campo requires em ships.js: uma missão que
// precisa estar concluída, como o Corvo depois do "Ninho dos Corvos").
export function isShipUnlocked(state, shipId) {
  const requires = SHIPS[shipId]?.requires;
  return !requires || state.completedMissions.includes(requires);
}

// Compra uma nave: ela chega com as peças de fábrica e já vira a nave
// ativa (quem compra uma nave quer voar nela). Retorna { ok, reason }.
export function buyShip(state, shipId) {
  const price = getShipPrice(shipId);
  if (price === null) return { ok: false, reason: 'Esta nave não está à venda.' };
  if (ownsShip(state, shipId)) return { ok: false, reason: 'Você já tem esta nave.' };
  if (!isShipUnlocked(state, shipId)) return { ok: false, reason: 'Esta nave ainda não foi liberada.' };
  if (state.credits < price) return { ok: false, reason: 'Créditos insuficientes.' };
  state.credits -= price;
  const uid = `s${state.nextUid}`;
  state.nextUid += 1;
  state.ownedShips.push({ uid, shipId, level: 1, equipped: { ...SHIPS[shipId].defaultLoadout }, ownedParts: [] });
  state.activeShipUid = uid;
  return { ok: true };
}

export function setActiveShip(state, shipUid) {
  if (state.ownedShips.some((s) => s.uid === shipUid)) state.activeShipUid = shipUid;
}

// ---------- Venda de minério (mineração) ----------

// Calcula a venda de uma carga { oreId: unidades } SEM alterar o save.
// Retorna { lines: [{ oreId, label, units, price, amount }], total }.
export function computeCargoSale(cargo) {
  const lines = Object.entries(cargo)
    .filter(([, units]) => units > 0)
    .map(([oreId, units]) => {
      const price = ORE_PRICES[oreId] || 0;
      return { oreId, label: ORES[oreId].name, units, price, amount: units * price };
    });
  const total = lines.reduce((sum, line) => sum + line.amount, 0);
  return { lines, total };
}

export function applyCargoSale(state, sale) {
  state.credits += sale.total;
}

// ---------- Upgrades de nave ----------

// Custo para subir a nave do nível atual para o próximo (null = já no máximo).
export function getUpgradeCost(currentLevel) {
  if (currentLevel >= MAX_SHIP_LEVEL) return null;
  return SHIP_UPGRADE_COSTS[currentLevel + 1] ?? null;
}

export function upgradeShip(state, shipUid) {
  const owned = state.ownedShips.find((s) => s.uid === shipUid);
  if (!owned) return { ok: false, reason: 'Nave não encontrada.' };
  const cost = getUpgradeCost(owned.level);
  if (cost === null) return { ok: false, reason: 'Esta nave já está no nível máximo.' };
  if (state.credits < cost) return { ok: false, reason: 'Créditos insuficientes.' };
  state.credits -= cost;
  owned.level += 1;
  return { ok: true };
}

// ---------- utilitários ----------

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

export function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

// 12500 -> "12.500" (separador de milhar brasileiro).
export function formatCredits(value) {
  return Math.round(value).toLocaleString('pt-BR');
}
