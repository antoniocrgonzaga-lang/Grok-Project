import { SHIPS, MAX_SHIP_LEVEL } from '../data/ships.js';
import { PARTS } from '../data/parts.js';
import { ORES } from '../data/ores.js';
import { MINING_SITES } from '../data/miningSites.js';
import { ORE_PRICES } from '../data/balance.js';
import { MISSIONS } from '../data/missions.js';
import { DEFAULT_BINDINGS } from '../data/bindings.js';
import { getActiveShip } from '../systems/save.js';
import {
  getMissionBaseReward,
  isMissionUnlocked,
  formatCredits,
  ownsPart,
  getPartPrice,
  shopPartsForSlot,
  ownsShip,
  getShipPrice,
  getUpgradeCost,
  isShipUnlocked,
} from '../systems/economy.js';
import { SLOTS } from '../systems/loadout.js';
import {
  t,
  locShip,
  locPart,
  locMission,
  locMiningSite,
  locOre,
  locStructure,
  locAction,
  locSlot,
  locObjective,
  locEnvironment,
  langSwitcherHtml,
  bindLangSwitcher,
  onLangChange,
} from '../i18n/index.js';
import { createElement, escapeHtml, formatInputCode } from './dom.js';
import { showConfirm } from './ConfirmDialog.js';
import { shipStatsHtml, compareHtml } from './shipStats.js';

const TABS = [
  { id: 'missions', icon: '🎯' },
  { id: 'mining', icon: '⛏' },
  { id: 'shop', icon: '🔧' },
  { id: 'dealer', icon: '🚀' },
  { id: 'upgrades', icon: '⬆' },
  { id: 'game', icon: '💾' },
  { id: 'settings', icon: '⚙' },
];

function missionSummary(mission) {
  const parts = [];
  if (mission.structure) parts.push(t('missions.summaryDefend', { structure: locStructure(mission.structure) }));
  if (mission.duration) {
    parts.push(t('missions.summaryHold', { min: Math.round(mission.duration / 60), sec: mission.waveInterval }));
  } else {
    parts.push(t('missions.summaryWaves', { count: mission.waves.length }));
    parts.push(t('missions.summaryTimeBonus', { min: Math.floor(mission.parTime / 60) }));
  }
  return parts.join(' · ');
}

export class HangarUI {
  constructor(uiRoot, { state, settings, menu, callbacks, slot = () => null }) {
    this.uiRoot = uiRoot;
    this.getSlot = slot;
    this.savedSlotNotice = null;
    this.menu = menu;
    this.state = state;
    this.settings = settings;
    this.callbacks = callbacks;
    this.activeTab = 'missions';
    this.expandedMission = null;
    this.shopSlot = 'primary';

    this.root = createElement(`
      <div class="hangar-ui">
        <aside class="panel hangar-sidebar" data-nav-region></aside>
        <section class="panel hangar-content" data-nav-region></section>
        <aside class="panel hangar-status"></aside>
      </div>
    `);
    uiRoot.appendChild(this.root);

    this.sidebar = this.root.querySelector('.hangar-sidebar');
    this.content = this.root.querySelector('.hangar-content');
    this.status = this.root.querySelector('.hangar-status');

    this.renderSidebar();
    this.renderStatus();
    this.showTab('missions');

    this.unsubLang = onLangChange(() => {
      this.renderSidebar();
      this.refresh();
    });
  }

  setSavedSlot(slot) {
    this.savedSlotNotice = slot;
  }

  renderSidebar() {
    const nav = TABS.map(
      (tab) => `
      <button class="nav-btn ${tab.id === this.activeTab ? 'active' : ''}" data-tab="${tab.id}" data-nav-id="tab:${tab.id}">
        <span class="nav-icon">${tab.icon}</span>
        <span class="nav-label">${escapeHtml(t(`tabs.${tab.id}`))}</span>
        ${tab.comingIn ? `<span class="nav-soon">${escapeHtml(tab.comingIn)}</span>` : ''}
      </button>`,
    ).join('');

    this.sidebar.innerHTML = `
      <div class="hangar-header">
        <h1 class="game-title">${escapeHtml(t('app.gameTitle'))}</h1>
        ${langSwitcherHtml('sidebar-lang')}
      </div>
      <nav class="hangar-nav">${nav}</nav>
      <div class="menu-hint">${escapeHtml(t('common.menuHint'))}</div>
    `;

    bindLangSwitcher(this.sidebar);
    this.sidebar.querySelectorAll('.nav-btn').forEach((button) => {
      button.addEventListener('click', () => this.showTab(button.dataset.tab));
    });
  }

