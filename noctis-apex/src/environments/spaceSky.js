import * as THREE from 'three';

// =====================================================================
//  spaceSky.js — o céu do espaço: Via Láctea, nebulosas e estrelas.
//
//  Duas camadas:
//   1. FUNDO PINTADO (scene.background): um shader desenha, por direção
//      do céu, a faixa da Via Láctea (nuvens, núcleo brilhante e faixas
//      escuras de poeira), nebulosas coloridas e milhares de estrelinhas
//      finas. Esse desenho é caro (ruído fractal por pixel), então é
//      feito UMA vez, ao carregar a fase, num "cubo" de textura (cubemap)
//      — durante o jogo o fundo custa quase nada.
//   2. ESTRELAS BRILHANTES (pontos 3D que acompanham a câmera): tamanhos e
//      cores diferentes (azuladas, brancas, amareladas, alaranjadas), uma
//      cintilação leve e, nas maiores, um brilho em cruz. As mais fortes
//      passam de 1.0 e ganham halo no bloom.
//
//  Paletas (SKY_PRESETS) por lugar: 'volcanic' (planeta da base: tons
//  quentes), 'gasGiant' (azul e ciano, a paleta da "Nebulosa.jpg" do
//  usuário), 'grey' (luas cinza: neutro, discreto) e 'abyss' (buraco
//  negro: azul quase preto, roxo bem escuro e um toque de ciano, para o
//  disco quente se destacar).
// =====================================================================

export const SKY_PRESETS = {
  volcanic: {
    seed: 3.1,
    base: [0.004, 0.005, 0.011],
    milky: [1.0, 0.88, 0.74],
    nebulaA: [0.55, 0.2, 0.75], // roxo
    nebulaB: [0.95, 0.38, 0.14], // laranja-avermelhado
    milkyStrength: 0.22,
    nebulaStrength: 0.12,
    band: [0.35, 0.9, 0.25], // normal do plano da Via Láctea (inclina a faixa)
    core: [-0.6, 0.15, -0.8], // direção do núcleo (parte mais clara)
  },
  gasGiant: {
    seed: 7.7,
    base: [0.003, 0.006, 0.014],
    milky: [0.78, 0.88, 1.0],
    nebulaA: [0.08, 0.62, 0.78], // ciano
    nebulaB: [0.12, 0.28, 0.95], // azul profundo
    milkyStrength: 0.2,
    nebulaStrength: 0.16,
    band: [-0.4, 0.85, 0.35],
    core: [0.7, 0.05, -0.7],
  },
  grey: {
    seed: 12.4,
    base: [0.004, 0.005, 0.009],
    milky: [0.92, 0.92, 1.0],
    nebulaA: [0.2, 0.45, 0.6], // azul-acinzentado
    nebulaB: [0.42, 0.25, 0.55], // violeta
    milkyStrength: 0.2,
    nebulaStrength: 0.07,
    band: [0.2, 0.95, -0.3],
    core: [0.5, -0.1, 0.85],
  },
  // Buraco negro (missão m08_buraco_negro): fundo quase preto azulado,
  // nebulosas em roxo bem escuro com bordas em ciano discreto e Via Láctea
  // fraca e fria. O núcleo da galáxia fica atrás do jogador, longe do
  // buraco negro, para o disco laranja brilhar sobre o escuro.
  abyss: {
    seed: 21.3,
    base: [0.002, 0.003, 0.011],
    milky: [0.62, 0.74, 1.0],
    nebulaA: [0.26, 0.1, 0.52], // roxo bem escuro
    nebulaB: [0.05, 0.42, 0.55], // ciano discreto
    milkyStrength: 0.12,
    nebulaStrength: 0.14,
    band: [0.55, 0.8, 0.2],
    core: [0.75, 0.25, 0.6],
  },
};

const CUBE_SIZE = 1024; // pixels por face do cubo (mais = mais nítido, mais memória)
const STAR_COUNT = 1800; // estrelas brilhantes (a "poeira" fina vem no fundo)
const STAR_DISTANCE = 30000;

// Só um céu fica guardado por vez (~33 MB de memória de vídeo cada):
// trocar de lugar recria o desenho, o que leva uma fração de segundo
// durante o "Carregando…".
let cachedSky = null; // { preset, texture, target }

