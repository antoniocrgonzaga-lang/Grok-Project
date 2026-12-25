import * as THREE from 'three';

// =====================================================================
//  flight.js — modelo de voo ARCADE (não é simulação realista).
//
//  1. Rotação: arfagem/guinada/rolagem giram a nave nos eixos LOCAIS dela,
//     numa velocidade fixa (turnRate) vezes o controle (-1 a 1).
//  2. Velocidade: o acelerador escolhe uma velocidade-alvo (máxima,
//     cruzeiro ou mínima; boost tem a sua) e a velocidade atual caminha
//     até ela com a aceleração da nave.
//  3. Direção: a velocidade "puxa" para a direção do nariz com força
//     "grip". Grip alto = nave vai para onde aponta; grip baixo = derrapa
//     um pouco nas curvas (dá sensação de peso sem ficar difícil).
//
//  O ambiente (órbita, atmosfera) entra com multiplicadores em env.flight.
//  Na atmosfera (Fase 4), env.flight.atmosphere liga uma gravidade leve:
//   climbSpeedChange -> m/s ganhos mergulhando reto (e perdidos subindo)
//   liftSpeed        -> fração da velocidade de cruzeiro que sustenta a nave
//   maxSink          -> m/s que a nave afunda parada (sem sustentação)
//  O mesmo voo de sempre, só com outros parâmetros.
// =====================================================================

const _forward = new THREE.Vector3();
const _desiredVelocity = new THREE.Vector3();

export function updateFlight(ship, dt, envFlight) {
  const stats = ship.stats;
  const controls = ship.controls;
  const obj = ship.object3d;
  const turnRate = stats.turnRate * (envFlight.turnMultiplier ?? 1);

  // --- 1. Rotação nos eixos locais ---
  // Sinais: rotateX positivo levanta o nariz; rotateY positivo vira para a
  // esquerda (por isso o "-" na guinada); rotateZ positivo rola para a
  // esquerda (por isso o "-" na rolagem).
  obj.rotateX(controls.pitch * turnRate * dt);
  obj.rotateY(-controls.yaw * turnRate * dt);
  obj.rotateZ(-controls.roll * stats.rollRate * dt);

  // --- 2. Velocidade ---
  ship.boosting = controls.boost && ship.energy > 1;
  let targetSpeed = stats.cruiseSpeed;
  if (controls.throttle > 0) targetSpeed = stats.maxSpeed;
  // Freando: vai à velocidade mínima da nave. Em ambientes com
  // allowHover (mineração), freia até PARAR, para estacionar perto de um
  // cristal e minerar com calma.
  if (controls.throttle < 0) targetSpeed = envFlight.allowHover ? 0 : stats.minSpeed;
  let acceleration = stats.acceleration;
  if (ship.boosting) {
    targetSpeed = stats.boostSpeed;
    acceleration *= 2; // o boost "chuta" a nave para frente
    ship.energy = Math.max(0, ship.energy - stats.boostCost * dt);
  }
  ship.getForward(_forward);
  const atmosphere = envFlight.atmosphere;
  if (atmosphere) {
    // Gravidade "arcade": mergulhar ganha velocidade, subir perde. Só
    // mexe na velocidade-alvo, então o efeito é sentido sem tirar o
    // controle do jogador (subindo reto: até climbSpeedChange m/s a menos).
    targetSpeed = Math.max(0, targetSpeed - _forward.y * atmosphere.climbSpeedChange);
  }
  ship.speed = moveTowards(ship.speed, targetSpeed, acceleration * dt);

  // --- 3. Direção da velocidade ---
  _desiredVelocity.copy(_forward).multiplyScalar(ship.speed);
  const grip = stats.grip * (envFlight.gripMultiplier ?? 1);
  // 1 - e^(-grip*dt) é uma "interpolação independente de FPS": a 30 ou a
  // 144 quadros por segundo a nave se comporta igual.
  ship.velocity.lerp(_desiredVelocity, 1 - Math.exp(-grip * dt));
  obj.position.addScaledVector(ship.velocity, dt);

  if (atmosphere) {
    // Sustentação: na velocidade de cruzeiro (× liftSpeed) as asas
    // seguram a nave; mais devagar, ela afunda até maxSink m/s. Frear
    // demais perto do chão é perigoso; no espaço nada disso existe.
    const lift = Math.min(1, ship.speed / (stats.cruiseSpeed * atmosphere.liftSpeed));
    obj.position.y -= atmosphere.maxSink * (1 - lift) * dt;
  }

  // --- Efeitos visuais ---
  // Inclina o modelo nas curvas (só o "visual", não a física).
  const bankTarget = -controls.yaw * 0.5;
  ship.visual.rotation.z += (bankTarget - ship.visual.rotation.z) * (1 - Math.exp(-6 * dt));
  ship.engines.set(ship.speed / stats.maxSpeed, ship.boosting);
}

// Aproxima "current" de "target" no máximo "maxDelta" por chamada.
function moveTowards(current, target, maxDelta) {
  if (Math.abs(target - current) <= maxDelta) return target;
  return current + Math.sign(target - current) * maxDelta;
}