  showTab(tabId) {
    if (this.activeTab === 'dealer' && tabId !== 'dealer') this.callbacks.onPreviewShip(null);
    this.activeTab = tabId;
    this.sidebar.querySelectorAll('.nav-btn').forEach((button) => {
      button.classList.toggle('active', button.dataset.tab === tabId);
    });
    const tab = TABS.find((item) => item.id === tabId);
    if (tab.comingIn) {
      this.content.innerHTML = `
        <h2>${tab.icon} ${escapeHtml(t(`tabs.${tab.id}`))}</h2>
        <div class="coming-soon">${escapeHtml(t('hangar.comingSoon', { phase: tab.comingIn }))}</div>`;
    } else if (tabId === 'missions') {
      this.renderMissions();
    } else if (tabId === 'mining') {
      this.renderMining();
    } else if (tabId === 'upgrades') {
      this.renderUpgrades();
    } else if (tabId === 'shop') {
      this.renderShop();
    } else if (tabId === 'dealer') {
      this.renderDealer();
    } else if (tabId === 'game') {
      this.renderGame();
    } else if (tabId === 'settings') {
      this.renderSettings();
    }
  }

  refresh() {
    this.renderStatus();
    this.showTab(this.activeTab);
  }

  // ---------- Fixed status panel: credits + active ship ----------

  renderStatus(preview = null) {
    const owned = getActiveShip(this.state);
    const shipId = preview ? preview.shipId : owned.shipId;
    const equipped = preview ? preview.equipped : owned.equipped;
    const label = preview ? preview.label : t('hangar.activeShip');
    this.status.innerHTML = `
      <div class="credits">
        <span class="credits-label">${escapeHtml(t('common.credits'))}</span>
        <span class="credits-value">¤ ${formatCredits(this.state.credits)}</span>
      </div>
      <div class="active-ship">
        <div class="active-ship-label">${escapeHtml(label)}</div>
        <div class="active-ship-name">${escapeHtml(locShip(shipId, 'name'))} ${preview ? '' : `<span>${escapeHtml(t('common.levelShort', { level: owned.level }))}</span>`}</div>
        <div class="active-ship-class">${escapeHtml(locShip(shipId, 'class'))}</div>
        ${shipStatsHtml(shipId, equipped, preview ? preview.level ?? 1 : owned.level)}
      </div>
    `;
  }

  // ---------- Mining tab ----------

  renderMining() {
    const owned = getActiveShip(this.state);
    const laserId = owned.equipped.miningLaser || 'mining_laser_std';
    const cargoId = owned.equipped.cargo || 'cargo_std';
    const cargo = PARTS[cargoId];
    const cards = Object.entries(MINING_SITES)
      .map(([id, site]) => {
        const stars = '★'.repeat(site.danger) + '☆'.repeat(3 - site.danger);
        const ores = Object.keys(site.ores)
          .map((oreId) => {
            const color = `#${ORES[oreId].color.toString(16).padStart(6, '0')}`;
            return `<span class="ore-chip"><i class="ore-dot" style="background:${color}"></i>${escapeHtml(locOre(oreId))} · ¤ ${ORE_PRICES[oreId]}</span>`;
          })
          .join('');
        return `
          <div class="part-card" data-nav data-nav-id="site:${id}">
            <div class="part-header">
              <span class="part-name">${escapeHtml(locMiningSite(id, 'name'))}</span>
              <span class="difficulty" title="${escapeHtml(t('mining.danger'))}">${stars}</span>
            </div>
            <p class="part-desc">${escapeHtml(locMiningSite(id, 'description'))}</p>
            <div class="ore-chips">${ores}</div>
            <div class="part-action">
              <button class="btn btn-primary btn-small" data-action="mine" data-site="${id}" data-nav-id="mine:${id}">${escapeHtml(t('mining.travel'))}</button>
            </div>
          </div>`;
      })
      .join('');

    this.content.innerHTML = `
      <h2>⛏ ${escapeHtml(t('mining.title'))}</h2>
      <p class="hint">${escapeHtml(t('mining.hint1'))}</p>
      <p class="hint">${t('mining.hint2', {
        laser: escapeHtml(locPart(laserId, 'name')),
        cargo: escapeHtml(locPart(cargoId, 'name')),
        capacity: cargo.capacity,
      })}</p>
      <div class="part-list">${cards}</div>`;

    this.content.querySelectorAll('[data-action="mine"]').forEach((button) => {
      button.addEventListener('click', () => this.callbacks.onStartMining(button.dataset.site));
    });
    this.makeCardsClickable();
  }