export function createSpaceSky(scene3d, renderer, presetName = 'volcanic') {
  const preset = SKY_PRESETS[presetName] || SKY_PRESETS.volcanic;
  if (renderer) {
    scene3d.background = getSkyTexture(renderer, presetName, preset);
  } else {
    scene3d.background = new THREE.Color(0x02030a); // sem renderer: fundo liso
  }

  const group = new THREE.Group();
  const stars = createBrightStars(preset, renderer ? renderer.getPixelRatio() : 1);
  group.add(stars);
  let time = 0;
  return {
    group, // acompanha a câmera (as estrelas estão "no infinito")
    update(dt, camera) {
      time += dt;
      group.position.copy(camera.position);
      stars.material.uniforms.time.value = time;
    },
  };
}

// ---------------------------------------------------------------------
//  Fundo pintado (cubemap)
// ---------------------------------------------------------------------

function getSkyTexture(renderer, presetName, preset) {
  if (cachedSky && cachedSky.preset === presetName) return cachedSky.texture;
  if (cachedSky) cachedSky.target.dispose();

  // sRGB de 8 bits: guarda bem os tons escuros (sem degraus visíveis) com
  // um quarto da memória de uma textura de ponto flutuante.
  const target = new THREE.WebGLCubeRenderTarget(CUBE_SIZE, {
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    colorSpace: THREE.SRGBColorSpace,
  });
  const v3 = (a) => new THREE.Vector3(...a);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uSeed: { value: preset.seed },
      uBase: { value: v3(preset.base) },
      uMilky: { value: v3(preset.milky) },
      uNebA: { value: v3(preset.nebulaA) },
      uNebB: { value: v3(preset.nebulaB) },
      uMilkyStrength: { value: preset.milkyStrength },
      uNebStrength: { value: preset.nebulaStrength },
      uBandNormal: { value: v3(preset.band).normalize() },
      uCoreDir: { value: v3(preset.core).normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: SKY_FRAGMENT,
  });
  const scene = new THREE.Scene();
  const box = new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), material);
  scene.add(box);
  const cubeCamera = new THREE.CubeCamera(0.1, 100, target);
  cubeCamera.update(renderer, scene);
  box.geometry.dispose();
  material.dispose();

  cachedSky = { preset: presetName, texture: target.texture, target };
  return target.texture;
}

// Ruído simplex 3D em GLSL (Ashima Arts / Stefan Gustavson, licença MIT),
// o mesmo tipo de ruído das rochas, aqui rodando na placa de vídeo.
const SIMPLEX_GLSL = /* glsl */ `
  vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
  vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
  float snoise(vec3 v) {
    const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
    const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
    vec3 i = floor(v + dot(v, C.yyy));
    vec3 x0 = v - i + dot(i, C.xxx);
    vec3 g = step(x0.yzx, x0.xyz);
    vec3 l = 1.0 - g;
    vec3 i1 = min(g.xyz, l.zxy);
    vec3 i2 = max(g.xyz, l.zxy);
    vec3 x1 = x0 - i1 + C.xxx;
    vec3 x2 = x0 - i2 + C.yyy;
    vec3 x3 = x0 - D.yyy;
    i = mod289(i);
    vec4 p = permute(permute(permute(
      i.z + vec4(0.0, i1.z, i2.z, 1.0)) +
      i.y + vec4(0.0, i1.y, i2.y, 1.0)) +
      i.x + vec4(0.0, i1.x, i2.x, 1.0));
    float n_ = 0.142857142857;
    vec3 ns = n_ * D.wyz - D.xzx;
    vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
    vec4 x_ = floor(j * ns.z);
    vec4 y_ = floor(j - 7.0 * x_);
    vec4 x = x_ * ns.x + ns.yyyy;
    vec4 y = y_ * ns.x + ns.yyyy;
    vec4 h = 1.0 - abs(x) - abs(y);
    vec4 b0 = vec4(x.xy, y.xy);
    vec4 b1 = vec4(x.zw, y.zw);
    vec4 s0 = floor(b0) * 2.0 + 1.0;
    vec4 s1 = floor(b1) * 2.0 + 1.0;
    vec4 sh = -step(h, vec4(0.0));
    vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
    vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
    vec3 p0 = vec3(a0.xy, h.x);
    vec3 p1 = vec3(a0.zw, h.y);
    vec3 p2 = vec3(a1.xy, h.z);
    vec3 p3 = vec3(a1.zw, h.w);
    vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
    p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
    vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
    m = m * m;
    return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
  }
`;

