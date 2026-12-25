import * as THREE from 'three';
import { EventBus } from './EventBus.js';
import { disposeObject } from './dispose.js';

// BaseScene: o "contrato" que toda cena do jogo segue.
//
// Toda cena tem:
//   - scene3d: o mundo 3D do Three.js (objetos, luzes)
//   - camera:  de onde o mundo é visto
//   - bus:     o EventBus próprio da cena (ver EventBus.js)
//   - enter(params), update(dt), exit()
//
// Por que uma classe base: o exit() é onde se libera a memória de GPU, e é
// muito fácil esquecer isso numa cena nova. Aqui o exit() padrão já faz a
// limpeza; as cenas que estendem só precisam chamar super.exit().

export class BaseScene {
  constructor(game) {
    // game dá acesso aos serviços compartilhados: renderer, input, save,
    // assets, ui, scenes (o SceneManager). Ver Game.js.
    this.game = game;
    this.scene3d = null;
    this.camera = null;
    this.bus = null;
  }

  // Chamado ao entrar na cena. params vem de scenes.change(nome, params).
  // Pode ser async (retornar uma Promise): o SceneManager espera terminar
  // antes de começar a chamar update(). Útil para carregar modelos .glb.
  enter(params) {
    this.scene3d = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.5, 40000);
    this.bus = new EventBus();
  }

  // Chamado a cada quadro. dt = segundos desde o quadro anterior.
  update(dt) {}

  // Chamado ao sair da cena. Libera tudo para a próxima cena começar limpa.
  exit() {
    if (this.scene3d) disposeObject(this.scene3d);
    if (this.bus) this.bus.clear();
    // Esquece os menus desta cena (o HTML deles será removido abaixo).
    this.game.menu.clear();
    // Remove qualquer HTML que a cena tenha colocado na camada de UI.
    this.game.ui.innerHTML = '';
    this.scene3d = null;
    this.camera = null;
    this.bus = null;
  }
}