  // ---------- Upgrades tab ----------

  renderUpgrades() {
    const owned = getActiveShip(this.state);
    const shipName = locShip(owned.shipId, 'name');
    const cost = getUpgradeCost(owned.level);
    const pips = Array.from({ length: MAX_SHIP_LEVEL }, (_, i) => `<span class="level-pip ${i < owned.level ? 'on' : ''}"></span>`).join('');

    let body;
    if (cost === null) {
      body = `<div class="coming-soon">${escapeHtml(t('upgrades.maxLevel'))}</div>`;
    } else {
      const action =
        this.state.credits >= cost
          ? `<button class="btn btn-primary btn-small" data-action="upgrade" data-nav-id="upgrade">${escapeHtml(t('upgrades.upgradeBtn', { level: owned.level + 1, cost: formatCredits(cost) }))}</button>`
          : `<span class="price-missing">${escapeHtml(t('upgrades.missingCredits', { cost: formatCredits(cost), missing: formatCredits(cost - this.state.credits) }))}</span>`;
      body = `
        <div class="part-card" data-nav data-nav-id="upgrade-card">
          <div class="part-header"><span class="part-name">${escapeHtml(t('upgrades.levelArrow', { from: owned.level, to: owned.level + 1 }))}</span></div>
          <div class="compare">${compareHtml(owned.shipId, owned.equipped, owned.equipped, owned.level, owned.level + 1)}</div>
          <div class="part-action">${action}</div>
        </div>`;
    }

    this.content.innerHTML = `
      <h2>⬆ ${escapeHtml(t('upgrades.title'))}</h2>
      <p class="hint">${t('upgrades.hint1', { ship: escapeHtml(shipName) })}</p>
      <div class="level-pips">${pips}<span>${escapeHtml(t('upgrades.levelOf', { level: owned.level, max: MAX_SHIP_LEVEL }))}</span></div>
      <p class="hint">${escapeHtml(t('upgrades.hint2'))}</p>
      ${body}`;

    const button = this.content.querySelector('[data-action="upgrade"]');
    if (button) {
      button.addEventListener('click', () => {
        showConfirm(this.uiRoot, this.menu, {
          title: t('upgrades.confirmTitle', { ship: shipName, level: owned.level + 1 }),
          message: t('upgrades.confirmMsg', { cost: formatCredits(cost), after: formatCredits(this.state.credits - cost) }),
          confirmLabel: t('upgrades.confirmBtn'),
          danger: false,
          onConfirm: () => this.callbacks.onUpgradeShip(owned.uid),
        });
      });
    }
    this.makeCardsClickable();
  }

  // ---------- Parts Shop tab ----------

