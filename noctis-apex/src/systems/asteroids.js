import * as THREE from 'three';
import { getRockGeometry, ROCK_VARIANTS } from '../assets/procedural/rocks.js';

// =====================================================================
//  asteroids.js — campo de asteroides QUEBRÁVEIS.
//
//  Cada rocha é um objeto simples:
//   { position, radius, hitRadius, size, scale, quaternion, velocity,
//     spinAxis, spinSpeed, hp, maxHp, breakable, wrap, isRock }
//  e entra na lista de obstáculos da cena (env.obstacles): a colisão com
//  naves, o desvio da IA e o teleguiado já leem position/radius de lá.
//
//  Desenho: um InstancedMesh por variante de rocha (rocks.js), então 100+
//  rochas custam ~12 chamadas de desenho. Rochas paradas não mexem na GPU;
//  só as que se movem (à deriva ou pedaços de uma quebra) são atualizadas.
//
//  Quebra (tiros do JOGADOR; quem decide é a FlightScene):
//   - grande (size >= BREAK_INTO_CHUNKS): parte em 2 a 4 pedaços menores,
//     que se afastam girando e também podem ser quebrados;
//   - pequena: vira poeira e cascalho (effects.rockBreak).
//  Rochas com breakable: false (as que seguram cristais de minério) só
//  soltam faísca.
// =====================================================================

const BIG_SIZE = 14; // a partir daqui a rocha usa a variante detalhada
const BREAK_INTO_CHUNKS = 8; // tamanho mínimo para se partir em pedaços
const MIN_CHUNK_SIZE = 2.5; // pedaço menor que isto nem nasce (vira cascalho)
const EXTRA_CAPACITY = 40; // vagas por variante para os pedaços de quebras
const CHUNK_DRAG = 0.35; // pedaços perdem o "empurrão" da quebra aos poucos
const CHUNK_MIN_SPEED = 1.5; // ...até ficarem à deriva, devagar

const _matrix = new THREE.Matrix4();
const _spin = new THREE.Quaternion();

// Vida pelo tamanho: pedrinhas caem com poucos tiros; rochas enormes
// aguentam uma rajada longa (e se partem em pedaços antes de sumir).
export function rockHitPoints(size) {
  return Math.round(3 * Math.pow(size, 1.6));
}

export class AsteroidField {
  // color     -> cor do material (tinge os tons de cinza da rocha)
  // obstacles -> lista de obstáculos do ambiente (mantida em dia aqui)
  // roughness/metalness -> acabamento (gelo: mais liso e brilhante)
  constructor(scene3d, { color = 0x6a625a, roughness = 0.95, metalness = 0.05, obstacles, capacity = {} }) {
    this.scene3d = scene3d;
    this.obstacles = obstacles;
    this.rocks = [];
    this.effects = null; // a FlightScene liga os efeitos (poeira e cascalho)
    this.material = new THREE.MeshStandardMaterial({ color, vertexColors: true, flatShading: true, roughness, metalness });
    this.dustColor = new THREE.Color(color).multiplyScalar(0.8);
    this.capacity = capacity; // { big, small }: quantas rochas de cada tipo o local terá
    this.variants = new Map(); // chave -> { mesh, rocks: [] }
  }

  // Cria uma rocha. size = "raio" aproximado; scale = escala por eixo
  // (rochas irregulares); breakable/velocity/spin/wrap opcionais.
  add({ position, size, scale, quaternion, velocity = null, spinSpeed = 0, breakable = true, wrap = 0 }) {
    const big = size >= BIG_SIZE;
    const variantIndex = Math.floor(Math.random() * ROCK_VARIANTS);
    const variant = this.getVariant(big, variantIndex);
    const rock = {
      isRock: true,
      position: position.clone(),
      size,
      scale: scale.clone(),
      quaternion: quaternion.clone(),
      // Colisão com naves: a parte "maciça" (menor eixo), um pouco para
      // dentro; tiros: o tamanho médio, que bate com o que se vê.
      radius: Math.min(scale.x, scale.y, scale.z) * 0.9,
      hitRadius: ((scale.x + scale.y + scale.z) / 3) * 0.95,
      velocity: velocity ? velocity.clone() : null,
      spinAxis: randomUnit(),
      spinSpeed,
      hp: rockHitPoints(size),
      maxHp: rockHitPoints(size),
      breakable,
      wrap, // > 0: ao passar deste raio, reaparece do outro lado (à deriva)
      chunk: false,
      variant,
      index: -1,
      alive: true,
    };
    if (variant.rocks.length >= variant.mesh.instanceMatrix.count) return null; // sem vaga
    rock.index = variant.rocks.length;
    variant.rocks.push(rock);
    variant.mesh.count = variant.rocks.length;
    this.writeMatrix(rock);
    this.rocks.push(rock);
    this.obstacles.push(rock);
    return rock;
  }

  getVariant(big, index) {
    const key = `${big ? 'g' : 'p'}${index}`;
    if (!this.variants.has(key)) {
      // Vagas: a parte desta variante no total do local + folga para os
      // pedaços que as quebras vão criar.
      const total = (big ? this.capacity.big : this.capacity.small) || 60;
      const slots = Math.ceil(total / ROCK_VARIANTS) + 8 + EXTRA_CAPACITY;
      const mesh = new THREE.InstancedMesh(getRockGeometry(big, index), this.material, slots);
      mesh.count = 0;
      // Rochas se movem e quebram: a caixa de visibilidade calculada uma
      // vez ficaria errada. São poucas malhas; desenhar sempre é barato.
      mesh.frustumCulled = false;
      this.scene3d.add(mesh);
      this.variants.set(key, { mesh, rocks: [] });
    }
    return this.variants.get(key);
  }

