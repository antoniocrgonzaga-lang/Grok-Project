import * as THREE from 'three';
import { AsteroidField } from '../systems/asteroids.js';
import { createSpaceSky } from './spaceSky.js';
import { criarLenteGravitacional } from './lenteGravitacional.js';

// =====================================================================
//  Ambiente "órbita do planeta": espaço sem gravidade, planeta grande ao
//  fundo, sol, campo de estrelas, poeira espacial e rochas à deriva.
//  Tudo gerado por código (sem texturas externas).
// =====================================================================

const ARENA_RADIUS = 1300;

// Planetas ao fundo (feitos pelo usuário no Blender), por "backdrop" da
// missão: 'volcanic' (padrão) = o planeta da base; 'gasGiant' = o gigante
// gasoso com anéis de cristal (Fase 4). Sem o .glb, usa o planeta
// procedural de createPlanet().
const BACKDROPS = {
  volcanic: 'planet_volcanic',
  gasGiant: 'planet_gas_giant',
  moon: 'planet_moon_rock', // Lua Rochosa em Crescente (missão m07_lua)
  blackHole: 'planet_black_hole', // Buraco Negro (missão m08_buraco_negro)
};
export function orbitModels(backdrop = 'volcanic') {
  return [BACKDROPS[backdrop] || BACKDROPS.volcanic];
}
const PLANET_POSITION = new THREE.Vector3(-2500, -9500, -14000);
const SUN_DIRECTION = new THREE.Vector3(0.8, 0.45, -0.4).normalize();

// Lua Rochosa em Crescente: a lua fica à frente do jogador (ele nasce
// olhando para -Z) e o sol ~67° ao lado dela, quase "atrás": só uma fatia
// do lado direito fica iluminada (fase crescente, ~30% do disco), como na
// prévia do usuário. O sol do cenário inteiro muda junto, para as naves
// serem iluminadas do mesmo lado que a lua.
const MOON_DIRECTION = new THREE.Vector3(-0.33, 0.14, -0.93).normalize();
const MOON_DISTANCE = 21000;
const MOON_SUN_DIRECTION = new THREE.Vector3(0.71, 0.4, -0.61).normalize(); // ~67° da lua: ~30% acesa

export function placeMoon(moon) {
  moon.position.copy(MOON_DIRECTION).multiplyScalar(MOON_DISTANCE);
  moon.lookAt(0, 0, 0);
  moon.rotateY(0.6); // mostra uma face mais craterada no terminador
  // Iluminação própria da lua (só no material dela): com as luzes da cena,
  // a luz ambiente (hemisfério) acendia o disco inteiro e o crescente
  // sumia. Aqui a cor vem só do sol (normal com o relevo do arquivo · direção
  // do sol), mais um "brilho da Terra" bem fraco no lado escuro.
  moon.traverse((obj) => {
    if (!obj.isMesh) return;
    const material = obj.material;
    if (material.userData.crescentPatched) return;
    material.userData.crescentPatched = true;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.moonSunDir = { value: MOON_SUN_DIRECTION.clone() };
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 moonSunDir;')
        .replace(
          '#include <lights_fragment_end>',
          [
            '#include <lights_fragment_end>',
            '{',
            '  vec3 sunView = normalize((viewMatrix * vec4(moonSunDir, 0.0)).xyz);',
            '  float ndl = dot(normal, sunView);',
            // O relevo (normal map) dá o detalhe; a esfera lisa decide onde é dia,
            // para as bordas das crateras não acenderem longe, no lado escuro.
            '  float geo = dot(normalize(nonPerturbedNormal), sunView);',
            '  float lit = clamp(ndl, 0.0, 1.0) * smoothstep(-0.04, 0.16, geo);',
            '  reflectedLight.directDiffuse = diffuseColor.rgb * lit * 3.2;',
            '  reflectedLight.directSpecular = vec3(0.0);',
            '  reflectedLight.indirectDiffuse = diffuseColor.rgb * 0.035;',
            '  reflectedLight.indirectSpecular = vec3(0.0);',
            '}',
          ].join('\n'),
        );
    };
    material.customProgramCacheKey = () => 'moon-crescent';
    material.needsUpdate = true;
  });
  return moon;
}

