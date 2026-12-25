import * as THREE from 'three';

// =====================================================================
//  hangarTextures.js — texturas do hangar desenhadas por código (canvas).
//
//  Nada de imagens externas: cada textura é pintada num <canvas> com
//  ruído, linhas e texto, como um artista faria à mão:
//   - piso: placas de metal, emendas, parafusos, arranhões, marcas de
//     derrapagem, óleo e pintura gasta (faixas zebradas, setas, "07");
//   - parede: painéis com rebites, grades de ventilação, manchas
//     escorridas, avisos pintados;
//   - relevo/brilho: versões em tons de cinza usadas como bumpMap
//     (relevo fino) e roughnessMap (onde o metal é mais fosco ou polido);
//   - rocha e chão de fora; placas e letreiros; telas dos consoles.
//
//  Pintar leva uma fração de segundo: os canvases ficam em cache e cada
//  visita ao hangar só cria a textura (envio rápido para a placa).
// =====================================================================

const cache = new Map();

function cached(key, paint) {
  if (!cache.has(key)) cache.set(key, paint());
  return cache.get(key);
}

function makeCanvas(width, height = width) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

// Textura a partir de um canvas. color: true = cores (sRGB); false =
// dados (relevo, rugosidade). repeat: quantas vezes repete em x e y.
export function canvasTexture(canvas, { color = true, repeat = [1, 1] } = {}) {
  const texture = new THREE.CanvasTexture(canvas);
  if (color) texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeat[0], repeat[1]);
  texture.anisotropy = 8; // nitidez olhando o chão de lado (o Three limita ao máximo da placa)
  return texture;
}

// Gerador aleatório com semente: as texturas saem iguais toda vez.
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// "Nuvens" de ruído: um canvas minúsculo de valores aleatórios ampliado
// com suavização vira manchas macias. Várias escalas somadas = textura
// orgânica (sujeira, oxidação, variação do metal).
function paintClouds(ctx, size, random, { cells, alpha, light = 255, dark = 0, tile = true }) {
  const small = makeCanvas(cells);
  const sctx = small.getContext('2d');
  const image = sctx.createImageData(cells, cells);
  for (let i = 0; i < cells * cells; i++) {
    const v = random() < 0.5 ? dark : light;
    image.data.set([v, v, v, Math.floor(random() * 255 * alpha)], i * 4);
  }
  sctx.putImageData(image, 0, 0);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  // Desenha 3×3 cópias deslocadas para a emenda da repetição sumir.
  const offsets = tile ? [-size, 0, size] : [0];
  for (const ox of offsets) for (const oy of offsets) ctx.drawImage(small, ox, oy, size, size);
  ctx.restore();
}

// Arranhões: traços finos, levemente curvos, quase todos na mesma direção
// (o caminho das naves e dos carrinhos), alguns cruzados.
function paintScratches(ctx, size, random, { count, color, maxLength, width = 1, direction = null }) {
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const x = random() * size;
    const y = random() * size;
    const angle = direction !== null && random() < 0.7 ? direction + (random() - 0.5) * 0.5 : random() * Math.PI * 2;
    const length = 4 + random() * maxLength;
    const bend = (random() - 0.5) * length * 0.3;
    ctx.strokeStyle = color(random());
    ctx.lineWidth = width * (0.4 + random() * 0.9);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(
      x + Math.cos(angle) * length * 0.5 - Math.sin(angle) * bend,
      y + Math.sin(angle) * length * 0.5 + Math.cos(angle) * bend,
      x + Math.cos(angle) * length,
      y + Math.sin(angle) * length,
    );
    ctx.stroke();
  }
  ctx.restore();
}

function paintStains(ctx, random, { count, size, radius, color }) {
  for (let i = 0; i < count; i++) {
    const x = random() * size;
    const y = random() * size;
    const r = radius * (0.3 + random());
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, r);
    gradient.addColorStop(0, color(0.35 + random() * 0.3));
    gradient.addColorStop(1, color(0));
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * (0.5 + random() * 0.5), random() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
}