  renderShop() {
    const owned = getActiveShip(this.state);
    const shipName = locShip(owned.shipId, 'name');
    const filters = SLOTS.map(
      (slot) => `
        <button class="slot-filter ${slot === this.shopSlot ? 'active' : ''}" data-slot="${slot}" data-nav-id="slot:${slot}">
          ${escapeHtml(locSlot(slot))}
        </button>`,
    ).join('');

    const cards = shopPartsForSlot(this.shopSlot, owned)
      .map((partId) => {
        const part = PARTS[partId];
        const isEquipped = owned.equipped[part.slot] === partId;
        const isOwned = ownsPart(owned, partId);
        const price = getPartPrice(partId);
        let action;
        if (isEquipped) {
          action = `<span class="badge badge-done">${escapeHtml(t('shop.equipped'))}</span>`;
        } else if (isOwned) {
          action = `<button class="btn btn-primary btn-small" data-action="equip" data-part="${partId}" data-nav-id="equip:${partId}">${escapeHtml(t('shop.equip'))}</button>`;
        } else if (this.state.credits >= price) {
          action = `<button class="btn btn-primary btn-small" data-action="buy" data-part="${partId}" data-nav-id="buy:${partId}">${escapeHtml(t('shop.buy', { price: formatCredits(price) }))}</button>`;
        } else {
          action = `<span class="price-missing">${escapeHtml(t('upgrades.missingCredits', { cost: formatCredits(price), missing: formatCredits(price - this.state.credits) }))}</span>`;
        }
        const preview = { ...owned.equipped, [part.slot]: partId };
        return `
          <div class="part-card ${isEquipped ? 'equipped' : ''}" data-nav data-nav-id="part:${partId}" data-part="${partId}">
            <div class="part-header">
              <span class="part-name">${escapeHtml(locPart(partId, 'name'))}</span>
              ${isOwned && !isEquipped ? `<span class="badge">${escapeHtml(t('common.owned'))}</span>` : ''}
            </div>
            <p class="part-desc">${escapeHtml(locPart(partId, 'description'))}</p>
            ${isEquipped ? '' : `<div class="compare">${compareHtml(owned.shipId, owned.equipped, preview, owned.level)}</div>`}
            <div class="part-action">${action}</div>
          </div>`;
      })
      .join('');

    this.content.innerHTML = `
      <h2>🔧 ${escapeHtml(t('shop.title'))}</h2>
      <p class="hint">${t('shop.hint', { ship: escapeHtml(shipName) })}</p>
      <div class="slot-filters">${filters}</div>
      <div class="part-list">${cards}</div>`;

    this.content.querySelectorAll('.slot-filter').forEach((button) => {
      button.addEventListener('click', () => {
        this.shopSlot = button.dataset.slot;
        this.renderShop();
      });
    });
    this.content.querySelectorAll('[data-action="equip"]').forEach((button) => {
      button.addEventListener('click', () => this.callbacks.onEquipPart(button.dataset.part));
    });
    this.content.querySelectorAll('[data-action="buy"]').forEach((button) => {
      button.addEventListener('click', () => this.confirmBuyPart(button.dataset.part));
    });
    this.makeCardsClickable();
    this.content.addEventListener('navfocus', this.onShopFocus);
  }

  makeCardsClickable() {
    this.content.querySelectorAll('.part-card').forEach((card) => {
      card.addEventListener('click', (event) => {
        if (event.target.closest('button')) return;
        const button = card.querySelector('button[data-action]');
        if (button) button.click();
      });
    });
  }

  onShopFocus = (event) => {
    if (this.activeTab !== 'shop') return;
    const card = event.target.closest('.part-card');
    const owned = getActiveShip(this.state);
    if (!card) {
      this.renderStatus();
      return;
    }
    const partId = card.dataset.part;
    const part = PARTS[partId];
    if (owned.equipped[part.slot] === partId) {
      this.renderStatus();
      return;
    }
    this.renderStatus({
      shipId: owned.shipId,
      level: owned.level,
      equipped: { ...owned.equipped, [part.slot]: partId },
      label: t('hangar.previewWith', { part: locPart(partId, 'name') }),
    });
  };

  confirmBuyPart(partId) {
    const price = getPartPrice(partId);
    const activeShipName = locShip(getActiveShip(this.state).shipId, 'name');
    showConfirm(this.uiRoot, this.menu, {
      title: t('shop.confirmTitle', { part: locPart(partId, 'name') }),
      message: t('shop.confirmMsg', {
        price: formatCredits(price),
        after: formatCredits(this.state.credits - price),
        ship: activeShipName,
      }),
      confirmLabel: t('shop.confirmBtn'),
      danger: false,
      onConfirm: () => this.callbacks.onBuyPart(partId),
    });
  }

  // ---------- Dealership tab ----------

