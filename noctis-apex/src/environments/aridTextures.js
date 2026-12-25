// =====================================================================
//  Texturas procedurais do chão árido (Fase 4: atmosfera / cânions).
//
//  Tudo é gerado por código na 1ª vez que a missão abre (fica em cache
//  para as próximas): nada de arquivo de imagem, o jogo não ganha MB.
//  Cada textura é "ladrilhável" (as bordas se emendam), e o shader do
//  terreno (aridTerrain.js) a repete em várias escalas para esconder o
//  ladrilho. Os canais são DADOS, não cor (por isso sem cor sRGB):
//
//   - chão   (RGB) R = relevo (0 = fenda funda, 1 = placa de barro seco),
//                  G = tom (claro/escuro), B = matiz (frio/quente)
//   - rocha  (RGB) R = relevo (blocos fraturados), G = tom, B = matiz
//   - macro  (RGB) R = tom em escala de quilômetro, G = manchas de areia
//                  solta, B = poeira/ferrugem (varia o matiz de longe)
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

// Ruído de valor PERIÓDICO: uma grade P×P de números ao acaso, interpolada
// suave. Como a grade "dá a volta", a textura emenda nas bordas.
function makeLattice(period, seed) {
  const random = mulberry32(seed);
  const values = new Float32Array(period * period);
  for (let i = 0; i < values.length; i++) values[i] = random();
  return { period, values };
}

function sampleLattice(lattice, x, y) {
  const P = lattice.period;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  let fx = x - xi;
  let fy = y - yi;
  fx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  fy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const x0 = ((xi % P) + P) % P;
  const y0 = ((yi % P) + P) % P;
  const x1 = x0 + 1 === P ? 0 : x0 + 1;
  const y1 = y0 + 1 === P ? 0 : y0 + 1;
  const v = lattice.values;
  const a = v[y0 * P + x0] + (v[y0 * P + x1] - v[y0 * P + x0]) * fx;
  const b = v[y1 * P + x0] + (v[y1 * P + x1] - v[y1 * P + x0]) * fx;
  return a + (b - a) * fy;
}

// fbm periódico: oitavas com o dobro de frequência (período dobra junto).
// u, v em [0, 1) dão uma textura que emenda.
function makeFbm(baseFrequency, octaves, seed) {
  const layers = [];
  for (let o = 0; o < octaves; o++) layers.push(makeLattice(baseFrequency * 2 ** o, seed + o * 101));
  let total = 0;
  for (let o = 0; o < octaves; o++) total += 0.5 ** (o + 1);
  return (u, v) => {
    let sum = 0;
    let amp = 0.5;
    for (let o = 0; o < octaves; o++) {
      const L = layers[o];
      sum += amp * sampleLattice(L, u * L.period, v * L.period);
      amp *= 0.5;
    }
    return sum / total;
  };
}

// Voronoi periódico com N×N células. Devolve (via objeto reutilizado) a
// distância ao ponto mais perto (f1), ao 2º mais perto (f2) e o id da célula.
function makeVoronoi(N, seed) {
  const random = mulberry32(seed);
  const jitter = new Float32Array(N * N * 2);
  for (let i = 0; i < jitter.length; i++) jitter[i] = 0.06 + random() * 0.88;
  const out = { f1: 0, f2: 0, id: 0, id2: 0 };
  return (u, v) => {
    const x = u * N;
    const y = v * N;
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    let d1 = 9;
    let d2 = 9;
    let id = 0;
    let idSecond = 0;
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const gx = cx + i;
        const gy = cy + j;
        const wx = ((gx % N) + N) % N;
        const wy = ((gy % N) + N) % N;
        const k = wy * N + wx;
        const dx = gx + jitter[k * 2] - x;
        const dy = gy + jitter[k * 2 + 1] - y;
        const d = dx * dx + dy * dy;
        if (d < d1) {
          d2 = d1;
          idSecond = id;
          d1 = d;
          id = k;
        } else if (d < d2) {
          d2 = d;
          idSecond = k;
        }
      }
    }
    out.f1 = Math.sqrt(d1);
    out.f2 = Math.sqrt(d2);
    out.id = id;
    out.id2 = idSecond;
    return out;
  };
}

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const toByte = (x) => Math.round(clamp01(x) * 255);

