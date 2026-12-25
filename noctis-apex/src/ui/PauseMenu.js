import { createElement, escapeHtml } from './dom.js';
import { showConfirm } from './ConfirmDialog.js';
import { t, langSwitcherHtml, bindLangSwitcher, onLangChange } from '../i18n/index.js';

// Menu de pausa das cenas de voo (missão e mineração).
export class PauseMenu {
  constructor(uiRoot, menu, options) {
    this.uiRoot = uiRoot;
    this.menu = menu;
    this.options = options;

    this.root = createElement('<div class="overlay pause-menu" style="display:none"></div>');
    uiRoot.appendChild(this.root);

    this.render();
    this.unsubLang = onLangChange(() => this.render());
  }

  getResolvedOptions() {
    const o = typeof this.options === 'function' ? this.options() : this.options;
    const leaveLabel = typeof o.leaveLabel === 'function' ? o.leaveLabel() : o.leaveLabel;
    const leaveConfirm = typeof o.leaveConfirm === 'function' ? o.leaveConfirm() : o.leaveConfirm;
    const hint = typeof o.hint === 'function' ? o.hint() : o.hint;
    return {
      onResume: o.onResume,
      onLeave: o.onLeave,
      leaveLabel,
      leaveDanger: o.leaveDanger ?? true,
      leaveConfirm: leaveConfirm || null,
      hint: hint || '',
    };
  }

  render() {
    const { onResume, onLeave, leaveLabel, leaveDanger, leaveConfirm, hint } = this.getResolvedOptions();
    this.root.innerHTML = `
      <div class="panel pause-panel">
        <h2>${escapeHtml(t('pause.title'))}</h2>
        <div class="pause-lang-row">
          <span class="pause-lang-label">${escapeHtml(t('app.language'))}</span>
          ${langSwitcherHtml('pause-lang')}
        </div>
        <button class="btn btn-primary" data-action="resume">${escapeHtml(t('pause.resume'))}</button>
        <button class="btn ${leaveDanger ? 'btn-danger' : ''}" data-action="leave">${escapeHtml(leaveLabel)}</button>
        ${hint ? `<p class="hint">${escapeHtml(hint)}</p>` : ''}
        <div class="menu-hint">${escapeHtml(t('pause.hintKeys'))}</div>
      </div>
    `;
    bindLangSwitcher(this.root);
    this.root.querySelector('[data-action="resume"]').addEventListener('click', onResume);
    this.root.querySelector('[data-action="leave"]').addEventListener('click', () => {
      if (!leaveConfirm) {
        onLeave();
        return;
      }
      showConfirm(this.uiRoot, this.menu, { ...leaveConfirm, onConfirm: onLeave });
    });
  }

  show() {
    this.root.style.display = '';
  }

  hide() {
    this.root.style.display = 'none';
  }

  destroy() {
    if (this.unsubLang) this.unsubLang();
    this.root.remove();
  }
}
