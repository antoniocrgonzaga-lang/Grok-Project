import * as THREE from 'three';
import { FlightScene } from './FlightScene.js';
import { ENEMIES } from '../data/enemies.js';
import { MISSIONS } from '../data/missions.js';
import { ENVIRONMENTS, environmentModels } from '../environments/index.js';
import { STRUCTURES } from '../data/structures.js';
import { OBJECTIVES } from '../objectives/index.js';

// =====================================================================
//  MissionScene — missão de combate.
//
//  O voo, as armas, os inimigos, a pausa e o HUD vêm da base FlightScene.
//  Aqui fica só o que é próprio da missão: objetivo, estatísticas e
//  vitória/derrota.
//
//  Recebe { missionId }. Tudo que varia vem dos dados:
//   - ambiente (órbita/atmosfera)  -> environments/ (+ mission.backdrop:
//                                     qual planeta aparece ao fundo)
//   - estrutura a defender         -> data/structures.js (mission.structure)
//   - objetivo (eliminar/defender) -> objectives/
//   - inimigos e ondas             -> data/missions.js e data/enemies.js
//   - nave do jogador              -> save + data/ships.js + data/parts.js
// =====================================================================

const END_DELAY = 3; // segundos entre vitória/derrota e a tela de resultado

export class MissionScene extends FlightScene {
  async enter({ missionId }) {
    super.enter();
    this.missionId = missionId;
    this.mission = MISSIONS[missionId];

    // Modelos dos inimigos das ondas (os procedurais não carregam nada) e
    // do cenário (planetas .glb).
    const enemyModels = this.mission.waves.flat().map((group) => ENEMIES[group.enemy].model);
    const structureModels = this.mission.structure ? [STRUCTURES[this.mission.structure].model] : [];
    const envName = this.mission.environment;
    const backdrop = this.mission.backdrop;
    await this.enterFlight({
      createEnv: () => ENVIRONMENTS[envName](this.scene3d, { assets: this.game.assets, backdrop, renderer: this.game.renderer.webgl }),
      extraModels: [...enemyModels, ...structureModels, ...environmentModels(envName, backdrop)],
      pause: {
        onLeave: () => this.finish('abandoned'),
        leaveLabel: 'Abandonar missão',
        leaveConfirm: {
          title: 'Abandonar missão?',
          message: 'Você não receberá nenhum pagamento.',
          confirmLabel: 'Abandonar',
        },
        hint: 'Abandonar não paga nada. Ser destruído paga uma consolação pelos abates.',
      },
    });

    // Estatísticas para a tela de resultado (e bônus).
    this.stats = { time: 0, kills: 0, shotsFired: 0, shotsHit: 0, hullDamageTaken: 0, turretKills: 0 };
    // Estrutura a defender ("Defender posição"): no ponto que o ambiente
    // reservou para ela (env.structureSpot), ou no centro da arena.
    this.structure = null;
    if (this.mission.structure) {
      const spot = this.env.structureSpot ? this.env.structureSpot.clone() : new THREE.Vector3();
      this.structure = this.addStructure(this.mission.structure, spot);
    }
    this.objective = OBJECTIVES[this.mission.type](this.mission, this);
    this.outcome = null; // 'victory' | 'failed' quando a missão acaba
    this.endTimer = 0;

    this.listenToMissionEvents();
    this.hud.showMessage(this.mission.name.toUpperCase(), 3);
    this.game.audio.setMusic('combat');
  }

  listenToMissionEvents() {
    const bus = this.bus;

    bus.on('shotFired', ({ ship }) => {
      if (ship === this.player) this.stats.shotsFired++;
    });

    bus.on('shipHit', ({ ship, source, kind, hullDamage }) => {
      if (ship === this.player) {
        this.stats.hullDamageTaken += hullDamage;
      } else if (source === this.player && kind === 'projectile') {
        this.stats.shotsHit++;
      }
    });

    bus.on('shipDestroyed', ({ ship, killer }) => {
      if (ship === this.player) {
        if (this.endMission('failed')) this.game.audio.play('failure', { volume: 0.8 });
        this.hud.showMessage('NAVE DESTRUÍDA', END_DELAY, 'danger');
      } else if (killer === this.player) {
        this.stats.kills++;
      } else if (killer && killer.isTurret) {
        // Abate das torretas da base: conta à parte (não paga como abate do jogador).
        this.stats.turretKills++;
      }
    });

    bus.on('waveStarted', ({ index, total, hasAce, boss }) => {
      this.game.audio.play(hasAce || boss ? 'alarmAce' : 'alarmWave', { volume: 0.7 });
      if (boss) {
        this.hud.showMessage('⚠ ' + boss, 4, 'danger'); // semi-chefe (enemies.js bossAnnounce)
      } else if (hasAce) {
        this.hud.showMessage('⚠ ÁS INIMIGO DETECTADO', 3, 'danger');
      } else if (total) {
        this.hud.showMessage(`ONDA ${index + 1} DE ${total}`, 2.5);
      } else {
        this.hud.showMessage('⚠ NOVA ONDA INIMIGA', 2.5); // modo "resistir": sem total
      }
    });

    // Estrutura destruída (objetivo "Defender posição"): missão falha.
    bus.on('objectiveFailed', ({ reason }) => {
      if (this.endMission('failed')) {
        this.hud.showMessage(reason, END_DELAY, 'danger');
        this.game.audio.play('failure', { volume: 0.8 });
      }
    });

    bus.on('objectiveComplete', () => {
      if (this.endMission('victory')) {
        this.hud.showMessage('MISSÃO CUMPRIDA', END_DELAY, 'success');
        this.game.audio.play('success', { volume: 0.8 });
      }
    });
  }

  update(dt) {
    if (!this.handlePause()) return;
    if (!this.outcome) this.stats.time += dt;

    this.updateFlightWorld(dt);
    this.objective.update(dt);
    this.updateHud(dt, this.objective);

    // Fim de missão: espera alguns segundos (para ver a explosão ou
    // comemorar) e vai para o resultado.
    if (this.outcome) {
      this.endTimer -= dt;
      if (this.endTimer <= 0) this.finish(this.outcome);
    }
  }

  // Marca o fim (vitória ou derrota). Retorna false se já tinha acabado:
  // se o jogador morrer e o último inimigo explodir juntos, vale o que
  // aconteceu primeiro.
  endMission(outcome) {
    if (this.outcome) return false;
    this.outcome = outcome;
    this.ended = true;
    this.endTimer = END_DELAY;
    return true;
  }

  finish(outcome) {
    // Quanto da estrutura sobrou (0 a 1), para o bônus "estrutura intacta".
    if (this.structure) this.stats.structureHealth = this.structure.alive ? this.structure.healthFraction : 0;
    this.leaveTo('RESULTS', {
      mode: 'mission',
      missionId: this.missionId,
      outcome,
      stats: { ...this.stats },
    });
  }
}