  renderDealer() {
    const active = getActiveShip(this.state);
    const cards = Object.entries(SHIPS)
      .filter(([id]) => ownsShip(this.state, id) || getShipPrice(id) !== null)
      .map(([id, ship]) => {
        const owned = this.state.ownedShips.find((s) => s.shipId === id);
        const isActive = owned && owned.uid === active.uid;
        const price = getShipPrice(id);
        let action;
        if (isActive) {
          action = `<span class="badge badge-done">${escapeHtml(t('dealer.activeBadge'))}</span>`;
        } else if (owned) {
          action = `<button class="btn btn-primary btn-small" data-action="activate" data-uid="${owned.uid}" data-nav-id="activate:${id}">${escapeHtml(t('dealer.setActive'))}</button>`;
        } else if (!isShipUnlocked(this.state, id)) {
          const reqName = ship.requires && MISSIONS[ship.requires] ? locMission(ship.requires, 'name') : ship.requires;
          action = `<span class="price-missing">${escapeHtml(t('dealer.locked', { mission: reqName, price: formatCredits(price) }))}</span>`;
        } else if (this.state.credits >= price) {
          action = `<button class="btn btn-primary btn-small" data-action="buy-ship" data-ship="${id}" data-nav-id="buyship:${id}">${escapeHtml(t('dealer.buy', { price: formatCredits(price) }))}</button>`;
        } else {
          action = `<span class="price-missing">${escapeHtml(t('upgrades.missingCredits', { cost: formatCredits(price), missing: formatCredits(price - this.state.credits) }))}</span>`;
        }
        return `
          <div class="part-card ${isActive ? 'equipped' : ''}" data-nav data-nav-id="ship:${id}" data-ship="${id}">
            <div class="part-header">
              <span class="part-name">${escapeHtml(locShip(id, 'name'))}</span>
              <span class="ship-card-class">${escapeHtml(locShip(id, 'class'))}</span>
            </div>
            <p class="part-desc">${escapeHtml(locShip(id, 'description'))}</p>
            ${owned && !isActive ? `<span class="badge">${escapeHtml(t('common.owned'))}</span>` : ''}
            <div class="part-action">${action}</div>
          </div>`;
      })
      .join('');

    this.content.innerHTML = `
      <h2>🚀 ${escapeHtml(t('dealer.title'))}</h2>
      <p class="hint">${escapeHtml(t('dealer.hint'))}</p>
      <div class="part-list">${cards}</div>`;

    this.content.querySelectorAll('[data-action="activate"]').forEach((button) => {
      button.addEventListener('click', () => this.callbacks.onSetActiveShip(button.dataset.uid));
    });
    this.content.querySelectorAll('[data-action="buy-ship"]').forEach((button) => {
      button.addEventListener('click', () => this.confirmBuyShip(button.dataset.ship));
    });
    this.makeCardsClickable();
    this.content.addEventListener('navfocus', this.onDealerFocus);
  }

  onDealerFocus = (event) => {
    if (this.activeTab !== 'dealer') return;
    const card = event.target.closest('.part-card');
    if (!card) return;
    const shipId = card.dataset.ship;
    const owned = this.state.ownedShips.find((s) => s.shipId === shipId);
    this.callbacks.onPreviewShip(shipId);
    this.renderStatus({
      shipId,
      level: owned ? owned.level : 1,
      equipped: owned ? owned.equipped : SHIPS[shipId].defaultLoadout,
      label: owned ? t('hangar.yourShip') : t('hangar.forSale'),
    });
  };

  confirmBuyShip(shipId) {
    const price = getShipPrice(shipId);
    showConfirm(this.uiRoot, this.menu, {
      title: t('dealer.confirmTitle', { ship: locShip(shipId, 'name') }),
      message: t('dealer.confirmMsg', { price: formatCredits(price), after: formatCredits(this.state.credits - price) }),
      confirmLabel: t('dealer.confirmBtn'),
      danger: false,
      onConfirm: () => this.callbacks.onBuyShip(shipId),
    });
  }

  // ---------- Missions tab ----------

