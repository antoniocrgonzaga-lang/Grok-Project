import { SHIPS, MAX_SHIP_LEVEL } from '../data/ships.js';
import { PARTS } from '../data/parts.js';
import { ORES } from '../data/ores.js';
import { MINING_SITES } from '../data/miningSites.js';
import { ORE_PRICES } from '../data/balance.js';
import { MISSIONS } from '../data/missions.js';
import { STRUCTURES } from '../data/structures.js';
import { DEFAULT_BINDINGS, ACTION_LABELS } from '../data/bindings.js';
import { OBJECTIVE_LABELS, ENVIRONMENT_LABELS } from '../objectives/index.js';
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
import { SLOTS, SLOT_LABELS } from '../systems/loadout.js';
import { createElement, escapeHtml, formatInputCode } from './dom.js';
import { showConfirm } from './ConfirmDialog.js';
import { shipStatsHtml, compareHtml } from './shipStats.js';

// =====================================================================
//  Interface do hangar: menu lateral com abas + painel fixo (créditos e
//  nave ativa).
//
//  A UI não altera o save nem troca de cena: ela chama callbacks que a
//  HangarScene passou (onLaunchMission, onBuyPart, onEquipPart,
//  onBuyShip, onSetActiveShip, onPreviewShip, onSettingsChange,
//  onSaveGame, onLoadGame, onNewGame). Isso mantém "o que mostrar" (UI)
//  separado de "o que
//  fazer" (cena). Depois de uma compra, a cena chama refresh().
//
//  Teclado/controle: itens com data-nav (e todos os botões) entram na
//  navegação do MenuNavigator; data-nav-id mantém o destaque no mesmo
//  item quando a lista é redesenhada.
// =====================================================================

const TABS = [
  { id: 'missions', label: 'Missões', icon: '🎯' },
  { id: 'mining', label: 'Mineração', icon: '⛏' },
  { id: 'shop', label: 'Loja de peças', icon: '🔧' },
  { id: 'dealer', label: 'Concessionária', icon: '🚀' },
  { id: 'upgrades', label: 'Upgrades', icon: '⬆' },
  { id: 'game', label: 'Jogo (salvar)', icon: '💾' },
  { id: 'settings', label: 'Configurações', icon: '⚙' },
];

// Linha de resumo do briefing: ondas ou tempo, estrutura e bônus.
function missionSummary(mission) {
  const parts = [];
  if (mission.structure) parts.push(`Defender: ${escapeHtml(STRUCTURES[mission.structure].name)}`);
  if (mission.duration) {
    parts.push(`resistir ${Math.round(mission.duration / 60)} min (ondas a cada ${mission.waveInterval} s)`);
  } else {
    parts.push(`${mission.waves.length} ondas`);
    parts.push(`bônus de tempo até ${Math.floor(mission.parTime / 60)} min`);
  }
  return parts.join(' · ');
}

export class HangarUI {
  // slot: função que diz em qual slot de save está o jogo atual.
  constructor(uiRoot, { state, settings, menu, callbacks, slot = () => null }) {
    this.uiRoot = uiRoot;
    this.getSlot = slot;
    this.gameMessage = ''; // aviso na aba Jogo (ex.: "Jogo salvo no Slot 2")
    this.menu = menu;
    this.state = state;
    this.settings = settings;
    this.callbacks = callbacks;
    this.activeTab = 'missions';
    this.expandedMission = null;
    this.shopSlot = 'primary'; // encaixe filtrado na loja

    const nav = TABS.map(
      (tab) => `
      <button class="nav-btn" data-tab="${tab.id}">
        <span class="nav-icon">${tab.icon}</span>
        <span class="nav-label">${tab.label}</span>
        ${tab.comingIn ? `<span class="nav-soon">${tab.comingIn}</span>` : ''}
      </button>`,
    ).join('');

    this.root = createElement(`
      <div class="hangar-ui">
        <aside class="panel hangar-sidebar" data-nav-region>
          <h1 class="game-title">HANGAR ORBITAL</h1>
          <nav class="hangar-nav">${nav}</nav>
          <div class="menu-hint">Navegar: setas / WASD / 🎮 direcional · Confirmar: Enter / 🎮 A · Voltar: Esc / 🎮 B</div>
        </aside>
        <section class="panel hangar-content" data-nav-region></section>
        <aside class="panel hangar-status"></aside>
      </div>
    `);
    uiRoot.appendChild(this.root);

    this.content = this.root.querySelector('.hangar-content');
    this.status = this.root.querySelector('.hangar-status');

    this.root.querySelectorAll('.nav-btn').forEach((button) => {
      button.addEventListener('click', () => this.showTab(button.dataset.tab));
    });

    this.renderStatus();
    this.showTab('missions');
  }

