import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import {
  canvasTexture,
  floorCanvas,
  floorDetailCanvas,
  floorAlphaCanvas,
  wallCanvas,
  wallDetailCanvas,
  ceilingCanvas,
  signCanvas,
  screenCanvas,
  rockCanvas,
  groundCanvas,
  FLOOR_SIZE_M,
} from './hangarTextures.js';
import { createNoise3D, mulberry32, fbm, ridged } from '../assets/procedural/rocks.js';

// =====================================================================
//  Cenário do hangar: um galpão de metal na superfície do planeta, com a
//  porta aberta para um céu de fim de tarde e uma cordilheira ao fundo.
//  A nave do jogador fica numa plataforma iluminada no centro.
//
//  Detalhes (pedido do usuário):
//   - piso de placas de metal arranhado, com pintura gasta, óleo e marcas
//     de derrapagem; em volta da plataforma o piso é POLIDO e espelha a
//     nave e as luzes (Reflector por baixo do piso semitransparente);
//   - paredes de painéis com rebites, grades e avisos; letreiros, faixas
//     de luz, canos cromados, consoles com telas e luzes de alerta;
//   - REFLEXOS: os metais refletem o próprio hangar (um "retrato" 360° do
//     galpão vira o mapa de ambiente da cena, em vez de uma sala genérica);
//   - montanhas de relevo suave (ruído), com textura de rocha e neve.
//
//  Texturas pintadas por código: environments/hangarTextures.js.
//  Retorna { shipAnchor, environment, update(dt), dispose() }.
//  renderer: o WebGLRenderer (para o espelho e o mapa de reflexo).
// =====================================================================

const W = 70; // largura do galpão (x)
const D = 70; // profundidade (z)
const H = 26; // altura
const SKY_TOP = 0x2a3d7a;
const SKY_HORIZON = 0xff9a6a;

