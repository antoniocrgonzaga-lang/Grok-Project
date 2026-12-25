import { Renderer } from './Renderer.js';
import { SceneManager } from './SceneManager.js';
import { InputSystem } from '../systems/input/InputSystem.js';
import { AssetRegistry } from '../assets/AssetRegistry.js';
import { MenuNavigator } from '../ui/MenuNavigator.js';
import { AudioSystem } from '../systems/audio/AudioSystem.js';
import * as save from '../systems/save.js';

// Game: o "contexto" compartilhado por todas as cenas + o loop principal.
//
// Toda cena recebe o game no construtor e acessa por ele:
//   game.renderer  -> desenha (Renderer.js)
//   game.input     -> teclado/mouse/gamepad em forma de ações
//   game.assets    -> modelos 3D por id
//   game.scenes    -> troca de cena
//   game.ui        -> a <div id="ui"> onde as cenas colocam HTML
//   game.menu      -> navegação dos menus por teclado/controle
//   game.audio     -> sons e música (systems/audio)
//   game.state     -> o progresso do jogador (créditos, naves...) ou null
//   game.slot      -> em qual dos 5 slots de save esse jogo é gravado
//   game.settings  -> configurações (bloom, sensibilidade...)
//
// Usamos um objeto central em vez de "variáveis globais" para deixar
// explícito de onde cada coisa vem.

// Maior passo de tempo aceito por quadro. Se o jogo travar por 1 segundo
// (ou a aba ficar em segundo plano), um dt enorme faria naves atravessarem
// paredes e projéteis "pularem" alvos. Limitando, o jogo só fica mais
// lento por um instante em vez de quebrar a simulação.
const MAX_DT = 1 / 30;

export class Game {
  constructor({ canvas, uiRoot }) {
    this.canvas = canvas;
    this.ui = uiRoot;
    this.renderer = new Renderer(canvas);
    this.settings = save.loadSettings();
    this.renderer.setBloom(this.settings.bloom);
    this.input = new InputSystem(canvas, this.settings);
    this.menu = new MenuNavigator(this.input);
    this.audio = new AudioSystem(this.settings);
    // Sons dos menus: o navegador avisa ao mover o destaque e ao voltar;
    // qualquer clique em botão/item da interface (mouse, Enter ou A, que
    // viram clique) toca o "confirmar".
    this.menu.onSound = (name) => this.audio.play(name);
    uiRoot.addEventListener('click', (event) => {
      if (event.target.closest('button, [data-nav]')) this.audio.play('uiConfirm');
    });
    this.assets = new AssetRegistry();
    this.scenes = new SceneManager(this);
    // Continua o último jogo (null = nenhum save: tela de jogo novo).
    const last = save.loadLastGame();
    this.state = last ? last.state : null;
    this.slot = last ? last.slot : null;

    this.lastTime = 0;
    this.loop = this.loop.bind(this);
  }

  start(firstSceneName) {
    this.scenes.change(firstSceneName);
    requestAnimationFrame((time) => {
      this.lastTime = time;
      requestAnimationFrame(this.loop);
    });
  }

  // O coração do jogo: roda ~60 vezes por segundo.
  loop(time) {
    const dt = Math.min((time - this.lastTime) / 1000, MAX_DT);
    this.lastTime = time;

    this.input.update(); // lê gamepad, calcula eixos
    this.scenes.update(dt); // a cena atual simula um passo
    this.menu.update(dt); // navegação de menus (se houver menu na tela)
    this.audio.update(dt); // música (sequenciador)

    const scene = this.scenes.current;
    if (scene && scene.scene3d && scene.camera && !this.scenes.loading) {
      this.renderer.render(scene.scene3d, scene.camera);
    }

    this.input.endFrame(); // limpa "teclas apertadas neste quadro"
    requestAnimationFrame(this.loop);
  }

  // Atalhos para persistir: as cenas alteram game.state/settings e chamam
  // estes métodos. Ninguém fala com o localStorage diretamente.
  // Grava o jogo em andamento no slot dele (a cada compra, missão...).
  saveGame() {
    if (this.state && this.slot) save.saveToSlot(this.slot, this.state);
  }

  saveSettings() {
    save.saveSettings(this.settings);
    this.renderer.setBloom(this.settings.bloom);
    this.input.applySettings(this.settings);
    this.audio.applySettings(this.settings);
  }
}