function bolt(ctx, x, y, r) {
  const gradient = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 0, x, y, r);
  gradient.addColorStop(0, 'rgba(200,205,215,0.9)');
  gradient.addColorStop(1, 'rgba(40,42,48,0.9)');
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

// Faixa zebrada amarela e preta (desgastada depois por cima).
function hazardBand(ctx, x, y, w, h, stripe) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = '#d4a21c';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#1b1b1d';
  for (let s = -h; s < w + h; s += stripe * 2) {
    ctx.beginPath();
    ctx.moveTo(x + s, y + h);
    ctx.lineTo(x + s + stripe, y + h);
    ctx.lineTo(x + s + stripe + h, y);
    ctx.lineTo(x + s + h, y);
    ctx.fill();
  }
  ctx.restore();
}

// ---------------------------------------------------------------------
//  Piso (o galpão inteiro, 70 × 70 m, numa textura só de 2048 px)
// ---------------------------------------------------------------------

export const FLOOR_SIZE_M = 70;

export function floorCanvas() {
  return cached('floor', () => {
    const size = 2048;
    const px = size / FLOOR_SIZE_M; // pixels por metro
    const canvas = makeCanvas(size);
    const ctx = canvas.getContext('2d');
    const random = seeded(7);
    const m = (meters) => (meters + FLOOR_SIZE_M / 2) * px; // metro (centro 0) -> pixel

    // Metal-base com variação (oxidação, partes mais claras/escuras).
    ctx.fillStyle = '#4b5059';
    ctx.fillRect(0, 0, size, size);
    paintClouds(ctx, size, random, { cells: 24, alpha: 0.16, light: 120, dark: 10, tile: false });
    paintClouds(ctx, size, random, { cells: 96, alpha: 0.1, light: 140, dark: 20, tile: false });

    // Placas de 5 m: emenda escura + filete de luz, parafusos nos cantos.
    const plate = 5 * px;
    for (let i = 0; i <= FLOOR_SIZE_M / 5; i++) {
      const p = i * plate;
      ctx.fillStyle = 'rgba(10,12,15,0.85)';
      ctx.fillRect(p - 2, 0, 3, size);
      ctx.fillRect(0, p - 2, size, 3);
      ctx.fillStyle = 'rgba(150,160,175,0.25)';
      ctx.fillRect(p + 1, 0, 1, size);
      ctx.fillRect(0, p + 1, size, 1);
    }
    for (let i = 0; i <= FLOOR_SIZE_M / 5; i++) {
      for (let j = 0; j <= FLOOR_SIZE_M / 5; j++) {
        for (const [dx, dy] of [[6, 6], [-6, 6], [6, -6], [-6, -6]]) bolt(ctx, i * plate + dx, j * plate + dy, 2.4);
      }
    }
    // Placas de piso antiderrapante (losangos) nas laterais.
    ctx.save();
    ctx.fillStyle = 'rgba(160,170,185,0.16)';
    for (const x0 of [m(-33), m(22)]) {
      for (let x = x0; x < x0 + 11 * px; x += 9) {
        for (let y = m(-30); y < m(30); y += 9) {
          ctx.save();
          ctx.translate(x + ((y / 9) % 2) * 4.5, y);
          ctx.rotate(Math.PI / 4);
          ctx.fillRect(-3, -1, 6, 2);
          ctx.restore();
        }
      }
    }
    ctx.restore();

    // --- Pintura de chão ---
    ctx.fillStyle = '#c9a030';
    for (const x of [-12, 12]) ctx.fillRect(m(x) - 0.3 * px, 0, 0.6 * px, size); // faixas de rolagem
    // Anel zebrado em volta da plataforma (raio 9,5 a 10,5 m).
    ctx.save();
    ctx.beginPath();
    ctx.arc(m(0), m(0), 10.6 * px, 0, Math.PI * 2);
    ctx.arc(m(0), m(0), 9.6 * px, 0, Math.PI * 2, true);
    ctx.clip();
    hazardBand(ctx, m(-11), m(-11), 22 * px, 22 * px, 0.7 * px);
    ctx.restore();
    // Faixa zebrada na soleira da porta (frente, z = -35).
    hazardBand(ctx, 0, 0, size, 1.4 * px, 0.8 * px);
    // Setas de taxiamento apontando para a porta.
    ctx.fillStyle = 'rgba(232,236,240,0.85)';
    for (const z of [-26, -19]) {
      ctx.beginPath();
      ctx.moveTo(m(0), m(z) - 2.4 * px);
      ctx.lineTo(m(0) + 1.8 * px, m(z));
      ctx.lineTo(m(0) + 0.6 * px, m(z));
      ctx.lineTo(m(0) + 0.6 * px, m(z) + 2 * px);
      ctx.lineTo(m(0) - 0.6 * px, m(z) + 2 * px);
      ctx.lineTo(m(0) - 0.6 * px, m(z));
      ctx.lineTo(m(0) - 1.8 * px, m(z));
      ctx.fill();
    }
    // Número do hangar, grande, perto do fundo.
    ctx.save();
    ctx.translate(m(0), m(22));
    ctx.fillStyle = 'rgba(225,230,236,0.8)';
    ctx.font = `900 ${Math.round(9 * px)}px "Segoe UI", Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('07', 0, 0);
    ctx.font = `700 ${Math.round(1.2 * px)}px "Segoe UI", Arial, sans-serif`;
    ctx.fillText('BASE HANGAR ORBITAL', 0, 5.8 * px);
    ctx.restore();
    // Quadrados de estacionamento de equipamento.
    ctx.strokeStyle = 'rgba(200,60,50,0.75)';
    ctx.lineWidth = 0.25 * px;
    for (const [x, z] of [[-26, 18], [26, 22], [-26, -20]]) ctx.strokeRect(m(x) - 4 * px, m(z) - 4 * px, 8 * px, 8 * px);

    // --- Desgaste por cima de tudo ---
    // Tinta descascada: pontos apagados com a cor do metal.
    paintScratches(ctx, size, random, { count: 2600, color: () => 'rgba(58,62,70,0.55)', maxLength: 14, width: 2 });
    // Marcas de derrapagem (pneus/patins) escuras e compridas.
    paintScratches(ctx, size, random, { count: 90, color: () => 'rgba(8,8,10,0.25)', maxLength: 260, width: 9, direction: Math.PI / 2 });
    // Manchas de óleo e fuligem.
    paintStains(ctx, random, { count: 55, size, radius: 1.8 * px, color: (a) => `rgba(8,8,12,${a})` });
    // Arranhões claros (metal exposto), mais densos no caminho central.
    paintScratches(ctx, size, random, { count: 9000, color: (r) => `rgba(205,212,222,${0.05 + r * 0.16})`, maxLength: 46, direction: Math.PI / 2 });
    return canvas;
  });
}

// Relevo e brilho finos do piso (repetidos várias vezes sobre o chão):
// branco = alto/fosco, preto = baixo/polido.
export function floorDetailCanvas() {
  return cached('floorDetail', () => {
    const size = 1024;
    const canvas = makeCanvas(size);
    const ctx = canvas.getContext('2d');
    const random = seeded(11);
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);
    paintClouds(ctx, size, random, { cells: 32, alpha: 0.35, light: 200, dark: 40 });
    paintClouds(ctx, size, random, { cells: 128, alpha: 0.25, light: 190, dark: 60 });
    paintScratches(ctx, size, random, { count: 3500, color: (r) => `rgba(20,20,20,${0.25 + r * 0.4})`, maxLength: 70, direction: Math.PI / 2 });
    paintScratches(ctx, size, random, { count: 1500, color: (r) => `rgba(240,240,240,${0.2 + r * 0.3})`, maxLength: 30 });
    return canvas;
  });
}

// Piso POLIDO em volta da plataforma: opacidade (alphaMap) do chão por
// cima do espelho. Branco = chão opaco; cinza = deixa o reflexo aparecer.
export function floorAlphaCanvas() {
  return cached('floorAlpha', () => {
    const size = 512;
    const canvas = makeCanvas(size);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, size, size);
    const c = size / 2;
    const r = (15 / FLOOR_SIZE_M) * size; // ~15 m de raio
    const gradient = ctx.createRadialGradient(c, c, r * 0.55, c, c, r);
    gradient.addColorStop(0, 'rgb(150,150,150)'); // ~40% de reflexo no miolo
    gradient.addColorStop(1, 'rgb(255,255,255)');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(c, c, r, 0, Math.PI * 2);
    ctx.fill();
    return canvas;
  });
}

// ---------------------------------------------------------------------
//  Parede (repetida: cada repetição = 10 × 10 m)
// ---------------------------------------------------------------------

export function wallCanvas() {
  return cached('wall', () => {
    const size = 1024;
    const px = size / 10;
    const canvas = makeCanvas(size);
    const ctx = canvas.getContext('2d');
    const random = seeded(23);
    ctx.fillStyle = '#69707b';
    ctx.fillRect(0, 0, size, size);
    paintClouds(ctx, size, random, { cells: 16, alpha: 0.2, light: 160, dark: 15 });
    paintClouds(ctx, size, random, { cells: 64, alpha: 0.12, light: 150, dark: 20 });

    // Painéis: 5 m × 2,5 m, cada um levemente diferente (tom e desgaste).
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 2; col++) {
        const x = col * 5 * px;
        const y = row * 2.5 * px;
        const w = 5 * px;
        const h = 2.5 * px;
        ctx.fillStyle = `rgba(${random() < 0.5 ? '255,255,255' : '0,0,0'},${0.03 + random() * 0.05})`;
        ctx.fillRect(x + 4, y + 4, w - 8, h - 8);
        // Emenda (sombra embaixo/direita, luz em cima/esquerda).
        ctx.fillStyle = 'rgba(10,12,16,0.85)';
        ctx.fillRect(x, y + h - 3, w, 3);
        ctx.fillRect(x + w - 3, y, 3, h);
        ctx.fillStyle = 'rgba(170,180,195,0.3)';
        ctx.fillRect(x, y, w, 2);
        ctx.fillRect(x, y, 2, h);
        // Rebites na borda.
        for (let k = 12; k < w - 6; k += 26) {
          bolt(ctx, x + k, y + 9, 2.6);
          bolt(ctx, x + k, y + h - 12, 2.6);
        }
      }
    }
    // Faixa de reforço horizontal mais escura.
    ctx.fillStyle = 'rgba(25,28,34,0.55)';
    ctx.fillRect(0, 4.85 * px, size, 0.4 * px);
    ctx.fillStyle = 'rgba(190,198,210,0.25)';
    ctx.fillRect(0, 4.85 * px, size, 2);
    // Grades de ventilação.
    for (const [x, y] of [[1.2, 7.8], [6.6, 2.9]]) {
      ctx.fillStyle = 'rgba(15,17,20,0.9)';
      ctx.fillRect(x * px, y * px, 1.6 * px, 0.9 * px);
      ctx.fillStyle = 'rgba(120,128,140,0.55)';
      for (let k = 0; k < 7; k++) ctx.fillRect(x * px + 4, y * px + 6 + k * 12, 1.6 * px - 8, 4);
    }
    // Avisos pintados (estêncil), meio apagados.
    ctx.save();
    ctx.font = `700 ${Math.round(0.28 * px)}px "Segoe UI", Arial, sans-serif`;
    ctx.fillStyle = 'rgba(220,180,60,0.6)';
    ctx.fillText('PAINEL 3-B · ALTA PRESSÃO', 0.4 * px, 5.6 * px);
    ctx.fillStyle = 'rgba(230,230,235,0.45)';
    ctx.fillText('SETOR 07', 5.6 * px, 0.6 * px);
    ctx.restore();

    // Sujeira escorrida (fuligem descendo das emendas) e arranhões.
    for (let i = 0; i < 70; i++) {
      const x = random() * size;
      const y = random() * size * 0.8;
      const h = (0.5 + random() * 2.5) * px;
      const gradient = ctx.createLinearGradient(0, y, 0, y + h);
      gradient.addColorStop(0, `rgba(10,10,12,${0.15 + random() * 0.2})`);
      gradient.addColorStop(1, 'rgba(10,10,12,0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(x, y, 2 + random() * 10, h);
    }
    paintScratches(ctx, size, random, { count: 1400, color: (r) => `rgba(200,206,216,${0.05 + r * 0.14})`, maxLength: 30 });
    return canvas;
  });
}

export function wallDetailCanvas() {
  return cached('wallDetail', () => {
    const size = 512;
    const canvas = makeCanvas(size);
    const ctx = canvas.getContext('2d');
    const random = seeded(29);
    ctx.fillStyle = '#7a7a7a';
    ctx.fillRect(0, 0, size, size);
    paintClouds(ctx, size, random, { cells: 32, alpha: 0.35, light: 210, dark: 40 });
    paintScratches(ctx, size, random, { count: 900, color: (r) => `rgba(230,230,230,${0.2 + r * 0.3})`, maxLength: 20 });
    return canvas;
  });
}

// Teto: painéis escuros com treliça.
export function ceilingCanvas() {
  return cached('ceiling', () => {
    const size = 512;
    const canvas = makeCanvas(size);
    const ctx = canvas.getContext('2d');
    const random = seeded(31);
    ctx.fillStyle = '#26292f';
    ctx.fillRect(0, 0, size, size);
    paintClouds(ctx, size, random, { cells: 16, alpha: 0.2, light: 90, dark: 0 });
    ctx.strokeStyle = 'rgba(70,76,86,0.8)';
    ctx.lineWidth = 6;
    for (let k = 0; k <= size; k += size / 4) {
      ctx.beginPath();
      ctx.moveTo(k, 0);
      ctx.lineTo(k, size);
      ctx.moveTo(0, k);
      ctx.lineTo(size, k);
      ctx.stroke();
    }
    ctx.lineWidth = 3;
    for (let k = 0; k < size; k += size / 4) {
      ctx.beginPath();
      ctx.moveTo(k, 0);
      ctx.lineTo(k + size / 4, size / 4);
      ctx.stroke();
    }
    return canvas;
  });
}

// ---------------------------------------------------------------------
//  Placas, letreiros e telas
// ---------------------------------------------------------------------

// Placa com texto. style: 'sign' (letreiro azul iluminado), 'warning'
// (amarela com borda zebrada), 'danger' (vermelha), 'exit' (verde).
export function signCanvas(text, style = 'sign', subtitle = '') {
  return cached(`sign:${style}:${text}:${subtitle}`, () => {
    const width = 1024;
    const height = 256;
    const canvas = makeCanvas(width, height);
    const ctx = canvas.getContext('2d');
    const palettes = {
      sign: { bg: '#0b1824', border: '#46c8ff', text: '#bfeaff' },
      warning: { bg: '#d4a21c', border: null, text: '#151515' },
      danger: { bg: '#5a0e10', border: '#ff4d5e', text: '#ffd9dc' },
      exit: { bg: '#0b2a18', border: '#5dffa0', text: '#d6ffe7' },
    };
    const p = palettes[style];
    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, width, height);
    if (style === 'warning') {
      hazardBand(ctx, 0, 0, width, 34, 26);
      hazardBand(ctx, 0, height - 34, width, 34, 26);
    } else {
      ctx.strokeStyle = p.border;
      ctx.lineWidth = 10;
      ctx.strokeRect(12, 12, width - 24, height - 24);
    }
    ctx.fillStyle = p.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${subtitle ? 92 : 120}px "Segoe UI", Arial, sans-serif`;
    ctx.fillText(text, width / 2, subtitle ? height * 0.42 : height / 2);
    if (subtitle) {
      ctx.font = '600 44px "Segoe UI", Arial, sans-serif';
      ctx.globalAlpha = 0.8;
      ctx.fillText(subtitle, width / 2, height * 0.78);
      ctx.globalAlpha = 1;
    }
    // Desgaste leve.
    const random = seeded(text.length * 13 + 5);
    paintScratches(ctx, width, random, { count: 160, color: (r) => `rgba(0,0,0,${0.08 + r * 0.15})`, maxLength: 30 });
    return canvas;
  });
}

