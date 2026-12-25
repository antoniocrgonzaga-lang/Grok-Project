import { STARTING_CREDITS } from '../data/balance.js';
import { SHIPS } from '../data/ships.js';
import { PARTS } from '../data/parts.js';

// =====================================================================
//  save.js — leitura e gravação no localStorage.
//
//  Gavetas separadas:
//   - SLOTS 1 a 5: progresso de cada jogo (créditos, naves, missões).
//     O jogo em andamento fica ligado a um slot (game.slot) e é gravado
//     nele sozinho a cada compra/missão; "Salvar jogo" grava uma cópia
//     no slot escolhido (e o jogo passa a usar esse slot).
//   - ÚLTIMO SLOT: qual jogo abrir ao iniciar.
//   - SETTINGS: configurações (bloom, volume...), comuns a todos os
//     slots: apagar um jogo não reseta os seus controles.
//
//  Formato do save (versão 6):
//   {
//     version: 6,
//     credits: 1000,
//     activeShipUid: 's1',
//     ownedShips: [
//       { uid: 's1', shipId: 'falcao', level: 1,
//         equipped: { primary: 'laser_mk1', fireMod: 'fire_single', aimComputer: 'aim_manual',
//                     secondary: 'missile_fox2',
//                     shield: 'shield_std', engine: 'engine_std',
//                     missileMod: 'missile_mod_std', radar: 'radar_std',
//                     miningLaser: 'mining_laser_std', cargo: 'cargo_std' },
//         ownedParts: ['laser_mk2'] }   // peças COMPRADAS para ESTA nave
//     ],
//     completedMissions: ['m01_perimetro'],
//     nextUid: 2,
//     savedAt: 1764543600000,   // quando foi gravado (Date.now()), para a lista
//   }
//
//  Por que cada nave tem um "uid": o jogador pode ter duas naves do mesmo
//  modelo com peças e níveis diferentes (Fases 2 e 3). Identificar só por
//  "shipId" não distinguiria as duas.
// =====================================================================

export const SLOT_COUNT = 5;
const slotKey = (slot) => `hangar-orbital/slot/${slot}`;
const LAST_SLOT_KEY = 'hangar-orbital/last-slot';
// Antes dos slots havia um save só, nesta chave: vira o Slot 1.
const LEGACY_SAVE_KEY = 'hangar-orbital/save';
const SETTINGS_KEY = 'hangar-orbital/settings';
const SAVE_VERSION = 8;

const DEFAULT_SETTINGS = {
  bloom: true,
  mouseSensitivity: 1, // multiplica o movimento do mouse no voo
  invertMouseY: false,
  invertPadY: false,
  bindings: null, // null = usar DEFAULT_BINDINGS (tela de remapear: Fase 5)
  // Volumes (0 a 1): geral, música e efeitos (ver systems/audio).
  masterVolume: 0.8,
  musicVolume: 0.6,
  sfxVolume: 0.9,
};

// ---------- Progresso ----------

// Jogo para abrir ao iniciar: o último slot usado; se ele sumiu, o save
// gravado mais recentemente. Retorna { slot, state } ou null (nenhum
// save: tela de jogo novo).
export function loadLastGame() {
  moveLegacySave();
  const last = Number(readJson(LAST_SLOT_KEY));
  if (last) {
    const state = loadSlot(last);
    if (state) return { slot: last, state };
  }
  const saved = listSlots().filter((entry) => entry.state);
  if (saved.length === 0) return null;
  saved.sort((a, b) => (b.state.savedAt || 0) - (a.state.savedAt || 0));
  return saved[0];
}

// O save de um slot (já convertido para o formato atual), ou null.
export function loadSlot(slot) {
  const data = readJson(slotKey(slot));
  return data ? migrate(data) : null;
}

// Grava o jogo num slot e o marca como o último usado.
export function saveToSlot(slot, state) {
  state.savedAt = Date.now();
  writeJson(slotKey(slot), state);
  writeJson(LAST_SLOT_KEY, slot);
}

export function deleteSlot(slot) {
  removeKey(slotKey(slot));
}

