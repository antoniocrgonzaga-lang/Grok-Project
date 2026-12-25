// Pequenos utilitários de HTML usados pelas telas.
import { t } from '../i18n/index.js';

// Cria um elemento a partir de um texto HTML. Ex.:
//   const panel = createElement(`<div class="panel">Olá</div>`);
export function createElement(html) {
  const template = document.createElement('template');
  template.innerHTML = html.trim();
  return template.content.firstElementChild;
}

// Escapa texto antes de colocar dentro de HTML.
export function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

// Nome legível de um código de controle ('KeyW' -> 'W', 'Pad7' -> 'RT').
const PAD_NAMES = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Back', 'Start', 'L3', 'R3', '↑', '↓', '←', '→'];
const ARROW_KEYS = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };
const TRANSLATED_KEYS = new Set([
  'Space', 'ShiftLeft', 'ShiftRight', 'Escape', 'ControlLeft', 'Tab', 'Enter',
  'Mouse0', 'Mouse1', 'Mouse2',
]);

export function formatInputCode(code) {
  if (ARROW_KEYS[code]) return ARROW_KEYS[code];
  if (TRANSLATED_KEYS.has(code)) return t(`keys.${code}`);
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Pad')) return `🎮 ${PAD_NAMES[Number(code.slice(3))] ?? code}`;
  return code;
}

// Barra de atributo (0 a 1) em HTML, usada em várias telas.
export function statBar(label, fraction, valueText = '') {
  const percent = Math.round(Math.max(0, Math.min(1, fraction)) * 100);
  return `
    <div class="stat-row">
      <span class="stat-label">${escapeHtml(label)}</span>
      <span class="stat-bar"><span class="stat-fill" style="width:${percent}%"></span></span>
      <span class="stat-value">${escapeHtml(valueText)}</span>
    </div>`;
}