export function createHangarSet(scene3d, { renderer } = {}) {
  scene3d.background = new THREE.Color(0x1a1420);
  // Neblina quente e longe: não toca o galpão, mas as montanhas mais
  // distantes vão sumindo no ar do entardecer (profundidade).
  scene3d.fog = new THREE.Fog(0xc98a70, 700, 2800);

  // --- Luzes ---
  scene3d.add(new THREE.HemisphereLight(0xc4d0ff, 0x4a3a30, 1.1));
  const sunlight = new THREE.DirectionalLight(0xffc89a, 1.1);
  sunlight.position.set(-20, 30, -60); // vem de fora, pela porta aberta
  scene3d.add(sunlight);
  const padLight = new THREE.PointLight(0x9fdcff, 14, 42, 1.6);
  padLight.position.set(0, 12, 0);
  scene3d.add(padLight);
  const warmLight = new THREE.PointLight(0xff8844, 14, 50, 1.6);
  warmLight.position.set(18, 8, 14);
  scene3d.add(warmLight);
  // Luzes frias do teto: dão os brilhos (reflexos especulares) no metal.
  for (const [x, z] of [[-16, 10], [16, -8], [0, 24]]) {
    const ceilingLight = new THREE.PointLight(0xe6f0ff, 18, 45, 1.3);
    ceilingLight.position.set(x, H - 3, z);
    scene3d.add(ceilingLight);
  }

  scene3d.add(createSky());
  scene3d.add(createOutsideGround());
  scene3d.add(createMountains());
  const building = createBuilding();
  scene3d.add(building.group);

  // Espelho do piso polido (por baixo do piso semitransparente do miolo).
  let mirror = null;
  if (renderer) {
    const ratio = Math.min(window.devicePixelRatio, 1.5) * 0.6; // um pouco menor: leve desfoque e mais barato
    mirror = new Reflector(new THREE.CircleGeometry(16, 64), {
      textureWidth: Math.floor(window.innerWidth * ratio),
      textureHeight: Math.floor(window.innerHeight * ratio),
      color: 0x8c939e,
      clipBias: 0.003,
    });
    mirror.rotation.x = -Math.PI / 2;
    mirror.position.y = -0.02;
    scene3d.add(mirror);
  }

  // --- Plataforma da nave: metal polido e espelhado ---
  const metal = new THREE.MeshStandardMaterial({ color: 0x7a828e, metalness: 0.85, roughness: 0.28 });
  const platform = new THREE.Mesh(new THREE.CylinderGeometry(8, 8.6, 0.8, 48), metal);
  platform.position.y = 0.4;
  scene3d.add(platform);
  // Tampo com anéis concêntricos (textura de chapa usinada).
  const topMaterial = new THREE.MeshStandardMaterial({
    color: 0x9aa3b0,
    metalness: 0.8,
    // Escovado (não espelho): polido demais, ele espelhava a lâmpada logo
    // acima e o brilho estourava no bloom.
    roughness: 0.5,
    bumpMap: canvasTexture(floorDetailCanvas(), { color: false, repeat: [2, 2] }),
    bumpScale: 0.4,
  });
  const top = new THREE.Mesh(new THREE.CircleGeometry(7.6, 64), topMaterial);
  top.rotation.x = -Math.PI / 2;
  top.position.y = 0.81;
  scene3d.add(top);
  // Anel luminoso (o bloom faz brilhar).
  const ringMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x40d0ff).multiplyScalar(3) });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(8.1, 0.08, 6, 96), ringMaterial);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.82;
  scene3d.add(ring);

  // --- Reflexos de verdade: "retrato" 360° do hangar pronto ---
  // Tirado do meio do galpão, acima da plataforma, antes da nave chegar:
  // os metais (incluindo a nave) passam a refletir as luzes, os letreiros
  // e o céu da porta. A HangarScene usa como scene.environment.
  let environment = null;
  if (renderer) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    if (mirror) mirror.visible = false; // o espelho não entra no retrato
    environment = pmrem.fromScene(scene3d, 0.02, 0.1, 3000, { position: new THREE.Vector3(0, 7, 0) }).texture;
    if (mirror) mirror.visible = true;
    pmrem.dispose();
  }

  // Ponto onde a HangarScene coloca o modelo da nave.
  const shipAnchor = new THREE.Group();
  shipAnchor.position.y = 3.6;
  scene3d.add(shipAnchor);

  let time = 0;
  return {
    shipAnchor,
    environment,
    update(dt) {
      time += dt;
      // A nave "flutua" sobre a plataforma (campo antigravidade).
      shipAnchor.position.y = 3.6 + Math.sin(time * 1.2) * 0.15;
      shipAnchor.rotation.z = Math.sin(time * 0.7) * 0.02;
      ringMaterial.color.setRGB(0.25, 0.81, 1).multiplyScalar(1.6 + Math.sin(time * 2) * 0.4);
      building.update(time);
    },
    dispose() {
      if (environment) environment.dispose();
      if (mirror) {
        mirror.getRenderTarget().dispose();
        mirror.material.dispose();
      }
    },
  };
}

