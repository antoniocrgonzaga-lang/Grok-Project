import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// =====================================================================
//  Rochas geradas por código (asteroides), bem mais detalhadas que um
//  dodecaedro: cada uma nasce de uma esfera subdividida e é deformada por
//  RUÍDO 3D, como uma pedra de verdade:
//
//   - calombos grandes (ruído suave)      -> forma irregular, "batata"
//   - cristas e rachaduras (ruído "ridged") -> arestas vivas
//   - grão fino                           -> superfície áspera
//   - crateras com borda levantada        -> marcas de impacto
//   - cortes planos                       -> faces de fratura (rocha que
//                                            já se partiu de outra maior)
//
//  A cor vem nos vértices: escura nas fendas e crateras (onde a luz não
//  entra), mais clara nas cristas, com manchas e pontinhos de mineral.
//  A cor do material (do local) tinge tudo: cinza, marrom, gelo...
//
//  Gerar custa alguns milissegundos por rocha; por isso há poucos
//  "modelos" (variantes) por tamanho, reaproveitados por todas as rochas
//  com escala e rotação diferentes, e eles ficam em cache entre cenas.
//  flatShading mantém o visual facetado do jogo, só que com muito mais
//  facetas.
// =====================================================================

// Variantes por tamanho: rochas grandes ganham mais triângulos (são vistas
// de perto); as pequenas, menos (são muitas e pequenas na tela).
export const ROCK_VARIANTS = 6;
// detail do IcosahedronGeometry = partes por aresta: 20 × (detail + 1)² triângulos.
const DETAIL_BIG = 15; // 5.120 triângulos
const DETAIL_SMALL = 7; // 1.280 triângulos

const cache = new Map(); // `${big}:${variante}` -> BufferGeometry

// Geometria da variante "index" (0..ROCK_VARIANTS-1), grande ou pequena.
// Raio médio = 1: a escala da instância dá o tamanho real.
export function getRockGeometry(big, index) {
  const key = `${big ? 'g' : 'p'}:${index}`;
  if (!cache.has(key)) cache.set(key, buildRockGeometry(1000 + index * 97 + (big ? 7 : 0), big ? DETAIL_BIG : DETAIL_SMALL));
  return cache.get(key);
}

// ---------------------------------------------------------------------

function buildRockGeometry(seed, detail) {
  const random = mulberry32(seed);
  const noise = createNoise3D(random);
  // Deslocamentos diferentes por rocha: o mesmo ruído, outra "região" dele.
  const o = () => (random() - 0.5) * 200;
  const offsets = [o(), o(), o(), o(), o(), o(), o(), o(), o()];

  // Esfera subdividida com os vértices repetidos fundidos (só posição):
  // cada ponto é deformado uma vez e as faces vizinhas continuam coladas.
  let geometry = new THREE.IcosahedronGeometry(1, detail);
  geometry.deleteAttribute('normal');
  geometry.deleteAttribute('uv');
  geometry = mergeVertices(geometry);

  // Forma geral: um pouco achatada/alongada, diferente em cada variante.
  const stretch = new THREE.Vector3(1, 0.72 + random() * 0.25, 0.8 + random() * 0.25);

  // Crateras: centro (direção), tamanho angular e profundidade.
  const craters = [];
  const craterCount = 2 + Math.floor(random() * 4);
  for (let i = 0; i < craterCount; i++) {
    craters.push({
      dir: randomUnit(random),
      cosSize: Math.cos(0.18 + random() * 0.35),
      depth: 0.05 + random() * 0.1,
    });
  }
  // Faces de fratura: planos que "cortam" a rocha.
  const cuts = [];
  const cutCount = 1 + Math.floor(random() * 3);
  for (let i = 0; i < cutCount; i++) cuts.push({ normal: randomUnit(random), at: 0.62 + random() * 0.2 });

  const position = geometry.attributes.position;
  const colors = new Float32Array(position.count * 3);
  const p = new THREE.Vector3();
  const v = new THREE.Vector3();
  let radiusSum = 0;

  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i).normalize();
    const [x, y, z] = [p.x, p.y, p.z];

    // --- Relevo ---
    const lumps = fbm(noise, x * 1.3 + offsets[0], y * 1.3 + offsets[1], z * 1.3 + offsets[2], 4);
    const ridges = ridged(noise, x * 3 + offsets[3], y * 3 + offsets[4], z * 3 + offsets[5], 3);
    const grain = fbm(noise, x * 11 + offsets[6], y * 11 + offsets[7], z * 11 + offsets[8], 2);
    let r = 1 + lumps * 0.24 + (ridges - 0.5) * 0.14 + grain * 0.035;

    // Crateras: tigela funda no meio e borda um pouco levantada.
    let inCrater = 0;
    for (const crater of craters) {
      const t = p.dot(crater.dir);
      // d = 0 no centro, 1 na borda da cratera.
      const d = (1 - t) / (1 - crater.cosSize);
      if (d < 1) {
        r -= crater.depth * (1 - d * d);
        inCrater = Math.max(inCrater, 1 - d);
      } else if (d < 1.5) {
        r += crater.depth * 0.35 * Math.sin(((d - 1) / 0.5) * Math.PI);
      }
    }

    v.copy(p).multiplyScalar(r).multiply(stretch);
    // Fraturas: o que passa do plano é empurrado de volta para ele.
    let onCut = 0;
    for (const cut of cuts) {
      const s = v.dot(cut.normal);
      if (s > cut.at) {
        v.addScaledVector(cut.normal, -(s - cut.at) * 0.92);
        onCut = 1;
      }
    }
    position.setXYZ(i, v.x, v.y, v.z);
    radiusSum += v.length();

    // --- Cor (tons de cinza; o material dá a cor do local) ---
    // Fendas e crateras escuras; cristas claras.
    const height = THREE.MathUtils.clamp((r - 0.78) / 0.42, 0, 1);
    let shade = 0.42 + 0.5 * height;
    shade *= 1 - inCrater * 0.25;
    // Manchas grandes (rocha de outra composição) e estrias.
    shade *= 0.88 + 0.24 * (fbm(noise, x * 2.2 + 31, y * 2.2 - 17, z * 2.2 + 5, 2) * 0.5 + 0.5);
    // Face de fratura recente: um pouco mais clara (rocha "nova").
    if (onCut) shade *= 1.12;
    // Pontinhos de mineral brilhando.
    if (noise(x * 26 + 3, y * 26 - 9, z * 26 + 14) > 0.62) shade *= 1.35;
    // Leve variação de matiz: quente nas cristas, fria nas fendas.
    colors[i * 3] = shade * (0.97 + height * 0.06);
    colors[i * 3 + 1] = shade;
    colors[i * 3 + 2] = shade * (1.03 - height * 0.06);
  }

  // Normaliza para raio médio 1 (a colisão do jogo conta com isso).
  const scale = position.count / radiusSum;
  for (let i = 0; i < position.count; i++) {
    position.setXYZ(i, position.getX(i) * scale, position.getY(i) * scale, position.getZ(i) * scale);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

// Ruído fractal: várias "oitavas" somadas, cada uma com o dobro da
// frequência e metade da força. Resultado entre ~-1 e 1.
export function fbm(noise, x, y, z, octaves) {
  let sum = 0;
  let amplitude = 1;
  let frequency = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amplitude * noise(x * frequency, y * frequency, z * frequency);
    norm += amplitude;
    amplitude *= 0.5;
    frequency *= 2.03;
  }
  return sum / norm;
}

