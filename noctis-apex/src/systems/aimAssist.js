import * as THREE from 'three';

// =====================================================================
//  aimAssist.js — assistência de mira do jogador (opção nas Configurações,
//  ligada por padrão).
//
//  Por quê: no teclado a nave vira "tudo ou nada" (não há ajuste fino como
//  no analógico ou no mouse), e acompanhar um ás que não para de curvar
//  fica quase impossível. O público do jogo é casual e joga de teclado.
//
//  Como: se um inimigo está perto do centro da mira (dentro de um cone
//  pequeno), os tiros saem na direção do ponto de INTERCEPTAÇÃO dele (onde
//  ele estará quando o tiro chegar) em vez de reto pelo nariz. Fora do
//  cone, nada muda: o jogador ainda precisa pôr o alvo perto da mira.
//  Só o jogador usa (inimigos não têm assistência).
// =====================================================================

// Cone da assistência (radianos, entre o nariz e o ponto de
// interceptação). ~4°, mais o tamanho aparente do alvo: perto, uma nave
// grande "ocupa" mais da tela e o cone cresce junto.
export const ASSIST_CONE = 0.07;

const _forward = new THREE.Vector3();
const _direction = new THREE.Vector3();

// Direção (unitária, em "out") para um tiro saindo de "origin" com
// velocidade "speed" (somada à velocidade da nave, como em weapons.js)
// acertar um alvo que segue reto. Retorna false se não houver solução
// (alvo mais rápido que o tiro, fugindo).
export function interceptDirection(origin, shooterVelocity, speed, target, out) {
  // Tudo relativo a quem atira: o tiro herda a velocidade da nave.
  const rx = target.position.x - origin.x;
  const ry = target.position.y - origin.y;
  const rz = target.position.z - origin.z;
  const ux = target.velocity.x - shooterVelocity.x;
  const uy = target.velocity.y - shooterVelocity.y;
  const uz = target.velocity.z - shooterVelocity.z;
  // |r + u·t| = speed·t  →  a·t² + b·t + c = 0
  const a = ux * ux + uy * uy + uz * uz - speed * speed;
  const b = 2 * (rx * ux + ry * uy + rz * uz);
  const c = rx * rx + ry * ry + rz * rz;
  let t;
  if (Math.abs(a) < 1e-6) {
    t = b < 0 ? -c / b : -1;
  } else {
    const disc = b * b - 4 * a * c;
    if (disc < 0) return false;
    const sq = Math.sqrt(disc);
    const t1 = (-b - sq) / (2 * a);
    const t2 = (-b + sq) / (2 * a);
    t = Math.min(t1, t2) > 0 ? Math.min(t1, t2) : Math.max(t1, t2);
  }
  if (!(t > 0)) return false;
  out.set(rx + ux * t, ry + uy * t, rz + uz * t).normalize();
  return true;
}

// Escolhe o inimigo que a assistência vai ajudar a acertar: o mais
// "dentro" do cone (proporcionalmente), ao alcance da arma. null = nenhum.
export function findAssistTarget(ship, targets) {
  const weapon = ship.weapon;
  if (!weapon) return null;
  ship.getForward(_forward);
  let best = null;
  let bestScore = 1;
  for (const target of targets) {
    if (!target.alive || target.team === ship.team) continue;
    const distance = target.position.distanceTo(ship.position);
    if (distance > weapon.range) continue;
    if (!interceptDirection(ship.position, ship.velocity, weapon.projectileSpeed, target, _direction)) continue;
    const angle = Math.acos(Math.min(1, _forward.dot(_direction)));
    const allowed = ASSIST_CONE + Math.atan(target.radius / Math.max(distance, 1));
    const score = angle / allowed; // < 1 = dentro do cone
    if (score < bestScore) {
      bestScore = score;
      best = target;
    }
  }
  return best;
}
