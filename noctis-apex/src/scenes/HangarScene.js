import * as THREE from 'three';
import { BaseScene } from '../core/BaseScene.js';
import { SHIPS } from '../data/ships.js';
import { createHangarSet } from '../environments/hangar.js';
import { attachEngineGlows } from '../entities/engineGlow.js';
import { createNewGame, getActiveShip, firstEmptySlot, loadSlot, deleteSlot, listSlots } from '../systems/save.js';
import { showSlotPicker } from '../ui/SlotPicker.js';
import { buyPart, equipPart, buyShip, setActiveShip, upgradeShip } from '../systems/economy.js';
import { disposeObject } from '../core/dispose.js';
import { NewGameUI } from '../ui/NewGameUI.js';
import { HangarUI } from '../ui/HangarUI.js';
import { showConfirm } from '../ui/ConfirmDialog.js';

// =====================================================================
//  HangarScene — hub principal.
//
//  - Sem jogo aberto: mostra a escolha da nave inicial (NewGameUI).
//  - Com jogo: mostra o menu do hangar (HangarUI).
//  - Slots de save (5): o jogo aberto grava no slot dele (game.slot).
//    Salvar/carregar/novo jogo usam a tela de slots (ui/SlotPicker.js).
//  Em ambos, a nave fica na plataforma e a câmera orbita devagar.
// =====================================================================

const ORBIT_RADIUS = 17; // distância mínima da câmera (naves até ~20 m na vitrine)
const ORBIT_SPEED = 0.12; // radianos por segundo
// Na vitrine, as naves aparecem em PROPORÇÃO ao tamanho real (um pouco
// ampliadas): a Sombria, nave de luxo, tem que parecer maior que as
// iniciais. Naves grandes afastam a câmera para caber na tela.
const DISPLAY_SCALE = 1.25;

export class HangarScene extends BaseScene {
  // async: espera os modelos .glb baixarem antes de montar a cena (o
  // SceneManager mostra "Carregando…" enquanto isso).
  async enter() {
    super.enter();
    // Todas as naves podem aparecer na plataforma: na escolha inicial e na
    // concessionária. Depois da primeira vez ficam no cache (instantâneo).
    await this.game.assets.preload(Object.values(SHIPS).map((ship) => ship.model));

    // Cenário com o espelho do piso e o "retrato" 360° do próprio hangar
    // como mapa de reflexo (os metais e a nave refletem o galpão).
    this.set = createHangarSet(this.scene3d, { renderer: this.game.renderer.webgl });
    this.scene3d.environment = this.set.environment || this.game.renderer.environment;
    this.scene3d.environmentIntensity = 0.75;
    this.game.audio.setMusic('hangar');
    this.shipModel = null;
    this.orbitAngle = 0.6;
    this.orbitRadius = ORBIT_RADIUS; // ajustado ao tamanho da nave em displayShip()
    this.time = 0;
    this.ui = null;

    if (this.game.state) {
      this.showHangar();
    } else {
      this.showNewGame();
    }
  }

  // cancelable: há um jogo aberto (veio de "Novo jogo" no hangar): dá
  // para voltar a ele sem criar nada.
  showNewGame({ cancelable = false } = {}) {
    const backToGame = () => {
      this.ui.destroy();
      this.showHangar();
    };
    const hasSaves = listSlots().some((entry) => entry.state);
    this.ui = new NewGameUI(this.game.ui, {
      onPreview: (shipId) => this.displayShip(shipId),
      onConfirm: (shipId) => {
        const state = createNewGame(shipId);
        // Jogo novo nunca grava por cima sem perguntar: vai para o
        // primeiro slot vazio; sem vaga, o jogador escolhe qual substituir.
        const slot = firstEmptySlot();
        if (slot) {
          this.startGame(state, slot);
        } else {
          showSlotPicker(this.game.ui, this.game.menu, {
            mode: 'new',
            currentSlot: this.game.slot,
            onPick: (chosen) => this.startGame(state, chosen),
          });
        }
      },
      onBack: cancelable ? backToGame : null,
      onLoad: hasSaves ? () => this.openLoad() : null,
    });
    this.displayShip(this.ui.selectedId);
    this.game.menu.setRoot(this.ui.root, {
      initialFocus: '.ship-card.selected',
      onBack: cancelable ? backToGame : undefined,
    });
  }

  // Começa um jogo (novo) gravando no slot escolhido.
  startGame(state, slot) {
    this.game.state = state;
    this.game.slot = slot;
    this.game.saveGame();
    this.ui.destroy();
    this.showHangar();
  }

  // "Carregar jogo": abre o slot escolhido (recarrega o hangar com ele).
  openLoad() {
    showSlotPicker(this.game.ui, this.game.menu, {
      mode: 'load',
      currentSlot: this.game.state ? this.game.slot : null,
      onPick: (slot) => {
        const state = loadSlot(slot);
        if (!state) return;
        this.game.state = state;
        this.game.slot = slot;
        this.game.saveGame(); // marca como o último usado
        this.game.scenes.change('HANGAR');
      },
      onDelete: (slot) => {
        deleteSlot(slot);
        if (slot === this.game.slot) {
          // Apagou o jogo aberto: volta para a escolha de jogo.
          this.game.state = null;
          this.game.slot = null;
          this.game.scenes.change('HANGAR');
        }
      },
    });
  }

