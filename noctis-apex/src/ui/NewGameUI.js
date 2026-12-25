import { SHIPS } from '../data/ships.js';
import { createElement, escapeHtml } from './dom.js';
import { shipStatsHtml } from './shipStats.js';

// Tela de jogo novo: escolher a primeira nave entre as "starter".
// Clicar num cartão mostra a nave no hangar 3D (onPreview); "Confirmar"
// cria o save (onConfirm). A UI não cria o save sozinha: quem decide é
// a HangarScene.
//   onBack -> se existir, mostra "Voltar" (cancelar o jogo novo e voltar
//             ao jogo aberto)
//   onLoad -> se existir, mostra "Carregar jogo" (há saves nos slots)

export class NewGameUI {
  constructor(uiRoot, { onPreview, onConfirm, onBack = null, onLoad = null }) {
    const starters = Object.entries(SHIPS).filter(([, ship]) => ship.starter);
    this.selectedId = starters[0][0];

    const cards = starters
      .map(
        ([id, ship]) => `
        <button class="ship-card" data-ship="${id}">
          <div class="ship-card-header">
            <span class="ship-card-name">${escapeHtml(ship.name)}</span>
            <span class="ship-card-class">${escapeHtml(ship.class)}</span>
          </div>
          <p class="ship-card-desc">${escapeHtml(ship.description)}</p>
          <div class="ship-card-stats">${shipStatsHtml(id, ship.defaultLoadout)}</div>
        </button>`,
      )
      .join('');

    this.root = createElement(`
      <div class="new-game">
        <div class="panel new-game-panel">
          <h1 class="game-title">HANGAR ORBITAL</h1>
          <h2>Escolha sua primeira nave</h2>
          <p class="hint">Você poderá comprar as outras depois, na concessionária.</p>
          <div class="ship-cards">${cards}</div>
          <div class="new-game-actions">
            <button class="btn btn-primary btn-large" data-action="confirm">Confirmar e entrar no hangar</button>
            ${onLoad ? '<button class="btn" data-action="load">Carregar jogo…</button>' : ''}
            ${onBack ? '<button class="btn" data-action="back">Voltar ao jogo atual</button>' : ''}
          </div>
          <div class="menu-hint">Navegar: setas / WASD / 🎮 direcional · Confirmar: Enter / 🎮 A · Voltar: Esc / 🎮 B</div>
        </div>
      </div>
    `);
    uiRoot.appendChild(this.root);

    this.root.querySelectorAll('.ship-card').forEach((card) => {
      card.addEventListener('click', () => {
        this.select(card.dataset.ship);
        onPreview(this.selectedId);
      });
    });
    this.root.querySelector('[data-action="confirm"]').addEventListener('click', () => {
      onConfirm(this.selectedId);
    });
    if (onLoad) this.root.querySelector('[data-action="load"]').addEventListener('click', onLoad);
    if (onBack) this.root.querySelector('[data-action="back"]').addEventListener('click', onBack);
    this.select(this.selectedId);
  }

  select(shipId) {
    this.selectedId = shipId;
    this.root.querySelectorAll('.ship-card').forEach((card) => {
      card.classList.toggle('selected', card.dataset.ship === shipId);
    });
  }

  destroy() {
    this.root.remove();
  }
}
