import { SHIPS } from '../data/ships.js';
import { PARTS } from '../data/parts.js';
import { computeLoadout, firepowerOf } from '../systems/loadout.js';
import { statBar, escapeHtml } from './dom.js';

// =====================================================================
//  Atributos de uma nave em barras (escolha inicial, painel fixo do
//  hangar, concessionária) e a comparação "antes → depois" da loja.
//
//  Tudo passa por computeLoadout (systems/loadout.js): o que a tela
//  mostra é exatamente o que a missão vai usar.
//
//  As barras são relativas ao MAIOR valor de fábrica do jogo, com folga
//  de 30% para as melhorias aparecerem crescendo.
// =====================================================================

const HEADROOM = 1.3;

function maxOf(statName) {
  return Math.max(...Object.values(SHIPS).map((ship) => ship.stats[statName])) * HEADROOM;
}

function maxFirepower() {
  const primaries = Object.values(PARTS).filter((p) => p.slot === 'primary' && !p.enemyOnly);
  return Math.max(...primaries.map((p) => p.damage * p.fireRate * (p.salvoAll ? (p.salvoCount || 16) : 1))) * 1.5;
}

// Barras da nave com as peças "equipped", no nível "level".
export function shipStatsHtml(shipId, equipped, level = 1) {
  const loadout = computeLoadout(shipId, equipped, level);
  const s = loadout.stats;
  const dps = firepowerOf(loadout);
  const secondaryName = loadout.secondary ? loadout.secondary.name : '—';
  return `
    ${statBar('Casco', s.hull / maxOf('hull'), Math.round(s.hull))}
    ${statBar('Escudo', s.shield / maxOf('shield'), Math.round(s.shield))}
    ${statBar('Velocidade', s.maxSpeed / maxOf('maxSpeed'), `${Math.round(s.maxSpeed)} m/s`)}
    ${statBar('Agilidade', s.turnRate / maxOf('turnRate'), s.turnRate.toFixed(2))}
    ${statBar('Poder de fogo', dps / maxFirepower(), `${Math.round(dps)}/s`)}
    <div class="stat-weapon">Arma: <strong>${escapeHtml(loadout.primary.name)}</strong></div>
    <div class="stat-weapon">Secundária: <strong>${escapeHtml(secondaryName)}</strong> · Mira: <strong>${loadout.aimAssist ? 'assistida' : 'manual'}</strong></div>
    <div class="stat-weapon">Radar: <strong>${Math.round(loadout.radarRange)} m</strong> · Carga: <strong>${loadout.cargoCapacity}</strong></div>
  `;
}

// ---------------------------------------------------------------------
//  Comparação para a loja
// ---------------------------------------------------------------------

// Cada métrica sabe ler um valor de uma ficha (loadout). "lower" = menor
// é melhor (ex.: tempo de trava). Métricas que não se aplicam devolvem null.
const missileOf = (l) => (l.secondary && l.secondary.type === 'missile' ? l.secondary : null);
const dualFactor = (l) => (l.dualFire ? 2 : 1);

const METRICS = [
  { label: 'Casco', get: (l) => l.stats.hull },
  { label: 'Escudo', get: (l) => l.stats.shield },
  { label: 'Recarga do escudo', get: (l) => l.stats.shieldRegen, unit: '/s', digits: 1 },
  { label: 'Espera do escudo', get: (l) => l.stats.shieldRegenDelay, unit: ' s', digits: 1, lower: true },
  { label: 'Velocidade máxima', get: (l) => l.stats.maxSpeed, unit: ' m/s' },
  { label: 'Boost', get: (l) => l.stats.boostSpeed, unit: ' m/s' },
  { label: 'Curva', get: (l) => l.stats.turnRate, digits: 2 },
  { label: 'Aceleração', get: (l) => l.stats.acceleration },
  { label: 'Poder de fogo', get: (l) => firepowerOf(l), unit: '/s' },
  { label: 'Dano por tiro', get: (l) => l.primary.damage, digits: 1 },
  { label: 'Tiros por segundo', get: (l) => l.primary.fireRate * (l.primary.salvoAll ? (l.primary.salvoCount || 16) : dualFactor(l)), digits: 1 },
  { label: 'Energia gasta atirando', get: (l) => l.primary.energyCost * l.primary.fireRate * (l.primary.salvoAll ? 1 : dualFactor(l)), unit: '/s', lower: true },
  { label: 'Alcance da arma', get: (l) => l.primary.range, unit: ' m' },
  { label: 'Assistência de mira', get: (l) => (l.aimAssist ? 1 : 0), text: (v) => (v ? 'Sim' : 'Não') },
  { label: 'Dano do teleguiado', get: (l) => missileOf(l)?.damage, digits: 1 },
  { label: 'Raio da explosão', get: (l) => missileOf(l)?.blastRadius, unit: ' m' },
  { label: 'Perseguição (curva)', get: (l) => missileOf(l)?.turnRate, digits: 2 },
  { label: 'Campo de visão', get: (l) => (missileOf(l) ? (missileOf(l).seekerCone * 180) / Math.PI : null), unit: '°' },
  { label: 'Tempo de trava', get: (l) => missileOf(l)?.lockTime, unit: ' s', digits: 2, lower: true },
  { label: 'Alcance de trava', get: (l) => missileOf(l)?.lockRange, unit: ' m' },
  { label: 'Recarga do teleguiado', get: (l) => missileOf(l)?.reloadTime, unit: ' s', lower: true },
  { label: 'Alcance do radar', get: (l) => l.radarRange, unit: ' m' },
  { label: 'Velocidade de extração', get: (l) => l.miningLaser.power * 100, unit: '%' },
  { label: 'Aquecimento do laser', get: (l) => l.miningLaser.heatRate, unit: '%/s', lower: true },
  { label: 'Alcance do laser de mineração', get: (l) => l.miningLaser.range, unit: ' m' },
  { label: 'Capacidade de carga', get: (l) => l.cargoCapacity, unit: ' un.' },
];

function format(value, metric) {
  if (value === null || value === undefined) return '—';
  if (metric.text) return metric.text(value);
  return value.toFixed(metric.digits ?? 0) + (metric.unit || '');
}

// Lista HTML do que muda ao trocar "equipped" por "previewEquipped"
// e/ou o nível "level" por "previewLevel" (só as métricas que mudam).
// Verde = melhora, vermelho = piora.
export function compareHtml(shipId, equipped, previewEquipped, level = 1, previewLevel = level) {
  const before = computeLoadout(shipId, equipped, level);
  const after = computeLoadout(shipId, previewEquipped, previewLevel);
  const rows = [];
  for (const metric of METRICS) {
    const a = metric.get(before);
    const b = metric.get(after);
    if (a === b || (a == null && b == null)) continue;
    if (a != null && b != null && Math.abs(a - b) < 1e-6) continue;
    let className = '';
    if (a != null && b != null) {
      const better = metric.lower ? b < a : b > a;
      className = better ? 'better' : 'worse';
    }
    rows.push(`
      <div class="compare-row ${className}">
        <span>${metric.label}</span>
        <span>${format(a, metric)} → <strong>${format(b, metric)}</strong></span>
      </div>`);
  }
  return rows.length ? rows.join('') : '<div class="compare-row">Sem mudança nos atributos desta nave.</div>';
}