  showHangar() {
    const owned = getActiveShip(this.game.state);
    this.displayShip(owned.shipId);
    const state = this.game.state;
    this.ui = new HangarUI(this.game.ui, {
      state,
      settings: this.game.settings,
      menu: this.game.menu,
      slot: () => this.game.slot,
      // A UI só pede; quem altera o save é a economia, e quem salva é a cena.
      callbacks: {
        onLaunchMission: (missionId) => this.game.scenes.change('MISSION', { missionId }),
        onStartMining: (siteId) => this.game.scenes.change('MINING', { siteId }),
        onUpgradeShip: (uid) => {
          if (this.report(upgradeShip(state, uid))) this.afterChange();
        },
        onBuyPart: (partId) => {
          if (this.report(buyPart(state, state.activeShipUid, partId))) {
            equipPart(state, state.activeShipUid, partId); // comprou, já instala
            this.afterChange();
          }
        },
        onEquipPart: (partId) => {
          // Instalar não é compra: sem o "tlim" de caixa (o clique já soa).
          if (this.report(equipPart(state, state.activeShipUid, partId), null)) this.afterChange();
        },
        onBuyShip: (shipId) => {
          if (this.report(buyShip(state, shipId))) this.afterChange();
        },
        onSetActiveShip: (uid) => {
          setActiveShip(state, uid);
          this.afterChange();
        },
        // Concessionária: mostra outra nave na plataforma (null = a ativa).
        onPreviewShip: (shipId) => this.displayShip(shipId || getActiveShip(state).shipId),
        onSettingsChange: () => this.game.saveSettings(),
        // Salvar: grava uma cópia no slot escolhido e passa a usar esse slot.
        onSaveGame: () => {
          showSlotPicker(this.game.ui, this.game.menu, {
            mode: 'save',
            currentSlot: this.game.slot,
            onPick: (slot) => {
              this.game.slot = slot;
              this.game.saveGame();
              this.game.audio.play('purchase', { volume: 0.7 });
              this.ui.gameMessage = `Jogo salvo no Slot ${slot}.`;
              this.ui.refresh();
            },
          });
        },
        onLoadGame: () => this.openLoad(),
        // Novo jogo: o atual continua gravado no slot dele.
        onNewGame: () => {
          this.ui.destroy();
          this.showNewGame({ cancelable: true });
        },
      },
    });
    this.game.menu.setRoot(this.ui.root, {
      initialFocus: '.mission-card[data-nav]',
      onBack: () => this.ui.focusActiveTab(),
    });
  }

  // Depois de comprar/instalar/trocar: salva, atualiza a tela e a nave
  // na plataforma (a nave ativa pode ter mudado).
  async afterChange() {
    this.game.saveGame();
    const shipId = getActiveShip(this.game.state).shipId;
    await this.game.assets.preload([SHIPS[shipId].model]);
    this.displayShip(shipId);
    this.ui.refresh();
  }

  // Resultado de uma operação da economia: { ok, reason }. Se falhou,
  // mostra o motivo num diálogo (funciona com controle) e retorna false.
  // okSound: som do sucesso (o "tlim" de compra por padrão; null = nenhum).
  report(result, okSound = 'purchase') {
    const sound = result.ok ? okSound : 'error';
    if (sound) this.game.audio.play(sound, { volume: 0.8 });
    if (!result.ok) {
      showConfirm(this.game.ui, this.game.menu, {
        title: 'Não foi possível',
        message: result.reason,
        confirmLabel: 'OK',
        danger: false,
        onConfirm: () => {},
      });
    }
    return result.ok;
  }

  // Troca o modelo na plataforma (prévia da escolha inicial ou nave ativa).
  displayShip(shipId) {
    if (this.shipModel) {
      this.set.shipAnchor.remove(this.shipModel);
      // O modelo antigo sai da cena antes do exit(); liberamos já.
      disposeObject(this.shipModel);
    }
    this.shipModel = this.game.assets.get(SHIPS[shipId].model);
    // Mede a nave ANTES de pendurá-la na plataforma (e antes das chamas
    // dos motores), para a medida não incluir a escala da vitrine.
    const size = new THREE.Box3().setFromObject(this.shipModel).getSize(new THREE.Vector3());
    this.set.shipAnchor.scale.setScalar(DISPLAY_SCALE);
    this.orbitRadius = Math.max(ORBIT_RADIUS, size.z * DISPLAY_SCALE * 0.85);
    const engines = attachEngineGlows(this.shipModel);
    engines.set(0.15); // motores em marcha lenta
    this.set.shipAnchor.add(this.shipModel);
  }

  exit() {
    if (this.set) this.set.dispose();
    super.exit();
  }

  update(dt) {
    this.time += dt;
    this.orbitAngle += ORBIT_SPEED * dt;
    this.set.update(dt);

    // Câmera em órbita ao redor da nave, subindo e descendo um pouco.
    const camera = this.camera;
    camera.position.set(
      Math.sin(this.orbitAngle) * this.orbitRadius,
      5.5 + Math.sin(this.time * 0.25) * 1.2,
      Math.cos(this.orbitAngle) * this.orbitRadius,
    );
    // O menu ocupa a esquerda da tela; olhando um pouco à esquerda da nave,
    // ela aparece deslocada para a direita, na área livre.
    const lookTarget = new THREE.Vector3(0, 2.6, 0);
    const right = new THREE.Vector3().subVectors(lookTarget, camera.position).cross(camera.up).normalize();
    lookTarget.addScaledVector(right, -4.5);
    camera.lookAt(lookTarget);
  }
}