// Tela de console: gráficos e linhas de "dados" (azul-ciano brilhante).
export function screenCanvas(seed) {
  return cached(`screen:${seed}`, () => {
    const width = 512;
    const height = 320;
    const canvas = makeCanvas(width, height);
    const ctx = canvas.getContext('2d');
    const random = seeded(seed);
    ctx.fillStyle = '#04121c';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = 'rgba(70,200,255,0.25)';
    ctx.lineWidth = 1;
    for (let x = 0; x < width; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0; y < height; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    // Gráfico de linha.
    ctx.strokeStyle = '#5ce1ff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    let y = height * 0.5;
    for (let x = 10; x < width * 0.62; x += 12) {
      y = Math.min(height - 30, Math.max(30, y + (random() - 0.5) * 40));
      if (x === 10) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    // Barras e texto de status.
    for (let i = 0; i < 6; i++) {
      const h = 20 + random() * 120;
      ctx.fillStyle = i % 3 === 0 ? '#ffb040' : '#3fd0ff';
      ctx.fillRect(width * 0.68 + i * 26, height - 30 - h, 16, h);
    }
    ctx.fillStyle = '#9fe8ff';
    ctx.font = '600 20px Consolas, monospace';
    ['SISTEMAS: OK', 'ESCUDO 100%', 'COMBUSTÍVEL 87%', 'TORRE: LIVRE'].forEach((line, i) => ctx.fillText(line, 14, 30 + i * 26));
    return canvas;
  });
}

// ---------------------------------------------------------------------
//  Lá fora: rocha das montanhas e chão
// ---------------------------------------------------------------------

export function rockCanvas() {
  return cached('rock', () => {
    const size = 1024;
    const canvas = makeCanvas(size);
    const ctx = canvas.getContext('2d');
    const random = seeded(41);
    ctx.fillStyle = '#8a8a8a';
    ctx.fillRect(0, 0, size, size);
    paintClouds(ctx, size, random, { cells: 12, alpha: 0.4, light: 230, dark: 30 });
    paintClouds(ctx, size, random, { cells: 48, alpha: 0.3, light: 220, dark: 40 });
    paintClouds(ctx, size, random, { cells: 160, alpha: 0.25, light: 210, dark: 50 });
    // Fendas: linhas escuras quebradas.
    paintScratches(ctx, size, random, { count: 420, color: (r) => `rgba(20,16,14,${0.2 + r * 0.35})`, maxLength: 60, width: 2 });
    // Estratos: faixas horizontais suaves (camadas de rocha).
    for (let i = 0; i < 14; i++) {
      const y = random() * size;
      ctx.fillStyle = `rgba(${random() < 0.5 ? '0,0,0' : '255,255,255'},${0.04 + random() * 0.06})`;
      ctx.fillRect(0, y, size, 6 + random() * 30);
    }
    return canvas;
  });
}

export function groundCanvas() {
  return cached('ground', () => {
    const size = 1024;
    const canvas = makeCanvas(size);
    const ctx = canvas.getContext('2d');
    const random = seeded(43);
    ctx.fillStyle = '#7a5444';
    ctx.fillRect(0, 0, size, size);
    paintClouds(ctx, size, random, { cells: 10, alpha: 0.3, light: 200, dark: 20 });
    paintClouds(ctx, size, random, { cells: 64, alpha: 0.22, light: 190, dark: 30 });
    // Pedregulhos.
    for (let i = 0; i < 2600; i++) {
      const v = Math.floor(60 + random() * 90);
      ctx.fillStyle = `rgba(${v},${v * 0.8},${v * 0.7},${0.3 + random() * 0.4})`;
      ctx.beginPath();
      ctx.arc(random() * size, random() * size, 0.6 + random() * 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
    return canvas;
  });
}
