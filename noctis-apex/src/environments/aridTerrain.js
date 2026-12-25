import * as THREE from 'three';
import { generateGroundData, generateRockData, generateMacroData } from './aridTextures.js';

// =====================================================================
//  Chão árido de cânion: texturas + material (shader) do terreno.
//
//  Texturas (aridTextures.js) são geradas por código num Web Worker, em
//  segundo plano, assim que o jogo abre: quando o jogador chega à missão
//  já estão prontas e nada trava. Se o worker não puder rodar, gera na
//  hora (mais lento, mas funciona). Antes de ficarem prontas o terreno usa
//  texturas "neutras" (sem fendas) e troca sozinho quando chegam.
//
//  O material é um MeshStandardMaterial com um pedaço de shader:
//   - CHÃO (planos): barro seco rachado em 3 escalas (3 m, 40 m, 275 m)
//     + manchas de areia solta com ondulações + leito seco de rio;
//   - ROCHA (encostas): projeção nos 3 eixos, camadas de estratos
//     coloridas pela ALTURA (ferrugem, ocre, creme...), degraus;
//   - mistura por inclinação (rocha onde a normal sai do prumo);
//   - relevo (fendas, ranhuras) por bump calculado no shader: as
//     fendas pegam a luz rasante do sol baixo;
//   - lava só nas fendas das zonas baixas (brilha, passa de 1.0 no bloom).
//  A cor "regional" (areia, argila vermelha, basalto) vem dos vértices.
// =====================================================================

const TEXTURE_FORMAT = { wrap: THREE.RepeatWrapping, anisotropy: 8 };

function makeTexture(data, size) {
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.wrapS = texture.wrapT = TEXTURE_FORMAT.wrap;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = TEXTURE_FORMAT.anisotropy;
  texture.colorSpace = THREE.NoColorSpace; // dados, não cor
  texture.needsUpdate = true;
  return texture;
}

// Textura "neutra": relevo médio, tom médio, matiz neutro (sem fendas).
function neutralTexture() {
  const data = new Uint8Array([128, 190, 128, 255]);
  const texture = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.wrapS = texture.wrapT = TEXTURE_FORMAT.wrap;
  texture.needsUpdate = true;
  return texture;
}

let cache = null; // { ready, textures, listeners }