  writeMatrix(rock) {
    _matrix.compose(rock.position, rock.quaternion, rock.scale);
    rock.variant.mesh.setMatrixAt(rock.index, _matrix);
    rock.variant.mesh.instanceMatrix.needsUpdate = true;
  }

  // Rochas que se movem ou giram: à deriva (wrap), pedaços de quebras e
  // as pequenas que giram devagar no lugar.
  update(dt) {
    for (const rock of this.rocks) {
      if (!rock.velocity && rock.spinSpeed === 0) continue; // parada: nada a fazer
      if (rock.velocity) rock.position.addScaledVector(rock.velocity, dt);
      if (rock.chunk) {
        // O empurrão da quebra some aos poucos; o pedaço fica à deriva.
        const speed = rock.velocity.length();
        if (speed > CHUNK_MIN_SPEED) rock.velocity.multiplyScalar(Math.max(CHUNK_MIN_SPEED / speed, Math.exp(-CHUNK_DRAG * dt)));
        rock.spinSpeed *= Math.exp(-0.15 * dt);
      }
      if (rock.wrap > 0 && rock.position.length() > rock.wrap) rock.position.multiplyScalar(-0.95);
      if (rock.spinSpeed !== 0) {
        _spin.setFromAxisAngle(rock.spinAxis, rock.spinSpeed * dt);
        rock.quaternion.premultiply(_spin);
      }
      this.writeMatrix(rock);
    }
  }

  // Dano de um tiro. Retorna true se a rocha quebrou.
  damage(rock, amount) {
    if (!rock.alive || !rock.breakable) return false;
    rock.hp -= amount;
    if (rock.hp > 0) return false;
    this.shatter(rock);
    return true;
  }

  // Dano em área (explosão do teleguiado): rochas dentro do raio levam
  // dano, menor quanto mais longe do centro.
  blast(center, radius, damage) {
    for (const rock of [...this.rocks]) {
      const distance = Math.max(0, rock.position.distanceTo(center) - rock.hitRadius);
      if (distance < radius) this.damage(rock, damage * (1 - distance / radius));
    }
  }

  // A rocha se parte: pedaços menores (se for grande) + poeira e cascalho.
  shatter(rock) {
    this.remove(rock);
    if (this.effects) {
      this.effects.rockBreak(rock.position, rock.size, {
        geometry: getRockGeometry(false, 0),
        material: this.material,
        dustColor: this.dustColor,
      });
    }
    if (rock.size < BREAK_INTO_CHUNKS) return;

    const count = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < count; i++) {
      const size = rock.size * (0.4 + Math.random() * 0.2);
      if (size < MIN_CHUNK_SIZE) continue;
      const direction = randomUnit();
      const stretch = new THREE.Vector3(0.8 + Math.random() * 0.4, 0.65 + Math.random() * 0.35, 0.8 + Math.random() * 0.4);
      // Voam para longe do centro da quebra (mais rápido os menores),
      // somando o movimento que a rocha inteira já tinha.
      const velocity = direction.clone().multiplyScalar(4 + Math.random() * 6 + 20 / size);
      if (rock.velocity) velocity.add(rock.velocity);
      const chunk = this.add({
        position: rock.position.clone().addScaledVector(direction, rock.size * 0.45),
        size,
        scale: stretch.multiplyScalar(size),
        quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6)),
        velocity,
        spinSpeed: 0.3 + Math.random() * 0.9,
        breakable: true,
        wrap: rock.wrap,
      });
      if (chunk) chunk.chunk = true;
    }
  }

  // Tira a rocha do desenho, da lista e dos obstáculos.
  remove(rock) {
    rock.alive = false;
    const variant = rock.variant;
    // Troca com a última instância da variante (sem buracos na lista).
    const last = variant.rocks.pop();
    if (last !== rock) {
      last.index = rock.index;
      variant.rocks[rock.index] = last;
      this.writeMatrix(last);
    }
    variant.mesh.count = variant.rocks.length;
    this.rocks.splice(this.rocks.indexOf(rock), 1);
    const at = this.obstacles.indexOf(rock);
    if (at !== -1) this.obstacles.splice(at, 1);
  }

  // Ponto na SUPERFÍCIE da rocha na direção "direction" (a partir do
  // centro). Os cristais de minério usam isto para nascer colados na
  // pedra, e não enterrados num calombo nem flutuando numa fenda.
  surfacePoint(rock, direction) {
    const probe = new THREE.Mesh(rock.variant.mesh.geometry);
    probe.position.copy(rock.position);
    probe.quaternion.copy(rock.quaternion);
    probe.scale.copy(rock.scale);
    probe.updateMatrixWorld(true);
    const reach = Math.max(rock.scale.x, rock.scale.y, rock.scale.z) * 2;
    const origin = rock.position.clone().addScaledVector(direction, reach);
    const ray = new THREE.Raycaster(origin, direction.clone().negate(), 0, reach);
    const hit = ray.intersectObject(probe, false)[0];
    return hit ? hit.point : rock.position.clone().addScaledVector(direction, rock.radius);
  }

  // Libera os buffers das instâncias (as geometrias ficam no cache e o
  // material é liberado com a cena).
  dispose() {
    for (const { mesh } of this.variants.values()) mesh.dispose();
  }
}

function randomUnit() {
  const theta = Math.random() * Math.PI * 2;
  const z = Math.random() * 2 - 1;
  const r = Math.sqrt(1 - z * z);
  return new THREE.Vector3(r * Math.cos(theta), r * Math.sin(theta), z);
}
