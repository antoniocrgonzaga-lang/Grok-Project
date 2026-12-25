import * as THREE from 'three';
import { FlightScene } from './FlightScene.js';
import { ENEMIES } from '../data/enemies.js';
import { ORES } from '../data/ores.js';
import { MINING_SITES } from '../data/miningSites.js';
import { MINING_DEATH_CARGO_LOSS } from '../data/balance.js';
import { createMiningField, BACKDROP_MODELS } from '../environments/miningField.js';
import { MiningLaser } from '../systems/mining.js';
import { MiningHUD } from '../ui/MiningHUD.js';

// =====================================================================
//  MiningScene — mineração num dos locais de miningSites.js.
//
//  O voo, as armas, a pausa e o HUD vêm da base FlightScene. Aqui fica o
//  que é da mineração:
//   - o botão secundário (F / mouse direito / LT) vira o laser de
//     mineração (o teleguiado fica desligado; a arma primária continua,
//     para se defender dos drones)
//   - drones piratas atacam de tempos em tempos, conforme o perigo do local
//   - pausa -> "Voltar ao hangar": vende a carga (tela de resumo)
//   - nave destruída: perde parte da carga (MINING_DEATH_CARGO_LOSS) e
//     volta ao hangar com o resto; a nave não é perdida
//
//  Recebe { siteId }.
// =====================================================================

const END_DELAY = 3;

export class MiningScene extends FlightScene {
  async enter({ siteId }) {
    super.enter();
    this.siteId = siteId;
    this.site = MINING_SITES[siteId];

    const backdropModel = BACKDROP_MODELS[this.site.backdrop];
    await this.enterFlight({
      createEnv: () => createMiningField(this.scene3d, this.site, { assets: this.game.assets, renderer: this.game.renderer.webgl }),
      extraModels: [
        ...(this.site.drones ? [ENEMIES.pirate_drone.model] : []),
        ...(backdropModel ? [backdropModel] : []),
      ],
      pause: {
        onLeave: () => this.finish(false),
        leaveLabel: 'Voltar ao hangar e vender a carga',
        leaveDanger: false,
        hint: 'Você fica com tudo o que coletou até agora.',
      },
    });

    // Na mineração, o canhão lateral leva o laser de mineração: o
    // teleguiado fica desligado (sem trava nem cargas no HUD).
    this.player.missile = null;
    this.player.missileSlots = [];

    this.miner = new MiningLaser(this.scene3d, this.bus, this.player.miningLaser, this.player.cargoCapacity);
    this.miningHud = new MiningHUD(this.hud.root);
    this.miningActive = false;
    this.time = 0;
    this.lostCargo = null;
    this.destroyed = false;
    this.endTimer = 0;
    this.droneTimer = this.site.drones ? randomBetween(this.site.drones.interval) : Infinity;
    this.fullWarned = false;

    this.listenToMiningEvents();
    this.hud.showMessage(this.site.name.toUpperCase(), 3);
    this.game.audio.setMusic('mining');
  }

  listenToMiningEvents() {
    this.bus.on('oreCollected', ({ oreId }) => {
      this.game.audio.play('ore', { volume: 0.7 });
      this.hud.showHint(`+1 ${ORES[oreId].name}`, 1);
      if (this.miner.isFull && !this.fullWarned) {
        this.fullWarned = true;
        this.hud.showMessage('COMPARTIMENTO CHEIO', 3, 'success');
      }
    });
    this.bus.on('cargoFull', () => {
      this.hud.showHint('COMPARTIMENTO CHEIO — Esc para voltar ao hangar', 1.5);
    });
    this.bus.on('laserOverheated', () => {
      this.game.audio.play('overheat', { volume: 0.8 });
      this.hud.showHint('LASER SUPERAQUECIDO — aguarde esfriar', 2);
    });
    this.bus.on('shipDestroyed', ({ ship }) => {
      if (ship !== this.player || this.ended) return;
      this.ended = true;
      this.destroyed = true;
      this.lostCargo = this.miner.loseFraction(MINING_DEATH_CARGO_LOSS);
      this.endTimer = END_DELAY;
      this.hud.showMessage('NAVE DESTRUÍDA — parte da carga se perdeu', END_DELAY, 'danger');
    });
  }

  // Botão secundário = laser de mineração (segurar).
  handleSecondaryButton(input) {
    this.miningActive = input.isDown('fireMissile');
  }

  update(dt) {
    if (!this.handlePause()) return;
    this.time += dt;

    this.updateFlightWorld(dt);
    this.miner.update(dt, this.player, this.env.nodes, this.miningActive && !this.ended);
    const laserSound = this.game.audio.loop('mining');
    if (laserSound) laserSound.set(this.miner.firing, this.miner.heat);
    this.updateDrones(dt);

    this.updateHud(dt, this);
    this.miningHud.update(this.miner, this.env.nodes, this.player, this.camera);

    if (this.ended) {
      this.endTimer -= dt;
      if (this.endTimer <= 0) this.finish(true);
    }
  }

  // Texto do topo do HUD (o HUD chama getStatus() como faz com objetivos).
  getStatus() {
    const remaining = this.env.nodes.filter((node) => !node.depleted).length;
    const drones = this.enemies.filter((enemy) => enemy.alive).length;
    return {
      title: this.site.name,
      detail: drones > 0 ? `⚠ ${drones} drone(s) pirata(s) atacando!` : `Nós de minério restantes: ${remaining}`,
    };
  }

  // Ataques de drones: a cada intervalo (sorteado no local), surge um
  // grupo a ~500 m do jogador, fora da linha de visão imediata.
  updateDrones(dt) {
    if (!this.site.drones || this.ended) return;
    this.droneTimer -= dt;
    if (this.droneTimer > 0) return;
    this.droneTimer = randomBetween(this.site.drones.interval);
    const count = Math.round(randomBetween(this.site.drones.count));
    const side = new THREE.Vector3(Math.random() - 0.5, (Math.random() - 0.5) * 0.3, Math.random() - 0.5).normalize();
    const center = this.player.position.clone().addScaledVector(side, 500);
    for (let i = 0; i < count; i++) {
      const offset = new THREE.Vector3((Math.random() - 0.5) * 60, (Math.random() - 0.5) * 30, (Math.random() - 0.5) * 60);
      this.spawnEnemy('pirate_drone', center.clone().add(offset));
    }
    this.hud.showMessage('⚠ DRONES PIRATAS', 2.5, 'danger');
    this.game.audio.play('alarmWave', { volume: 0.6 });
  }

  // Volta ao hangar (pela pausa ou depois de destruído) com a carga.
  finish(destroyed) {
    this.leaveTo('RESULTS', {
      mode: 'mining',
      siteId: this.siteId,
      cargo: { ...this.miner.cargo },
      lostCargo: this.lostCargo,
      destroyed,
      time: this.time,
    });
  }
}

function randomBetween([min, max]) {
  return min + Math.random() * (max - min);
}
