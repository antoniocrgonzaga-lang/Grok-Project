// Pequenos utilitários de HTML usados pelas telas.

// Cria um elemento a partir de um texto HTML. Ex.:
//   const panel = createElement(`<div class="panel">Olá</div>`);
// Usamos "template strings" (crases) porque o HTML fica legível, quase
// igual ao que aparece no navegador.
export function createElement(html) {
  const template = document.createElement('template');
  template.innerHTML = html.trim();
  return template.content.firstElementChild;
}

// Escapa texto antes de colocar dentro de HTML (evita que um "<" num nome
// quebre a página). Os dados são nossos, mas é um bom hábito.
export function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

// Nome legível de um código de controle ('KeyW' -> 'W', 'Pad7' -> 'RT').
const PAD_NAMES = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Back', 'Start', 'L3', 'R3', '↑', '↓', '←', '→'];
const SPECIAL_KEYS = {
  Space: 'Espaço', ShiftLeft: 'Shift', ShiftRight: 'Shift dir.', Escape: 'Esc',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  ControlLeft: 'Ctrl', Tab: 'Tab', Enter: 'Enter',
  Mouse0: 'Mouse esq.', Mouse1: 'Mouse meio', Mouse2: 'Mouse dir.',
};

export function formatInputCode(code) {
  if (SPECIAL_KEYS[code]) return SPECIAL_KEYS[code];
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