// Céu: esfera enorme vista por dentro, com degradê feito num shader
// simples (cor do horizonte embaixo, cor do alto em cima).
function createSky() {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color(SKY_TOP) },
      horizonColor: { value: new THREE.Color(SKY_HORIZON) },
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
      varying vec3 vDirection;
      void main() {
        float h = clamp(vDirection.y * 2.5, 0.0, 1.0);
        gl_FragColor = vec4(mix(horizonColor, topColor, h), 1.0);
      }
    `,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(2400, 32, 16), material);
}

// Chão de fora: terra avermelhada com pedregulhos (textura repetida).
function createOutsideGround() {
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(2200, 64),
    new THREE.MeshStandardMaterial({
      color: 0xb48a78,
      map: canvasTexture(groundCanvas(), { repeat: [90, 90] }),
      roughness: 1,
    }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.3;
  return ground;
}

// ---------------------------------------------------------------------
//  Montanhas: uma cordilheira de relevo SUAVE (sem facetas), num arco
//  atrás da porta. A altura vem de ruído "ridged" (cristas afiadas e
//  vales), sobe aos poucos a partir da planície e as pontas do arco
//  descem até o chão. Cor por altura e inclinação: rocha avermelhada,
//  rocha escura nas encostas íngremes e neve nos picos.
// ---------------------------------------------------------------------

function createMountains() {
  const noise = createNoise3D(mulberry32(77));
  const ANGLE_START = -Math.PI / 2 - 1.5;
  const ANGLE_END = -Math.PI / 2 + 1.5;
  const R_IN = 230;
  const R_OUT = 1500;
  const ANGLE_STEPS = 260;
  const RADIUS_STEPS = 90;

  const heightAt = (x, z, r, along) => {
    const rise = smoothstep(R_IN, R_IN + 220, r); // sai da planície
    const ends = smoothstep(0, 0.12, Math.min(along, 1 - along)); // pontas do arco descem
    // Cristas largas (ruído "ridged" em baixa frequência, poucas oitavas)
    // misturadas com morros arredondados: picos marcantes, mas encostas
    // suaves, sem pontas finas.
    const crest = ridged(noise, x / 520, 0.37, z / 520, 3);
    const rounded = fbm(noise, x / 380, 2.7, z / 380, 3) * 0.5 + 0.5;
    const mass = fbm(noise, x / 900, 5.1, z / 900, 2) * 0.5 + 0.5; // maciços maiores e menores
    const shape = 0.6 * Math.pow(crest, 1.3) + 0.4 * rounded * rounded;
    return rise * ends * (20 + 300 * shape * (0.4 + 0.8 * mass)) - 4;
  };

  const positions = [];
  const uvs = [];
  for (let i = 0; i <= RADIUS_STEPS; i++) {
    const t = i / RADIUS_STEPS;
    const r = R_IN + (R_OUT - R_IN) * Math.pow(t, 1.35);
    for (let j = 0; j <= ANGLE_STEPS; j++) {
      const along = j / ANGLE_STEPS;
      const angle = ANGLE_START + (ANGLE_END - ANGLE_START) * along;
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;
      positions.push(x, heightAt(x, z, r, along), z);
      uvs.push(x / 55, z / 55);
    }
  }
  const indices = [];
  const row = ANGLE_STEPS + 1;
  for (let i = 0; i < RADIUS_STEPS; i++) {
    for (let j = 0; j < ANGLE_STEPS; j++) {
      const a = i * row + j;
      const b = a + row;
      indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals(); // normais suaves: relevo sem facetas

  // Cores por vértice (multiplicam a textura de rocha).
  const normal = geometry.attributes.normal;
  const colors = new Float32Array((positions.length / 3) * 3);
  const rockRed = new THREE.Color(0x9a6556);
  const rockDark = new THREE.Color(0x4e3a36);
  const snow = new THREE.Color(0xf4ece8);
  const color = new THREE.Color();
  for (let k = 0; k < positions.length / 3; k++) {
    const x = positions[k * 3];
    const y = positions[k * 3 + 1];
    const z = positions[k * 3 + 2];
    const up = normal.getY(k); // 1 = plano; menor = encosta íngreme
    const n = fbm(noise, x / 120, 2.3, z / 120, 2);
    color.copy(rockRed).lerp(rockDark, THREE.MathUtils.clamp((0.92 - up) * 2.2 + n * 0.3, 0, 1));
    // Neve: acima de ~170 m (com borda irregular) e só onde é pouco íngreme.
    const snowLine = 170 + n * 35;
    const snowAmount = smoothstep(snowLine, snowLine + 30, y) * smoothstep(0.45, 0.75, up);
    color.lerp(snow, snowAmount);
    colors.set([color.r, color.g, color.b], k * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  return new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: canvasTexture(rockCanvas()),
      roughness: 0.95,
      metalness: 0,
    }),
  );
}

function smoothstep(edge0, edge1, x) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// ---------------------------------------------------------------------
//  O galpão
// ---------------------------------------------------------------------

function createBuilding() {
  const group = new THREE.Group();

  // --- Materiais (metal com textura, relevo fino e brilho variado) ---
  const floorDetail = canvasTexture(floorDetailCanvas(), { color: false, repeat: [9, 9] });
  const floorMaterial = new THREE.MeshStandardMaterial({
    map: canvasTexture(floorCanvas()),
    bumpMap: floorDetail,
    bumpScale: 0.9,
    roughnessMap: floorDetail,
    roughness: 0.85,
    metalness: 0.45,
    // Metal escovado: reflete o ambiente com moderação (o espelho de
    // verdade fica só no miolo polido). Sem isto, olhando para a porta o
    // piso virava um clarão do céu lá fora.
    envMapIntensity: 0.45,
    // Miolo polido: deixa o espelho de baixo aparecer (ver alphaMap).
    alphaMap: canvasTexture(floorAlphaCanvas(), { color: false }),
    transparent: true,
  });
  const wallDetail = canvasTexture(wallDetailCanvas(), { color: false, repeat: [14, 5.2] });
  const wallMaterial = new THREE.MeshStandardMaterial({
    map: canvasTexture(wallCanvas(), { repeat: [W / 10, H / 10] }),
    bumpMap: wallDetail,
    bumpScale: 0.7,
    roughnessMap: wallDetail,
    roughness: 0.6,
    metalness: 0.5,
  });
  // Teto fosco: metálico, ele refletia as faixas de luz em toda a área e
  // o bloom transformava isso num véu claro sobre a tela inteira.
  const ceilingMaterial = new THREE.MeshStandardMaterial({
    map: canvasTexture(ceilingCanvas(), { repeat: [7, 7] }),
    roughness: 0.85,
    metalness: 0.3,
  });
  const beamMaterial = new THREE.MeshStandardMaterial({ color: 0x30343b, metalness: 0.85, roughness: 0.3 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xc8ced8, metalness: 1, roughness: 0.15 });
  const stripMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc070).multiplyScalar(2.5) });
  const coolStrip = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xbfe6ff).multiplyScalar(2.2) });

  const box = (w, h, d, material, x, y, z) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };

  // Piso: um plano com a textura inteira (70 × 70 m) e o miolo polido.
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(FLOOR_SIZE_M, FLOOR_SIZE_M), floorMaterial);
  floor.rotation.x = -Math.PI / 2;
  group.add(floor);

  box(1, H, D, wallMaterial, -W / 2, H / 2, 0); // parede esquerda
  box(1, H, D, wallMaterial, W / 2, H / 2, 0); // parede direita
  box(W, H, 1, wallMaterial, 0, H / 2, D / 2); // parede do fundo (+Z)
  box(W, 1, D, ceilingMaterial, 0, H, 0); // teto
  // Moldura da porta aberta (frente, -Z), com faixa zebrada.
  box(W, 4, 2, beamMaterial, 0, H - 2, -D / 2);
  const doorStripe = new THREE.Mesh(
    new THREE.PlaneGeometry(W, 1.2),
    new THREE.MeshStandardMaterial({ map: canvasTexture(signCanvas('', 'warning'), { repeat: [4, 1] }), roughness: 0.6 }),
  );
  doorStripe.position.set(0, H - 3.4, -D / 2 + 1.02);
  group.add(doorStripe);
  // Trilhos laterais da porta.
  for (const x of [-W / 2 + 0.6, W / 2 - 0.6]) box(1.2, H, 1.4, chrome, x, H / 2, -D / 2 + 0.6);

  // Rodapé zebrado (só embaixo das paredes).
  const baseboard = new THREE.MeshStandardMaterial({ map: canvasTexture(signCanvas('', 'warning'), { repeat: [12, 1] }), roughness: 0.6 });
  for (const [x, z, rotationY, length] of [[-W / 2 + 0.52, 0, Math.PI / 2, D], [W / 2 - 0.52, 0, -Math.PI / 2, D], [0, D / 2 - 0.52, Math.PI, W]]) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(length, 0.9), baseboard);
    strip.position.set(x, 0.45, z);
    strip.rotation.y = rotationY;
    group.add(strip);
  }

  // Vigas do teto, colunas e faixas de luz entre as vigas.
  for (let z = -D / 2 + 5; z < D / 2; z += 10) {
    box(W, 1.2, 1.2, beamMaterial, 0, H - 1.2, z);
    box(1.6, H, 1.6, beamMaterial, -W / 2 + 1, H / 2, z);
    box(1.6, H, 1.6, beamMaterial, W / 2 - 1, H / 2, z);
    box(W * 0.6, 0.15, 0.4, stripMaterial, 0, H - 0.5, z + 5);
    // Luminárias verticais nas colunas (frias, futuristas).
    box(0.25, 6, 0.25, coolStrip, -W / 2 + 1.85, 9, z);
    box(0.25, 6, 0.25, coolStrip, W / 2 - 1.85, 9, z);
  }
  // Faixas de luz horizontais correndo pelas paredes laterais e do fundo.
  box(0.15, 0.25, D - 4, coolStrip, -W / 2 + 0.6, 14, 0);
  box(0.15, 0.25, D - 4, coolStrip, W / 2 - 0.6, 14, 0);
  box(W - 4, 0.25, 0.15, coolStrip, 0, 14, D / 2 - 0.6);

  // Canos cromados ao longo da parede esquerda, com suportes.
  for (const [y, r] of [[5.2, 0.35], [6.2, 0.22], [7.0, 0.28]]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(r, r, D - 6, 16), chrome);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(-W / 2 + 1.3, y, 0);
    group.add(pipe);
  }
  for (let z = -D / 2 + 8; z < D / 2 - 3; z += 6) box(0.9, 2.6, 0.25, beamMaterial, -W / 2 + 0.95, 6.1, z);
  // Dutos verticais nos cantos do fundo.
  for (const x of [-W / 2 + 3, W / 2 - 3]) {
    const duct = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, H, 20), chrome);
    duct.position.set(x, H / 2, D / 2 - 1.4);
    group.add(duct);
  }

  // --- Letreiros e placas ---
  const sign = (canvas, width, height, x, y, z, rotationY, glow) => {
    const material = glow
      ? new THREE.MeshBasicMaterial({ map: canvasTexture(canvas), color: new THREE.Color(1, 1, 1).multiplyScalar(glow) })
      : new THREE.MeshStandardMaterial({ map: canvasTexture(canvas), roughness: 0.5, metalness: 0.3 });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotationY;
    group.add(mesh);
    return mesh;
  };
  const backZ = D / 2 - 0.52;
  sign(signCanvas('HANGAR 07', 'sign', 'BASE ORBITAL · SETOR DE LANÇAMENTO'), 18, 4.5, 0, 18.5, backZ, Math.PI, 1.35);
  sign(signCanvas('SAÍDA', 'exit'), 3.2, 0.8, -18, 7.2, backZ, Math.PI, 1.4);
  sign(signCanvas('⚠ ÁREA DE POUSO', 'warning'), 7, 1.75, W / 2 - 0.52, 5, -6, -Math.PI / 2);
  sign(signCanvas('PERIGO · PLASMA', 'danger', 'MANTENHA DISTÂNCIA DOS MOTORES'), 7, 1.75, -W / 2 + 0.52, 9.5, 14, Math.PI / 2, 1.1);
  sign(signCanvas('MANUTENÇÃO', 'sign', 'ZONA B'), 6, 1.5, W / 2 - 0.52, 5, 22, -Math.PI / 2, 1.2);
  sign(signCanvas('⚠ ALTA TENSÃO', 'warning'), 5, 1.25, -W / 2 + 0.52, 3.4, -18, Math.PI / 2);
  // Porta de serviço no fundo (sob o "SAÍDA").
  box(2.6, 5, 0.3, beamMaterial, -18, 2.5, D / 2 - 0.6);
  box(2.2, 4.6, 0.32, chrome, -18, 2.4, D / 2 - 0.62);

  // --- Consoles com telas acesas ---
  const consoleBody = new THREE.MeshStandardMaterial({ color: 0x2c3038, metalness: 0.8, roughness: 0.35 });
  const consoles = [
    { x: -W / 2 + 3, z: -10, facing: Math.PI / 2, seed: 3 },
    { x: W / 2 - 3, z: 6, facing: -Math.PI / 2, seed: 9 },
    { x: 10, z: D / 2 - 3, facing: Math.PI, seed: 15 },
  ];
  for (const c of consoles) {
    const unit = new THREE.Group();
    unit.position.set(c.x, 0, c.z);
    unit.rotation.y = c.facing;
    const base = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.1, 1.2), consoleBody);
    base.position.y = 0.55;
    unit.add(base);
    const desk = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.12, 1.4), consoleBody);
    desk.position.set(0, 1.15, 0.1);
    desk.rotation.x = -0.25;
    unit.add(desk);
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 1.6),
      new THREE.MeshBasicMaterial({ map: canvasTexture(screenCanvas(c.seed)), color: new THREE.Color(1.25, 1.25, 1.25) }),
    );
    screen.position.set(0, 2.2, -0.35);
    screen.rotation.x = -0.12;
    unit.add(screen);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.8, 0.12), consoleBody);
    frame.position.set(0, 2.2, -0.43);
    frame.rotation.x = -0.12;
    unit.add(frame);
    // Botões coloridos na mesa.
    for (let k = 0; k < 6; k++) {
      const lit = new THREE.MeshBasicMaterial({ color: new THREE.Color(k % 3 === 0 ? 0xff8030 : k % 3 === 1 ? 0x40ff90 : 0x40c0ff).multiplyScalar(2) });
      const button = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.18), lit);
      button.position.set(-1.2 + k * 0.48, 1.25, 0.25);
      button.rotation.x = -0.25;
      unit.add(button);
    }
    group.add(unit);
  }

  // --- Luzes de alerta na porta (giroflex vermelho piscando) ---
  const beaconMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff2a20).multiplyScalar(4) });
  for (const x of [-W / 2 + 2.5, W / 2 - 2.5]) {
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 8), beaconMaterial);
    beacon.position.set(x, H - 5, -D / 2 + 1.4);
    group.add(beacon);
  }

  // --- Caixas e contêineres (metal pintado com a mesma chapa das paredes) ---
  const crateTexture = canvasTexture(wallCanvas(), { repeat: [0.5, 0.5] });
  const crateGreen = new THREE.MeshStandardMaterial({ map: crateTexture, color: 0x8aa070, metalness: 0.5, roughness: 0.55 });
  const crateOrange = new THREE.MeshStandardMaterial({ map: crateTexture, color: 0xd07a40, metalness: 0.5, roughness: 0.5 });
  box(4, 3, 8, crateGreen, -26, 1.5, 18);
  box(4, 3, 8, crateOrange, -26, 4.5, 19);
  box(3, 3, 3, crateGreen, -21, 1.5, 24);
  box(6, 4, 4, crateOrange, 26, 2, 24);
  box(3, 2, 3, crateGreen, 25, 1, 17);
  // Tambores cromados perto das caixas.
  for (const [x, z] of [[-22, 19], [-23.2, 20.4], [22, 21]]) {
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 1.4, 20), chrome);
    drum.position.set(x, 0.7, z);
    group.add(drum);
  }

  return {
    group,
    // Giroflex: pisca em pulsos (forte-fraco), como luz de alerta.
    update(time) {
      const pulse = Math.max(0, Math.sin(time * 4.5));
      beaconMaterial.color.setRGB(1, 0.16, 0.12).multiplyScalar(0.6 + pulse * 4);
    },
  };
}
