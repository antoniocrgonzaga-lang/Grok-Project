import { createElement, escapeHtml } from './dom.js';
import { showConfirm } from './ConfirmDialog.js';

// Menu de pausa das cenas de voo (missão e mineração). Só mostra botões e
// avisa a cena pelos callbacks; quem decide o que acontece é a cena.
//
//   onResume      -> "Continuar"
//   onLeave       -> o botão de sair (abandonar a missão / voltar ao hangar)
//   leaveLabel    -> texto desse botão
//   leaveDanger   -> true = botão vermelho
//   leaveConfirm  -> { title, message, confirmLabel } para pedir
//                    confirmação antes de sair, ou null para sair direto
//   hint          -> texto explicativo embaixo

export class PauseMenu {
  constructor(uiRoot, menu, { onResume, onLeave, leaveLabel, leaveDanger = true, leaveConfirm = null, hint = '' }) {
    this.root = createElement(`
      <div class="overlay pause-menu" style="display:none">
        <div class="panel pause-panel">
          <h2>Pausado</h2>
          <button class="btn btn-primary" data-action="resume">Continuar</button>
          <button class="btn ${leaveDanger ? 'btn-danger' : ''}" data-action="leave">${escapeHtml(leaveLabel)}</button>
          ${hint ? `<p class="hint">${escapeHtml(hint)}</p>` : ''}
          <div class="menu-hint">Esc / 🎮 Start ou B: continuar</div>
        </div>
      </div>
    `);
    uiRoot.appendChild(this.root);
    this.root.querySelector('[data-action="resume"]').addEventListener('click', onResume);
    this.root.querySelector('[data-action="leave"]').addEventListener('click', () => {
      if (!leaveConfirm) {
        onLeave();
        return;
      }
      // Diálogo do próprio jogo (funciona com controle) para evitar uma
      // saída acidental.
      showConfirm(uiRoot, menu, { ...leaveConfirm, onConfirm: onLeave });
    });
  }

  show() {
    this.root.style.display = '';
  }

  hide() {
    this.root.style.display = 'none';
  }
}
