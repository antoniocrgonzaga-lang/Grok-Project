import * as THREE from 'three';
import { BaseScene } from '../core/BaseScene.js';
import { MISSIONS } from '../data/missions.js';
import { SHIPS } from '../data/ships.js';
import { getActiveShip } from '../systems/save.js';
import { computeMissionPayout, applyMissionResult, computeCargoSale, applyCargoSale } from '../systems/economy.js';
import { MINING_SITES } from '../data/miningSites.js';
import { attachEngineGlows } from '../entities/engineGlow.js';
import { ResultsUI } from '../ui/ResultsUI.js';
import { MiningResultsUI } from '../ui/MiningResultsUI.js';

// =====================================================================
//  ResultsScene — calcula e paga, salva, e mostra o resumo.
//
//  Dois modos:
//   mode 'mission' -> { missionId, outcome, stats }: pagamento da missão
//   mode 'mining'  -> { siteId, cargo, lostCargo, destroyed, time }:
//                     venda automática da carga de minério
//
//  O pagamento acontece UMA vez, no enter(), e o jogo é salvo na hora: se
//  o jogador fechar a aba nesta tela, não perde o que ganhou.
// =====================================================================

export class ResultsScene extends BaseScene {
  async enter(params) {
    super.enter();
    this.game.audio.setMusic('hangar');
    // Paga e salva ANTES de qualquer espera: se algo falhar ao carregar o
    // modelo do fundo, o dinheiro já está garantido.
    const showUI = params.mode === 'mining' ? this.payMining(params) : this.payMission(params);
    this.game.saveGame();

    await this.game.assets.preload([SHIPS[getActiveShip(this.game.state).shipId].model]);
    this.buildBackdrop();

    const ui = showUI();
    this.game.menu.setRoot(ui.root, { initialFocus: '[data-action="continue"]' });
  }

  // Cada modo paga e devolve uma função que monta a tela correspondente.
  payMission({ missionId, outcome, stats }) {
    const mission = MISSIONS[missionId];
    const payout = computeMissionPayout(mission, outcome, stats);
    // Já concluída antes desta partida = replay (não avança a campanha;
    // completedMissions não muda).
    const replay = this.game.state.completedMissions.includes(missionId);
    applyMissionResult(this.game.state, missionId, outcome, payout);
    return () =>
      new ResultsUI(this.game.ui, {
        mission,
        outcome,
        stats,
        payout,
        credits: this.game.state.credits,
        replay,
        onContinue: () => this.game.scenes.change('HANGAR'),
        // Jogar a mesma missão de novo, direto (com a mesma nave e peças).
        onReplay: () => this.game.scenes.change('MISSION', { missionId }),
      });
  }

  payMining({ siteId, cargo, lostCargo, destroyed, time }) {
    const sale = computeCargoSale(cargo);
    applyCargoSale(this.game.state, sale);
    return () =>
      new MiningResultsUI(this.game.ui, {
        site: MINING_SITES[siteId],
        sale,
        lostCargo,
        destroyed,
        time,
        credits: this.game.state.credits,
        onContinue: () => this.game.scenes.change('HANGAR'),
      });
  }

  // Fundo simples: a nave do jogador girando devagar sob uma luz dramática.
  buildBackdrop() {
    this.scene3d.background = new THREE.Color(0x05070d);
    this.scene3d.environment = this.game.renderer.environment;
    this.scene3d.environmentIntensity = 0.6;
    this.scene3d.add(new THREE.HemisphereLight(0x6a7cff, 0x1a1010, 0.6));
    const key = new THREE.DirectionalLight(0xffffff, 2.5);
    key.position.set(5, 6, 4);
    this.scene3d.add(key);

    const owned = getActiveShip(this.game.state);
    this.ship = this.game.assets.get(SHIPS[owned.shipId].model);
    // Naves grandes (a Sombria, 20 m) diminuem para caber ao lado do painel.
    const length = new THREE.Box3().setFromObject(this.ship).getSize(new THREE.Vector3()).z;
    this.ship.scale.multiplyScalar(Math.min(1, 13 / length));
    attachEngineGlows(this.ship).set(0.5);
    this.scene3d.add(this.ship);

    // Nave à direita do painel de resultado.
    this.camera.position.set(-5, 2.5, 14);
    this.camera.lookAt(-5, 0, 0);
  }

  update(dt) {
    this.ship.rotation.y += dt * 0.4;
  }
}