  renderMissions() {
    const cards = Object.entries(MISSIONS)
      .map(([id, mission]) => {
        const unlocked = isMissionUnlocked(this.state, mission);
        const done = this.state.completedMissions.includes(id);
        const expanded = this.expandedMission === id;
        const stars = '★'.repeat(mission.difficulty) + '☆'.repeat(5 - mission.difficulty);
        const requirement = mission.requires && MISSIONS[mission.requires] ? locMission(mission.requires, 'name') : '';
        return `
          <div class="mission-card ${unlocked ? '' : 'locked'} ${expanded ? 'expanded' : ''}" data-mission="${id}"
               ${unlocked ? `data-nav data-nav-id="mission:${id}"` : ''}>
            <div class="mission-header">
              <span class="mission-name">${escapeHtml(locMission(id, 'name'))}</span>
              ${done ? `<span class="badge badge-done">${escapeHtml(t('missions.completed'))}</span>` : ''}
            </div>
            <div class="mission-tags">
              <span class="badge">${escapeHtml(locObjective(mission.type))}</span>
              <span class="badge">${escapeHtml(locEnvironment(mission.environment))}</span>
              <span class="difficulty" title="${escapeHtml(t('missions.difficulty'))}">${stars}</span>
              <span class="reward">¤ ${formatCredits(getMissionBaseReward(mission))}</span>
            </div>
            ${unlocked ? '' : `<div class="mission-locked">🔒 ${escapeHtml(t('missions.requires', { mission: requirement }))}</div>`}
            ${
              expanded && unlocked
                ? `<p class="mission-briefing">${escapeHtml(locMission(id, 'briefing'))}</p>
                   <p class="hint">${escapeHtml(missionSummary(mission))}</p>
                   ${done ? `<p class="hint">${t('missions.replayHint')}</p>` : ''}
                   <button class="btn btn-primary" data-action="launch" data-nav-id="launch:${id}">${escapeHtml(done ? t('missions.replayBtn') : t('missions.launchBtn'))}</button>`
                : ''
            }
          </div>`;
      })
      .join('');

    this.content.innerHTML = `
      <h2>🎯 ${escapeHtml(t('missions.title'))}</h2>
      <p class="hint">${escapeHtml(t('missions.hint'))}</p>
      <div class="mission-list">${cards}</div>`;

    this.content.querySelectorAll('.mission-card:not(.locked)').forEach((card) => {
      card.addEventListener('click', (event) => {
        const id = card.dataset.mission;
        if (event.target.closest('[data-action="launch"]')) {
          this.callbacks.onLaunchMission(id);
          return;
        }
        this.expandedMission = this.expandedMission === id ? null : id;
        this.renderMissions();
      });
    });
  }

  // ---------- Game (save slots) tab ----------

  renderGame() {
    const slot = this.getSlot();
    const savedMsg = this.savedSlotNotice ? t('gameTab.savedInSlot', { slot: this.savedSlotNotice }) : '';
    this.content.innerHTML = `
      <h2>💾 ${escapeHtml(t('gameTab.title'))}</h2>
      <p class="hint">${t('gameTab.currentSlot', { slot: slot ?? t('common.none') })}</p>
      ${savedMsg ? `<p class="saved-msg">✓ ${escapeHtml(savedMsg)}</p>` : ''}
      <div class="game-actions">
        <button class="btn btn-primary" data-action="save-game" data-nav-id="game:save">${escapeHtml(t('gameTab.saveBtn'))}</button>
        <button class="btn" data-action="load-game" data-nav-id="game:load">${escapeHtml(t('gameTab.loadBtn'))}</button>
        <button class="btn" data-action="new-game" data-nav-id="game:new">${escapeHtml(t('gameTab.newBtn'))}</button>
      </div>
      <p class="hint">${t('gameTab.hint')}</p>`;
    this.content.querySelector('[data-action="save-game"]').addEventListener('click', () => this.callbacks.onSaveGame());
    this.content.querySelector('[data-action="load-game"]').addEventListener('click', () => this.callbacks.onLoadGame());
    this.content.querySelector('[data-action="new-game"]').addEventListener('click', () => this.callbacks.onNewGame());
  }

  // ---------- Settings tab ----------

