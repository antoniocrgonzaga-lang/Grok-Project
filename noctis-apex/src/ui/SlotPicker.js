import { SHIPS } from '../data/ships.js';
import { MISSIONS } from '../data/missions.js';
import { listSlots } from '../systems/save.js';
import { formatCredits } from '../systems/economy.js';
import { createElement, escapeHtml } from './dom.js';
import { showConfirm } from './ConfirmDialog.js';

// =====================================================================
//  Tela dos 5 slots de save, por cima do hangar (camada do MenuNavigator:
//  funciona com mouse, teclado e controle).
//
//  Modos:
//   'save' -> "Salvar jogo": o destaque já começa num slot VAZIO, para não
//             gravar por cima sem querer. Escolher um slot com jogo pede
//             confirmação ("Sobrescrever?"). Sem vaga, começa no slot atual.
//   'new'  -> jogo novo com todos os slots cheios: escolher qual
//             sobrescrever (mesma regra do 'save').
//   'load' -> "Carregar jogo": slots vazios não são escolhíveis; cada slot
//             com jogo tem "Carregar" e "Apagar" (com confirmação).
//
//  A tela não mexe no save: devolve a escolha por onPick(slot) e
//  onDelete(slot); quem grava/carrega é a HangarScene.
// =====================================================================

const TITLES = {
  save: { title: '💾 Salvar jogo', hint: 'Escolha onde gravar. Um slot com jogo será sobrescrito (o jogo pergunta antes).' },
  new: { title: '💾 Novo jogo', hint: 'Todos os slots estão ocupados: escolha qual sobrescrever com o jogo novo.' },
  load: { title: '📂 Carregar jogo', hint: 'O jogo atual já está gravado no slot dele: pode trocar sem medo.' },
};

export function showSlotPicker(uiRoot, menu, { mode, currentSlot = null, onPick, onDelete = null, onCancel = null }) {
  const root = createElement(`
    <div class="overlay slot-picker">
      <div class="panel slot-panel">
        <h2>${TITLES[mode].title}</h2>
        <p class="hint">${TITLES[mode].hint}</p>
        <div class="slot-list"></div>
        <button class="btn" data-action="cancel" data-nav-id="slots:cancel">Voltar</button>
      </div>
    </div>
  `);
  uiRoot.appendChild(root);
  const list = root.querySelector('.slot-list');
  let open = true;

  const close = () => {
    if (!open) return;
    open = false;
    menu.pop();
    root.remove();
  };
  const cancel = () => {
    close();
    if (onCancel) onCancel();
  };
  root.querySelector('[data-action="cancel"]').addEventListener('click', cancel);

  // Escolheu um slot para gravar (salvar ou jogo novo).
  const pickForSaving = (entry) => {
    if (!entry.state) {
      close();
      onPick(entry.slot);
      return;
    }
    showConfirm(uiRoot, menu, {
      title: `Sobrescrever o Slot ${entry.slot}?`,
      message: `O jogo gravado nele (${summaryText(entry.state)}) será substituído. Isso não pode ser desfeito.`,
      confirmLabel: 'Sobrescrever',
      onConfirm: () => {
        close();
        onPick(entry.slot);
      },
    });
  };

  const askDelete = (entry) => {
    const isCurrent = entry.slot === currentSlot;
    showConfirm(uiRoot, menu, {
      title: `Apagar o Slot ${entry.slot}?`,
      message:
        `${summaryText(entry.state)}. Isso não pode ser desfeito.` +
        (isCurrent ? ' É o jogo que está aberto agora: você volta para a escolha de jogo.' : ''),
      confirmLabel: 'Apagar',
      onConfirm: () => {
        onDelete(entry.slot);
        if (isCurrent) close(); // a cena troca de tela
        else render();
      },
    });
  };

  function render() {
    const slots = listSlots();
    list.innerHTML = slots.map((entry) => slotCard(entry, mode, currentSlot)).join('');
    for (const card of list.querySelectorAll('.slot-card[data-nav]')) {
      const entry = slots[Number(card.dataset.slot) - 1];
      card.addEventListener('click', (event) => {
        const button = event.target.closest('button[data-action]');
        if (button && button.dataset.action === 'delete') {
          askDelete(entry);
          return;
        }
        if (mode === 'load') {
          close();
          if (entry.slot !== currentSlot) onPick(entry.slot);
        } else {
          pickForSaving(entry);
        }
      });
    }
    return slots;
  }

  const slots = render();
  // Destaque inicial: para gravar, o primeiro slot vazio (nunca por cima
  // de nada sem o jogador escolher); sem vaga, o slot atual. Para
  // carregar, o slot atual ou o primeiro com jogo.
  let initial;
  if (mode === 'load') {
    initial = slots.find((e) => e.slot === currentSlot && e.state) || slots.find((e) => e.state);
  } else {
    initial = slots.find((e) => !e.state) || slots.find((e) => e.slot === currentSlot) || slots[0];
  }
  menu.push(root, {
    initialFocus: initial ? `[data-nav-id="slot:${initial.slot}"]` : '[data-action="cancel"]',
    onBack: cancel,
  });
  return { close };
}

// Resumo de uma linha: "Bastião Nv. 2 · ¤ 3.700 · 1/6 missões".
function summaryText(state) {
  const active = state.ownedShips.find((s) => s.uid === state.activeShipUid) || state.ownedShips[0];
  const ship = SHIPS[active.shipId];
  return `${ship ? ship.name : '?'} Nv. ${active.level} · ¤ ${formatCredits(state.credits)} · ${state.completedMissions.length}/${Object.keys(MISSIONS).length} missões`;
}

function slotCard(entry, mode, currentSlot) {
  const isCurrent = entry.slot === currentSlot;
  const badge = isCurrent ? '<span class="badge badge-done">Jogo atual</span>' : '';
  if (!entry.state) {
    // Vazio: escolhível para gravar; para carregar, só aparece apagado.
    const nav = mode === 'load' ? '' : `data-nav data-nav-id="slot:${entry.slot}"`;
    return `
      <div class="part-card slot-card empty" data-slot="${entry.slot}" ${nav}>
        <div class="part-header"><span class="part-name">Slot ${entry.slot}</span>${badge}</div>
        <p class="part-desc">— vazio —</p>
      </div>`;
  }
  const state = entry.state;
  const active = state.ownedShips.find((s) => s.uid === state.activeShipUid) || state.ownedShips[0];
  const ship = SHIPS[active.shipId];
  const when = state.savedAt
    ? new Date(state.savedAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : 'data desconhecida';
  const actions =
    mode === 'load'
      ? `<div class="part-action">
           <button class="btn btn-primary btn-small" data-action="load" data-nav-id="load:${entry.slot}">${isCurrent ? 'Continuar' : 'Carregar'}</button>
           <button class="btn btn-danger btn-small" data-action="delete" data-nav-id="delete:${entry.slot}">Apagar</button>
         </div>`
      : '';
  return `
    <div class="part-card slot-card ${isCurrent ? 'equipped' : ''}" data-slot="${entry.slot}" data-nav data-nav-id="slot:${entry.slot}">
      <div class="part-header"><span class="part-name">Slot ${entry.slot} · ${escapeHtml(ship ? ship.name : '?')} Nv. ${active.level}</span>${badge}</div>
      <p class="part-desc">¤ ${formatCredits(state.credits)} · ${state.ownedShips.length} nave(s) · ${state.completedMissions.length}/${Object.keys(MISSIONS).length} missões · salvo em ${when}</p>
      ${actions}
    </div>`;
}