  showTab(tabId) {
    // Saindo da concessionária: a plataforma volta a mostrar a nave ativa.
    if (this.activeTab === 'dealer' && tabId !== 'dealer') this.callbacks.onPreviewShip(null);
    this.activeTab = tabId;
    this.root.querySelectorAll('.nav-btn').forEach((button) => {
      button.classList.toggle('active', button.dataset.tab === tabId);
    });
    const tab = TABS.find((t) => t.id === tabId);
    if (tab.comingIn) {
      this.content.innerHTML = `
        <h2>${tab.icon} ${tab.label}</h2>
        <div class="coming-soon">Em construção — chega na ${tab.comingIn}.</div>`;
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

  // Redesenha o painel fixo e a aba atual (depois de compras/trocas).
  refresh() {
    this.renderStatus();
    this.showTab(this.activeTab);
  }

  // ---------- Painel fixo: créditos + nave ativa ----------

  // preview (opcional): { shipId, equipped, label } para mostrar outra
  // nave ou outras peças no lugar da nave ativa (concessionária e loja).
  renderStatus(preview = null) {
    const owned = getActiveShip(this.state);
    const shipId = preview ? preview.shipId : owned.shipId;
    const equipped = preview ? preview.equipped : owned.equipped;
    const ship = SHIPS[shipId];
    const label = preview ? preview.label : 'Nave ativa';
    this.status.innerHTML = `
      <div class="credits">
        <span class="credits-label">Créditos</span>
        <span class="credits-value">¤ ${formatCredits(this.state.credits)}</span>
      </div>
      <div class="active-ship">
        <div class="active-ship-label">${escapeHtml(label)}</div>
        <div class="active-ship-name">${escapeHtml(ship.name)} ${preview ? '' : `<span>Nv. ${owned.level}</span>`}</div>
        <div class="active-ship-class">${escapeHtml(ship.class)}</div>
        ${shipStatsHtml(shipId, equipped, preview ? preview.level ?? 1 : owned.level)}
      </div>
    `;
  }

  // ---------- Aba Mineração ----------

  renderMining() {
    const owned = getActiveShip(this.state);
    const laser = PARTS[owned.equipped.miningLaser || 'mining_laser_std'];
    const cargo = PARTS[owned.equipped.cargo || 'cargo_std'];
    const cards = Object.entries(MINING_SITES)
      .map(([id, site]) => {
        const stars = '★'.repeat(site.danger) + '☆'.repeat(3 - site.danger);
        const ores = Object.keys(site.ores)
          .map((oreId) => {
            const color = `#${ORES[oreId].color.toString(16).padStart(6, '0')}`;
            return `<span class="ore-chip"><i class="ore-dot" style="background:${color}"></i>${escapeHtml(ORES[oreId].name)} · ¤ ${ORE_PRICES[oreId]}</span>`;
          })
          .join('');
        return `
          <div class="part-card" data-nav data-nav-id="site:${id}">
            <div class="part-header">
              <span class="part-name">${escapeHtml(site.name)}</span>
              <span class="difficulty" title="Perigo">${stars}</span>
            </div>
            <p class="part-desc">${escapeHtml(site.description)}</p>
            <div class="ore-chips">${ores}</div>
            <div class="part-action">
              <button class="btn btn-primary btn-small" data-action="mine" data-site="${id}" data-nav-id="mine:${id}">Viajar</button>
            </div>
          </div>`;
      })
      .join('');

    this.content.innerHTML = `
      <h2>⛏ Mineração</h2>
      <p class="hint">Menos lucro que as missões, mas sem risco de perder a nave. A carga é vendida sozinha ao voltar.</p>
      <p class="hint">Sua nave: <strong>${escapeHtml(laser.name)}</strong> · <strong>${escapeHtml(cargo.name)}</strong> (${cargo.capacity} un.). Melhore na loja.</p>
      <div class="part-list">${cards}</div>`;

    this.content.querySelectorAll('[data-action="mine"]').forEach((button) => {
      button.addEventListener('click', () => this.callbacks.onStartMining(button.dataset.site));
    });
    this.makeCardsClickable();
  }

  // ---------- Aba Upgrades ----------
  //
  // Sobe o nível da nave ATIVA (1 a MAX_SHIP_LEVEL). Mostra o "antes →
  // depois" do próximo nível, como a loja.

  renderUpgrades() {
    const owned = getActiveShip(this.state);
    const ship = SHIPS[owned.shipId];
    const cost = getUpgradeCost(owned.level);
    const pips = Array.from({ length: MAX_SHIP_LEVEL }, (_, i) => `<span class="level-pip ${i < owned.level ? 'on' : ''}"></span>`).join('');

    let body;
    if (cost === null) {
      body = '<div class="coming-soon">Nível máximo! Esta nave já está no auge.</div>';
    } else {
      const action =
        this.state.credits >= cost
          ? `<button class="btn btn-primary btn-small" data-action="upgrade" data-nav-id="upgrade">Subir para o nível ${owned.level + 1} · ¤ ${formatCredits(cost)}</button>`
          : `<span class="price-missing">¤ ${formatCredits(cost)} · faltam ¤ ${formatCredits(cost - this.state.credits)}</span>`;
      body = `
        <div class="part-card" data-nav data-nav-id="upgrade-card">
          <div class="part-header"><span class="part-name">Nível ${owned.level} → ${owned.level + 1}</span></div>
          <div class="compare">${compareHtml(owned.shipId, owned.equipped, owned.equipped, owned.level, owned.level + 1)}</div>
          <div class="part-action">${action}</div>
        </div>`;
    }

    this.content.innerHTML = `
      <h2>⬆ Upgrades</h2>
      <p class="hint">Melhorando: <strong>${escapeHtml(ship.name)}</strong>. Para melhorar outra nave, torne-a ativa na concessionária.</p>
      <div class="level-pips">${pips}<span>Nível ${owned.level} de ${MAX_SHIP_LEVEL}</span></div>
      <p class="hint">Cada nível: +10% casco e escudo, +3% velocidade e curva, +5% dano das armas.</p>
      ${body}`;

    const button = this.content.querySelector('[data-action="upgrade"]');
    if (button) {
      button.addEventListener('click', () => {
        showConfirm(this.uiRoot, this.menu, {
          title: `Subir ${ship.name} para o nível ${owned.level + 1}?`,
          message: `Custo: ¤ ${formatCredits(cost)}. Saldo depois: ¤ ${formatCredits(this.state.credits - cost)}.`,
          confirmLabel: 'Melhorar',
          danger: false,
          onConfirm: () => this.callbacks.onUpgradeShip(owned.uid),
        });
      });
    }
    this.makeCardsClickable();
  }

  // ---------- Aba Loja de peças ----------
  //
  // Filtros por encaixe no topo; cada cartão mostra o que muda na nave
  // ATIVA se a peça for instalada. Destacar um cartão (mouse, teclado ou
  // controle) mostra a prévia no painel da direita.

  renderShop() {
    const owned = getActiveShip(this.state);
    const ship = SHIPS[owned.shipId];
    const filters = SLOTS.map(
      (slot) => `
        <button class="slot-filter ${slot === this.shopSlot ? 'active' : ''}" data-slot="${slot}" data-nav-id="slot:${slot}">
          ${SLOT_LABELS[slot]}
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
          action = '<span class="badge badge-done">✓ Instalada</span>';
        } else if (isOwned) {
          action = `<button class="btn btn-primary btn-small" data-action="equip" data-part="${partId}" data-nav-id="equip:${partId}">Instalar</button>`;
        } else if (this.state.credits >= price) {
          action = `<button class="btn btn-primary btn-small" data-action="buy" data-part="${partId}" data-nav-id="buy:${partId}">Comprar ¤ ${formatCredits(price)}</button>`;
        } else {
          action = `<span class="price-missing">¤ ${formatCredits(price)} · faltam ¤ ${formatCredits(price - this.state.credits)}</span>`;
        }
        const preview = { ...owned.equipped, [part.slot]: partId };
        return `
          <div class="part-card ${isEquipped ? 'equipped' : ''}" data-nav data-nav-id="part:${partId}" data-part="${partId}">
            <div class="part-header">
              <span class="part-name">${escapeHtml(part.name)}</span>
              ${isOwned && !isEquipped ? '<span class="badge">Sua</span>' : ''}
            </div>
            <p class="part-desc">${escapeHtml(part.description || '')}</p>
            ${isEquipped ? '' : `<div class="compare">${compareHtml(owned.shipId, owned.equipped, preview, owned.level)}</div>`}
            <div class="part-action">${action}</div>
          </div>`;
      })
      .join('');

    this.content.innerHTML = `
      <h2>🔧 Loja de peças</h2>
      <p class="hint">Instalando em: <strong>${escapeHtml(ship.name)}</strong>. Cada peça é comprada para uma nave só.</p>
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
    // Prévia no painel da direita ao destacar um cartão (ou algo dentro dele).
    this.content.addEventListener('navfocus', this.onShopFocus);
  }

  // Confirmar (Enter / A / clique) num CARTÃO aciona o botão dele
  // (comprar, instalar, tornar ativa): no controle, não é preciso descer
  // até o botão.
  makeCardsClickable() {
    this.content.querySelectorAll('.part-card').forEach((card) => {
      card.addEventListener('click', (event) => {
        if (event.target.closest('button')) return; // clicou no próprio botão
        const button = card.querySelector('button[data-action]');
        if (button) button.click();
      });
    });
  }

  // Arrow function: mantém o "this" e é sempre a MESMA função, então o
  // addEventListener repetido em cada renderShop não duplica o ouvinte.
  onShopFocus = (event) => {
    if (this.activeTab !== 'shop') return;
    const card = event.target.closest('.part-card');
    const owned = getActiveShip(this.state);
    if (!card) {
      this.renderStatus();
      return;
    }
    const part = PARTS[card.dataset.part];
    if (owned.equipped[part.slot] === card.dataset.part) {
      this.renderStatus(); // já instalada: o painel mostra a nave como está
      return;
    }
    this.renderStatus({
      shipId: owned.shipId,
      level: owned.level,
      equipped: { ...owned.equipped, [part.slot]: card.dataset.part },
      label: `Prévia com ${part.name}`,
    });
  };

  confirmBuyPart(partId) {
    const part = PARTS[partId];
    const price = getPartPrice(partId);
    showConfirm(this.uiRoot, this.menu, {
      title: `Comprar ${part.name}?`,
      message: `Preço: ¤ ${formatCredits(price)}. Saldo depois: ¤ ${formatCredits(this.state.credits - price)}. A peça é instalada na ${escapeHtml(SHIPS[getActiveShip(this.state).shipId].name)} e fica só nela (cada nave compra as próprias peças).`,
      confirmLabel: 'Comprar',
      danger: false,
      onConfirm: () => this.callbacks.onBuyPart(partId),
    });
  }

  // ---------- Aba Concessionária ----------
  //
  // Destacar uma nave mostra o modelo dela na plataforma e os atributos
  // no painel da direita.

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
          action = '<span class="badge badge-done">✓ Nave ativa</span>';
        } else if (owned) {
          action = `<button class="btn btn-primary btn-small" data-action="activate" data-uid="${owned.uid}" data-nav-id="activate:${id}">Tornar ativa</button>`;
        } else if (!isShipUnlocked(this.state, id)) {
          action = `<span class="price-missing">🔒 Conclua "${escapeHtml(MISSIONS[ship.requires]?.name || ship.requires)}" · ¤ ${formatCredits(price)}</span>`;
        } else if (this.state.credits >= price) {
          action = `<button class="btn btn-primary btn-small" data-action="buy-ship" data-ship="${id}" data-nav-id="buyship:${id}">Comprar ¤ ${formatCredits(price)}</button>`;
        } else {
          action = `<span class="price-missing">¤ ${formatCredits(price)} · faltam ¤ ${formatCredits(price - this.state.credits)}</span>`;
        }
        return `
          <div class="part-card ${isActive ? 'equipped' : ''}" data-nav data-nav-id="ship:${id}" data-ship="${id}">
            <div class="part-header">
              <span class="part-name">${escapeHtml(ship.name)}</span>
              <span class="ship-card-class">${escapeHtml(ship.class)}</span>
            </div>
            <p class="part-desc">${escapeHtml(ship.description)}</p>
            ${owned && !isActive ? '<span class="badge">Sua</span>' : ''}
            <div class="part-action">${action}</div>
          </div>`;
      })
      .join('');

