import * as THREE from 'three';

// =====================================================================
//  Naves "placeholder" geradas por código, em estilo low-poly.
//
//  Cada função monta um THREE.Group com:
//   - as peças visuais (fuselagem, asas, cabine, motores)
//   - "sockets": objetos vazios nomeados muzzle_* (canos das armas) e
//     engine_* (bocais dos motores). A lógica do jogo procura esses nomes,
//     então um .glb futuro só precisa ter vazios com os mesmos nomes.
//
//  Orientação: nariz para -Z, cima +Y, direita +X (ver AssetRegistry.js).
//  flatShading: true dá o visual facetado "low-poly".
// =====================================================================

// ---------- utilitários de montagem ----------

function material(color, options = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    flatShading: true,
    metalness: options.metalness ?? 0.35,
    roughness: options.roughness ?? 0.55,
    emissive: options.emissive ?? 0x000000,
    emissiveIntensity: options.emissiveIntensity ?? 1,
  });
}

// Cria um mesh e já posiciona. Retorna o mesh para ajustes extras.
function addPart(group, geometry, mat, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.position.set(x, y, z);
  group.add(mesh);
  return mesh;
}

// Cone apontando para a frente (-Z). ConeGeometry nasce apontando para
// +Y; girar -90° no eixo X leva +Y para -Z.
function noseCone(radius, length, sides) {
  const geometry = new THREE.ConeGeometry(radius, length, sides);
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

// Cilindro deitado ao longo do eixo Z (para fuselagens e motores).
function tube(radiusFront, radiusBack, length, sides) {
  const geometry = new THREE.CylinderGeometry(radiusFront, radiusBack, length, sides);
  geometry.rotateX(-Math.PI / 2); // topo (radiusFront) passa a apontar para -Z
  return geometry;
}

// Asa trapezoidal extrudada. side = +1 (direita) ou -1 (esquerda).
//   span      -> envergadura (comprimento lateral)
//   rootChord -> largura da asa junto ao corpo
//   tipChord  -> largura na ponta
//   sweep     -> quanto a ponta vai para trás (negativo = asa "invertida")
function wing(side, span, rootChord, tipChord, sweep, thickness) {
  // Desenhamos no plano XY (x = lateral, y = para trás) e depois giramos
  // para o plano XZ. A ExtrudeGeometry corrige a ordem dos pontos
  // sozinha, então a asa esquerda é só a direita com x negativo.
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(side * span, sweep);
  shape.lineTo(side * span, sweep + tipChord);
  shape.lineTo(0, rootChord);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
  geometry.rotateX(Math.PI / 2); // y do desenho vira +Z (para trás)
  geometry.translate(0, thickness / 2, 0); // centraliza a espessura
  return geometry;
}

// Ponto vazio nomeado (socket).
function socket(group, name, x, y, z) {
  const obj = new THREE.Object3D();
  obj.name = name;
  obj.position.set(x, y, z);
  group.add(obj);
  return obj;
}

// ---------- naves do jogador ----------

// Vespa: interceptador fino e comprido, amarelo e preto, um motor.
export function buildVespa() {
  const g = new THREE.Group();
  const yellow = material(0xf2c230);
  const dark = material(0x22252b, { metalness: 0.6 });
  const glass = material(0x66e0ff, { emissive: 0x1a6080, metalness: 0.1, roughness: 0.2 });

  addPart(g, noseCone(0.8, 4.5, 6), yellow, 0, 0, -4.2);
  addPart(g, tube(0.8, 1.0, 4.5, 6), dark, 0, 0, -0.2);
  addPart(g, tube(1.0, 0.75, 1.6, 6), yellow, 0, 0, 2.8);
  const cockpit = addPart(g, new THREE.OctahedronGeometry(0.65, 0), glass, 0, 0.65, -2.4);
  cockpit.scale.set(0.9, 0.7, 2.0);

  addPart(g, wing(1, 3.6, 2.8, 0.9, 1.9, 0.18), yellow, 0.6, 0, -0.2);
  addPart(g, wing(-1, 3.6, 2.8, 0.9, 1.9, 0.18), yellow, -0.6, 0, -0.2);
  // Pequenas aletas verticais nas pontas das asas.
  addPart(g, new THREE.BoxGeometry(0.12, 0.9, 0.9), dark, 4.15, 0.35, 2.1);
  addPart(g, new THREE.BoxGeometry(0.12, 0.9, 0.9), dark, -4.15, 0.35, 2.1);

  socket(g, 'muzzle_L', -1.6, -0.1, -1.5);
  socket(g, 'muzzle_R', 1.6, -0.1, -1.5);
  socket(g, 'engine_0', 0, 0, 3.7);
  g.userData.engineColor = 0x66ccff;
  g.userData.engineSize = 0.75;
  return g;
}

// Falcão: caça equilibrado, azul e branco, dois motores.
export function buildFalcao() {
  const g = new THREE.Group();
  const white = material(0xe8ecf2);
  const blue = material(0x2f6fe0);
  const dark = material(0x2a2e36, { metalness: 0.6 });
  const glass = material(0x66e0ff, { emissive: 0x1a6080, metalness: 0.1, roughness: 0.2 });

  addPart(g, noseCone(1.0, 3.5, 6), white, 0, 0, -4.0);
  addPart(g, new THREE.BoxGeometry(2.0, 1.2, 4.6), blue, 0, 0, 0);
  const cockpit = addPart(g, new THREE.OctahedronGeometry(0.75, 0), glass, 0, 0.75, -1.6);
  cockpit.scale.set(1, 0.7, 1.8);

  addPart(g, wing(1, 4.2, 3.2, 1.2, 1.6, 0.22), white, 1.0, 0, -0.6);
  addPart(g, wing(-1, 4.2, 3.2, 1.2, 1.6, 0.22), white, -1.0, 0, -0.6);
  // Faixas azuis nas asas (só uma caixa fina por cima).
  addPart(g, new THREE.BoxGeometry(2.4, 0.25, 0.5), blue, 2.6, 0.05, 0.6);
  addPart(g, new THREE.BoxGeometry(2.4, 0.25, 0.5), blue, -2.6, 0.05, 0.6);

  addPart(g, tube(0.55, 0.65, 2.4, 8), dark, 0.75, 0, 2.9);
  addPart(g, tube(0.55, 0.65, 2.4, 8), dark, -0.75, 0, 2.9);
  addPart(g, new THREE.BoxGeometry(0.15, 1.4, 1.6), blue, 0, 1.0, 2.2);

  socket(g, 'muzzle_L', -2.4, 0, -1.4);
  socket(g, 'muzzle_R', 2.4, 0, -1.4);
  socket(g, 'engine_0', 0.75, 0, 4.15);
  socket(g, 'engine_1', -0.75, 0, 4.15);
  g.userData.engineColor = 0x5aa8ff;
  g.userData.engineSize = 0.6;
  return g;
}

// Bastião: caça pesado, quadrado, verde-oliva e cinza, motores grandes.
export function buildBastiao() {
  const g = new THREE.Group();
  const green = material(0x5f7a3a);
  const gray = material(0x7d838c, { metalness: 0.5 });
  const dark = material(0x25282d, { metalness: 0.6 });
  const glass = material(0xffb347, { emissive: 0x804010, metalness: 0.1, roughness: 0.2 });

  addPart(g, new THREE.BoxGeometry(2.8, 1.8, 6.0), green, 0, 0, 0);
  addPart(g, noseCone(1.5, 2.2, 4), gray, 0, -0.1, -4.0).rotation.z = Math.PI / 4;
  const cockpit = addPart(g, new THREE.BoxGeometry(1.4, 0.6, 1.6), glass, 0, 1.15, -1.4);
  cockpit.rotation.x = -0.15;

  // Asas curtas e grossas com "pods" de arma nas pontas.
  addPart(g, wing(1, 2.6, 3.4, 2.2, 0.8, 0.4), gray, 1.4, -0.2, -0.5);
  addPart(g, wing(-1, 2.6, 3.4, 2.2, 0.8, 0.4), gray, -1.4, -0.2, -0.5);
  addPart(g, new THREE.BoxGeometry(0.7, 0.7, 3.2), dark, 4.0, -0.2, 0.2);
  addPart(g, new THREE.BoxGeometry(0.7, 0.7, 3.2), dark, -4.0, -0.2, 0.2);

  addPart(g, tube(0.85, 1.0, 2.6, 8), dark, 1.0, 0, 4.0);
  addPart(g, tube(0.85, 1.0, 2.6, 8), dark, -1.0, 0, 4.0);
  addPart(g, new THREE.BoxGeometry(0.2, 1.6, 1.8), green, 1.6, 1.2, 2.4);
  addPart(g, new THREE.BoxGeometry(0.2, 1.6, 1.8), green, -1.6, 1.2, 2.4);

  socket(g, 'muzzle_L', -4.0, -0.2, -1.6);
  socket(g, 'muzzle_R', 4.0, -0.2, -1.6);
  socket(g, 'engine_0', 1.0, 0, 5.35);
  socket(g, 'engine_1', -1.0, 0, 5.35);
  g.userData.engineColor = 0xffa040;
  g.userData.engineSize = 0.95;
  return g;
}

// ---------- inimigos ----------

// Caça pirata: vermelho e grafite, asas invertidas (para frente).
export function buildPirateFighter() {
  const g = new THREE.Group();
  const red = material(0xc0282d);
  const dark = material(0x2b2b30, { metalness: 0.6 });
  const glass = material(0xff6040, { emissive: 0x802010, metalness: 0.1, roughness: 0.2 });

  addPart(g, noseCone(0.9, 3.2, 5), dark, 0, 0, -3.2);
  addPart(g, tube(0.9, 1.1, 3.6, 5), red, 0, 0, 0.2);
  const cockpit = addPart(g, new THREE.OctahedronGeometry(0.6, 0), glass, 0, 0.6, -1.0);
  cockpit.scale.set(1, 0.6, 1.6);

  // sweep negativo = ponta da asa à frente da raiz (asa "invertida").
  addPart(g, wing(1, 3.4, 2.6, 1.2, -1.3, 0.2), red, 0.8, 0, 0.6);
  addPart(g, wing(-1, 3.4, 2.6, 1.2, -1.3, 0.2), red, -0.8, 0, 0.6);
  addPart(g, new THREE.BoxGeometry(0.15, 1.2, 1.2), dark, 0, 0.9, 1.6);

  socket(g, 'muzzle_L', -1.2, 0, -1.6);
  socket(g, 'muzzle_R', 1.2, 0, -1.6);
  socket(g, 'engine_0', 0, 0, 2.1);
  g.userData.engineColor = 0xff5030;
  g.userData.engineSize = 0.7;
  return g;
}

// Ás pirata: maior, roxo escuro com detalhes magenta e aletas altas.
// (Reserva do Corvo, que agora tem modelo do Blender.)
export function buildPirateAce(palette = ACE_PALETTES.corvo) {
  const g = new THREE.Group();
  const purple = material(palette.body);
  const magenta = material(palette.accent, { emissive: palette.accentGlow });
  const dark = material(0x1c1c22, { metalness: 0.7 });
  const glass = material(palette.glass, { emissive: palette.glassGlow, metalness: 0.1, roughness: 0.2 });

  addPart(g, noseCone(1.1, 4.5, 5), purple, 0, 0, -4.3);
  addPart(g, tube(1.1, 1.4, 4.4, 5), dark, 0, 0, 0.2);
  const cockpit = addPart(g, new THREE.OctahedronGeometry(0.7, 0), glass, 0, 0.75, -1.8);
  cockpit.scale.set(1, 0.6, 2.0);

  addPart(g, wing(1, 4.8, 3.6, 0.8, -0.6, 0.25), purple, 1.0, 0, 0.0);
  addPart(g, wing(-1, 4.8, 3.6, 0.8, -0.6, 0.25), purple, -1.0, 0, 0.0);
  addPart(g, new THREE.BoxGeometry(3.6, 0.3, 0.4), magenta, 2.8, 0.1, 1.2);
  addPart(g, new THREE.BoxGeometry(3.6, 0.3, 0.4), magenta, -2.8, 0.1, 1.2);
  // Aletas altas inclinadas (silhueta ameaçadora, fácil de reconhecer).
  addPart(g, new THREE.BoxGeometry(0.18, 2.2, 1.8), magenta, 0.8, 1.2, 1.8).rotation.z = -0.35;
  addPart(g, new THREE.BoxGeometry(0.18, 2.2, 1.8), magenta, -0.8, 1.2, 1.8).rotation.z = 0.35;
  addPart(g, tube(0.6, 0.7, 1.6, 6), dark, 0.7, 0, 2.9);
  addPart(g, tube(0.6, 0.7, 1.6, 6), dark, -0.7, 0, 2.9);

  socket(g, 'muzzle_L', -1.6, 0, -2.0);
  socket(g, 'muzzle_R', 1.6, 0, -2.0);
  socket(g, 'engine_0', 0.7, 0, 3.75);
  socket(g, 'engine_1', -0.7, 0, 3.75);
  g.userData.engineColor = palette.engine;
  g.userData.engineSize = 0.65;
  return g;
}

const ACE_PALETTES = {
  corvo: { body: 0x3a1d52, accent: 0xd02090, accentGlow: 0x400020, glass: 0xff40d0, glassGlow: 0x801060, engine: 0xff40d0 },
  // Gralha (gralha-azul): azul-cobalto com motores azuis, como na arte
  // conceitual do usuário, até ela ganhar o modelo do Blender.
  gralha: { body: 0x1a2f7a, accent: 0x3a7cff, accentGlow: 0x0a2060, glass: 0xff4040, glassGlow: 0x801010, engine: 0x4aa0ff },
};

export function buildPirateAceGralha() {
  return buildPirateAce(ACE_PALETTES.gralha);
}

// Drone pirata (mineração), ~3,5 m. Decisão do usuário: os inimigos
// importantes ele modela no Blender; o drone fica feito por código.
// Segue o estilo da facção pirata combinado para as artes conceituais:
// casco cinza-chumbo remendado com chapas desencontradas, faixas
// vermelho-ferrugem, avisos amarelos, motores vermelho-laranja. Sem
// cabine (não é tripulado): um núcleo arredondado com um único OLHO
// vermelho na frente, dois canhões curtos e quatro propulsores em X.
// Silhueta bem diferente dos caças: de longe se vê que é ameaça menor.
export function buildPirateDrone() {
  const g = new THREE.Group();
  const hull = material(0x5d636d, { metalness: 0.45, roughness: 0.5 });
  const dark = material(0x2b2e34, { metalness: 0.6, roughness: 0.5 });
  const rust = material(0xa3361f, { metalness: 0.25, roughness: 0.75 });
  const hazard = material(0xd9a520, { metalness: 0.2, roughness: 0.6 });
  // Chapa de remendo: outro tom de metal (peça de sucata de outra nave).
  const patch = material(0x6e675c, { metalness: 0.5, roughness: 0.65 });
  const eyeMaterial = material(0xff3020, { emissive: 0xff2010, emissiveIntensity: 2.2 });

  // --- Núcleo: esfera facetada, um pouco achatada e alongada ---
  const core = addPart(g, new THREE.IcosahedronGeometry(1.15, 1), hull, 0, 0, 0);
  core.scale.set(1.1, 0.85, 1.15);
  // Cinta de blindagem em volta (vermelho-ferrugem), a "cara" da facção.
  addPart(g, tube(1.28, 1.28, 0.42, 10), rust, 0, 0, 0.1).scale.y = 0.78;
  // Corcova de trás (onde ficariam bateria e processador).
  addPart(g, tube(0.85, 0.6, 0.7, 8), dark, 0, 0.05, 1.25);

  // --- Olho: capuz escuro + lente vermelha que pulsa + aro amarelo ---
  addPart(g, tube(0.62, 0.72, 0.55, 8), dark, 0, 0.05, -1.05);
  const eye = addPart(g, new THREE.IcosahedronGeometry(0.42, 1), eyeMaterial, 0, 0.05, -1.3);
  eye.scale.z = 0.6;
  addPart(g, new THREE.TorusGeometry(0.56, 0.07, 6, 12), hazard, 0, 0.05, -1.34);
  // Viseira por cima do olho (dá "sobrancelha": parece mal-encarado).
  const visor = addPart(g, new THREE.BoxGeometry(1.3, 0.12, 0.6), dark, 0, 0.62, -1.15);
  visor.rotation.x = 0.35;
  // A lente pulsa devagar, como um sensor varrendo. onBeforeRender roda
  // só quando o drone é desenhado (cada drone tem seu próprio material).
  const pulsePhase = Math.random() * Math.PI * 2;
  eye.onBeforeRender = () => {
    const t = performance.now() * 0.004 + pulsePhase;
    eyeMaterial.emissiveIntensity = 1.7 + Math.sin(t) * 0.6;
  };

  // --- Chapas remendadas e detalhes de sucata (assimétricos) ---
  const plateA = addPart(g, new THREE.BoxGeometry(0.9, 0.08, 0.8), patch, 0.35, 0.95, -0.25);
  plateA.rotation.set(0.12, 0.2, -0.18);
  const plateB = addPart(g, new THREE.BoxGeometry(0.6, 0.08, 0.7), rust, -0.5, 0.9, 0.45);
  plateB.rotation.set(-0.1, -0.3, 0.22);
  const plateC = addPart(g, new THREE.BoxGeometry(0.08, 0.6, 0.75), patch, -1.27, -0.05, -0.35);
  plateC.rotation.y = 0.12;
  // Faixa de aviso em "V" no topo, apontando para a frente.
  for (const side of [1, -1]) {
    const chevron = addPart(g, new THREE.BoxGeometry(0.14, 0.06, 0.75), hazard, side * 0.22, 1.0, 0.25);
    chevron.rotation.set(-0.08, side * 0.55, 0);
  }
  // Antena torta de um lado só (perfil assimétrico, "gambiarra" pirata).
  const antenna = addPart(g, new THREE.CylinderGeometry(0.03, 0.04, 1.1, 4), dark, 0.55, 1.35, 0.6);
  antenna.rotation.set(0.35, 0, -0.25);
  addPart(g, new THREE.OctahedronGeometry(0.08, 0), rust, 0.69, 1.85, 0.79);
  // Cano exposto contornando a lateral direita.
  const pipe = addPart(g, tube(0.08, 0.08, 1.6, 5), dark, 1.05, -0.45, 0.2);
  pipe.rotation.y = 0.15;

  // --- Dois canhões curtos sob o "queixo" ---
  for (const side of [1, -1]) {
    addPart(g, new THREE.BoxGeometry(0.42, 0.38, 0.9), dark, side * 0.78, -0.6, -0.65);
    addPart(g, new THREE.BoxGeometry(0.44, 0.1, 0.3), hazard, side * 0.78, -0.4, -0.85);
    addPart(g, tube(0.11, 0.14, 0.75, 6), hull, side * 0.78, -0.62, -1.4);
  }

  // --- Quatro propulsores em X, em braços curtos ---
  const thrusters = [[1, 1], [-1, 1], [1, -1], [-1, -1]];
  thrusters.forEach(([x, y], i) => {
    const px = x * 1.45;
    const py = y * 0.72;
    const arm = addPart(g, new THREE.BoxGeometry(0.75, 0.2, 0.4), dark, x * 1.05, y * 0.52, 0.55);
    arm.rotation.z = Math.atan2(py, px);
    addPart(g, tube(0.26, 0.34, 0.85, 8), hull, px, py, 0.65);
    // Bocal escuro e um anel ferrugem na ponta da frente do propulsor.
    addPart(g, tube(0.34, 0.3, 0.2, 8), dark, px, py, 1.15);
    addPart(g, tube(0.28, 0.28, 0.12, 8), rust, px, py, 0.22);
    socket(g, `engine_${i}`, px, py, 1.27);
  });

  socket(g, 'muzzle_L', -0.78, -0.62, -1.8);
  socket(g, 'muzzle_R', 0.78, -0.62, -1.8);
  g.userData.engineColor = 0xff5a28;
  g.userData.engineSize = 0.26;
  return g;
}

// Bombardeiro pirata (Fase 4): largo, pesado, verde-oliva com faixas
// vermelhas e um "porão" de torpedos embaixo. Silhueta bem diferente do
// caça para o jogador saber, de longe, quem vai atrás da estrutura.
export function buildPirateBomber() {
  const g = new THREE.Group();
  const olive = material(0x4a5230);
  const red = material(0xc0282d);
  const dark = material(0x23252a, { metalness: 0.6 });
  const glass = material(0xffa040, { emissive: 0x803010, metalness: 0.1, roughness: 0.2 });

  addPart(g, noseCone(1.4, 3.0, 6), dark, 0, 0, -4.4);
  addPart(g, tube(1.4, 1.7, 5.6, 6), olive, 0, 0, -0.2);
  addPart(g, tube(1.7, 1.2, 2.0, 6), dark, 0, 0, 3.5);
  const cockpit = addPart(g, new THREE.OctahedronGeometry(0.8, 0), glass, 0, 1.0, -2.6);
  cockpit.scale.set(1.1, 0.6, 1.6);
  // Porão de torpedos (caixa sob a fuselagem).
  addPart(g, new THREE.BoxGeometry(1.6, 0.9, 4.0), dark, 0, -1.4, 0.2);

  // Asas retas e largas, com faixas vermelhas.
  addPart(g, wing(1, 5.6, 3.2, 1.8, 0.8, 0.3), olive, 1.2, 0, -0.6);
  addPart(g, wing(-1, 5.6, 3.2, 1.8, 0.8, 0.3), olive, -1.2, 0, -0.6);
  addPart(g, new THREE.BoxGeometry(4.2, 0.34, 0.45), red, 3.6, 0.05, 0.6);
  addPart(g, new THREE.BoxGeometry(4.2, 0.34, 0.45), red, -3.6, 0.05, 0.6);
  // Dois motores nas asas.
  addPart(g, tube(0.7, 0.8, 2.4, 6), dark, 3.0, -0.3, 1.4);
  addPart(g, tube(0.7, 0.8, 2.4, 6), dark, -3.0, -0.3, 1.4);
  addPart(g, new THREE.BoxGeometry(0.2, 1.6, 1.6), red, 0, 1.3, 3.2);

  socket(g, 'muzzle_L', -0.6, -1.6, -2.0);
  socket(g, 'muzzle_R', 0.6, -1.6, -2.0);
  socket(g, 'engine_0', 3.0, -0.3, 2.6);
  socket(g, 'engine_1', -3.0, -0.3, 2.6);
  socket(g, 'engine_2', 0, 0, 4.5);
  g.userData.engineColor = 0xff7030;
  g.userData.engineSize = 0.7;
  return g;
}
