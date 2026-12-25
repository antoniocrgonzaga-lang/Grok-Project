import { createElement, escapeHtml } from './dom.js';

// Diálogo "Tem certeza?" do próprio jogo.
//
// Por que não usar o confirm() do navegador: a caixa nativa não pode ser
// operada pelo controle (gamepad), e o jogo tem que funcionar inteiro
// com mouse, teclado OU controle. Este diálogo é HTML comum, entra como
// uma camada nova no MenuNavigator e sai dela ao fechar.
//
// O botão "Cancelar" começa destacado: apertar Enter/A sem querer nunca
// executa a ação destrutiva.

// danger: true = botão vermelho (apagar, abandonar); false = azul (comprar).
export function showConfirm(uiRoot, menu, { title, message, confirmLabel = 'Confirmar', danger = true, onConfirm }) {
  const root = createElement(`
    <div class="overlay confirm-dialog">
      <div class="panel confirm-panel">
        <h2>${escapeHtml(title)}</h2>
        <p>${escapeHtml(message)}</p>
        <div class="confirm-buttons">
          <button class="btn" data-action="cancel">Cancelar</button>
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
