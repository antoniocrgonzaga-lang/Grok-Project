import { SHIPS } from '../data/ships.js';
import { MISSIONS } from '../data/missions.js';
import { listSlots } from '../systems/save.js';
import { formatCredits } from '../systems/economy.js';
import { t, locShip, formatDate } from '../i18n/index.js';
import { createElement, escapeHtml } from './dom.js';
import { showConfirm } from './ConfirmDialog.js';

function getModeTitle(mode) {
  if (mode === 'save') return { title: t('slots.saveTitle'), hint: t('slots.saveHint') };
  if (mode === 'new') return { title: t('slots.newTitle'), hint: t('slots.newHint') };
  return { title: t('slots.loadTitle'), hint: t('slots.loadHint') };
}

export function showSlotPicker(uiRoot, menu, { mode, currentSlot = null, onPick, onDelete = null, onCancel = null }) {
  const header = getModeTitle(mode);
  const root = createElement(`
    <div class="overlay slot-picker">
      <div class="panel slot-panel">
        <h2>${escapeHtml(header.title)}</h2>
        <p class="hint">${escapeHtml(header.hint)}</p>
        <div class="slot-list"></div>
        <button class="btn" data-action="cancel" data-nav-id="slots:cancel">${escapeHtml(t('common.back'))}</button>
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

  const pickForSaving = (entry) => {
    if (!entry.state) {
      close();
      onPick(entry.slot);
      return;
    }
    showConfirm(uiRoot, menu, {
      title: t('slots.overwriteTitle', { slot: entry.slot }),
      message: t('slots.overwriteMsg', { summary: summaryText(entry.state) }),
      confirmLabel: t('slots.overwriteBtn'),
      onConfirm: () => {
        close();
        onPick(entry.slot);
      },
    });
  };

  const askDelete = (entry) => {
    const isCurrent = entry.slot === currentSlot;
    showConfirm(uiRoot, menu, {
      title: t('slots.deleteTitle', { slot: entry.slot }),
      message:
        t('slots.deleteMsg', { summary: summaryText(entry.state) }) +
        (isCurrent ? t('slots.deleteCurrentExtra') : ''),
      confirmLabel: t('slots.deleteConfirmBtn'),
      onConfirm: () => {
        onDelete(entry.slot);
        if (isCurrent) close();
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

function summaryText(state) {
  const active = state.ownedShips.find((s) => s.uid === state.activeShipUid) || state.ownedShips[0];
  const shipName = SHIPS[active.shipId] ? locShip(active.shipId, 'name') : '?';
  return t('slots.summary', {
    ship: shipName,
    level: active.level,
    credits: formatCredits(state.credits),
    done: state.completedMissions.length,
    total: Object.keys(MISSIONS).length,
  });
}

function slotCard(entry, mode, currentSlot) {
  const isCurrent = entry.slot === currentSlot;
  const badge = isCurrent ? `<span class="badge badge-done">${escapeHtml(t('slots.currentBadge'))}</span>` : '';
  if (!entry.state) {
    const nav = mode === 'load' ? '' : `data-nav data-nav-id="slot:${entry.slot}"`;
    return `
      <div class="part-card slot-card empty" data-slot="${entry.slot}" ${nav}>
        <div class="part-header"><span class="part-name">${escapeHtml(t('slots.slotN', { n: entry.slot }))}</span>${badge}</div>
        <p class="part-desc">${escapeHtml(t('slots.empty'))}</p>
      </div>`;
  }
  const state = entry.state;
  const active = state.ownedShips.find((s) => s.uid === state.activeShipUid) || state.ownedShips[0];
  const shipName = SHIPS[active.shipId] ? locShip(active.shipId, 'name') : '?';
  const when = formatDate(state.savedAt);
  const actions =
    mode === 'load'
      ? `<div class="part-action">
           <button class="btn btn-primary btn-small" data-action="load" data-nav-id="load:${entry.slot}">${escapeHtml(isCurrent ? t('slots.continueBtn') : t('slots.loadBtn'))}</button>
           <button class="btn btn-danger btn-small" data-action="delete" data-nav-id="delete:${entry.slot}">${escapeHtml(t('slots.deleteBtn'))}</button>
         </div>`
      : '';
  const desc = t('slots.cardDesc', {
    credits: formatCredits(state.credits),
    ships: state.ownedShips.length,
    done: state.completedMissions.length,
    total: Object.keys(MISSIONS).length,
    when,
  });
  return `
    <div class="part-card slot-card ${isCurrent ? 'equipped' : ''}" data-slot="${entry.slot}" data-nav data-nav-id="slot:${entry.slot}">
      <div class="part-header"><span class="part-name">${escapeHtml(t('slots.slotN', { n: entry.slot }))} · ${escapeHtml(shipName)} ${escapeHtml(t('common.levelShort', { level: active.level }))}</span>${badge}</div>
      <p class="part-desc">${escapeHtml(desc)}</p>
      ${actions}
    </div>`;
}
