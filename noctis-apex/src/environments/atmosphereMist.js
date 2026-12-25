import * as THREE from 'three';

// =====================================================================
//  Nuvens e névoa da atmosfera (Fase 4): bancos de neblina densa.
//
//  Antes eram "bolhas" facetadas (icosaedros) e pareciam sólidas. Agora
//  cada nuvem é um MONTE de manchas macias (billboards): um quadrado que
//  sempre olha para a câmera, com bordas que se dissolvem (alfa suave,
//  ruído procedural, sem contorno nenhum). Um banco = ~10 manchas
//  sobrepostas; a neblina rasteira nos leitos secos = manchas achatadas
//  que só giram em torno do eixo vertical.
//
//  - UMA chamada de desenho (InstancedBufferGeometry), shader próprio.
//  - Textura de ruído 256² gerada por código (nenhum arquivo).
//  - Luz falsa: borda do lado do sol mais quente/clara, miolo e parte de
//    baixo mais escuros e arroxeados; a neblina do cenário se mistura.
//  - Some de perto: voar para dentro de um banco vira névoa (alfa cai
//    com a proximidade, sem recorte duro no plano de corte da câmera).
//  - Some perto do chão (fade calculado na CPU com a altura do terreno):
//    nenhuma mancha corta o morro com uma linha dura.
//  - Ordenadas de trás para a frente a cada quadro (mistura correta).
//  Sem colisão: dá para atravessar.
// =====================================================================

const BANKS = 40; // bancos de nuvem
const PUFFS_PER_BANK = 12;
const MIST_PUFFS = 80; // neblina rasteira
const RANGE = 2600; // as nuvens vivem em [-RANGE, RANGE] em x e z
const WIND = new THREE.Vector3(6, 0, 2.5);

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

// ---- textura de ruído periódica (fbm de valor), em cache entre cenas
let noiseTexture = null;
function getNoiseTexture(size = 256) {
  if (noiseTexture) return noiseTexture;
  const random = mulberry32(4242);
  const octaves = [];
  for (let o = 0; o < 5; o++) {
    const period = 4 * 2 ** o;
    const values = new Float32Array(period * period);
    for (let i = 0; i < values.length; i++) values[i] = random();
    octaves.push({ period, values });
  }
  const sample = (L, x, y) => {
    const P = L.period;
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    let fx = x - xi;
    let fy = y - yi;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const x0 = ((xi % P) + P) % P;
    const y0 = ((yi % P) + P) % P;
    const x1 = (x0 + 1) % P;
    const y1 = (y0 + 1) % P;
    const v = L.values;
    const a = v[y0 * P + x0] + (v[y0 * P + x1] - v[y0 * P + x0]) * fx;
    const b = v[y1 * P + x0] + (v[y1 * P + x1] - v[y1 * P + x0]) * fx;
    return a + (b - a) * fy;
  };
  const data = new Uint8Array(size * size * 4);
  let low = 1;
  let high = 0;
  const raw = new Float32Array(size * size);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let sum = 0;
      let amp = 0.5;
      let total = 0;
      for (const L of octaves) {
        sum += amp * sample(L, (px / size) * L.period, (py / size) * L.period);
        total += amp;
        amp *= 0.55;
      }
      const value = sum / total;
      raw[py * size + px] = value;
      if (value < low) low = value;
      if (value > high) high = value;
    }
  }
  // Estica para 0..1 (o fbm fica espremido no meio).
  for (let i = 0; i < raw.length; i++) {
    const v = Math.round(((raw[i] - low) / (high - low)) * 255);
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }
  noiseTexture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  noiseTexture.wrapS = noiseTexture.wrapT = THREE.RepeatWrapping;
  noiseTexture.magFilter = THREE.LinearFilter;
  noiseTexture.minFilter = THREE.LinearMipmapLinearFilter;
  noiseTexture.generateMipmaps = true;
  noiseTexture.colorSpace = THREE.NoColorSpace;
  noiseTexture.needsUpdate = true;
  return noiseTexture;
}