const SKY_FRAGMENT = /* glsl */ `
  uniform float uSeed;
  uniform vec3 uBase, uMilky, uNebA, uNebB, uBandNormal, uCoreDir;
  uniform float uMilkyStrength, uNebStrength;
  varying vec3 vDir;

  ${SIMPLEX_GLSL}

  // Ruído fractal: 6 oitavas (só roda uma vez, no preparo do céu).
  float fbm(vec3 p) {
    float sum = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 6; i++) {
      sum += amp * snoise(p);
      p = p * 2.03 + vec3(1.7, 9.2, 3.1);
      amp *= 0.5;
    }
    return sum; // ~ -1..1
  }

  // Número pseudoaleatório 0..1 para uma célula do céu (estrelinhas).
  float hash13(vec3 p3) {
    p3 = fract(p3 * 0.1031);
    p3 += dot(p3, p3.zyx + 31.32);
    return fract((p3.x + p3.y) * p3.z);
  }

  void main() {
    vec3 d = normalize(vDir);
    vec3 s = vec3(uSeed, uSeed * 1.7, uSeed * 2.3);
    vec3 col = uBase;

    // --- Via Láctea: faixa ao longo de um grande círculo do céu ---
    float b = dot(d, uBandNormal);
    float band = exp(-b * b * 16.0); // faixa estreita e densa
    float halo = exp(-b * b * 3.0); // brilho largo em volta
    float core = pow(max(dot(d, uCoreDir), 0.0), 5.0);
    float clouds = fbm(d * 2.6 + s) * 0.5 + 0.5;
    float fine = fbm(d * 9.0 + s * 1.3) * 0.5 + 0.5;
    float milky = band * (0.2 + 0.8 * smoothstep(0.38, 0.8, clouds)) * (0.5 + 0.5 * fine);
    milky += halo * 0.18 * clouds;
    // Faixas escuras de poeira cortando a parte mais densa.
    float lanes = smoothstep(0.5, 0.68, fbm(d * 5.5 + s * 2.1) * 0.5 + 0.5);
    milky *= 1.0 - 0.8 * lanes * band;
    col += uMilky * milky * uMilkyStrength * (0.6 + 2.2 * core);

    // --- Nebulosas: nuvens de gás coloridas, com bordas esfiapadas ---
    float detail = fbm(d * 7.0 + s + 5.0) * 0.5 + 0.5;
    float n1 = fbm(d * 1.5 + s + 11.0) * 0.5 + 0.5;
    float m1 = smoothstep(0.55, 0.85, n1 + (detail - 0.5) * 0.25);
    col += uNebA * m1 * (0.35 + 0.65 * detail) * uNebStrength;
    float n2 = fbm(d * 2.0 + s + 31.0) * 0.5 + 0.5;
    float m2 = smoothstep(0.58, 0.9, n2 + (detail - 0.5) * 0.25);
    col += uNebB * m2 * (0.3 + 0.7 * detail) * uNebStrength;
    // Miolo mais claro onde as duas se cruzam (gás "aceso").
    col += mix(uNebA, uNebB, 0.5) * m1 * m2 * uNebStrength * 1.5;

    // --- Poeira de estrelas: pontinhos finos, mais densos na faixa ---
    float h1 = hash13(floor(d * 1100.0) + s);
    float dense = 0.9978 - band * 0.006 - core * 0.004;
    if (h1 > dense) {
      float t = (h1 - dense) / (1.0 - dense);
      col += mix(vec3(0.7, 0.8, 1.0), vec3(1.0, 0.92, 0.8), hash13(floor(d * 1100.0) + 7.0)) * (0.18 + 0.7 * t);
    }
    float h2 = hash13(floor(d * 520.0) + s + 17.0);
    if (h2 > 0.9992) col += vec3(1.0, 0.96, 0.9) * 0.75;

    // Ruído de 1/255 evita "degraus" nos degradês escuros.
    col += (hash13(d * 4000.0) - 0.5) / 255.0;

    gl_FragColor = vec4(max(col, 0.0), 1.0);
    #include <colorspace_fragment>
  }
`;