// Os 5 slots: [{ slot: 1, state }, ...] (state null = vazio).
export function listSlots() {
  const slots = [];
  for (let slot = 1; slot <= SLOT_COUNT; slot++) slots.push({ slot, state: loadSlot(slot) });
  return slots;
}

// Primeiro slot vazio (para um jogo novo não gravar por cima), ou null.
export function firstEmptySlot() {
  const empty = listSlots().find((entry) => !entry.state);
  return empty ? empty.slot : null;
}

// O save único de antes dos slots passa a ser o Slot 1 (uma vez só).
function moveLegacySave() {
  const legacy = readJson(LEGACY_SAVE_KEY);
  if (!legacy) return;
  const slot = readJson(slotKey(1)) ? firstEmptySlot() : 1;
  if (!slot) return; // tudo cheio (não deveria acontecer): deixa onde está
  writeJson(slotKey(slot), legacy);
  writeJson(LAST_SLOT_KEY, slot);
  removeKey(LEGACY_SAVE_KEY);
}

// Cria o estado inicial com a nave escolhida na tela de jogo novo.
export function createNewGame(starterShipId) {
  const ship = SHIPS[starterShipId];
  return {
    version: SAVE_VERSION,
    credits: STARTING_CREDITS,
    activeShipUid: 's1',
    ownedShips: [
      {
        uid: 's1',
        shipId: starterShipId,
        level: 1,
        // Copiamos ({ ...obj }) para que alterar a nave do jogador não
        // altere o dado original em ships.js.
        equipped: { ...ship.defaultLoadout },
        ownedParts: [], // peças compradas para esta nave (ver economy.js)
      },
    ],
    completedMissions: [],
    nextUid: 2,
  };
}

// A nave que o jogador está usando agora (a instância, com peças/nível).
export function getActiveShip(state) {
  return state.ownedShips.find((s) => s.uid === state.activeShipUid);
}

