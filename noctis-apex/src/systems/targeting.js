import * as THREE from 'three';

// =====================================================================
//  targeting.js — escolha de alvo e TRAVA de míssil.
//
//  Alvo (ship.target): o inimigo que o HUD acompanha com os colchetes.
//  Trava (ship.lock): para disparar o míssil, o alvo precisa ficar dentro
//  de um cone estreito à frente do nariz (lockCone), ao alcance
//  (lockRange), durante lockTime segundos. A barra de trava enche
//  enquanto ele está no cone e esvazia (mais rápido) quando sai.
//
//  Histerese: depois de travado, o cone para MANTER a trava é um pouco
//  mais largo que o cone para conseguir a trava. Sem isso, um alvo bem
//  na borda ficaria travando e destravando a cada quadro.
// =====================================================================

const HOLD_CONE_FACTOR = 1.6; // cone para manter = lockCone × isto
const FRONT_CONE = Math.cos((70 * Math.PI) / 180); // "à frente" = até 70° do nariz

const _forward = new THREE.Vector3();
const _toTarget = new THREE.Vector3();

export function createLockState() {
  return { target: null, progress: 0, locked: false };
}

// Atualiza a trava do míssil da nave sobre o alvo atual (ship.target).
export function updateLock(ship, dt) {
  const lock = ship.lock;
  const missile = ship.missile; // só o laser teleguiado usa trava
  const target = ship.target && ship.target.alive ? ship.target : null;

  // Trocou de alvo (ou ficou sem): a trava recomeça do zero.
  if (target !== lock.target) {
    lock.target = target;
    lock.progress = 0;
    lock.locked = false;
  }
  if (!target || !missile || !ship.alive) {
    lock.progress = 0;
    lock.locked = false;
    return;
  }

  ship.getForward(_forward);
  _toTarget.subVectors(target.position, ship.position);
  const distance = _toTarget.length();
  const angle = _forward.angleTo(_toTarget);
  const cone = lock.locked ? missile.lockCone * HOLD_CONE_FACTOR : missile.lockCone;
  const inCone = angle < cone && distance < missile.lockRange;

  if (inCone) {
    lock.progress = Math.min(1, lock.progress + dt / missile.lockTime);
  } else {
    lock.progress = Math.max(0, lock.progress - (dt * 2) / missile.lockTime);
  }
  // Travado ao encher a barra; perde a trava assim que o alvo sai do cone.
  lock.locked = inCone && lock.progress >= 1;
}

// Inimigo mais perto da MIRA (menor ângulo até o nariz, com um pequeno
// peso para a distância). Se o alvo atual já é esse, passa para o
// segundo mais perto da mira — assim, com dois inimigos à frente, o
// botão alterna entre eles.
export function pickTargetInFront(ship, enemies) {
  ship.getForward(_forward);
  const candidates = [];
  for (const enemy of enemies) {
    if (!enemy.alive) continue;
    _toTarget.subVectors(enemy.position, ship.position);
    const distance = _toTarget.length();
    const alignment = _toTarget.divideScalar(distance || 1).dot(_forward); // 1 = na mira
    if (alignment < FRONT_CONE) continue; // atrás ou muito de lado
    const angle = Math.acos(Math.min(1, alignment));
    // Cada 1000 m "valem" ~6° a mais: entre dois inimigos quase alinhados,
    // o mais perto ganha.
    candidates.push({ enemy, score: angle + distance * 0.0001 });
  }
  if (candidates.length === 0) return ship.target; // ninguém à frente: mantém
  candidates.sort((a, b) => a.score - b.score);
  if (candidates[0].enemy === ship.target && candidates.length > 1) return candidates[1].enemy;
  return candidates[0].enemy;
}