  renderSettings() {
    const s = this.settings;
    const bindings = s.bindings || DEFAULT_BINDINGS;
    const rows = Object.entries(bindings.actions)
      .map(
        ([action, codes]) => `
        <tr><td>${escapeHtml(locAction(action))}</td><td>${escapeHtml(codes.map(formatInputCode).join(' · '))}</td></tr>`,
      )
      .join('');

    this.content.innerHTML = `
      <h2>⚙ ${escapeHtml(t('settings.title'))}</h2>
      <h3>${escapeHtml(t('settings.language'))}</h3>
      <div class="setting-lang-row">${langSwitcherHtml('settings-lang')}</div>
      <h3>${escapeHtml(t('settings.graphics'))}</h3>
      <label class="setting" data-nav data-nav-id="setting:bloom">
        <input type="checkbox" data-setting="bloom" ${s.bloom ? 'checked' : ''}>
        ${escapeHtml(t('settings.bloom'))}
      </label>
      <h3>${escapeHtml(t('settings.audio'))}</h3>
      ${[
        ['masterVolume', t('settings.masterVolume')],
        ['musicVolume', t('settings.musicVolume')],
        ['sfxVolume', t('settings.sfxVolume')],
      ]
        .map(
          ([key, label]) => `
      <label class="setting" data-nav data-nav-id="setting:${key}">
        ${escapeHtml(label)}: <strong data-value="${key}" data-format="percent">${Math.round((s[key] ?? 0) * 100)}%</strong>
        <small>${escapeHtml(t('common.sliderHint'))}</small>
        <input type="range" min="0" max="1" step="0.05" value="${s[key] ?? 0}" data-setting="${key}">
      </label>`,
        )
        .join('')}
      <h3>${escapeHtml(t('settings.controls'))}</h3>
      <div class="setting setting-touch">
        <div class="setting-touch-label">${escapeHtml(t('settings.touchControls'))}</div>
        <div class="touch-mode-switcher" role="group" aria-label="${escapeHtml(t('settings.touchControls'))}">
          ${['auto', 'on', 'off']
            .map((mode) => {
              const labelKey = mode === 'auto' ? 'settings.touchAuto' : mode === 'on' ? 'settings.touchOn' : 'settings.touchOff';
              const active = (s.touchControls || 'auto') === mode ? ' active' : '';
              return `<button type="button" class="lang-btn touch-mode-btn${active}" data-touch-mode="${mode}">${escapeHtml(t(labelKey))}</button>`;
            })
            .join('')}
        </div>
        <small>${escapeHtml(t('settings.touchHint'))}</small>
      </div>
      <label class="setting" data-nav data-nav-id="setting:mouseSensitivity">
        ${escapeHtml(t('settings.mouseSensitivity'))}: <strong data-value="mouseSensitivity">${s.mouseSensitivity.toFixed(1)}</strong>
        <small>${escapeHtml(t('common.sliderHint'))}</small>
        <input type="range" min="0.3" max="2.5" step="0.1" value="${s.mouseSensitivity}" data-setting="mouseSensitivity">
      </label>
      <label class="setting" data-nav data-nav-id="setting:invertMouseY">
        <input type="checkbox" data-setting="invertMouseY" ${s.invertMouseY ? 'checked' : ''}>
        ${escapeHtml(t('settings.invertMouseY'))}
      </label>
      <label class="setting" data-nav data-nav-id="setting:invertPadY">
        <input type="checkbox" data-setting="invertPadY" ${s.invertPadY ? 'checked' : ''}>
        ${escapeHtml(t('settings.invertPadY'))}
      </label>
      <table class="bindings">
        <thead><tr><th>${escapeHtml(t('settings.colAction'))}</th><th>${escapeHtml(t('settings.colKeys'))}</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <p class="hint">${escapeHtml(t('settings.gamepadHint'))}</p>
      <h3>${escapeHtml(t('settings.progress'))}</h3>
      <p class="hint">${t('settings.progressHint')}</p>
    `;

    bindLangSwitcher(this.content);

    this.content.querySelectorAll('[data-touch-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.touchMode;
        this.settings.touchControls = mode;
        this.content.querySelectorAll('[data-touch-mode]').forEach((b) => {
          b.classList.toggle('active', b.dataset.touchMode === mode);
        });
        this.callbacks.onSettingsChange();
      });
    });

    this.content.querySelectorAll('[data-setting]').forEach((input) => {
      input.addEventListener('input', () => {
        const key = input.dataset.setting;
        const value = input.type === 'checkbox' ? input.checked : Number(input.value);
        this.settings[key] = value;
        const label = this.content.querySelector(`[data-value="${key}"]`);
        if (label) label.textContent = label.dataset.format === 'percent' ? `${Math.round(value * 100)}%` : value.toFixed(1);
        this.callbacks.onSettingsChange();
      });
    });
  }

  focusActiveTab() {
    this.menu.focus(this.root.querySelector('.nav-btn.active'));
  }

  destroy() {
    if (this.unsubLang) this.unsubLang();
    this.root.remove();
  }
}