    this.content.innerHTML = `
      <h2>🚀 Concessionária</h2>
      <p class="hint">Cada nave guarda as próprias peças. Nave comprada já vira a ativa.</p>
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
      label: owned ? 'Sua nave' : 'À venda (peças de fábrica)',
    });
  };

  confirmBuyShip(shipId) {
    const ship = SHIPS[shipId];
    const price = getShipPrice(shipId);
    showConfirm(this.uiRoot, this.menu, {
      title: `Comprar ${ship.name}?`,
      message: `Preço: ¤ ${formatCredits(price)}. Saldo depois: ¤ ${formatCredits(this.state.credits - price)}. Ela chega com as peças de fábrica e vira a sua nave ativa.`,
      confirmLabel: 'Comprar',
      danger: false,
      onConfirm: () => this.callbacks.onBuyShip(shipId),
    });
  }

  // ---------- Aba Missões ----------

  renderMissions() {
    const cards = Object.entries(MISSIONS)
      .map(([id, mission]) => {
        const unlocked = isMissionUnlocked(this.state, mission);
        const done = this.state.completedMissions.includes(id);
        const expanded = this.expandedMission === id;
        const stars = '★'.repeat(mission.difficulty) + '☆'.repeat(5 - mission.difficulty);
        const requirement = mission.requires ? MISSIONS[mission.requires]?.name : '';
        return `
          <div class="mission-card ${unlocked ? '' : 'locked'} ${expanded ? 'expanded' : ''}" data-mission="${id}"
               ${unlocked ? `data-nav data-nav-id="mission:${id}"` : ''}>
            <div class="mission-header">
              <span class="mission-name">${escapeHtml(mission.name)}</span>
              ${done ? '<span class="badge badge-done">✓ Concluída</span>' : ''}
            </div>
            <div class="mission-tags">
              <span class="badge">${OBJECTIVE_LABELS[mission.type]}</span>
              <span class="badge">${ENVIRONMENT_LABELS[mission.environment]}</span>
              <span class="difficulty" title="Dificuldade">${stars}</span>
              <span class="reward">¤ ${formatCredits(getMissionBaseReward(mission))}</span>
            </div>
            ${unlocked ? '' : `<div class="mission-locked">🔒 Requer: ${escapeHtml(requirement)}</div>`}
            ${
              expanded && unlocked
                ? `<p class="mission-briefing">${escapeHtml(mission.briefing)}</p>
                   <p class="hint">${missionSummary(mission)}</p>
                   ${done ? '<p class="hint">🔁 <strong>Replay:</strong> você já concluiu esta missão. Pode jogar de novo quantas vezes quiser (paga normalmente), mas a campanha não avança.</p>' : ''}
                   <button class="btn btn-primary" data-action="launch" data-nav-id="launch:${id}">${done ? '🔁 Jogar de novo' : 'Lançar missão'}</button>`
                : ''
            }
          </div>`;
      })
      .join('');

    this.content.innerHTML = `
      <h2>🎯 Missões</h2>
      <p class="hint">Clique numa missão para ver o briefing.</p>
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

