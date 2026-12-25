import * as THREE from 'three';
import { ORES } from '../data/ores.js';
import { createElement } from './dom.js';

// =====================================================================
//  Peças extras do HUD na mineração (somadas ao HUD normal do voo):
//   - CARGA: barra dividida pelas cores dos minérios + "12 / 20"
//   - LASER: temperatura; vermelha perto de 100%; "SUPERAQUECIDO" travado
//   - marcadores dos nós de minério próximos (cor do minério, nome e
//     unidades restantes quando perto)
//   - anel de extração em volta do nó que está sendo minerado
// =====================================================================

const MARKER_DISTANCE = 650; // nós mais longe que isso não ganham marcador
const LABEL_DISTANCE = 260; // perto: mostra nome e unidades
const _vector = new THREE.Vector3();
const _cameraSpace = new THREE.Vector3();

export class MiningHUD {
  constructor(hudRoot) {
    this.root = createElement(`
      <div class="mining-hud">
        <div class="mining-panel">
          <div class="mining-row">
            <label>CARGA</label>
            <div class="cargo-track"></div>
            <span class="cargo-count">0 / 0</span>
          </div>
          <div class="mining-row">
            <label>LASER</label>
            <div class="heat-track"><span></span></div>
            <span class="heat-state"></span>
          </div>
          <div class="mining-help">Segure F / mouse dir. / LT sobre um cristal · Esc: voltar ao hangar</div>
        </div>
        <div class="node-markers"></div>
        <div class="extraction-ring"></div>
      </div>
    `);
    hudRoot.appendChild(this.root);
    this.cargoTrack = this.root.querySelector('.cargo-track');
    this.cargoCount = this.root.querySelector('.cargo-count');
    this.heatFill = this.root.querySelector('.heat-track span');
    this.heatState = this.root.querySelector('.heat-state');
    this.markersRoot = this.root.querySelector('.node-markers');
    this.ring = this.root.querySelector('.extraction-ring');
    this.markers = new Map(); // nó -> div
    this.lastCargoKey = '';
  }

  update(miner, nodes, ship, camera) {
    const width = window.innerWidth;
    const height = window.innerHeight;

    // --- Carga (só redesenha quando muda) ---
    const cargoKey = JSON.stringify(miner.cargo) + miner.capacity;
    if (cargoKey !== this.lastCargoKey) {
      this.lastCargoKey = cargoKey;
      this.cargoTrack.innerHTML = Object.entries(miner.cargo)
        .filter(([, units]) => units > 0)
        .map(([oreId, units]) => {
          const color = `#${new THREE.Color(ORES[oreId].color).getHexString()}`;
          return `<span style="width:${(units / miner.capacity) * 100}%;background:${color}" title="${ORES[oreId].name}"></span>`;
        })
        .join('');
      this.cargoCount.textContent = `${miner.used} / ${miner.capacity}`;
      this.cargoCount.classList.toggle('full', miner.isFull);
    }

    // --- Temperatura do laser ---
    this.heatFill.style.width = `${miner.heat}%`;
    this.heatFill.className = miner.lockout > 0 ? 'locked' : miner.heat > 75 ? 'hot' : '';
    this.heatState.textContent = miner.lockout > 0 ? `SUPERAQUECIDO ${Math.ceil(miner.lockout)}s` : `${Math.round(miner.heat)}%`;

    // --- Marcadores dos nós ---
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
      const label = distance < LABEL_DISTANCE ? `${ORES[node.oreId].name} · ${node.units}` : '';
      if (marker.textContent !== label) marker.textContent = label;
      marker.classList.toggle('in-range', distance <= miner.def.range);
    }

    // --- Anel de extração no nó atual ---
    if (miner.firing && miner.node) {
      const screen = toScreen(miner.node.position, camera, width, height);
      this.ring.style.display = '';
      this.ring.style.transform = `translate(${screen.x}px, ${screen.y}px) translate(-50%, -50%)`;
      this.ring.style.setProperty('--progress', `${Math.round(miner.progress * 360)}deg`);
    } else {
      this.ring.style.display = 'none';
    }
  }
}

function isOnScreen(position, camera) {
  _cameraSpace.copy(position).applyMatrix4(camera.matrixWorldInverse);
  if (_cameraSpace.z > 0) return false; // atrás da câmera
  _vector.copy(position).project(camera);
  return Math.abs(_vector.x) < 1 && Math.abs(_vector.y) < 1;
}

function toScreen(position, camera, width, height) {
  _vector.copy(position).project(camera);
  return { x: (_vector.x * 0.5 + 0.5) * width, y: (-_vector.y * 0.5 + 0.5) * height };
}
