import * as THREE from 'three';
import { ORES } from '../data/ores.js';
import { AsteroidField } from '../systems/asteroids.js';
import { createSpaceDust, randomOnSphere, pseudoNoise, placeGasGiant } from './orbit.js';
import { createSpaceSky } from './spaceSky.js';

// =====================================================================
//  Ambiente de mineração: campo de rochas perto de uma lua, com nós de
//  minério (cristais coloridos e brilhantes presos nas rochas grandes) e
//  rochas pequenas à deriva, que causam dano ao bater.
//
//  As rochas são asteroides detalhados e QUEBRÁVEIS (systems/asteroids.js):
//  os tiros do jogador abrem caminho. As que seguram cristais não quebram
//  (o minério não pode se perder num tiro sem querer).
//
//  createMiningField(scene3d, site) recebe um local de miningSites.js e
//  retorna o mesmo formato dos outros ambientes (flight, arenaRadius,
//  obstacles, playerSpawn, update) mais:
//   nodes -> [{ oreId, units, maxUnits, position, group, depleted }]
// =====================================================================

const FIELD_RADIUS = 850;

// Fundo de cada tipo de local que tem um modelo .glb do usuário. Sem o
// modelo carregado, usa a lua procedural de createMoon().
export const BACKDROP_MODELS = {
  volcanic: 'planet_volcanic',
  gasGiant: 'planet_gas_giant', // os anéis de cristal (Fase 4)
};
const SUN_DIRECTION = new THREE.Vector3(-0.6, 0.5, -0.5).normalize();

// renderer: para pintar o céu do local uma vez numa textura (spaceSky.js).
export function createMiningField(scene3d, site, { assets, renderer } = {}) {
  scene3d.add(new THREE.HemisphereLight(0x7a86b0, 0x2a2018, 0.9));
  const sun = new THREE.DirectionalLight(0xfff0dd, 1.6);
  sun.position.copy(SUN_DIRECTION).multiplyScalar(100);
  scene3d.add(sun);

  // Céu com a paleta do local: 'volcanic', 'gasGiant' ou 'grey' (luas cinza).
  const sky = createSpaceSky(scene3d, renderer, site.backdrop);
  scene3d.add(sky.group);
  const modelId = BACKDROP_MODELS[site.backdrop];
  let backdrop;
  if (site.backdrop === 'gasGiant' && assets && assets.has(modelId)) {
    // Minerando NOS anéis: o gigante ocupa boa parte do céu.
    backdrop = placeGasGiant(assets.get(modelId), new THREE.Vector3(-7000, -2500, -19000));
  } else if (modelId && assets && assets.has(modelId)) {
    // A lua "de perto": maior e mais próxima que o planeta da órbita.
    backdrop = assets.get(modelId);
    backdrop.scale.setScalar(0.9);
    backdrop.position.set(3500, -4800, -9000);
    // Face frontal (+Z do modelo) virada para o campo de mineração.
    backdrop.lookAt(0, 0, 0);
  } else {
    backdrop = createMoon(site.backdrop);
  }
  scene3d.add(backdrop);
  const dust = createSpaceDust();
  scene3d.add(dust.points);

  // Rochas (fixas e à deriva). Elas mesmas são os obstáculos de colisão.
  const obstacles = [];
  const asteroids = createRocks(scene3d, obstacles, site);

  // Nós de minério nas rochas maiores (que ficam inquebráveis).
  const nodes = createOreNodes(scene3d, asteroids, site);

  let time = 0;
  return {
    // allowHover: frear até parar (ver flight.js), para minerar parado.
    flight: { turnMultiplier: 1, gripMultiplier: 1, allowHover: true },
    arenaRadius: FIELD_RADIUS + 150,
    obstacles,
    asteroids, // quebráveis pelos tiros do jogador (FlightScene)
    nodes,
    playerSpawn: {
      position: new THREE.Vector3(0, 30, FIELD_RADIUS + 50),
      lookAt: new THREE.Vector3(0, 0, 0),
    },
    update(dt, camera) {
      time += dt;
      sky.update(dt, camera);
      dust.update(camera);
      asteroids.update(dt);
      // Cristais pulsam devagar: chamam a atenção sem piscar demais.
      for (const node of nodes) {
        if (node.depleted) continue;
        node.material.emissiveIntensity = node.baseGlow * (0.8 + 0.25 * Math.sin(time * 2 + node.phase));
      }
    },
  };
}

// ---------------------------------------------------------------------

// Lua ao fundo, facetada como o planeta da órbita. 'volcanic' tem rocha
// escura com manchas de lava (cores acima de 1.0 brilham no bloom).
function createMoon(type) {
  const radius = 6000;
  const geometry = new THREE.IcosahedronGeometry(radius, 24);
  const positions = geometry.attributes.position;
  const colors = new Float32Array(positions.count * 3);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const center = new THREE.Vector3();
  const color = new THREE.Color();

  for (let i = 0; i < positions.count; i += 3) {
    a.fromBufferAttribute(positions, i);
    b.fromBufferAttribute(positions, i + 1);
    c.fromBufferAttribute(positions, i + 2);
    center.copy(a).add(b).add(c).divideScalar(3).normalize();
    const n = pseudoNoise(center.x * 4, center.y * 4, center.z * 4);
    if (type === 'volcanic') {
      if (n > 0.55) color.setRGB(1.25, 0.32, 0.06); // lava (acima de 1.0: brilha de leve no bloom)
      else if (n > 0.3) color.setHex(0x3a2a24);
      else color.setHex(0x2a2220);
    } else {
      // Cinza com "crateras" mais escuras.
      const shade = 0.42 + n * 0.12 + (Math.random() - 0.5) * 0.04;
      color.setRGB(shade, shade, shade * 1.03);
    }
    for (let k = 0; k < 3; k++) colors.set([color.r, color.g, color.b], (i + k) * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const moon = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1, metalness: 0 }),
  );
  moon.position.set(3500, -5200, -9500);
  return moon;
}