// Buraco Negro (modelo do usuário no Blender, missão m08_buraco_negro):
// à frente do jogador, um pouco à direita e acima do horizonte, a ~22 km.
// O disco de acreção tem 24 km de ponta a ponta (AssetRegistry); o
// horizonte de eventos, ~6,8 km. A borda mais distante fica a ~34 km,
// dentro do "far" da câmera (40 km). Inclinado para o disco cruzar na frente
// do horizonte e o arco lenteado aparecer por cima, como no render
// "Buraco Negro - perspectiva.png". A "luz do sol" da fase vem do disco.
const BLACK_HOLE_DIRECTION = new THREE.Vector3(0.2, 0.1, -0.97).normalize();
const BLACK_HOLE_DISTANCE = 22000;
const BLACK_HOLE_LIGHT_DIRECTION = new THREE.Vector3(0.25, 0.3, -0.92).normalize();
// Brilho (cor do material unlit x textura): acima de 1 o bloom pega.
const BLACK_HOLE_GLOW = {
  'Disco • ondas de plasma': 1.35,
  'Anel • borda incandescente': 1.8,
  'Lente • correntes desviadas': 1.25,
};

export function placeBlackHole(model) {
  model.position.copy(BLACK_HOLE_DIRECTION).multiplyScalar(BLACK_HOLE_DISTANCE);
  model.lookAt(0, 0, 0); // +Z do arquivo virado para a arena
  model.rotateX(0.16); // a arena fica um pouco acima do plano do disco
  model.rotateZ(-0.14); // disco levemente inclinado, mais dramático
  model.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.frustumCulled = false; // a lente muda a escala dos planos a cada quadro
    const material = obj.material;
    const glow = BLACK_HOLE_GLOW[material.name];
    if (glow === undefined) {
      // Horizonte de eventos: preto absoluto, opaco, escreve profundidade
      // (esconde o disco e o arco que passam por trás dele).
      material.color.setRGB(0, 0, 0);
      obj.renderOrder = 0;
      return;
    }
    // Disco, anel de fótons e arco lenteado: brilho aditivo (luz sobre o
    // espaço, sem problema de ordem entre as camadas transparentes).
    // setScalar (e não multiplicar): o material é compartilhado com o
    // molde do AssetRegistry e a missão pode ser carregada de novo.
    material.color.setScalar(glow);
    material.blending = THREE.AdditiveBlending;
    material.depthWrite = false;
    material.transparent = true;
    obj.renderOrder = 1;
  });
  return model;
}

// Gigante gasoso: bem maior e mais longe que o planeta da base, com os
// anéis inclinados (como na prévia do usuário) e a borda acima do horizonte.
export function placeGasGiant(planet, position) {
  planet.position.copy(position);
  planet.lookAt(0, 0, 0); // a face +Z do arquivo virada para a arena
  planet.rotateZ(-0.38); // inclina o plano dos anéis
  planet.rotateX(0.22); // e mostra um pouco do "topo" deles
  return planet;
}