// Hash barato por célula (0..1).
function cellHash(id, salt) {
  let h = Math.imul(id + 1, 374761393) ^ Math.imul(salt + 7, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// ---------------------------------------------------------------------
// Chão: barro seco rachado (placas com bordas levantadas e fendas fundas).
export function generateGroundData(size = 1024) {
  const data = new Uint8Array(size * size * 4);
  const warpA = makeFbm(3, 3, 11);
  const warpB = makeFbm(3, 3, 23);
  const warpC = makeFbm(11, 2, 29);
  const warpD = makeFbm(11, 2, 31);
  const toneLow = makeFbm(4, 4, 37);
  const grain = makeFbm(48, 2, 51);
  const hueLow = makeFbm(3, 3, 67);
  const platesBig = makeVoronoi(9, 5);
  const platesSmall = makeVoronoi(27, 9); // fendinhas finas dentro das placas
  const crackWidth = makeFbm(6, 3, 83);
  for (let py = 0; py < size; py++) {
    const v = py / size;
    for (let px = 0; px < size; px++) {
      const u = px / size;
      // Deforma o domínio: as fendas ficam tortas, não em favo de mel.
      const wu = u + (warpA(u, v) - 0.5) * 0.12 + (warpC(u, v) - 0.5) * 0.025;
      const wv = v + (warpB(u, v) - 0.5) * 0.12 + (warpD(u, v) - 0.5) * 0.025;
      const big = platesBig(wu, wv);
      const edge = big.f2 - big.f1; // 0 na fenda, cresce para dentro da placa
      // Cada junta entre duas placas tem sua própria força: algumas quase
      // fecham (rachadura só começando), outras são fendas largas.
      const jointKey = Math.min(big.id, big.id2) * 4096 + Math.max(big.id, big.id2);
      const strength = 0.3 + 0.7 * Math.pow(cellHash(jointKey, 5), 0.7);
      const width = (0.04 + 0.07 * crackWidth(u, v)) * strength;
      const crack = smooth(0.0, width, edge); // 0 = fundo da fenda
      const fine = platesSmall(wu * 1.0, wv * 1.0);
      const fineEdge = smooth(0.0, 0.055, fine.f2 - fine.f1);
      const cellTone = cellHash(big.id, 1) - 0.5;
      const cellTilt = cellHash(big.id, 2) - 0.5;
      const g = grain(u, v);
      // Relevo: placa levemente abaulada, borda curvada para cima, fendas
      // finas rasas e grão.
      const dome = smooth(0.02, 0.38, edge);
      const curl = 0.85 + 0.15 * smooth(0.02, 0.1, edge);
      let h = crack * (0.35 + 0.5 * dome) * curl + cellTilt * 0.08 + (g - 0.5) * 0.12;
      h = h * (0.92 + 0.08 * fineEdge);
      // Tom: variação suave + por placa + grão; fendas escuras.
      let tone = 0.74 + (toneLow(u, v) - 0.5) * 0.34 + cellTone * 0.2 + (g - 0.5) * 0.18;
      tone *= 0.38 + 0.62 * crack;
      tone *= 0.96 + 0.04 * fineEdge;
      tone += 0.07 * smooth(0.03, 0.12, edge) * (1 - smooth(0.12, 0.3, edge)); // beiral claro da placa
      const hue = clamp01(0.5 + (hueLow(u, v) - 0.5) * 0.9 + cellTone * 0.5);
      const o = (py * size + px) * 4;
      data[o] = toByte(h);
      data[o + 1] = toByte(tone);
      data[o + 2] = toByte(hue);
      data[o + 3] = 255;
    }
  }
  return { data, size };
}

// ---------------------------------------------------------------------
// Rocha: blocos fraturados com cristas (usada em 3 projeções nas paredes).
export function generateRockData(size = 1024) {
  const data = new Uint8Array(size * size * 4);
  const warpA = makeFbm(4, 3, 101);
  const warpB = makeFbm(4, 3, 113);
  const ridgeA = makeFbm(6, 5, 127);
  const ridgeB = makeFbm(14, 3, 131);
  const toneLow = makeFbm(5, 4, 149);
  const grain = makeFbm(64, 2, 151);
  const hueLow = makeFbm(3, 3, 163);
  const blocks = makeVoronoi(6, 17);
  const blocksSmall = makeVoronoi(16, 29);
  for (let py = 0; py < size; py++) {
    const v = py / size;
    for (let px = 0; px < size; px++) {
      const u = px / size;
      const wu = u + (warpA(u, v) - 0.5) * 0.09;
      const wv = v + (warpB(u, v) - 0.5) * 0.09;
      const b = blocks(wu, wv);
      const edge = b.f2 - b.f1;
      const joint = smooth(0.0, 0.05, edge); // junta entre blocos
      const s = blocksSmall(wu, wv);
      const jointSmall = smooth(0.0, 0.04, s.f2 - s.f1);
      const ridged = 1 - Math.abs(ridgeA(u, v) * 2 - 1); // 1 na crista
      const ridged2 = 1 - Math.abs(ridgeB(u, v) * 2 - 1);
      const g = grain(u, v);
      const blockLevel = cellHash(b.id, 3);
      let h = blockLevel * 0.3 + ridged * ridged * 0.38 + ridged2 * 0.14 + (g - 0.5) * 0.16;
      h = h * (0.55 + 0.45 * joint) * (0.85 + 0.15 * jointSmall);
      let tone = 0.62 + (toneLow(u, v) - 0.5) * 0.4 + (blockLevel - 0.5) * 0.18 + (g - 0.5) * 0.2;
      tone *= 0.72 + 0.28 * joint;
      tone *= 0.93 + 0.07 * jointSmall;
      tone += (h - 0.35) * 0.35;
      const hue = clamp01(0.5 + (hueLow(u, v) - 0.5) * 0.9 + (blockLevel - 0.5) * 0.5);
      const o = (py * size + px) * 4;
      data[o] = toByte(h);
      data[o + 1] = toByte(tone);
      data[o + 2] = toByte(hue);
      data[o + 3] = 255;
    }
  }
  return { data, size };
}

// ---------------------------------------------------------------------
// Macro: variação em escala de quilômetro (some a repetição vista de longe).
export function generateMacroData(size = 512) {
  const data = new Uint8Array(size * size * 4);
  const tone = makeFbm(3, 5, 201);
  const sand = makeFbm(4, 4, 211);
  const dust = makeFbm(2, 4, 223);
  for (let py = 0; py < size; py++) {
    const v = py / size;
    for (let px = 0; px < size; px++) {
      const u = px / size;
      const o = (py * size + px) * 4;
      data[o] = toByte(tone(u, v));
      data[o + 1] = toByte(smooth(0.46, 0.64, sand(u, v)));
      data[o + 2] = toByte(dust(u, v));
      data[o + 3] = 255;
    }
  }
  return { data, size };
}
