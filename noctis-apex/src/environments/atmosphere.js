import * as THREE from 'three';
import { pseudoNoise } from './orbit.js';
import { createAridTerrainMaterial, prepareAridTextures } from './aridTerrain.js';
import { createAridProps } from './aridProps.js';
import { createMist } from './atmosphereMist.js';

// Começa a gerar as texturas do chão (em segundo plano) já na abertura do
// jogo: quando a missão abre, elas estão prontas.
prepareAridTextures();

// =====================================================================
//  Ambiente "atmosfera do planeta" (Fase 4): voo baixo sobre a superfície
//  do planeta da base, o mesmo planeta vulcânico visto de dentro.
//
//  - Terreno de CÂNION ÁRIDO gerado por uma função de altura (heightAt): um
//    vale plano no centro (onde fica a base do jogador), morros suaves,
//    leitos secos de rio, mesas de rocha em camadas, rios de lava nas
//    fendas dos baixios e uma serra alta nas bordas que "fecha" a arena.
//    Aparência: normais suaves + textura de barro rachado/rocha com relevo
//    (aridTerrain.js) e enfeites instanciados (aridProps.js). As fendas e
//    ranhuras são TEXTURA/normal, não geometria: nada de pontas.
//  - Céu de fim de tarde (o mesmo do hangar) com neblina da cor do
//    horizonte, que esconde a borda do terreno.
//  - Nuvens = bancos de névoa macia à deriva + neblina rasteira nos leitos
//    secos (atmosphereMist.js; sem colisão: dá para atravessá-las).
//  - Voo: gravidade leve e sustentação (env.flight.atmosphere, ver
//    flight.js), chão que machuca e teto de altitude (env.terrain).
//
//  A MESMA função heightAt monta a malha e responde "qual a altura do
//  chão aqui?" para colisão, IA e HUD. Assim o que se vê é o que se bate.
// =====================================================================

const ARENA_RADIUS = 1500;
const GROUND_LEVEL = -200; // altura do vale central (y)
const MAX_ALTITUDE = 450; // teto (y): ~650 m acima do vale
const TERRAIN_SIZE = 7200; // lado do quadrado de terreno (m)
const TERRAIN_SEGMENTS = 300; // resolução da malha (300² quadrados de 24 m): bordas suaves

const SKY_TOP = new THREE.Color(0x2a3d7a);
const SKY_HORIZON = new THREE.Color(0xd8906c);
const SUN_DIRECTION = new THREE.Vector3(-0.35, 0.22, -0.9).normalize();

// Interpolação suave de 0 (em edge0) a 1 (em edge1).
function smoothstep(edge0, edge1, x) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// Morros "crus" (antes de achatar o vale): usado também para decidir
// onde corre lava (nas partes mais baixas dos morros).
function hills(x, z) {
  return 75 * pseudoNoise(x / 620, 0.5, z / 620) + 28 * pseudoNoise(x / 170, 1.7, z / 170);
}

// Leito seco de rio: 0..1, curva suave (gaussiana) ao longo das linhas
// onde o ruído passa por zero. Escava o chão e vira areia no shader.
export function washAt(x, z) {
  const n = pseudoNoise(x / 760 + 1.9, 9.1, z / 760);
  return Math.exp(-(n * n) / (0.05 * 0.05));
}

// Altura sem as mesas: vale plano (r < 140), morros suaves, ondulação de
// erosão (comprimento de onda > 300 m: sem pontas), leitos secos e serra.
function baseHeight(x, z) {
  const r = Math.hypot(x, z);
  const valley = smoothstep(140, 420, r); // 0 no vale plano da base, 1 fora dele
  const ridge = smoothstep(1100, 2300, r) * (520 + 220 * pseudoNoise(x / 450, 2.2, z / 450));
  const erosion = 4.5 * pseudoNoise(x / 95 + 3.3, 6.6, z / 95);
  const bed = 9 * washAt(x, z);
  return GROUND_LEVEL + (hills(x, z) + erosion - bed) * valley + ridge;
}

