import { SHIPS } from '../data/ships.js';
import { PARTS } from '../data/parts.js';
import { computeLoadout, firepowerOf } from '../systems/loadout.js';
import { t, locPart } from '../i18n/index.js';
import { statBar, escapeHtml } from './dom.js';

const HEADROOM = 1.3;

function maxOf(statName) {
  return Math.max(...Object.values(SHIPS).map((ship) => ship.stats[statName])) * HEADROOM;
}

function maxFirepower() {
  const primaries = Object.values(PARTS).filter((p) => p.slot === 'primary' && !p.enemyOnly);
  return Math.max(...primaries.map((p) => p.damage * p.fireRate * (p.salvoAll ? (p.salvoCount || 16) : 1))) * 1.5;
}

export function shipStatsHtml(shipId, equipped, level = 1) {
  const loadout = computeLoadout(shipId, equipped, level);
  const s = loadout.stats;
  const dps = firepowerOf(loadout);
  const primaryName = equipped?.primary ? locPart(equipped.primary, 'name') : loadout.primary.name;
  const secondaryName = equipped?.secondary && loadout.secondary ? locPart(equipped.secondary, 'name') : t('common.none');
  return `
    ${statBar(t('stats.hull'), s.hull / maxOf('hull'), Math.round(s.hull))}
    ${statBar(t('stats.shield'), s.shield / maxOf('shield'), Math.round(s.shield))}
    ${statBar(t('stats.speed'), s.maxSpeed / maxOf('maxSpeed'), `${Math.round(s.maxSpeed)} m/s`)}
    ${statBar(t('stats.agility'), s.turnRate / maxOf('turnRate'), s.turnRate.toFixed(2))}
    ${statBar(t('stats.firepower'), dps / maxFirepower(), `${Math.round(dps)}/s`)}
    <div class="stat-weapon">${escapeHtml(t('stats.weapon'))}: <strong>${escapeHtml(primaryName)}</strong></div>
    <div class="stat-weapon">${escapeHtml(t('stats.secondary'))}: <strong>${escapeHtml(secondaryName)}</strong> · ${escapeHtml(t('stats.aim'))}: <strong>${escapeHtml(loadout.aimAssist ? t('stats.aimAssisted') : t('stats.aimManual'))}</strong></div>
    <div class="stat-weapon">${escapeHtml(t('stats.radar'))}: <strong>${Math.round(loadout.radarRange)} m</strong> · ${escapeHtml(t('stats.cargo'))}: <strong>${loadout.cargoCapacity}</strong></div>
  `;
}

const missileOf = (l) => (l.secondary && l.secondary.type === 'missile' ? l.secondary : null);
const dualFactor = (l) => (l.dualFire ? 2 : 1);

const METRICS = [
  { labelKey: 'stats.hull', get: (l) => l.stats.hull },
  { labelKey: 'stats.shield', get: (l) => l.stats.shield },
  { labelKey: 'stats.shieldRegen', get: (l) => l.stats.shieldRegen, unit: '/s', digits: 1 },
  { labelKey: 'stats.shieldDelay', get: (l) => l.stats.shieldRegenDelay, unit: ' s', digits: 1, lower: true },
  { labelKey: 'stats.maxSpeed', get: (l) => l.stats.maxSpeed, unit: ' m/s' },
  { labelKey: 'stats.boost', get: (l) => l.stats.boostSpeed, unit: ' m/s' },
  { labelKey: 'stats.turnRate', get: (l) => l.stats.turnRate, digits: 2 },
  { labelKey: 'stats.acceleration', get: (l) => l.stats.acceleration },
  { labelKey: 'stats.firepower', get: (l) => firepowerOf(l), unit: '/s' },
  { labelKey: 'stats.damagePerShot', get: (l) => l.primary.damage, digits: 1 },
  { labelKey: 'stats.shotsPerSec', get: (l) => l.primary.fireRate * (l.primary.salvoAll ? (l.primary.salvoCount || 16) : dualFactor(l)), digits: 1 },
  { labelKey: 'stats.energyFireCost', get: (l) => l.primary.energyCost * l.primary.fireRate * (l.primary.salvoAll ? 1 : dualFactor(l)), unit: '/s', lower: true },
  { labelKey: 'stats.weaponRange', get: (l) => l.primary.range, unit: ' m' },
  { labelKey: 'stats.aimAssist', get: (l) => (l.aimAssist ? 1 : 0), text: (v) => (v ? t('common.yes') : t('common.no')) },
  { labelKey: 'stats.missileDamage', get: (l) => missileOf(l)?.damage, digits: 1 },
  { labelKey: 'stats.blastRadius', get: (l) => missileOf(l)?.blastRadius, unit: ' m' },
  { labelKey: 'stats.missileTurn', get: (l) => missileOf(l)?.turnRate, digits: 2 },
  { labelKey: 'stats.seekerFov', get: (l) => (missileOf(l) ? (missileOf(l).seekerCone * 180) / Math.PI : null), unit: '°' },
  { labelKey: 'stats.lockTime', get: (l) => missileOf(l)?.lockTime, unit: ' s', digits: 2, lower: true },
  { labelKey: 'stats.lockRange', get: (l) => missileOf(l)?.lockRange, unit: ' m' },
  { labelKey: 'stats.missileReload', get: (l) => missileOf(l)?.reloadTime, unit: ' s', lower: true },
  { labelKey: 'stats.radarRange', get: (l) => l.radarRange, unit: ' m' },
  { labelKey: 'stats.miningSpeed', get: (l) => l.miningLaser.power * 100, unit: '%' },
  { labelKey: 'stats.miningHeat', get: (l) => l.miningLaser.heatRate, unit: '%/s', lower: true },
  { labelKey: 'stats.miningRange', get: (l) => l.miningLaser.range, unit: ' m' },
  { labelKey: 'stats.cargoCapacity', get: (l) => l.cargoCapacity, unitKey: 'stats.unitsShort' },
];

function format(value, metric) {
  if (value === null || value === undefined) return t('common.none');
  if (metric.text) return metric.text(value);
  const unit = metric.unitKey ? t(metric.unitKey) : (metric.unit || '');
  return value.toFixed(metric.digits ?? 0) + unit;
}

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
        <span>${escapeHtml(t(metric.labelKey))}</span>
        <span>${escapeHtml(format(a, metric))} → <strong>${escapeHtml(format(b, metric))}</strong></span>
      </div>`);
  }
  return rows.length ? rows.join('') : `<div class="compare-row">${escapeHtml(t('stats.noChange'))}</div>`;
}
