import * as THREE from 'three';
import { mergeVertices, mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// =====================================================================
//  Enfeites do chão árido (Fase 4: atmosfera / cânions).
//
//  Tudo SEM colisão (enfeite): pedras, pedregulhos, "chaminés de fada"
//  (hoodoos), arbustos secos e um depósito de caixas/tambores/contêineres
//  longe da pista da base. Cada tipo é UM InstancedMesh (poucas chamadas
//  de desenho). A posição vem de um sorteio com semente fixa: o cenário é
//  sempre o mesmo. As formas são arredondadas (ruído suave de baixa
//  frequência, normais suaves): nada de pontas ou facetas. As rochas
//  grandes que colidem (mesas) fazem parte do terreno (atmosphere.js).
//
//  Também desenha "sombras de mancha" (elipses escuras esticadas na direção
//  do sol baixo) sob as pedras maiores: sem sombra de verdade, elas
//  ficariam "coladas" no chão.
// =====================================================================

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash3(x, y, z, seed) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
// Ruído de valor 3D suave (0..1).
function noise3(x, y, z, seed) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const f = (t) => t * t * (3 - 2 * t);
  const fx = f(x - xi);
  const fy = f(y - yi);
  const fz = f(z - zi);
  const lerp = (a, b, t) => a + (b - a) * t;
  const c = (i, j, k) => hash3(xi + i, yi + j, zi + k, seed);
  return lerp(
    lerp(lerp(c(0, 0, 0), c(1, 0, 0), fx), lerp(c(0, 1, 0), c(1, 1, 0), fx), fy),
    lerp(lerp(c(0, 0, 1), c(1, 0, 1), fx), lerp(c(0, 1, 1), c(1, 1, 1), fx), fy),
    fz,
  );
}
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ---------------------------------------------------------------------
// Pedra arredondada: esfera subdividida, deformada por ruído suave
// (calombos largos, nada de cristas), achatada, com a base mais cheia.
// Normais SUAVES (vértices fundidos). Cor nos vértices: mais escura embaixo
// e com faixas de camada suaves.
function buildRock(seed, detail, flat) {
  let geometry = new THREE.IcosahedronGeometry(1, detail);
  geometry.deleteAttribute('normal');
  geometry.deleteAttribute('uv');
  geometry = mergeVertices(geometry);
  const random = mulberry32(seed);
  const offset = [random() * 50, random() * 50, random() * 50];
  const stretch = new THREE.Vector3(1.0 + random() * 0.25, flat * (0.85 + random() * 0.3), 0.8 + random() * 0.3);
  const position = geometry.attributes.position;
  const colors = new Float32Array(position.count * 3);
  const dir = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    dir.fromBufferAttribute(position, i).normalize();
    const n1 = noise3(dir.x * 1.3 + offset[0], dir.y * 1.3 + offset[1], dir.z * 1.3 + offset[2], seed);
    const n2 = noise3(dir.x * 2.6 + offset[1], dir.y * 2.6 + offset[2], dir.z * 2.6 + offset[0], seed + 7);
    const radius = 1 + (n1 - 0.5) * 0.5 + (n2 - 0.5) * 0.12;
    const x = dir.x * radius * stretch.x;
    let y = dir.y * radius * stretch.y;
    const z = dir.z * radius * stretch.z;
    if (y < -0.45) y = -0.45 - (-0.45 - y) * 0.25; // base achatada (fica enterrada)
    position.setXYZ(i, x, y, z);
    const shade = (0.62 + 0.38 * smooth(-0.5, 0.8, y)) * (0.9 + 0.1 * Math.sin(y * 7 + n1 * 4)) * (0.9 + 0.2 * n2);
    colors[i * 3] = shade;
    colors[i * 3 + 1] = shade * 0.97;
    colors[i * 3 + 2] = shade * 0.94;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

// Hoodoo: coluna de rocha com pescoço fino e "chapéu" arredondado (torno).
function buildHoodoo(seed) {
  const random = mulberry32(seed);
  const neck = 0.38 + random() * 0.12;
  const capSize = 0.75 + random() * 0.25;
  const curve = new THREE.SplineCurve([
    new THREE.Vector2(1.0, 0.0),
    new THREE.Vector2(0.78, 0.12),
    new THREE.Vector2(0.55, 0.32),
    new THREE.Vector2(neck + 0.04, 0.55),
    new THREE.Vector2(neck, 0.7),
    new THREE.Vector2(0.55, 0.82),
    new THREE.Vector2(capSize, 0.9),
    new THREE.Vector2(capSize * 0.8, 0.98),
    new THREE.Vector2(0.45, 1.03),
    new THREE.Vector2(0.0, 1.05),
  ]);
  const geometry = new THREE.LatheGeometry(curve.getPoints(28), 14);
  const position = geometry.attributes.position;
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const bump = 1 + (noise3(x * 1.6 + 3, y * 2.2, z * 1.6 + seed, seed) - 0.5) * 0.28;
    position.setXYZ(i, x * bump, y, z * bump);
    const band = 0.82 + 0.18 * Math.sin(y * 16 + noise3(x, y * 2, z, seed) * 5);
    const shade = band * (0.7 + 0.3 * smooth(0, 0.5, y));
    colors[i * 3] = shade;
    colors[i * 3 + 1] = shade * 0.95;
    colors[i * 3 + 2] = shade * 0.88;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

// Arbusto seco: galhos finos e curvos saindo de um ponto.
function buildShrub(seed) {
  const random = mulberry32(seed);
  const parts = [];
  const branches = 9;
  for (let i = 0; i < branches; i++) {
    const length = 0.7 + random() * 0.6;
    const branch = new THREE.CylinderGeometry(0.012, 0.045, length, 5, 1, true);
    branch.deleteAttribute('uv');
    branch.translate(0, length / 2, 0);
    branch.rotateZ((0.35 + random() * 0.7) * (random() < 0.5 ? 1 : -1) * 0.8);
    branch.rotateX((random() - 0.5) * 1.2);
    branch.rotateY(random() * Math.PI * 2);
    const count = branch.attributes.position.count;
    const colors = new Float32Array(count * 3);
    const tone = 0.7 + random() * 0.3;
    for (let k = 0; k < count; k++) {
      colors[k * 3] = tone;
      colors[k * 3 + 1] = tone * 0.9;
      colors[k * 3 + 2] = tone * 0.75;
    }
    branch.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    parts.push(branch.toNonIndexed ? branch : branch);
  }
  const merged = mergeGeometries(parts.map((g) => (g.index ? g : g)));
  return merged;
}

// Textura da sombra de mancha (círculo suave).
function shadowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(32, 32, 2, 32, 32, 31);
  gradient.addColorStop(0, 'rgba(0,0,0,0.85)');
  gradient.addColorStop(0.55, 'rgba(0,0,0,0.45)');
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const ROCK_COLORS = [0xd2a070, 0xb06d4e, 0x9a8878, 0xdcc298, 0x7a6254, 0xc08a68].map((hex) => new THREE.Color(hex));

// Direção horizontal da sombra (o sol é atmosphere.js SUN_DIRECTION: a
// sombra cai para o lado oposto) e quão esticada ela fica (sol baixo).
const SHADOW_DIR = new THREE.Vector2(0.35, 0.9).normalize();
const SHADOW_STRETCH = 3.2;

// opts: heightAt(x, z), lavaAt(x, z) (0..1), washAt(x, z) (0..1),
//       mesas [{ x, z, r }], groundLevel
export function createAridProps(opts) {
  const { heightAt, lavaAt, washAt, mesas, groundLevel } = opts;
  const random = mulberry32(20261210);
  const group = new THREE.Group();
  group.name = 'aridProps';

  // ----- onde NÃO pôr nada: a base (r < 135) e a pista de chegada do jogador
  const blocked = (x, z) => {
    if (x * x + z * z < 135 * 135) return true;
    if (z > 0 && z < 1250 && Math.abs(x) < 110) return true;
    return lavaAt(x, z) > 0.05;
  };
  const slopeAt = (x, z) => {
    const e = 6;
    return Math.hypot(heightAt(x + e, z) - heightAt(x - e, z), heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
  };
  // Ponto ao acaso num anel (área uniforme).
  const ringPoint = (r0, r1) => {
    const angle = random() * Math.PI * 2;
    const r = Math.sqrt(r0 * r0 + random() * (r1 * r1 - r0 * r0));
    return [Math.sin(angle) * r, Math.cos(angle) * r];
  };
  // Pontos de agrupamento ("campos de pedras") + um pouco de espalhado.
  const clusters = [];
  for (let i = 0; i < 70; i++) {
    const [x, z] = ringPoint(180, 2000);
    if (!blocked(x, z)) clusters.push({ x, z, radius: 40 + random() * 110 });
  }
  // As mesas ganham pedras caídas ao pé.
  for (const mesa of mesas) {
    for (let i = 0; i < 4; i++) {
      const angle = random() * Math.PI * 2;
      const d = mesa.r * (1.25 + random() * 0.35);
      clusters.push({ x: mesa.x + Math.sin(angle) * d, z: mesa.z + Math.cos(angle) * d, radius: 50 + random() * 60 });
    }
  }
  const nearCluster = () => {
    if (random() < 0.28) return ringPoint(140, 1500); // espalhados
    const c = clusters[Math.floor(random() * clusters.length)];
    const angle = random() * Math.PI * 2;
    const r = c.radius * Math.sqrt(random()) * (0.6 + random() * 0.6);
    return [c.x + Math.sin(angle) * r, c.z + Math.cos(angle) * r];
  };

  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const color = new THREE.Color();
  const shadows = []; // { x, y, z, size }

  // Gera 'count' instâncias de um tipo; place() devolve false para rejeitar.
  function scatter(geometry, material, count, { pointFn, sizeFn, maxSlope = 0.5, sink = 0.25, tilt = 0.12, flatY = 0.75, tint, shadow = 0 }) {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    let placed = 0;
    for (let tries = 0; placed < count && tries < count * 25; tries++) {
      const [x, z] = pointFn();
      if (blocked(x, z)) continue;
      if (slopeAt(x, z) > maxSlope) continue;
      const size = sizeFn();
      const y = heightAt(x, z) - size * sink;
      euler.set((random() - 0.5) * tilt, random() * Math.PI * 2, (random() - 0.5) * tilt);
      quaternion.setFromEuler(euler);
      position.set(x, y, z);
      scale.set(size * (0.85 + random() * 0.4), size * flatY * (0.8 + random() * 0.4), size * (0.85 + random() * 0.4));
      matrix.compose(position, quaternion, scale);
      mesh.setMatrixAt(placed, matrix);
      color.copy(tint());
      mesh.setColorAt(placed, color);
      if (size >= shadow && shadow > 0) shadows.push({ x, y, z, size });
      placed++;
    }
    mesh.count = placed;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    group.add(mesh);
    return mesh;
  }

  const rockTint = () => {
    const base = ROCK_COLORS[Math.floor(random() * ROCK_COLORS.length)];
    return color.copy(base).multiplyScalar(0.85 + random() * 0.3);
  };
  const rockMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 });

  // Pedregulhos médios (2–7 m): 5 variações, 320 triângulos cada.
  const boulderVariants = [11, 23, 37, 41, 59].map((seed, i) => buildRock(seed, 3, 0.7 + (i % 3) * 0.1));
  const perVariant = 130;
  for (const geometry of boulderVariants) {
    scatter(geometry, rockMaterial, perVariant, {
      pointFn: () => (random() < 0.35 ? ringPoint(140, 650) : nearCluster()),
      sizeFn: () => 1.8 + Math.pow(random(), 2.2) * 6,
      maxSlope: 0.55,
      tint: rockTint,
      shadow: 3,
    });
  }
  // Rochas grandes (9–16 m): poucas, mais detalhadas (~720 triângulos).
  const bigVariants = [71, 83, 97].map((seed, i) => buildRock(seed, 5, 0.55 + i * 0.1));
  for (const geometry of bigVariants) {
    scatter(geometry, rockMaterial, 14, {
      pointFn: nearCluster,
      sizeFn: () => 9 + random() * 7,
      maxSlope: 0.5,
      sink: 0.32,
      tint: rockTint,
      shadow: 3,
    });
  }
  // Cascalho (0,4–1,6 m): 2 variações de 80 triângulos, mais perto da base.
  const pebbleVariants = [101, 113].map((seed) => buildRock(seed, 1, 0.7));
  for (const geometry of pebbleVariants) {
    scatter(geometry, rockMaterial, 450, {
      pointFn: () => (random() < 0.7 ? ringPoint(140, 700) : nearCluster()),
      sizeFn: () => 0.4 + random() * 1.2,
      maxSlope: 0.7,
      sink: 0.2,
      tint: rockTint,
    });
  }

  // Hoodoos (6–16 m): ao pé das mesas e espalhados pelas baixadas.
  const hoodooGeometry = [buildHoodoo(3), buildHoodoo(8)];
  const hoodooMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  const hoodooPoint = () => {
    if (mesas.length && random() < 0.65) {
      const mesa = mesas[Math.floor(random() * mesas.length)];
      const angle = random() * Math.PI * 2;
      const d = mesa.r * (1.05 + random() * 0.5);
      return [mesa.x + Math.sin(angle) * d, mesa.z + Math.cos(angle) * d];
    }
    return ringPoint(500, 1700);
  };
  for (const geometry of hoodooGeometry) {
    const mesh = scatter(geometry, hoodooMaterial, 16, {
      pointFn: hoodooPoint,
      sizeFn: () => 6 + random() * 9,
      maxSlope: 0.4,
      sink: 0.02,
      tilt: 0.05,
      flatY: 1.0,
      tint: rockTint,
      shadow: 5,
    });
    // Mais finos que altos: encolhe x/z (a escala da instância é uniforme em x/y/z).
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      matrix.decompose(position, quaternion, scale);
      scale.x *= 0.38;
      scale.z *= 0.38;
      matrix.compose(position, quaternion, scale);
      mesh.setMatrixAt(i, matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  // Arbustos secos: nos leitos secos de rio e perto das pedras.
  const shrubMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, side: THREE.DoubleSide });
  const shrubTints = [0x6a5238, 0x7d6a48, 0x55452f].map((hex) => new THREE.Color(hex));
  scatter(buildShrub(5), shrubMaterial, 320, {
    pointFn: () => {
      for (let i = 0; i < 12; i++) {
        const [x, z] = ringPoint(150, 1400);
        if (washAt(x, z) > 0.2 + random() * 0.5) return [x, z];
      }
      return nearCluster();
    },
    sizeFn: () => 0.9 + random() * 1.1,
    maxSlope: 0.3,
    sink: 0.05,
    tilt: 0.2,
    flatY: 1.0,
    tint: () => color.copy(shrubTints[Math.floor(random() * shrubTints.length)]),
  });

  // ----- depósito: contêineres, caixas e tambores, longe da pista da base
  const depotMaterial = new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0.15 });
  const containerColors = [0x5b6240, 0x8a4a2e, 0x7a756a, 0x4a5560].map((hex) => new THREE.Color(hex));
  const crateColors = [0x6b6a45, 0xa08a50, 0x5b6240].map((hex) => new THREE.Color(hex));
  const barrelColors = [0x4e5b3a, 0x8a3b2a, 0xa08a50].map((hex) => new THREE.Color(hex));
  const depots = [
    { x: -175, z: 30, yaw: 0.2 },
    { x: 155, z: -80, yaw: -0.5 },
    { x: -95, z: -170, yaw: 0.9 },
  ];
  const containers = [];
  const crates = [];
  const barrels = [];
  for (const depot of depots) {
    const ground = (x, z) => heightAt(x, z);
    const place = (list, lx, lz, sx, sy, sz, yawExtra, colorList, lift = 0) => {
      const x = depot.x + Math.cos(depot.yaw) * lx - Math.sin(depot.yaw) * lz;
      const z = depot.z + Math.sin(depot.yaw) * lx + Math.cos(depot.yaw) * lz;
      list.push({ x, y: ground(x, z) + lift, z, sx, sy, sz, yaw: depot.yaw + yawExtra, color: colorList[Math.floor(random() * colorList.length)] });
    };
    place(containers, 0, 0, 6.1, 2.5, 2.4, 0, containerColors, 1.25);
    place(containers, 0, 3.2, 6.1, 2.5, 2.4, 0.04, containerColors, 1.25);
    place(containers, 1.5, 1.6, 6.1, 2.5, 2.4, 0.02, containerColors, 3.75);
    for (let i = 0; i < 7; i++) place(crates, -6 + random() * 3 - 1.5 + (i % 4) * 1.5, -5 + Math.floor(i / 4) * 1.5 + random() * 0.4, 1.2, 1.1, 1.2, random() * 0.6, crateColors, 0.55);
    place(crates, -5.2, -4.4, 1.2, 1.1, 1.2, 0.3, crateColors, 1.65);
    for (let i = 0; i < 5; i++) place(barrels, 7 + (i % 3) * 1.1, -4 + Math.floor(i / 3) * 1.1 + random() * 0.2, 0.9, 1.1, 0.9, 0, barrelColors, 0.55);
  }
  const addDepot = (geometry, list) => {
    const mesh = new THREE.InstancedMesh(geometry, depotMaterial, list.length);
    list.forEach((item, i) => {
      quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), item.yaw);
      matrix.compose(new THREE.Vector3(item.x, item.y, item.z), quaternion, new THREE.Vector3(item.sx, item.sy, item.sz));
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, item.color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
    group.add(mesh);
  };
  const boxGeometry = new THREE.BoxGeometry(1, 1, 1);
  addDepot(boxGeometry, containers);
  addDepot(boxGeometry.clone(), crates);
  addDepot(new THREE.CylinderGeometry(0.5, 0.5, 1, 14), barrels);
  for (const item of containers) shadows.push({ x: item.x, y: item.y - 1.2, z: item.z, size: 3.2 });

  // ----- sombras de mancha
  if (shadows.length) {
    const shadowMaterial = new THREE.MeshBasicMaterial({
      map: shadowTexture(),
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const plane = new THREE.PlaneGeometry(1, 1);
    plane.rotateX(-Math.PI / 2);
    const mesh = new THREE.InstancedMesh(plane, shadowMaterial, shadows.length);
    const up = new THREE.Vector3(0, 1, 0);
    const angle = Math.atan2(-SHADOW_DIR.y, SHADOW_DIR.x);
    quaternion.setFromAxisAngle(up, angle);
    shadows.forEach((s, i) => {
      const length = s.size * 1.1 * SHADOW_STRETCH;
      const width = s.size * 1.9;
      // O centro da sombra fica deslocado para o lado oposto ao sol.
      const x = s.x + SHADOW_DIR.x * length * 0.3;
      const z = s.z + SHADOW_DIR.y * length * 0.3;
      position.set(x, heightAt(x, z) + 0.3 + s.size * 0.03, z);
      scale.set(length, 1, width);
      matrix.compose(position, quaternion, scale);
      mesh.setMatrixAt(i, matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.renderOrder = 1;
    group.add(mesh);
  }
  return group;
}