// Mesas (platôs de cânion): lombos arredondados de rocha, com 2–3 degraus
// suaves, em posições fixas (semente) fora da pista de chegada do jogador
// e longe da base. Fazem parte do chão (colisão, IA e tiros as respeitam).
export const MESAS = buildMesas();
function buildMesas() {
  let seed = 7731;
  const random = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const list = [];
  for (let tries = 0; list.length < 14 && tries < 600; tries++) {
    const angle = random() * Math.PI * 2;
    const dist = 700 + random() * 1250;
    const x = Math.sin(angle) * dist;
    const z = Math.cos(angle) * dist;
    const r = 90 + random() * 150;
    if (dist - r * 1.5 < 450) continue; // longe da base
    if (z > -300 && Math.abs(x) < r * 1.5 + 330) continue; // longe da pista de chegada
    if (list.some((m) => Math.hypot(m.x - x, m.z - z) < (m.r + r) * 1.5 + 120)) continue;
    list.push({ x, z, r, h: 55 + random() * 95, p1: random() * 6.28, p2: random() * 6.28 });
  }
  for (const mesa of list) mesa.top = baseHeight(mesa.x, mesa.z) + mesa.h;
  return list;
}

// Altura do chão em (x, z). Barata (só senos): a IA consulta todo quadro.
export function terrainHeightAt(x, z) {
  let height = baseHeight(x, z);
  for (const mesa of MESAS) {
    const dx = x - mesa.x;
    const dz = z - mesa.z;
    const d2 = dx * dx + dz * dz;
    if (d2 > mesa.r * mesa.r * 2.6) continue;
    const angle = Math.atan2(dz, dx);
    const q = Math.sqrt(d2) / (mesa.r * (1 + 0.2 * Math.sin(3 * angle + mesa.p1) + 0.1 * Math.sin(5 * angle + mesa.p2)));
    if (q >= 1) continue;
    // Perfil arredondado (ombro suave) e degraus macios, sem quinas.
    const t = 1 - smoothstep(0.5, 1.0, q);
    const steps = t * 3;
    const whole = Math.floor(steps);
    const stepped = (whole + smoothstep(0.2, 0.8, steps - whole)) / 3;
    height += (mesa.top - height) * stepped;
  }
  return height;
}

export function createAtmosphereEnvironment(scene3d) {
  scene3d.background = SKY_HORIZON.clone();
  // Neblina da cor do horizonte: o terreno "some" no céu sem borda.
  scene3d.fog = new THREE.Fog(SKY_HORIZON.clone(), 900, 4800);

  // Luz de fim de tarde: sol baixo e quente, céu azulado por cima.
  scene3d.add(new THREE.HemisphereLight(0x8fa4e0, 0x5a3020, 1.0));
  const sun = new THREE.DirectionalLight(0xffc49a, 2.0);
  sun.position.copy(SUN_DIRECTION).multiplyScalar(100);
  scene3d.add(sun);

  const sky = createSky();
  scene3d.add(sky);
  scene3d.add(createTerrain());
  scene3d.add(
    createAridProps({ heightAt: terrainHeightAt, lavaAt: lavaAmount, washAt, mesas: MESAS, groundLevel: GROUND_LEVEL }),
  );
  // Nuvens = bancos de névoa macia (billboards instanciados); ver atmosphereMist.js.
  const clouds = createMist({ heightAt: terrainHeightAt, washAt, sunDirection: SUN_DIRECTION });
  scene3d.add(clouds.mesh);

  return {
    flight: {
      turnMultiplier: 1,
      gripMultiplier: 1.2, // o ar "segura" a nave: derrapa menos que no vácuo
      atmosphere: { climbSpeedChange: 22, liftSpeed: 0.75, maxSink: 14 },
    },
    arenaRadius: ARENA_RADIUS,
    obstacles: [],
    terrain: { heightAt: terrainHeightAt, maxAltitude: MAX_ALTITUDE },
    // Onde fica a estrutura defendida (a base): no meio do vale plano.
    structureSpot: new THREE.Vector3(0, GROUND_LEVEL, 0),
    playerSpawn: {
      position: new THREE.Vector3(0, 60, 950),
      lookAt: new THREE.Vector3(0, -40, 0),
    },
    update(dt, camera) {
      // O céu acompanha a câmera (está "no infinito").
      sky.position.copy(camera.position);
      clouds.update(dt, camera);
    },
  };
}