// ---------------------------------------------------------------------
//  Estrelas brilhantes (pontos 3D)
// ---------------------------------------------------------------------

// Cores de estrela pela "temperatura": azul quente, branco, amarelo,
// laranja (a maioria, como no céu de verdade, é branca-amarelada).
const STAR_TINTS = [
  [0.65, 0.78, 1.0],
  [0.85, 0.9, 1.0],
  [1.0, 1.0, 1.0],
  [1.0, 0.94, 0.82],
  [1.0, 0.82, 0.6],
];

function createBrightStars(preset, pixelRatio) {
  const positions = new Float32Array(STAR_COUNT * 3);
  const colors = new Float32Array(STAR_COUNT * 3);
  const sizes = new Float32Array(STAR_COUNT);
  const phases = new Float32Array(STAR_COUNT);
  const band = new THREE.Vector3(...preset.band).normalize();
  const dir = new THREE.Vector3();

  for (let i = 0; i < STAR_COUNT; i++) {
    randomDirection(dir);
    // 40% das estrelas se concentram perto da faixa da Via Láctea.
    if (Math.random() < 0.4) {
      dir.addScaledVector(band, -dir.dot(band) * (0.75 + Math.random() * 0.25)).normalize();
    }
    positions.set([dir.x * STAR_DISTANCE, dir.y * STAR_DISTANCE, dir.z * STAR_DISTANCE], i * 3);

    // Brilho: a maioria fraca, poucas muito fortes (passam de 1.0: bloom).
    const roll = Math.random();
    const brightness = roll < 0.03 ? 2.2 + Math.random() * 1.5 : roll < 0.2 ? 0.9 + Math.random() * 0.6 : 0.35 + Math.random() * 0.5;
    const tint = STAR_TINTS[Math.floor(Math.random() * STAR_TINTS.length)];
    colors.set([tint[0] * brightness, tint[1] * brightness, tint[2] * brightness], i * 3);
    sizes[i] = roll < 0.03 ? 7 + Math.random() * 5 : roll < 0.2 ? 3 + Math.random() * 1.5 : 1.6 + Math.random() * 1.2;
    phases[i] = Math.random() * 10;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('phase', new THREE.BufferAttribute(phases, 1));

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { time: { value: 0 }, pixelRatio: { value: pixelRatio } },
    vertexShader: /* glsl */ `
      attribute float size;
      attribute float phase;
      attribute vec3 color;
      uniform float time;
      uniform float pixelRatio;
      varying vec3 vColor;
      varying float vSpikes;
      void main() {
        // Cintilação leve, cada estrela no seu ritmo.
        float twinkle = 0.82 + 0.18 * sin(time * (1.3 + fract(phase) * 1.7) + phase * 6.283);
        vColor = color * twinkle;
        vSpikes = smoothstep(5.0, 8.0, size); // só as grandes têm brilho em cruz
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = size * pixelRatio;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vSpikes;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float r = length(c) * 2.0;
        // Núcleo concentrado + halo suave.
        float glow = pow(max(1.0 - r, 0.0), 3.0) + 0.25 * pow(max(1.0 - r, 0.0), 1.2);
        // Raios em cruz (difração), finos e que somem na ponta.
        float spikes = (exp(-abs(c.y) * 70.0) * max(1.0 - abs(c.x) * 2.0, 0.0)
                      + exp(-abs(c.x) * 70.0) * max(1.0 - abs(c.y) * 2.0, 0.0)) * 0.7 * vSpikes;
        float a = glow + spikes;
        if (a < 0.003) discard;
        gl_FragColor = vec4(vColor * a, 1.0);
      }
    `,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  return points;
}

function randomDirection(out) {
  const theta = Math.random() * Math.PI * 2;
  const z = Math.random() * 2 - 1;
  const r = Math.sqrt(1 - z * z);
  return out.set(r * Math.cos(theta), r * Math.sin(theta), z);
}
