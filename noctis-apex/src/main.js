// Ponto de entrada: monta o Game, registra as cenas e começa no hangar.

import { initI18n } from './i18n/index.js';
import { Game } from './core/Game.js';
import { HangarScene } from './scenes/HangarScene.js';
import { MissionScene } from './scenes/MissionScene.js';
import { ResultsScene } from './scenes/ResultsScene.js';
import { MiningScene } from './scenes/MiningScene.js';

initI18n();

const game = new Game({
  canvas: document.getElementById('game-canvas'),
  uiRoot: document.getElementById('ui'),
});

// Os nomes aqui são os "estados" da máquina de estados (SceneManager.js).
game.scenes.register('HANGAR', HangarScene);
game.scenes.register('MISSION', MissionScene);
game.scenes.register('RESULTS', ResultsScene);
game.scenes.register('MINING', MiningScene);

game.start('HANGAR');

// Exposto no console do navegador para depuração (ex.: game.state.credits = 99999).
window.game = game;