  // ---------- Aba Jogo (slots de save) ----------

  renderGame() {
    const slot = this.getSlot();
    this.content.innerHTML = `
      <h2>💾 Jogo</h2>
      <p class="hint">Jogo atual: <strong>Slot ${slot ?? '—'}</strong>. Ele é gravado sozinho a cada compra e a cada missão.</p>
      ${this.gameMessage ? `<p class="saved-msg">✓ ${escapeHtml(this.gameMessage)}</p>` : ''}
      <div class="game-actions">
        <button class="btn btn-primary" data-action="save-game" data-nav-id="game:save">Salvar jogo…</button>
        <button class="btn" data-action="load-game" data-nav-id="game:load">Carregar jogo…</button>
        <button class="btn" data-action="new-game" data-nav-id="game:new">Novo jogo</button>
      </div>
      <p class="hint"><strong>Salvar</strong> grava uma cópia no slot que você escolher (o jogo passa a usar esse slot).
      <strong>Novo jogo</strong> não apaga este: vai para um slot vazio. Para apagar um jogo, use <strong>Carregar jogo</strong>.</p>`;
    this.content.querySelector('[data-action="save-game"]').addEventListener('click', () => this.callbacks.onSaveGame());
    this.content.querySelector('[data-action="load-game"]').addEventListener('click', () => this.callbacks.onLoadGame());
    this.content.querySelector('[data-action="new-game"]').addEventListener('click', () => this.callbacks.onNewGame());
  }

