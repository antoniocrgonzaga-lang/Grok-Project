import { createElement, escapeHtml } from './dom.js';
import { t } from '../i18n/index.js';

// Diálogo "Tem certeza?" do próprio jogo.
// danger: true = botão vermelho (apagar, abandonar); false = azul (comprar).
export function showConfirm(uiRoot, menu, { title, message, confirmLabel = t('common.confirm'), danger = true, onConfirm }) {
  const root = createElement(`
    <div class="overlay confirm-dialog">
      <div class="panel confirm-panel">
        <h2>${escapeHtml(title)}</h2>
        <p>${escapeHtml(message)}</p>
        <div class="confirm-buttons">
          <button class="btn" data-action="cancel">${escapeHtml(t('common.cancel'))}</button>
          <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-action="confirm">${escapeHtml(confirmLabel)}</button>
        </div>
      </div>
    </div>
  `);
  uiRoot.appendChild(root);

  const close = () => {
    menu.pop();
    root.remove();
  };
  root.querySelector('[data-action="cancel"]').addEventListener('click', close);
  root.querySelector('[data-action="confirm"]').addEventListener('click', () => {
    close();
    onConfirm();
  });

  menu.push(root, { initialFocus: '[data-action="cancel"]', onBack: close });
}
