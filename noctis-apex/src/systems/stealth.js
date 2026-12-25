// =====================================================================
//  stealth.js — camuflagem (stealth) do Corvo CV-ACE-01.
//
//  Pedido do usuário: a nave mais avançada do hangar pode ficar invisível
//  por um tempo. Como funciona:
//   - Botão "stealth" (Q / Y no controle) liga; apertar de novo desliga.
//   - Dura `duration` segundos (ships.js, campo stealth). Ao acabar (ou ao
//     desligar), recarrega por `cooldown` segundos antes de poder ligar de
//     novo.
//   - Enquanto ligado (ship.cloaked = true), os inimigos que caçavam o
//     jogador PERDEM o rastro: vão para o último lugar em que o viram e
//     procuram por ali, sem atirar (ai.js). Tiros já disparados ainda
//     acertam, e quem ataca a estrutura defendida continua atacando.
//   - ATIRAR REVELA a nave (canhão ou teleguiado): a camuflagem serve para
//     fugir ou para chegar por trás e abrir fogo de surpresa.
//   - Visual: a nave fica translúcida (o jogador ainda se vê).
// =====================================================================

const CLOAKED_OPACITY = 0.22; // quanto da nave aparece com o stealth ligado
const FADE_SPEED = 4; // a transição leva ~0,25 s

// Prepara o stealth de uma nave (def = { duration, cooldown } de ships.js).
// Os materiais do modelo são COPIADOS: o modelo é um clone do molde do
// AssetRegistry e divide os materiais com ele (e com a vitrine do hangar);
// mexer na opacidade deles deixaria a nave transparente em todo lugar.
export function createStealth(def, model) {
  if (!def) return null;
  const materials = [];
  const copies = new Map();
  model.traverse((obj) => {
    if (!obj.isMesh) return;
    const list = Array.isArray(obj.material) ? obj.material : [obj.material];
    const cloned = list.map((material) => {
      if (!copies.has(material)) {
        const copy = material.clone();
        copies.set(material, copy);
        materials.push({ material: copy, opacity: copy.opacity, transparent: copy.transparent, depthWrite: copy.depthWrite });
      }
      return copies.get(material);
    });
    obj.material = Array.isArray(obj.material) ? cloned : cloned[0];
  });
  return {
    duration: def.duration,
    cooldown: def.cooldown,
    active: false,
    timeLeft: 0, // segundos restantes ligado
    recharge: 0, // segundos até poder ligar de novo
    fade: 0, // 0 = visível, 1 = camuflada (para a transição suave)
    materials,
  };
}

// Um passo do stealth. pressed = o botão foi apertado neste quadro.
// Retorna 'on', 'off', 'revealed', 'denied' (ainda recarregando) ou null,
// para a cena tocar o som e mostrar o aviso certo.
export function updateStealth(ship, dt, pressed) {
  const s = ship.stealth;
  if (!s) return null;
  let event = null;
  if (s.active) {
    s.timeLeft -= dt;
    if (!ship.alive || s.timeLeft <= 0) event = endStealth(ship, 'off');
    // Atirar revela (o tiro sai normalmente).
    else if (ship.controls.fire) event = endStealth(ship, 'revealed');
    else if (pressed) event = endStealth(ship, 'off');
  } else {
    s.recharge = Math.max(0, s.recharge - dt);
    if (pressed && ship.alive) {
      if (s.recharge > 0) {
        event = 'denied';
      } else {
        s.active = true;
        s.timeLeft = s.duration;
        event = 'on';
      }
    }
  }
  ship.cloaked = s.active;
  applyFade(s, dt);
  return event;
}

// Desliga o stealth (acabou o tempo, o jogador desligou ou atirou) e
// começa a recarga. Também chamado pela cena ao lançar o teleguiado.
export function endStealth(ship, reason = 'off') {
  const s = ship.stealth;
  if (!s || !s.active) return null;
  s.active = false;
  s.timeLeft = 0;
  s.recharge = s.cooldown;
  ship.cloaked = false;
  return reason;
}

function applyFade(s, dt) {
  const goal = s.active ? 1 : 0;
  if (s.fade === goal) return;
  s.fade = goal > s.fade ? Math.min(goal, s.fade + dt * FADE_SPEED) : Math.max(goal, s.fade - dt * FADE_SPEED);
  for (const entry of s.materials) {
    const material = entry.material;
    const see = 1 - s.fade * (1 - CLOAKED_OPACITY);
    const wasTransparent = material.transparent;
    // Translúcida: precisa do modo transparente (e sem gravar
    // profundidade, senão as peças de trás somem atrás das da frente).
    material.transparent = entry.transparent || s.fade > 0;
    material.depthWrite = s.fade > 0 ? false : entry.depthWrite;
    material.opacity = entry.opacity * see;
    if (wasTransparent !== material.transparent) material.needsUpdate = true;
  }
}

// Libera as cópias dos materiais (as texturas continuam no molde).
export function disposeStealth(ship) {
  if (!ship.stealth) return;
  for (const entry of ship.stealth.materials) entry.material.dispose();
  ship.stealth.materials = [];
}