// Pede (uma vez) as texturas. Retorna { textures, whenReady(cb) }.
export function prepareAridTextures() {
  if (cache) return cache;
  cache = { ready: false, textures: null, listeners: [] };
  const finish = (result) => {
    cache.textures = {
      ground: makeTexture(result.ground.data, result.ground.size),
      rock: makeTexture(result.rock.data, result.rock.size),
      macro: makeTexture(result.macro.data, result.macro.size),
    };
    cache.ready = true;
    for (const listener of cache.listeners) listener(cache.textures);
    cache.listeners = [];
  };
  const generateHere = () => {
    finish({ ground: generateGroundData(1024), rock: generateRockData(1024), macro: generateMacroData(512) });
  };
  try {
    const worker = new Worker(new URL('./aridWorker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (event) => {
      worker.terminate();
      finish(event.data);
    };
    worker.onerror = (error) => {
      console.warn('Worker das texturas áridas falhou; gerando na hora.', error.message);
      worker.terminate();
      if (!cache.ready) generateHere();
    };
  } catch (error) {
    console.warn('Sem Web Worker; gerando as texturas áridas na hora.', error);
    generateHere();
  }
  return cache;
}

const VERTEX_DECLARATIONS = /* glsl */ `
  attribute vec4 zone;      // x: lava, y: chão batido da base, z: cinza do alto, w: leito seco
  varying vec3 vWP;
  varying vec3 vWN;
  varying vec4 vZone;
`;

const FRAGMENT_DECLARATIONS = /* glsl */ `
  uniform sampler2D uGround;
  uniform sampler2D uRock;
  uniform sampler2D uMacro;
  varying vec3 vWP;
  varying vec3 vWN;
  varying vec4 vZone;
  float tHeight;      // relevo (metros) para o bump
  float tRough;
  vec3 tLava;

  float hash11(float p) {
    p = fract(p * 0.1031);
    p *= p + 33.33;
    p *= p + p;
    return fract(p);
  }
  // Camadas de rocha sedimentar (cores em sRGB, convertidas para linear).
  vec3 strataColor(float id) {
    float t = hash11(id);
    vec3 c = vec3(0.60, 0.33, 0.22);                    // ferrugem
    c = mix(c, vec3(0.80, 0.60, 0.38), step(0.20, t));  // ocre
    c = mix(c, vec3(0.86, 0.76, 0.60), step(0.45, t));  // creme
    c = mix(c, vec3(0.55, 0.42, 0.40), step(0.65, t));  // cinza arroxeado
    c = mix(c, vec3(0.38, 0.27, 0.22), step(0.85, t));  // marrom escuro
    return pow(c, vec3(2.2));
  }
`;

const COLOR_CHUNK = /* glsl */ `
  vec3 wn = normalize(vWN);
  float slope = 1.0 - wn.y;
  float rockMix = smoothstep(0.17, 0.36, slope);
  float viewDist = length(vViewPosition);
  float nearFade = 1.0 - smoothstep(25.0, 200.0, viewDist);
  float farFade = 1.0 - smoothstep(500.0, 2200.0, viewDist);
  float rockFade = 1.0 - smoothstep(180.0, 1100.0, viewDist);

  vec3 mac = texture2D(uMacro, vWP.xz / 2200.0).rgb;
  vec3 mac2 = texture2D(uMacro, vWP.xz / 700.0 + 0.31).rgb;

  // ---------- CHÃO: 3 escalas da mesma textura de barro rachado
  vec3 g1 = texture2D(uGround, vWP.xz / 42.0).rgb;
  vec3 g2 = texture2D(uGround, vec2(vWP.x * 0.8 + vWP.z * 0.6, vWP.z * 0.8 - vWP.x * 0.6) / 275.0 + 0.37).rgb;
  vec3 g3 = texture2D(uGround, vWP.xz / 7.0 + 0.11).rgb;

  float sand = clamp(mac.g * 0.9 + vZone.w * 0.9, 0.0, 1.0);
  float padK = vZone.y;
  float crackK = (1.0 - 0.8 * sand) * (1.0 - 0.6 * padK);
  float ripple = 0.5 + 0.5 * sin(dot(vWP.xz, vec2(0.93, 0.36)) * 0.55 + g2.r * 5.0 + mac2.r * 8.0);
  float hG = (g1.r * 0.7 + g2.r * 1.6 + g3.r * 0.12 * nearFade) * crackK + ripple * 0.16 * sand;

  float toneG = (g1.g / 0.74) * mix(1.0, g2.g / 0.74, 0.5) * mix(1.0, g3.g / 0.74, 0.4 * nearFade);
  toneG = mix(toneG, 1.0 + (ripple - 0.5) * 0.12 + (g3.g - 0.74) * 0.3, sand * 0.7);
  float shift = (g1.b + (g2.b - 0.5) * 0.6 - 0.5);
  vec3 hueMul = vec3(1.0 + shift * 0.35, 1.0, 1.0 - shift * 0.45);
  float macroTone = (0.8 + 0.45 * mac.r) * (0.9 + 0.2 * mac2.r);
  vec3 tint = vColor.rgb;
  vec3 groundCol = tint * toneG * hueMul * macroTone;
  groundCol *= mix(vec3(1.0), vec3(1.12, 0.92, 0.80), mac.b * 0.6);
  vec3 sandCol = pow(vec3(0.84, 0.70, 0.50), vec3(2.2)) * (0.92 + 0.16 * g3.g) * (0.85 + 0.3 * mac.r);
  groundCol = mix(groundCol, sandCol, sand * 0.5);

  // ---------- ROCHA: 3 projeções + estratos por altura
  vec3 aw = pow(abs(wn), vec3(5.0));
  aw /= (aw.x + aw.y + aw.z);
  vec3 rx = texture2D(uRock, vWP.zy / 31.0).rgb;
  vec3 ry = texture2D(uRock, vWP.xz / 31.0 + 0.5).rgb;
  vec3 rz = texture2D(uRock, vWP.xy / 31.0 + 0.23).rgb;
  vec3 rk = rx * aw.x + ry * aw.y + rz * aw.z;
  float hR = rk.r * 1.5;
  float yy = vWP.y + (rk.r - 0.5) * 4.0 + (mac2.r - 0.5) * 30.0 + sin(vWP.x * 0.01 + vWP.z * 0.013) * 6.0;
  float band = yy / 7.0;
  float bid = floor(band);
  float bf = fract(band);
  vec3 strat = strataColor(bid);
  strat *= 0.78 + 0.22 * smoothstep(0.0, 0.35, bf);
  hR += (0.5 - 0.5 * cos(6.2831 * bf)) * 0.9 * (0.5 + hash11(bid));
  float rockTone = rk.g / 0.62;
  vec3 rockCol = strat * rockTone * (1.0 + (rk.b - 0.5) * 0.25) * (0.85 + 0.3 * mac.r);
  rockCol *= 0.7 + 0.3 * smoothstep(0.1, 0.7, rk.r);
  rockCol = mix(rockCol, tint * 1.1 * rockTone, 0.22);
  rockCol = mix(rockCol, pow(vec3(0.72, 0.62, 0.55), vec3(2.2)) * rockTone, vZone.z * 0.7);

  // ---------- mistura
  vec3 albedo = mix(groundCol, rockCol, rockMix);
  tHeight = mix(hG * farFade, hR * rockFade, rockMix);
  tRough = mix(0.97, 0.9, rockMix);

  // ---------- lava: só nas fendas das zonas baixas
  float lavaZone = vZone.x * (1.0 - rockMix);
  float crackG = max(1.0 - smoothstep(0.05, 0.38, g1.r), 0.7 * (1.0 - smoothstep(0.05, 0.3, g2.r)));
  float lava = clamp(smoothstep(0.62, 0.9, lavaZone) * (0.45 + 0.55 * crackG) + smoothstep(0.2, 0.55, lavaZone) * crackG, 0.0, 1.0);
  albedo = mix(albedo, vec3(0.045, 0.034, 0.03) * (0.6 + g1.g), smoothstep(0.1, 0.5, lavaZone));
  tLava = vec3(2.1, 0.5, 0.08) * lava * (0.7 + 0.6 * g2.g);
  tHeight = mix(tHeight, 0.25, smoothstep(0.62, 0.9, lavaZone));

  diffuseColor.rgb = albedo;
`;

const NORMAL_CHUNK = /* glsl */ `
  {
    // Bump em metros: o relevo (tHeight) vira inclinação da normal.
    vec2 dh = vec2(dFdx(tHeight), dFdy(tHeight));
    vec3 sx = dFdx(-vViewPosition);
    vec3 sy = dFdy(-vViewPosition);
    vec3 r1 = cross(sy, normal);
    vec3 r2 = cross(normal, sx);
    float det = dot(sx, r1);
    vec3 grad = sign(det * faceDirection) * (dh.x * r1 + dh.y * r2);
    normal = normalize(abs(det) * normal - grad);
  }
`;

// Cria o material do terreno. As texturas entram agora (neutras) ou
// quando o worker terminar (setTextures).
export function createAridTerrainMaterial() {
  const uniforms = {
    uGround: { value: neutralTexture() },
    uRock: { value: neutralTexture() },
    uMacro: { value: neutralTexture() },
  };
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERTEX_DECLARATIONS)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vWP = position; vWN = normal; vZone = zone;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAGMENT_DECLARATIONS)
      .replace('#include <color_fragment>', COLOR_CHUNK)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = tRough;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + NORMAL_CHUNK)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += tLava;');
  };
  material.customProgramCacheKey = () => 'arid-terrain-v1';

  const apply = (textures) => {
    uniforms.uGround.value = textures.ground;
    uniforms.uRock.value = textures.rock;
    uniforms.uMacro.value = textures.macro;
  };
  const request = prepareAridTextures();
  if (request.ready) apply(request.textures);
  else request.listeners.push(apply);
  return material;
}
