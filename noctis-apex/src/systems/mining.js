import * as THREE from 'three';
import { ORES } from '../data/ores.js';

// =====================================================================
//  mining.js — laser de mineração, aquecimento e compartimento de carga.
//
//  Como funciona:
//   - Segurando o botão, o laser procura o nó de minério mais perto da
//     mira (dentro do alcance e de um cone à frente do nariz).
//   - A extração enche uma barra; cada barra cheia = 1 unidade na carga.
//     Tempo por unidade = UNIT_TIME × dureza do minério ÷ potência do laser.
//   - Extraindo, o laser esquenta (heatRate %/s); parado, esfria
//     (coolRate %/s). Em 100% ele TRAVA por overheatLockout segundos.
//   - Compartimento cheio: o laser não extrai mais (volte ao hangar).
//
//  Eventos no bus da cena:
//   'oreCollected'   { oreId, total }
//   'nodeDepleted'   { node }
//   'laserOverheated'
//   'cargoFull'
// =====================================================================

const UNIT_TIME = 1.6; // segundos por unidade (minério dureza 1, laser potência 1)
const AIM_CONE = 0.3; // radianos: o nó precisa estar perto da mira

const _toNode = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _start = new THREE.Vector3();

export class MiningLaser {
  constructor(scene3d, bus, def, capacity) {
    this.bus = bus;
    this.def = def;
    this.capacity = capacity;
    this.cargo = {}; // { oreId: unidades }
    this.heat = 0; // 0 a 100
    this.lockout = 0; // segundos travado por superaquecimento
    this.progress = 0; // 0 a 1 da unidade sendo extraída
    this.node = null; // nó sendo extraído agora (ou null)
    this.lastNode = null; // último nó extraído (o progresso é dele)
    this.firing = false; // o raio está ligado neste quadro

    // Raio do laser: um cilindro fino esticado do cano até o cristal.
    const geometry = new THREE.CylinderGeometry(0.18, 0.35, 1, 6, 1, true);
    geometry.rotateX(Math.PI / 2); // eixo do cilindro em Z
    geometry.translate(0, 0, 0.5); // começa na origem e vai até z = 1
    this.beam = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(def.color).multiplyScalar(3),
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.beam.visible = false;
    scene3d.add(this.beam);
  }

  get used() {
    return Object.values(this.cargo).reduce((sum, units) => sum + units, 0);
  }

  get isFull() {
    return this.used >= this.capacity;
  }

  // active = o jogador está segurando o botão de mineração.
  update(dt, ship, nodes, active) {
    this.firing = false;
    this.beam.visible = false;

    if (this.lockout > 0) {
      // Travado: só esfria.
      this.lockout -= dt;
      this.heat = Math.max(0, this.heat - this.def.coolRate * dt);
      this.node = null;
      return;
    }

    const node = active && ship.alive ? this.findNode(ship, nodes) : null;
    this.node = node;
    // Soltar o botão (para esfriar o laser, por exemplo) NÃO perde o
    // progresso; só mirar num cristal diferente recomeça a unidade.
    if (node && node !== this.lastNode) {
      this.lastNode = node;
      this.progress = 0;
    }

    if (!node || this.isFull) {
      if (active && this.isFull) this.bus.emit('cargoFull');
      this.heat = Math.max(0, this.heat - this.def.coolRate * dt);
      return;
    }

    // --- Extraindo ---
    this.firing = true;
    this.heat += this.def.heatRate * dt;
    const hardness = ORES[node.oreId].hardness;
    this.progress += (dt * this.def.power) / (UNIT_TIME * hardness);

    if (this.progress >= 1) {
      this.progress = 0;
      node.units -= 1;
      this.cargo[node.oreId] = (this.cargo[node.oreId] || 0) + 1;
      this.bus.emit('oreCollected', { oreId: node.oreId, total: this.cargo[node.oreId] });
      // O cacho de cristais encolhe conforme o nó esvazia.
      node.group.scale.setScalar(0.4 + 0.6 * (node.units / node.maxUnits));
      if (node.units <= 0) {
        node.depleted = true;
        node.group.visible = false;
        this.node = null;
        this.lastNode = null;
        this.bus.emit('nodeDepleted', { node });
      }
    }

    if (this.heat >= 100) {
      this.heat = 100;
      this.lockout = this.def.overheatLockout;
      this.progress = 0;
      this.node = null;
      this.bus.emit('laserOverheated');
    }

    this.updateBeam(ship, node);
  }

  // Nó com unidades, ao alcance, dentro do cone de mira; o mais perto
  // da mira ganha.
  findNode(ship, nodes) {
    ship.getForward(_forward);
    let best = null;
    let bestAngle = AIM_CONE;
    for (const node of nodes) {
      if (node.depleted) continue;
      _toNode.subVectors(node.position, ship.position);
      if (_toNode.length() > this.def.range) continue;
      const angle = _forward.angleTo(_toNode);
      if (angle < bestAngle) {
        bestAngle = angle;
        best = node;
      }
    }
    return best;
  }

  updateBeam(ship, node) {
    // Sai do nariz (um pouco à frente do centro da nave).
    _start.set(0, -0.5, -4).applyMatrix4(ship.object3d.matrixWorld);
    const length = _start.distanceTo(node.position);
    this.beam.position.copy(_start);
    this.beam.lookAt(node.position); // o +Z do raio aponta para o cristal
    this.beam.scale.set(1 + Math.random() * 0.3, 1 + Math.random() * 0.3, length);
    this.beam.visible = true;
  }

  // Remove uma fração da carga (nave destruída). Retorna o que se perdeu.
  loseFraction(fraction) {
    const lost = {};
    for (const [oreId, units] of Object.entries(this.cargo)) {
      const amount = Math.round(units * fraction);
      if (amount > 0) {
        lost[oreId] = amount;
        this.cargo[oreId] = units - amount;
      }
    }
    return lost;
  }
}
