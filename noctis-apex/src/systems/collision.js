import * as THREE from 'three';
import { applyDamage } from './damage.js';

// =====================================================================
//  collision.js — colisões por ESFERAS.
//
//  Toda nave e todo obstáculo é tratado como uma esfera. É impreciso
//  para formas compridas, mas é barato, simples de entender e, num jogo
//  arcade, ninguém percebe a diferença. Sem motor de física.
// =====================================================================

// Velocidade (m/s, na direção da rocha) até a qual bater não causa dano.
const ROCK_SAFE_SPEED = 15;

const _ab = new THREE.Vector3();
const _ap = new THREE.Vector3();
const _normal = new THREE.Vector3();
const _relative = new THREE.Vector3();

// O segmento de A até B passa a menos de "radius" de "center"?
// Usado pelos projéteis: testamos o caminho percorrido no quadro inteiro,
// não só a posição final. Senão um tiro rápido poderia "pular" uma nave
// pequena entre um quadro e outro (efeito túnel).
export function segmentHitsSphere(a, b, center, radius) {
  _ab.subVectors(b, a);
  _ap.subVectors(center, a);
  const lengthSq = _ab.lengthSq();
  // t = posição (0 a 1) do ponto do segmento mais próximo do centro.
  let t = lengthSq > 0 ? _ap.dot(_ab) / lengthSq : 0;
  t = Math.max(0, Math.min(1, t));
  const closestX = a.x + _ab.x * t - center.x;
  const closestY = a.y + _ab.y * t - center.y;
  const closestZ = a.z + _ab.z * t - center.z;
  return closestX * closestX + closestY * closestY + closestZ * closestZ <= radius * radius;
}

// Nave contra nave: separa as duas e aplica dano proporcional ao impacto
// (só entre times diferentes — inimigos que se esbarram só se empurram).
export function resolveShipCollisions(ships, bus) {
  for (let i = 0; i < ships.length; i++) {
    const a = ships[i];
    if (!a.alive) continue;
    for (let j = i + 1; j < ships.length; j++) {
      const b = ships[j];
      if (!b.alive) continue;
      const minDistance = a.radius + b.radius;
      _normal.subVectors(b.position, a.position);
      const distance = _normal.length();
      if (distance >= minDistance || distance === 0) continue;

      _normal.divideScalar(distance);
      // Empurra cada nave metade da sobreposição para fora.
      const overlap = minDistance - distance;
      a.position.addScaledVector(_normal, -overlap / 2);
      b.position.addScaledVector(_normal, overlap / 2);

      // Velocidade de aproximação ao longo da linha entre elas.
      const approach = _relative.subVectors(a.velocity, b.velocity).dot(_normal);
      if (approach <= 0) continue; // já estão se afastando

      // "Quique": troca a componente de aproximação (massas iguais).
      a.velocity.addScaledVector(_normal, -approach);
      b.velocity.addScaledVector(_normal, approach);

      if (a.team !== b.team) {
        const damage = 8 + approach * 0.35;
        applyDamage(a, damage, b, bus, 'collision');
        applyDamage(b, damage, a, bus, 'collision');
      }
    }
  }
}

// Nave contra obstáculos fixos (rochas). obstacles = [{ position, radius }].
export function resolveObstacleCollisions(ships, obstacles, bus) {
  for (const ship of ships) {
    if (!ship.alive) continue;
    for (const rock of obstacles) {
      const minDistance = ship.radius + rock.radius;
      _normal.subVectors(ship.position, rock.position);
      const distance = _normal.length();
      if (distance >= minDistance || distance === 0) continue;
      _normal.divideScalar(distance);
      ship.position.addScaledVector(_normal, minDistance - distance);
      const approach = -ship.velocity.dot(_normal);
      if (approach > 0) {
        // Rebate a nave para fora da rocha, perdendo um pouco de energia.
        ship.velocity.addScaledVector(_normal, approach * 1.6);
        // Encostar devagar (manobrando perto de um cristal, por exemplo)
        // não dá dano; só pancadas acima de ROCK_SAFE_SPEED machucam.
        if (approach > ROCK_SAFE_SPEED) {
          applyDamage(ship, 5 + (approach - ROCK_SAFE_SPEED) * 0.35, null, bus, 'collision');
        }
      }
    }
  }
}

// Nave contra o CHÃO (atmosfera). terrain.heightAt(x, z) dá a altura do
// terreno. Raspar de lado não machuca; só a velocidade VERTICAL do
// impacto conta (descer reto no chão é que destrói a nave).
const GROUND_SAFE_SPEED = 12;

export function resolveTerrainCollisions(ships, terrain, bus) {
  for (const ship of ships) {
    if (!ship.alive) continue;
    const floor = terrain.heightAt(ship.position.x, ship.position.z) + ship.radius * 0.6;
    if (ship.position.y >= floor) continue;
    ship.position.y = floor;
    const impact = -ship.velocity.y; // > 0 = descendo
    if (impact <= 0) continue;
    // Quica para cima, perdendo metade da velocidade vertical.
    ship.velocity.y = impact * 0.5;
    if (impact > GROUND_SAFE_SPEED) {
      applyDamage(ship, 6 + (impact - GROUND_SAFE_SPEED) * 0.6, null, bus, 'collision');
    }
  }
}