// Rochas do campo, numa "fatia" achatada: um terço grandes (é nelas que
// nascem os cristais), o resto pequenas girando devagar, mais as pedras
// à deriva que cruzam o campo (quem sai reaparece do outro lado).
// site.rockColor: cor do local (nos anéis, gelo azulado, mais liso e
// brilhante); sem ela, rocha cinza-marrom.
function createRocks(scene3d, obstacles, site) {
  const sizes = [];
  for (let i = 0; i < site.rockCount; i++) sizes.push(Math.random() < 0.35 ? 16 + Math.random() * 20 : 4 + Math.random() * 8);
  const big = sizes.filter((size) => size >= 14).length;
  const ice = site.rockColor !== undefined;
  const color = ice ? new THREE.Color(site.rockColor).multiplyScalar(1.15) : new THREE.Color(0x857b70);
  const field = new AsteroidField(scene3d, {
    color,
    roughness: ice ? 0.45 : 0.95,
    metalness: ice ? 0.15 : 0.05,
    obstacles,
    capacity: { big, small: site.rockCount - big + site.drifters },
  });
  const randomRotation = () => new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6));

  for (const size of sizes) {
    const position = randomOnSphere();
    position.y *= 0.35;
    position.normalize().multiplyScalar(120 + Math.random() * (FIELD_RADIUS - 120));
    field.add({
      position,
      size,
      scale: new THREE.Vector3(size * (0.8 + Math.random() * 0.4), size * (0.7 + Math.random() * 0.4), size * (0.8 + Math.random() * 0.4)),
      quaternion: randomRotation(),
      spinSpeed: size < 14 ? 0.05 + Math.random() * 0.15 : 0,
    });
  }

  // Pedras à deriva: atravessam o campo e machucam quem bater nelas.
  for (let i = 0; i < site.drifters; i++) {
    const size = 2.8 + Math.random() * 3;
    const position = randomOnSphere().multiplyScalar(Math.random() * FIELD_RADIUS);
    position.y *= 0.4;
    field.add({
      position,
      size,
      scale: new THREE.Vector3(size, size * (0.75 + Math.random() * 0.25), size * (0.85 + Math.random() * 0.2)),
      quaternion: randomRotation(),
      velocity: randomOnSphere().multiplyScalar(12 + Math.random() * 18),
      spinSpeed: 0.4 + Math.random() * 0.8,
      wrap: FIELD_RADIUS,
    });
  }
  return field;
}

// Escolhe o minério de um nó pelos pesos do local ({ iron: 0.6, ... }).
function pickOre(weights) {
  const total = Object.values(weights).reduce((sum, w) => sum + w, 0);
  let roll = Math.random() * total;
  for (const [oreId, weight] of Object.entries(weights)) {
    roll -= weight;
    if (roll <= 0) return oreId;
  }
  return Object.keys(weights)[0];
}

// Nós de minério: um cacho de cristais na superfície de uma rocha grande.
// Cada nó tem o seu material (o brilho pulsa e some quando esgota). A
// rocha que segura o nó fica inquebrável.
function createOreNodes(scene3d, asteroids, site) {
  const bigRocks = asteroids.rocks.filter((rock) => rock.size >= 16).sort(() => Math.random() - 0.5);
  const crystalGeometry = new THREE.OctahedronGeometry(1, 0);
  const nodes = [];
  for (const rock of bigRocks.slice(0, site.nodeCount)) {
    const oreId = pickOre(site.ores);
    const ore = ORES[oreId];
    const [minUnits, maxUnits] = site.nodeUnits;
    const units = minUnits + Math.floor(Math.random() * (maxUnits - minUnits + 1));

    // Lado da rocha virado "para fora" (em direção ao centro do campo,
    // de onde o jogador costuma vir), com variação.
    const outward = new THREE.Vector3().sub(rock.position).normalize();
    outward.add(randomOnSphere().multiplyScalar(0.6)).normalize();
    // Na superfície de verdade da rocha (ela é cheia de calombos e
    // fendas), com a base dos cristais um pouco para dentro da pedra.
    const position = asteroids.surfacePoint(rock, outward).addScaledVector(outward, -0.6);
    rock.breakable = false;

    const baseGlow = ore.rare ? 2.2 : 1.3;
    const material = new THREE.MeshStandardMaterial({
      color: ore.color,
      emissive: ore.color,
      emissiveIntensity: baseGlow,
      flatShading: true,
      roughness: 0.3,
      metalness: 0.2,
    });
    const group = new THREE.Group();
    group.position.copy(position);
    // Cacho de 4 a 6 cristais compridos apontando "para fora" da rocha.
    const crystalCount = 4 + Math.floor(Math.random() * 3);
    for (let i = 0; i < crystalCount; i++) {
      const crystal = new THREE.Mesh(crystalGeometry, material);
      const length = 2.5 + Math.random() * 3;
      crystal.scale.set(0.9, length, 0.9);
      crystal.position.copy(randomOnSphere().multiplyScalar(1.5));
      crystal.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), outward.clone().add(randomOnSphere().multiplyScalar(0.5)).normalize());
      group.add(crystal);
    }
    scene3d.add(group);
    nodes.push({
      oreId, units, maxUnits: units, position, group, material,
      baseGlow, phase: Math.random() * 6, depleted: false,
    });
  }
  return nodes;
}