// renderer: o WebGLRenderer, para pintar o céu (Via Láctea e nebulosas)
// uma vez numa textura (ver spaceSky.js).
export function createOrbitEnvironment(scene3d, { assets, backdrop = 'volcanic', renderer } = {}) {
  const sunDirection =
    backdrop === 'moon' ? MOON_SUN_DIRECTION : backdrop === 'blackHole' ? BLACK_HOLE_LIGHT_DIRECTION : SUN_DIRECTION;

  // --- Luz ---
  // Hemisfério: luz ambiente com tom azulado em cima e quente embaixo
  // (simula o reflexo do planeta). Direcional: o sol.
  // Sol moderado: os cascos metálicos claros dos modelos do Blender
  // refletem muito; com o sol forte demais eles viram um clarão no bloom.
  scene3d.add(new THREE.HemisphereLight(0x6a7cff, 0x2a1a10, 0.9));
  // Buraco negro: luz laranja do disco de acreção, um pouco mais fraca.
  const sun = backdrop === 'blackHole' ? new THREE.DirectionalLight(0xffb27a, 1.35) : new THREE.DirectionalLight(0xfff0dd, 1.6);
  sun.position.copy(sunDirection).multiplyScalar(100);
  scene3d.add(sun);

  // Céu: Via Láctea, nebulosas e estrelas, com as cores do lugar (tons
  // quentes perto do planeta da base; azul e ciano perto do gigante gasoso).
  // Lua: a paleta 'grey' (neutra, com um toque azul e violeta, como a prévia).
  // Buraco negro: a paleta 'abyss' (azul quase preto, roxo e ciano discretos).
  const skyPreset =
    backdrop === 'gasGiant' ? 'gasGiant' : backdrop === 'moon' ? 'grey' : backdrop === 'blackHole' ? 'abyss' : 'volcanic';
  const sky = createSpaceSky(scene3d, renderer, skyPreset);
  scene3d.add(sky.group);

  let planet;
  let lens = null; // lente gravitacional (só no buraco negro)
  if (backdrop === 'blackHole' && assets && assets.has('planet_black_hole')) {
    planet = placeBlackHole(assets.get('planet_black_hole'));
    lens = criarLenteGravitacional(planet);
  } else if (backdrop === 'moon' && assets && assets.has('planet_moon_rock')) {
    planet = placeMoon(assets.get('planet_moon_rock'));
  } else if (backdrop === 'gasGiant' && assets && assets.has('planet_gas_giant')) {
    planet = placeGasGiant(assets.get('planet_gas_giant'), new THREE.Vector3(5000, -3500, -21000));
  } else if (assets && assets.has('planet_volcanic')) {
    planet = assets.get('planet_volcanic');
    planet.position.copy(PLANET_POSITION);
    // A face FRONTAL do modelo (a do render do usuário, com os vulcões
    // maiores) é o lado +Z do arquivo. O lookAt de um objeto comum aponta
    // o +Z para o alvo: assim a frente fica virada para a área de combate.
    // Sem rotação contínua: girando, a frente iria embora com o tempo.
    planet.lookAt(0, 0, 0);
  } else {
    planet = createPlanet();
  }
  scene3d.add(planet);

  // Disco do sol bem longe: só um ponto muito claro que o bloom espalha.
  const sunDisc = new THREE.Mesh(
    new THREE.SphereGeometry(500, 16, 12),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff2cc).multiplyScalar(6) }),
  );
  sunDisc.position.copy(sunDirection).multiplyScalar(25000);
  // No buraco negro não há sol à vista: a luz vem do disco.
  if (backdrop !== 'blackHole') sky.group.add(sunDisc); // filho do céu: acompanha a câmera, fica "no infinito"

  const dust = createSpaceDust();
  scene3d.add(dust.points);

  const obstacles = [];
  const asteroids = createDebrisField(scene3d, obstacles);

  return {
    flight: { turnMultiplier: 1, gripMultiplier: 1 },
    arenaRadius: ARENA_RADIUS,
    obstacles,
    asteroids, // quebráveis pelos tiros do jogador (FlightScene)
    playerSpawn: {
      position: new THREE.Vector3(0, 40, 700),
      lookAt: new THREE.Vector3(0, 0, 0),
    },
    update(dt, camera) {
      // Estrelas e sol "presos" à câmera: estão tão longe que não devem
      // mudar de lugar quando a nave anda (como no céu de verdade).
      sky.update(dt, camera);
      if (lens) lens.atualizar(camera, dt); // arco e anel virados para a câmera
      dust.update(camera);
      asteroids.update(dt);
    },
  };
}