// Quando o formato do save mudar numa fase futura, sobe-se SAVE_VERSION e
// adiciona-se um passo aqui que converte o formato antigo no novo. Assim
// saves antigos de jogadores continuam funcionando.
function migrate(data) {
  // Versão 1 -> 2: as naves ganharam o slot de míssil ("secondary").
  // Quem já tinha save recebe o míssil de fábrica da sua nave.
  if (data.version === 1) {
    for (const owned of data.ownedShips) {
      const def = SHIPS[owned.shipId];
      if (!owned.equipped.secondary && def && def.defaultLoadout.secondary) {
        owned.equipped.secondary = def.defaultLoadout.secondary;
      }
    }
    data.version = 2;
  }
  // Versão 2 -> 3 (Fase 2): encaixes de escudo, motor, módulo do
  // teleguiado e radar, com as peças de fábrica, e a lista de peças
  // compradas (começa vazia).
  if (data.version === 2) {
    for (const owned of data.ownedShips) {
      owned.equipped.shield = owned.equipped.shield || 'shield_std';
      owned.equipped.engine = owned.equipped.engine || 'engine_std';
      owned.equipped.missileMod = owned.equipped.missileMod || 'missile_mod_std';
      owned.equipped.radar = owned.equipped.radar || 'radar_std';
    }
    data.ownedParts = data.ownedParts || [];
    data.version = 3;
  }
  // Versão 3 -> 4 (Fase 3): laser de mineração e compartimento de carga.
  if (data.version === 3) {
    for (const owned of data.ownedShips) {
      owned.equipped.miningLaser = owned.equipped.miningLaser || 'mining_laser_std';
      owned.equipped.cargo = owned.equipped.cargo || 'cargo_std';
    }
    data.version = 4;
  }
  // Versão 4 -> 5: peças passam a ser POR NAVE. Antes, uma compra valia
  // para todas as naves e as peças de fábrica de uma nave (o Laser Mk2 da
  // Sombria, o plasma do Bastião) passavam para as outras.
  //  - O que o jogador PAGOU continua dele: cada nave recebe as compras
  //    antigas que cabem nela.
  //  - O que veio de graça da fábrica de OUTRA nave sai: o encaixe volta
  //    para a peça de fábrica desta nave.
  if (data.version === 4) {
    const bought = data.ownedParts || [];
    for (const owned of data.ownedShips) {
      const def = SHIPS[owned.shipId];
      if (!def) continue;
      const factory = Object.values(def.defaultLoadout);
      owned.ownedParts = bought.filter((id) => !PARTS[id]?.exclusiveTo || PARTS[id].exclusiveTo.includes(owned.shipId));
      for (const [slot, id] of Object.entries(owned.equipped)) {
        const part = PARTS[id];
        const legit = !part || part.stock || factory.includes(id) || owned.ownedParts.includes(id);
        if (!legit) owned.equipped[slot] = def.defaultLoadout[slot];
      }
    }
    delete data.ownedParts;
    data.version = 5;
  }
  // Versão 5 -> 6: o Disparo Duplo (antiga "Arma Dupla", id dual_cannons)
  // saiu do encaixe secundário e ganhou encaixe próprio ('fireMod'). Quem
  // estava com ele no lugar do teleguiado continua com ele (agora no
  // encaixe novo) e recebe de volta o teleguiado de fábrica da nave.
  if (data.version === 5) {
    for (const owned of data.ownedShips) {
      const def = SHIPS[owned.shipId];
      if (owned.equipped.secondary === 'dual_cannons') {
        owned.equipped.fireMod = 'dual_cannons';
        owned.equipped.secondary = def ? def.defaultLoadout.secondary : 'missile_fox2';
      }
      owned.equipped.fireMod = owned.equipped.fireMod || 'fire_single';
    }
    data.version = 6;
  }
  // Versão 6 -> 7: encaixe 'aimComputer' (computador de mira). Cada nave
  // recebe o de fábrica do seu modelo: o Bastião já com a assistência.
  if (data.version === 6) {
    for (const owned of data.ownedShips) {
      const def = SHIPS[owned.shipId];
      owned.equipped.aimComputer = owned.equipped.aimComputer || def?.defaultLoadout.aimComputer || 'aim_manual';
    }
    data.version = 7;
  }
  // Versão 7 -> 8: o Corvo CV-ACE-01 passou a vir com o Plasma Mk2 (com o
  // feixe) e a assistência de mira. Quem comprou antes recebe as peças
  // novas no lugar das antigas de fábrica (Laser Mk2 e mira manual).
  if (data.version === 7) {
    for (const owned of data.ownedShips) {
      if (owned.shipId !== 'cv_ace') continue;
      if (owned.equipped.primary === 'laser_mk2' && !(owned.ownedParts || []).includes('laser_mk2')) {
        owned.equipped.primary = 'plasma_cannon_mk2';
      }
      if (owned.equipped.aimComputer === 'aim_manual') owned.equipped.aimComputer = 'aim_assist';
    }
    data.version = 8;
  }
  if (data.version !== SAVE_VERSION) {
    console.warn('Save de versão desconhecida, ignorando:', data.version);
    return null;
  }
  return data;
}

// ---------- Configurações ----------

export function loadSettings() {
  const data = readJson(SETTINGS_KEY) || {};
  // Mesclamos com os padrões: se uma configuração nova for criada numa
  // versão futura, quem já tinha settings salvos ganha o valor padrão.
  return { ...DEFAULT_SETTINGS, ...data };
}

export function saveSettings(settings) {
  writeJson(SETTINGS_KEY, settings);
}

// ---------- Utilitários ----------

// O localStorage pode lançar erro (modo anônimo de alguns navegadores,
// armazenamento cheio) ou conter texto corrompido. Nesses casos o jogo
// continua funcionando, só não salva.
function readJson(key) {
  try {
    const text = localStorage.getItem(key);
    return text ? JSON.parse(text) : null;
  } catch (error) {
    console.warn(`Não foi possível ler "${key}":`, error);
    return null;
  }
}

function removeKey(key) {
  try {
    localStorage.removeItem(key);
  } catch (error) {
    console.warn(`Não foi possível apagar "${key}":`, error);
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.warn(`Não foi possível salvar "${key}":`, error);
  }
}
