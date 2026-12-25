import * as THREE from 'three';

// =====================================================================
//  Estruturas geradas por código (Fase 4): o que o jogador defende nas
//  missões "Defender posição". Mesmo estilo low-poly das naves.
//
//  Ficam paradas, então podem ter mais peças que uma nave; ainda assim,
//  tudo é geometria simples com flatShading. Luzes de sinalização usam
//  cores acima de 1.0 (brilham no bloom, ver Renderer.js).
//  Origem = centro da estrutura; na base de superfície, o chão é y = 0.
// =====================================================================

function material(color, options = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    flatShading: true,
    metalness: options.metalness ?? 0.5,
    roughness: options.roughness ?? 0.5,
    emissive: options.emissive ?? 0x000000,
    emissiveIntensity: options.emissiveIntensity ?? 1,
  });
}

function glowMaterial(color, strength = 3) {
  return new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(strength) });
}

function add(group, geometry, mat, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.position.set(x, y, z);
  group.add(mesh);
  return mesh;
}

// Refinaria orbital: núcleo cilíndrico, anel habitado preso por raios,
// tanques de hélio-3 e dois braços com painéis solares. ~90 m de ponta
// a ponta (o raio de colisão em structures.js cobre o anel).
export function buildStation() {
  const g = new THREE.Group();
  const hullMat = material(0xb8bcc4);
  const darkMat = material(0x3a3f48, { metalness: 0.7 });
  const goldMat = material(0xd8a840, { metalness: 0.8, roughness: 0.35 });
  const panelMat = material(0x1d3a78, { metalness: 0.3, roughness: 0.3, emissive: 0x0a1a40 });
  const windowMat = glowMaterial(0xffd890, 2.2);
  const beaconMat = glowMaterial(0x40ffb0, 4);

  // Núcleo e docas nas pontas.
  add(g, new THREE.CylinderGeometry(9, 9, 34, 10), hullMat);
  add(g, new THREE.CylinderGeometry(6, 9, 8, 10), darkMat, 0, 21, 0);
  add(g, new THREE.CylinderGeometry(9, 6, 8, 10), darkMat, 0, -21, 0);
  add(g, new THREE.CylinderGeometry(9.3, 9.3, 2, 10), windowMat, 0, 6, 0);

  // Anel habitado (plano XZ) e quatro raios até o núcleo.
  const ring = add(g, new THREE.TorusGeometry(36, 3.4, 8, 32), hullMat);
  ring.rotation.x = Math.PI / 2;
  const ringLights = add(g, new THREE.TorusGeometry(36, 3.5, 4, 32, Math.PI * 2), windowMat);
  ringLights.rotation.x = Math.PI / 2;
  ringLights.scale.set(1, 1, 0.12); // faixa fina de janelas acesas no meio do anel
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2;
    const spoke = add(g, new THREE.BoxGeometry(27, 2.2, 2.2), darkMat, Math.cos(angle) * 22.5, 0, Math.sin(angle) * 22.5);
    spoke.rotation.y = -angle;
  }

  // Tanques dourados de hélio-3 em volta do núcleo.
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2 + 0.3;
    add(g, new THREE.SphereGeometry(4, 8, 6), goldMat, Math.cos(angle) * 12, -10, Math.sin(angle) * 12);
  }

  // Braços com painéis solares (para cima e para baixo, fora do anel).
  for (const side of [1, -1]) {
    add(g, new THREE.BoxGeometry(1.6, 26, 1.6), darkMat, 0, side * 38, 0);
    for (const offset of [-1, 1]) {
      const panel = add(g, new THREE.BoxGeometry(22, 0.5, 9), panelMat, offset * 13, side * 44, 0);
      panel.rotation.z = offset * 0.08;
    }
  }

  // Luzes de sinalização nas pontas.
  for (const [x, y, z] of [[0, 52, 0], [0, -52, 0], [36, 0, 0], [-36, 0, 0], [0, 0, 36], [0, 0, -36]]) {
    add(g, new THREE.SphereGeometry(1.2, 6, 4), beaconMat, x, y + (y === 0 ? 4 : 0), z);
  }
  return g;
}

// Base de superfície (atmosfera): plataforma, galpão do hangar, cúpulas,
// torre de controle e antenas. O chão é y = 0; ~80 m de largura.
export function buildSurfaceBase() {
  const g = new THREE.Group();
  const concrete = material(0x6a6560, { metalness: 0.1, roughness: 0.9 });
  const wall = material(0x8a8f98, { metalness: 0.4 });
  const dark = material(0x2e3238, { metalness: 0.6 });
  const dome = material(0xd8dde4, { metalness: 0.2, roughness: 0.4 });
  const glass = material(0x60d8ff, { emissive: 0x1a5070, metalness: 0.1, roughness: 0.15 });
  const stripe = glowMaterial(0xffb040, 2.5);
  const beacon = glowMaterial(0xff3030, 5);

  // Plataforma octogonal e faixas de pouso.
  add(g, new THREE.CylinderGeometry(46, 48, 3, 8), concrete, 0, 1.5, 0);
  for (const x of [-14, 14]) add(g, new THREE.BoxGeometry(1, 0.2, 60), stripe, x, 3.1, 0);

  // Galpão do hangar (aberto para -Z) com teto arredondado.
  add(g, new THREE.BoxGeometry(34, 14, 30), wall, 0, 10, 8);
  const roof = add(g, new THREE.CylinderGeometry(17, 17, 30, 10, 1, false, 0, Math.PI), dark, 0, 17, 8);
  roof.rotation.z = Math.PI / 2;
  roof.rotation.y = Math.PI / 2;
  add(g, new THREE.BoxGeometry(26, 11, 0.6), glass, 0, 8.5, -7.2);

  // Cúpulas (habitação e laboratório).
  for (const [x, z, r] of [[-30, -14, 9], [-28, 18, 7], [30, 20, 8]]) {
    add(g, new THREE.SphereGeometry(r, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), dome, x, 3, z);
    add(g, new THREE.CylinderGeometry(r * 1.02, r * 1.02, 0.6, 10), stripe, x, 3.3, z);
  }

  // Torre de controle com cabine de vidro e farol.
  add(g, new THREE.CylinderGeometry(3, 4, 26, 6), wall, 28, 16, -18);
  add(g, new THREE.CylinderGeometry(6, 4.5, 5, 6), glass, 28, 31, -18);
  add(g, new THREE.ConeGeometry(6.2, 3, 6), dark, 28, 35, -18);
  add(g, new THREE.SphereGeometry(1, 6, 4), beacon, 28, 37.5, -18);

  // Antena parabólica.
  add(g, new THREE.CylinderGeometry(0.8, 1.2, 12, 6), dark, -34, 9, 2);
  const dish = add(g, new THREE.SphereGeometry(7, 10, 5, 0, Math.PI * 2, 0, Math.PI / 3), dome, -34, 16, 2);
  dish.rotation.x = 2.3;
  add(g, new THREE.SphereGeometry(0.8, 6, 4), beacon, -34, 21, 2);
  return g;
}