const VERTEX = /* glsl */ `
  attribute vec3 aCenter;
  attribute vec3 aSize;   // x: meia-largura, y: meia-altura, z: 1 = gira só em Y (neblina rasteira)
  attribute vec4 aInfo;   // x: giro do desenho, y: semente, z: luz (0 embaixo .. 1 no topo), w: fade do chão
  uniform vec3 uSunDir;
  varying vec2 vUv;
  varying vec4 vInfo;
  varying vec2 vSun;
  varying float vAlpha;
  varying float vCyl;
  #include <fog_pars_vertex>
  void main() {
    vUv = position.xy * 2.0;
    vInfo = aInfo;
    vCyl = aSize.z;
    vec3 toCam = cameraPosition - aCenter;
    float dist = length(toCam);
    vec3 f = toCam / max(dist, 0.001);
    vec3 right;
    vec3 upv;
    if (aSize.z > 0.5) {
      vec3 fh = vec3(f.x, 0.0, f.z);
      fh = fh / max(length(fh), 0.001);
      right = normalize(cross(vec3(0.0, 1.0, 0.0), fh));
      upv = vec3(0.0, 1.0, 0.0);
    } else {
      vec3 helper = abs(f.y) > 0.98 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
      right = normalize(cross(helper, f));
      upv = cross(f, right);
    }
    // Câmera DENTRO da mancha: o plano passaria pela câmera e sumiria. Empurra
    // o plano para a frente (a mancha vira um véu que cobre a tela = névoa).
    float push = max(0.0, aSize.x * 0.25 - dist);
    vec3 center = aCenter - f * push;
    vec3 world = center + right * (position.x * 2.0 * aSize.x) + upv * (position.y * 2.0 * aSize.y);
    vSun = vec2(dot(uSunDir, right), dot(uSunDir, upv));
    // De perto a mancha se dissolve: entrar no banco vira névoa, sem corte.
    float near = mix(0.4, 1.0, smoothstep(aSize.x * 0.1, aSize.x * 0.9, dist));
    vAlpha = near * aInfo.w;
    vec4 mvPosition = viewMatrix * vec4(world, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D uNoise;
  uniform vec3 uLit;
  uniform vec3 uShade;
  uniform vec3 uDust;
  varying vec2 vUv;
  varying vec4 vInfo;
  varying vec2 vSun;
  varying float vAlpha;
  varying float vCyl;
  #include <fog_pars_fragment>
  void main() {
    float r = length(vUv);
    if (r >= 1.0 || vAlpha < 0.003) discard;
    float c = cos(vInfo.x);
    float s = sin(vInfo.x);
    vec2 p = mat2(c, -s, s, c) * vUv;
    float seed = vInfo.y;
    float n1 = texture2D(uNoise, p * 0.32 + vec2(seed, seed * 1.7)).r;
    float n2 = texture2D(uNoise, p * 0.85 + vec2(seed * 2.3, seed * 0.6)).r;
    float n = n1 * 0.65 + n2 * 0.35;
    // Densidade: bolha macia (cai até 0 na borda) rendada pelo ruído.
    float fall = 1.0 - smoothstep(0.0, 1.0, r);
    float dens = fall * fall * (0.35 + 1.25 * n);
    dens = smoothstep(0.04, 0.8, dens);
    // Neblina rasteira: some também embaixo (sem linha no chão).
    if (vCyl > 0.5) dens *= smoothstep(-0.95, -0.1, vUv.y);
    float alpha = dens * vAlpha * (vCyl > 0.5 ? 0.6 : 0.8);

    // Luz falsa: lado do sol mais claro, miolo/baixo mais escuro.
    float rim = clamp(dot(normalize(vUv + vec2(0.0001)), vSun) * 0.5 + 0.5, 0.0, 1.0);
    rim *= smoothstep(0.0, 0.85, r);
    float lit = clamp(rim * 0.55 + vInfo.z * 0.5 + (n - 0.5) * 0.3 - dens * 0.2, 0.0, 1.0);
    vec3 color = mix(uShade, uLit, lit);
    color = mix(color, uDust * (0.8 + 0.3 * n), vCyl * 0.75);
    gl_FragColor = vec4(color, alpha);
    #include <fog_fragment>
  }
`;