  // ---------- Aba Configurações ----------

  renderSettings() {
    const s = this.settings;
    const bindings = s.bindings || DEFAULT_BINDINGS;
    const rows = Object.entries(bindings.actions)
      .map(
        ([action, codes]) => `
        <tr><td>${ACTION_LABELS[action] || action}</td><td>${codes.map(formatInputCode).join(' · ')}</td></tr>`,
      )
      .join('');

    this.content.innerHTML = `
      <h2>⚙ Configurações</h2>
      <h3>Gráficos</h3>
      <label class="setting" data-nav data-nav-id="setting:bloom">
        <input type="checkbox" data-setting="bloom" ${s.bloom ? 'checked' : ''}>
        Bloom (brilho de lasers e motores) — desligue se o jogo ficar lento
      </label>
      <h3>Áudio</h3>
      ${[
        ['masterVolume', 'Volume geral'],
        ['musicVolume', 'Música'],
        ['sfxVolume', 'Efeitos sonoros'],
      ]
        .map(
          ([key, label]) => `
      <label class="setting" data-nav data-nav-id="setting:${key}">
        ${label}: <strong data-value="${key}" data-format="percent">${Math.round((s[key] ?? 0) * 100)}%</strong>
        <small>(teclado/controle: ← →)</small>
        <input type="range" min="0" max="1" step="0.05" value="${s[key] ?? 0}" data-setting="${key}">
      </label>`,
        )
        .join('')}
      <h3>Controles</h3>
      <label class="setting" data-nav data-nav-id="setting:mouseSensitivity">
        Sensibilidade do mouse: <strong data-value="mouseSensitivity">${s.mouseSensitivity.toFixed(1)}</strong>
        <small>(teclado/controle: ← →)</small>
        <input type="range" min="0.3" max="2.5" step="0.1" value="${s.mouseSensitivity}" data-setting="mouseSensitivity">
      </label>
      <label class="setting" data-nav data-nav-id="setting:invertMouseY">
        <input type="checkbox" data-setting="invertMouseY" ${s.invertMouseY ? 'checked' : ''}>
        Inverter eixo Y do mouse
      </label>
      <label class="setting" data-nav data-nav-id="setting:invertPadY">
        <input type="checkbox" data-setting="invertPadY" ${s.invertPadY ? 'checked' : ''}>
        Inverter eixo Y do gamepad
      </label>
      <table class="bindings">
        <thead><tr><th>Ação</th><th>Teclas / botões</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <p class="hint">Gamepad: analógico esquerdo pilota, analógico direito rola. Nos menus, o analógico esquerdo também navega. A tela para trocar teclas vem numa fase futura.</p>
      <h3>Progresso</h3>
      <p class="hint">Salvar, carregar, começar um jogo novo ou apagar um jogo: aba <strong>💾 Jogo</strong>.</p>
    `;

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

  // Esc / B no hangar: o destaque volta para a aba ativa do menu lateral
  // (de lá o jogador escolhe outra aba sem precisar "subir" a lista toda).
  focusActiveTab() {
    this.menu.focus(this.root.querySelector('.nav-btn.active'));
  }

  destroy() {
    this.root.remove();
  }
}
