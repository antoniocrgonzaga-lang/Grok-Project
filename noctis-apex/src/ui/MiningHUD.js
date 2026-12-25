import * as THREE from 'three';
import { ORES } from '../data/ores.js';
import { t, locOre, onLangChange } from '../i18n/index.js';
import { createElement, escapeHtml } from './dom.js';

const MARKER_DISTANCE = 650;
const LABEL_DISTANCE = 260;
const _vector = new THREE.Vector3();
const _cameraSpace = new THREE.Vector3();

export class MiningHUD {
  constructor(hudRoot) {
    this.root = createElement(`
      <div class="mining-hud">
        <div class="mining-panel">
          <div class="mining-row">
            <label data-i18n="cargo"></label>
            <div class="cargo-track"></div>
            <span class="cargo-count">0 / 0</span>
          </div>
          <div class="mining-row">
            <label data-i18n="laser"></label>
            <div class="heat-track"><span></span></div>
            <span class="heat-state"></span>
          </div>
          <div class="mining-help" data-i18n="help"></div>
        </div>
        <div class="node-markers"></div>
        <div class="extraction-ring"></div>
      </div>
    `);
    hudRoot.appendChild(this.root);

    this.cargoLabel = this.root.querySelector('[data-i18n="cargo"]');
    this.laserLabel = this.root.querySelector('[data-i18n="laser"]');
    this.helpEl = this.root.querySelector('[data-i18n="help"]');
    this.cargoTrack = this.root.querySelector('.cargo-track');
    this.cargoCount = this.root.querySelector('.cargo-count');
    this.heatFill = this.root.querySelector('.heat-track span');
    this.heatState = this.root.querySelector('.heat-state');
    this.markersRoot = this.root.querySelector('.node-markers');
    this.ring = this.root.querySelector('.extraction-ring');
    this.markers = new Map();
    this.lastCargoKey = '';

    this.applyLabels();
    this.unsubLang = onLangChange(() => {
      this.applyLabels();
      this.lastCargoKey = '';
    });
  }

  applyLabels() {
    this.cargoLabel.textContent = t('hud.miningCargo');
    this.laserLabel.textContent = t('hud.miningLaser');
    this.helpEl.textContent = t('hud.miningHelp');
  }

  update(miner, nodes, ship, camera) {
    const width = window.innerWidth;
    const height = window.innerHeight;

    const cargoKey = JSON.stringify(miner.cargo) + miner.capacity;
    if (cargoKey !== this.lastCargoKey) {
      this.lastCargoKey = cargoKey;
      this.cargoTrack.innerHTML = Object.entries(miner.cargo)
        .filter(([, units]) => units > 0)
        .map(([oreId, units]) => {
          const color = `#${new THREE.Color(ORES[oreId].color).getHexString()}`;
          return `<span style="width:${(units / miner.capacity) * 100}%;background:${color}" title="${escapeHtml(locOre(oreId))}"></span>`;
        })
        .join('');
      this.cargoCount.textContent = `${miner.used} / ${miner.capacity}`;
      this.cargoCount.classList.toggle('full', miner.isFull);
    }

    this.heatFill.style.width = `${miner.heat}%`;
    this.heatFill.className = miner.lockout > 0 ? 'locked' : miner.heat > 75 ? 'hot' : '';
    this.heatState.textContent = miner.lockout > 0 ? t('hud.miningOverheated', { sec: Math.ceil(miner.lockout) }) : `${Math.round(miner.heat)}%`;

    for (const node of nodes) {
      let marker = this.markers.get(node);
      const distance = node.position.distanceTo(ship.position);
      const visible = !node.depleted && distance < MARKER_DISTANCE && isOnScreen(node.position, camera);
      if (!visible) {
        if (marker) marker.style.display = 'none';
        continue;
      }
      if (!marker) {
        marker = document.createElement('div');
        marker.className = 'node-marker';
        marker.style.setProperty('--ore', `#${new THREE.Color(ORES[node.oreId].color).getHexString()}`);
        this.markersRoot.appendChild(marker);
        this.markers.set(node, marker);
      }
      const screen = toScreen(node.position, camera, width, height);
      marker.style.display = '';
      marker.style.transform = `translate(${screen.x}px, ${screen.y}px) translate(-50%, -50%)`;
      const label = distance < LABEL_DISTANCE ? `${locOre(node.oreId)} · ${node.units}` : '';
      if (marker.textContent !== label) marker.textContent = label;
      marker.classList.toggle('in-range', distance <= miner.def.range);
    }

    if (miner.firing && miner.node) {
      const screen = toScreen(miner.node.position, camera, width, height);
      this.ring.style.display = '';
      this.ring.style.transform = `translate(${screen.x}px, ${screen.y}px) translate(-50%, -50%)`;
      this.ring.style.setProperty('--progress', `${Math.round(miner.progress * 360)}deg`);
    } else {
      this.ring.style.display = 'none';
    }
  }

  destroy() {
    if (this.unsubLang) this.unsubLang();
    this.root.remove();
  }
}

function isOnScreen(position, camera) {
  _cameraSpace.copy(position).applyMatrix4(camera.matrixWorldInverse);
  if (_cameraSpace.z > 0) return false;
  _vector.copy(position).project(camera);
  return Math.abs(_vector.x) < 1 && Math.abs(_vector.y) < 1;
}

function toScreen(position, camera, width, height) {
  _vector.copy(position).project(camera);
  return { x: (_vector.x * 0.5 + 0.5) * width, y: (-_vector.y * 0.5 + 0.5) * height };
}
