import { SHIPS } from '../data/ships.js';
import { t, locShip, langSwitcherHtml, bindLangSwitcher, onLangChange } from '../i18n/index.js';
import { createElement, escapeHtml } from './dom.js';
import { shipStatsHtml } from './shipStats.js';

// Tela de jogo novo: escolher a primeira nave entre as "starter".
export class NewGameUI {
  constructor(uiRoot, { onPreview, onConfirm, onBack = null, onLoad = null }) {
    const starters = Object.entries(SHIPS).filter(([, ship]) => ship.starter);
    this.starters = starters;
    this.selectedId = starters[0][0];
    this.callbacks = { onPreview, onConfirm, onBack, onLoad };

    this.root = createElement('<div class="new-game"></div>');
    uiRoot.appendChild(this.root);

    this.render();
    this.unsubLang = onLangChange(() => this.render());
  }

  render() {
    const { onPreview, onConfirm, onBack, onLoad } = this.callbacks;
    const cards = this.starters
      .map(
        ([id, ship]) => `
        <button class="ship-card" data-ship="${id}">
          <div class="ship-card-header">
            <span class="ship-card-name">${escapeHtml(locShip(id, 'name'))}</span>
            <span class="ship-card-class">${escapeHtml(locShip(id, 'class'))}</span>
          </div>
          <p class="ship-card-desc">${escapeHtml(locShip(id, 'description'))}</p>
          <div class="ship-card-stats">${shipStatsHtml(id, ship.defaultLoadout)}</div>
        </button>`,
      )
      .join('');

    this.root.innerHTML = `
      <div class="panel new-game-panel">
        <div class="new-game-header">
          <h1 class="game-title">${escapeHtml(t('app.gameTitle'))}</h1>
          ${langSwitcherHtml('newgame-lang')}
        </div>
        <h2>${escapeHtml(t('newGame.subtitle'))}</h2>
        <p class="hint">${escapeHtml(t('newGame.hint'))}</p>
        <div class="ship-cards">${cards}</div>
        <div class="new-game-actions">
          <button class="btn btn-primary btn-large" data-action="confirm">${escapeHtml(t('newGame.confirm'))}</button>
          ${onLoad ? `<button class="btn" data-action="load">${escapeHtml(t('newGame.load'))}</button>` : ''}
          ${onBack ? `<button class="btn" data-action="back">${escapeHtml(t('newGame.back'))}</button>` : ''}
        </div>
        <div class="menu-hint">${escapeHtml(t('common.menuHint'))}</div>
      </div>
    `;

    bindLangSwitcher(this.root);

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
    if (this.unsubLang) this.unsubLang();
    this.root.remove();
  }
}