// Céu: esfera vista por dentro com degradê (horizonte quente embaixo,
// azul em cima) e o disco do sol. Sem neblina (é ele que a neblina imita).
function createSky() {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: SKY_TOP },
      horizonColor: { value: SKY_HORIZON },
      sunDirection: { value: SUN_DIRECTION },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDirection;
      void main() {
        vDirection = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      uniform vec3 sunDirection;
      varying vec3 vDirection;
      void main() {
        float h = clamp(vDirection.y * 2.2, 0.0, 1.0);
        vec3 color = mix(horizonColor, topColor, h);
        // Sol: um disco forte (passa de 1.0 e brilha no bloom) com um
        // halo largo e suave em volta.
        float sun = max(dot(normalize(vDirection), sunDirection), 0.0);
        color += vec3(1.0, 0.75, 0.5) * pow(sun, 8.0) * 0.35;
        color += vec3(4.0, 3.2, 2.4) * smoothstep(0.9993, 0.9997, sun);
        gl_FragColor = vec4(color, 1.0);
      }
    `,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(20000, 32, 16), material);
  sky.renderOrder = -1;
  return sky;
}

// Quanto de lava há em (x, z): 0..1, nas partes mais baixas dos morros
// entre 300 e 1300 m do centro (suave: sem borda dura).
function lavaAmount(x, z) {
  const r = Math.hypot(x, z);
  if (r < 260 || r > 1320) return 0;
  return smoothstep(-44, -56, hills(x, z)) * smoothstep(260, 330, r) * (1 - smoothstep(1250, 1320, r));
}

// Terreno: plano bem subdividido (24 m por quadrado), cada vértice na
// altura de terrainHeightAt, com normais SUAVES calculadas a partir da
// grade (sem facetas). A cor "regional" (areia, ocre, argila, basalto) vai
// nos vértices; a textura de barro rachado, rocha em camadas, bump e lava
// vêm do shader (aridTerrain.js). Atributo zone = (lava, chão batido da
// base, cinza do alto, leito seco).
function createTerrain() {
  const geometry = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, TERRAIN_SEGMENTS, TERRAIN_SEGMENTS);
  geometry.rotateX(-Math.PI / 2);
  const positions = geometry.attributes.position;
  const count = positions.count;
  const side = TERRAIN_SEGMENTS + 1;
  const cell = TERRAIN_SIZE / TERRAIN_SEGMENTS;

  const heights = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    heights[i] = terrainHeightAt(positions.getX(i), positions.getZ(i));
    positions.setY(i, heights[i]);
  }
  // Vértice (i = linha * side + coluna): vizinhos para a normal.
  const normals = new Float32Array(count * 3);
  for (let row = 0; row < side; row++) {
    for (let col = 0; col < side; col++) {
      const i = row * side + col;
      const left = heights[row * side + Math.max(col - 1, 0)];
      const right = heights[row * side + Math.min(col + 1, side - 1)];
      const up = heights[Math.max(row - 1, 0) * side + col];
      const down = heights[Math.min(row + 1, side - 1) * side + col];
      const dx = (right - left) / (cell * (Math.min(col + 1, side - 1) - Math.max(col - 1, 0)));
      const dz = (down - up) / (cell * (Math.min(row + 1, side - 1) - Math.max(row - 1, 0)));
      const length = Math.hypot(dx, 1, dz);
      normals[i * 3] = -dx / length;
      normals[i * 3 + 1] = 1 / length;
      normals[i * 3 + 2] = -dz / length;
    }
  }
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));

  const colors = new Float32Array(count * 3);
  const zones = new Float32Array(count * 4);
  const color = new THREE.Color();
  const sand = new THREE.Color(0xc4a27c);
  const ochre = new THREE.Color(0xb08b5e);
  const clay = new THREE.Color(0x9a5f4a);
  const basalt = new THREE.Color(0x4e3d35);
  const hardpan = new THREE.Color(0xa8946f);
  for (let i = 0; i < count; i++) {
    const x = positions.getX(i);
    const z = positions.getZ(i);
    const r = Math.hypot(x, z);
    const n1 = pseudoNoise(x / 260, 3.1, z / 260);
    const n2 = pseudoNoise(x / 900, 8.8, z / 900);
    color.copy(sand);
    color.lerp(ochre, smoothstep(-0.2, 0.5, n1));
    color.lerp(clay, smoothstep(0.1, 0.7, n2) * 0.8);
    color.lerp(basalt, smoothstep(0.3, 0.75, -n2) * 0.75);
    const pad = 1 - smoothstep(140, 330, r); // chão batido ao redor da base
    color.lerp(hardpan, pad);
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
    zones[i * 4] = lavaAmount(x, z);
    zones[i * 4 + 1] = pad;
    zones[i * 4 + 2] = smoothstep(300, 430, heights[i] - GROUND_LEVEL);
    zones[i * 4 + 3] = washAt(x, z);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('zone', new THREE.BufferAttribute(zones, 4));
  return new THREE.Mesh(geometry, createAridTerrainMaterial());
}