// Ruído "ridged" (cristas): 1 - |ruído|, ao quadrado. Os vales do ruído
// viram cristas finas e afiadas. Resultado entre 0 e 1.
export function ridged(noise, x, y, z, octaves) {
  let sum = 0;
  let amplitude = 1;
  let frequency = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(noise(x * frequency, y * frequency, z * frequency));
    sum += amplitude * n * n;
    norm += amplitude;
    amplitude *= 0.5;
    frequency *= 2.1;
  }
  return sum / norm;
}

function randomUnit(random) {
  const theta = random() * Math.PI * 2;
  const z = random() * 2 - 1;
  const r = Math.sqrt(1 - z * z);
  return new THREE.Vector3(r * Math.cos(theta), r * Math.sin(theta), z);
}

// Gerador de números aleatórios com semente: a mesma semente gera sempre
// a mesma rocha (as variantes são iguais a cada partida).
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Ruído simplex 3D (algoritmo de Ken Perlin, na versão didática de Stefan
// Gustavson). Suave, sem "quadriculado", ótimo para relevo. Retorna ~-1..1.
const GRAD3 = [
  [1, 1, 0], [-1, 1, 0], [1, -1, 0], [-1, -1, 0],
  [1, 0, 1], [-1, 0, 1], [1, 0, -1], [-1, 0, -1],
  [0, 1, 1], [0, -1, 1], [0, 1, -1], [0, -1, -1],
];
const F3 = 1 / 3;
const G3 = 1 / 6;

export function createNoise3D(random) {
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  const perm = new Uint8Array(512);
  const permMod12 = new Uint8Array(512);
  for (let i = 0; i < 512; i++) {
    perm[i] = p[i & 255];
    permMod12[i] = perm[i] % 12;
  }

  function corner(gi, x, y, z) {
    let t = 0.6 - x * x - y * y - z * z;
    if (t < 0) return 0;
    t *= t;
    const g = GRAD3[gi];
    return t * t * (g[0] * x + g[1] * y + g[2] * z);
  }

  return function noise(xin, yin, zin) {
    const s = (xin + yin + zin) * F3;
    const i = Math.floor(xin + s);
    const j = Math.floor(yin + s);
    const k = Math.floor(zin + s);
    const t = (i + j + k) * G3;
    const x0 = xin - (i - t);
    const y0 = yin - (j - t);
    const z0 = zin - (k - t);
    let i1, j1, k1, i2, j2, k2;
    if (x0 >= y0) {
      if (y0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 1; k2 = 0; }
      else if (x0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 0; k2 = 1; }
      else { i1 = 0; j1 = 0; k1 = 1; i2 = 1; j2 = 0; k2 = 1; }
    } else if (y0 < z0) { i1 = 0; j1 = 0; k1 = 1; i2 = 0; j2 = 1; k2 = 1; }
    else if (x0 < z0) { i1 = 0; j1 = 1; k1 = 0; i2 = 0; j2 = 1; k2 = 1; }
    else { i1 = 0; j1 = 1; k1 = 0; i2 = 1; j2 = 1; k2 = 0; }

    const ii = i & 255;
    const jj = j & 255;
    const kk = k & 255;
    const n0 = corner(permMod12[ii + perm[jj + perm[kk]]], x0, y0, z0);
    const n1 = corner(permMod12[ii + i1 + perm[jj + j1 + perm[kk + k1]]], x0 - i1 + G3, y0 - j1 + G3, z0 - k1 + G3);
    const n2 = corner(permMod12[ii + i2 + perm[jj + j2 + perm[kk + k2]]], x0 - i2 + 2 * G3, y0 - j2 + 2 * G3, z0 - k2 + 2 * G3);
    const n3 = corner(permMod12[ii + 1 + perm[jj + 1 + perm[kk + 1]]], x0 - 1 + 3 * G3, y0 - 1 + 3 * G3, z0 - 1 + 3 * G3);
    return 32 * (n0 + n1 + n2 + n3);
  };
}