// opts: heightAt(x, z), washAt(x, z), sunDirection (Vector3)
export function createMist({ heightAt, washAt, sunDirection }) {
  const random = mulberry32(90210);
  const puffs = [];
  const banks = [];

  for (let b = 0; b < BANKS; b++) {
    const center = new THREE.Vector3(
      (random() * 2 - 1) * RANGE,
      120 + random() * 330, // abaixo, perto e acima do teto
      (random() * 2 - 1) * RANGE,
    );
    const size = 52 + random() * 40;
    banks.push(center);
    for (let p = 0; p < PUFFS_PER_BANK; p++) {
      // Dentro de um elipsoide largo e achatado (um "banco").
      const angle = random() * Math.PI * 2;
      const cosT = random() * 2 - 1;
      const sinT = Math.sqrt(1 - cosT * cosT);
      const radius = Math.cbrt(random());
      const offset = new THREE.Vector3(
        Math.cos(angle) * sinT * radius * size * 2.4,
        cosT * radius * size * 0.45,
        Math.sin(angle) * sinT * radius * size * 1.3,
      );
      const puffSize = size * (0.8 + random() * 0.8);
      puffs.push({
        bank: b,
        offset,
        position: new THREE.Vector3(),
        sx: puffSize,
        sy: puffSize * (0.55 + random() * 0.2),
        cyl: 0,
        rot: random() * Math.PI * 2,
        seed: random() * 20,
        light: 0.5 + (offset.y / (size * 0.45)) * 0.5 * 0.8,
        fade: 1,
        distance: 0,
      });
    }
  }
  // Neblina rasteira: nos leitos secos e baixios, longe da base.
  const mistPuffs = [];
  for (let tries = 0; mistPuffs.length < MIST_PUFFS && tries < 4000; tries++) {
    const angle = random() * Math.PI * 2;
    const r = 320 + Math.sqrt(random()) * 1500;
    const x = Math.sin(angle) * r;
    const z = Math.cos(angle) * r;
    if (z > 0 && z < 1250 && Math.abs(x) < 130) continue; // pista de chegada
    if (washAt(x, z) < 0.25 && random() > 0.15) continue;
    const sx = 110 + random() * 130;
    mistPuffs.push({
      offset: new THREE.Vector3(),
      position: new THREE.Vector3(x, heightAt(x, z) + 6 + random() * 14, z),
      sx,
      sy: 16 + random() * 20,
      cyl: 1,
      rot: random() * Math.PI * 2,
      seed: random() * 20,
      light: 0.55,
      fade: 1,
      distance: 0,
    });
  }
  puffs.push(...mistPuffs);
  const count = puffs.length;

  const geometry = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, 1);
  geometry.index = quad.index;
  geometry.setAttribute('position', quad.attributes.position);
  const centerAttr = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
  const sizeAttr = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
  const infoAttr = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
  centerAttr.setUsage(THREE.DynamicDrawUsage);
  sizeAttr.setUsage(THREE.DynamicDrawUsage);
  infoAttr.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('aCenter', centerAttr);
  geometry.setAttribute('aSize', sizeAttr);
  geometry.setAttribute('aInfo', infoAttr);
  geometry.instanceCount = count;

  const material = new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    fog: true,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uNoise: { value: getNoiseTexture() },
        uSunDir: { value: sunDirection.clone().normalize() },
        uLit: { value: new THREE.Color(0xffe0c0) }, // lado do sol: quente
        uShade: { value: new THREE.Color(0x9c88a0) }, // sombra: arroxeada (céu do entardecer)
        uDust: { value: new THREE.Color(0xd8b890) }, // poeira da neblina rasteira
      },
    ]),
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false; // as instâncias andam
  mesh.renderOrder = 2;
  mesh.name = 'mist';

  const order = new Array(count).fill(0).map((_, i) => i);
  let frame = 0;

  // Fade pela altura do terreno (em lotes: poucas consultas por quadro).
  function updateFades(slice, slices) {
    for (let i = slice; i < count; i += slices) {
      const puff = puffs[i];
      if (puff.cyl) {
        puff.position.y = heightAt(puff.position.x, puff.position.z) + 6 + puff.sy * 0.4;
        continue;
      }
      const clearance = puff.position.y - heightAt(puff.position.x, puff.position.z);
      const t = Math.min(1, Math.max(0, (clearance - puff.sx * 0.2) / (puff.sx * 1.1)));
      puff.fade = t * t * (3 - 2 * t);
    }
  }
  function place() {
    for (const puff of puffs) {
      if (!puff.cyl) puff.position.copy(banks[puff.bank]).add(puff.offset);
    }
  }
  place();
  updateFades(0, 1);

  function write(camera) {
    for (let i = 0; i < count; i++) puffs[i].distance = puffs[i].position.distanceToSquared(camera.position);
    order.sort((a, b) => puffs[b].distance - puffs[a].distance); // de trás para a frente
    const c = centerAttr.array;
    const s = sizeAttr.array;
    const n = infoAttr.array;
    for (let k = 0; k < count; k++) {
      const puff = puffs[order[k]];
      c[k * 3] = puff.position.x;
      c[k * 3 + 1] = puff.position.y;
      c[k * 3 + 2] = puff.position.z;
      s[k * 3] = puff.sx;
      s[k * 3 + 1] = puff.sy;
      s[k * 3 + 2] = puff.cyl;
      n[k * 4] = puff.rot;
      n[k * 4 + 1] = puff.seed;
      n[k * 4 + 2] = puff.light;
      n[k * 4 + 3] = puff.fade;
    }
    centerAttr.needsUpdate = true;
    sizeAttr.needsUpdate = true;
    infoAttr.needsUpdate = true;
  }

  return {
    mesh,
    update(dt, camera) {
      // O vento empurra os bancos; quem sai da área volta pelo lado oposto.
      for (const center of banks) {
        center.addScaledVector(WIND, dt);
        if (center.x > RANGE) center.x -= RANGE * 2;
        if (center.z > RANGE) center.z -= RANGE * 2;
      }
      place();
      frame++;
      updateFades(frame % 8, 8);
      write(camera);
    },
    // Primeiro quadro (antes do primeiro update).
    prime(camera) {
      write(camera);
    },
  };
}