// Planeta low-poly: cada face triangular recebe UMA cor (oceano, terra,
// montanha, gelo) calculada por um "ruído" simples de senos. O resultado
// é o visual facetado do estilo do jogo, sem nenhuma textura.
function createPlanet() {
  const radius = 9000;
  // Detalhe 30 ≈ 19 mil triângulos: suficiente para a silhueta ficar
  // redonda vista de longe e ainda barato.
  const geometry = new THREE.IcosahedronGeometry(radius, 30);
  const positions = geometry.attributes.position;
  const colors = new Float32Array(positions.count * 3);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const center = new THREE.Vector3();
  const color = new THREE.Color();

  const ocean = new THREE.Color(0x1d4f91);
  const shallow = new THREE.Color(0x2d7fb8);
  const land = new THREE.Color(0x3f7a3a);
  const desert = new THREE.Color(0xb59a5a);
  const mountain = new THREE.Color(0x6b5a4a);
  const ice = new THREE.Color(0xe8f0ff);

  // A geometria do icosaedro não é indexada: cada 3 vértices = 1 face.
  for (let i = 0; i < positions.count; i += 3) {
    a.fromBufferAttribute(positions, i);
    b.fromBufferAttribute(positions, i + 1);
    c.fromBufferAttribute(positions, i + 2);
    center.copy(a).add(b).add(c).divideScalar(3).normalize();

    const n = pseudoNoise(center.x * 3, center.y * 3, center.z * 3);
    const latitude = Math.abs(center.y);
    if (latitude > 0.82 + n * 0.08) color.copy(ice);
    else if (n < 0.0) color.copy(ocean);
    else if (n < 0.08) color.copy(shallow);
    else if (n < 0.35) color.copy(latitude < 0.3 ? desert : land);
    else color.copy(mountain);
    // Pequena variação por face para quebrar a uniformidade.
    color.offsetHSL(0, 0, (Math.random() - 0.5) * 0.04);

    for (let k = 0; k < 3; k++) colors.set([color.r, color.g, color.b], (i + k) * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const planet = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, metalness: 0 }),
  );
  planet.position.set(-2500, -9500, -14000);
  planet.rotation.z = 0.3;

  // Atmosfera: uma casca um pouco maior que brilha nas bordas (efeito
  // "fresnel": quanto mais de lado a superfície é vista, mais brilha).
  const atmosphere = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 1.035, 64, 48),
    new THREE.ShaderMaterial({
      uniforms: { glowColor: { value: new THREE.Color(0x4aa8ff) } },
      vertexShader: /* glsl */ `
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
          vNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-viewPosition.xyz);
          gl_Position = projectionMatrix * viewPosition;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 glowColor;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          float rim = 1.0 - max(dot(vNormal, vViewDir), 0.0);
          float intensity = pow(rim, 3.0) * 1.6;
          gl_FragColor = vec4(glowColor * intensity, intensity);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  planet.add(atmosphere);
  return planet;
}

// "Ruído" barato feito de senos: não é Perlin, mas gera continentes
// irregulares o bastante para um planeta visto de longe.
export function pseudoNoise(x, y, z) {
  return (
    Math.sin(x * 1.7 + Math.sin(y * 2.3)) * 0.5 +
    Math.sin(y * 2.9 + Math.sin(z * 1.3)) * 0.3 +
    Math.sin(z * 3.7 + Math.sin(x * 2.1)) * 0.2 +
    Math.sin((x + y + z) * 6.1) * 0.08
  );
}

// Poeira espacial: pontinhos perto da câmera. Sem referência próxima, no
// espaço não se percebe a velocidade; a poeira passando resolve isso.
// Os pontos vivem numa "caixa" que acompanha a câmera; quem sai por um
// lado reaparece do outro (módulo), então nunca acabam.
export function createSpaceDust() {
  const count = 700;
  const box = 500;
  const base = new Float32Array(count * 3);
  for (let i = 0; i < base.length; i++) base[i] = Math.random() * box;
  const positions = new Float32Array(count * 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const points = new THREE.Points(
    geometry,
    new THREE.PointsMaterial({ color: 0x8899bb, size: 0.6, transparent: true, opacity: 0.7, depthWrite: false }),
  );
  // A posição dos pontos é recalculada todo quadro; desligamos o "culling"
  // porque a caixa de contorno calculada uma vez ficaria errada.
  points.frustumCulled = false;

  return {
    points,
    update(camera) {
      const cx = camera.position.x;
      const cy = camera.position.y;
      const cz = camera.position.z;
      for (let i = 0; i < count; i++) {
        const k = i * 3;
        // ((v - c) mod box) mantém cada ponto dentro da caixa ao redor da câmera.
        positions[k] = cx + wrap(base[k] - cx, box) - box / 2;
        positions[k + 1] = cy + wrap(base[k + 1] - cy, box) - box / 2;
        positions[k + 2] = cz + wrap(base[k + 2] - cz, box) - box / 2;
      }
      geometry.attributes.position.needsUpdate = true;
    },
  };
}

function wrap(value, size) {
  return ((value % size) + size) % size;
}

// Campo de rochas e destroços: asteroides detalhados e quebráveis
// (systems/asteroids.js). Uma "fatia" achatada (mais larga que alta), com
// o centro da arena mais livre para o combate. As pequenas giram devagar.
function createDebrisField(scene3d, obstacles) {
  const count = 120;
  const sizes = [];
  for (let i = 0; i < count; i++) sizes.push(Math.random() < 0.15 ? 18 + Math.random() * 22 : 3 + Math.random() * 9);
  const big = sizes.filter((size) => size >= 14).length;
  const field = new AsteroidField(scene3d, { color: 0x857b70, obstacles, capacity: { big, small: count - big } });
  for (const size of sizes) {
    const dir = randomOnSphere();
    dir.y *= 0.35;
    const distance = 250 + Math.random() * (ARENA_RADIUS - 150);
    field.add({
      position: dir.normalize().multiplyScalar(distance),
      size,
      // Escala irregular nos 3 eixos: cada rocha com proporções próprias.
      scale: new THREE.Vector3(size * (0.75 + Math.random() * 0.5), size * (0.65 + Math.random() * 0.4), size * (0.75 + Math.random() * 0.5)),
      quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6)),
      spinSpeed: size < 14 ? 0.05 + Math.random() * 0.15 : 0,
    });
  }
  return field;
}

export function randomOnSphere() {
  const theta = Math.random() * Math.PI * 2;
  const z = Math.random() * 2 - 1;
  const r = Math.sqrt(1 - z * z);
  return new THREE.Vector3(r * Math.cos(theta), r * Math.sin(theta), z);
}
