import * as THREE from 'three';
import { ORES } from '../data/ores.js';
import { createElement, escapeHtml } from './dom.js';
import { formatCredits, formatTime } from '../systems/economy.js';
import { t, locMiningSite, locOre } from '../i18n/index.js';

export class MiningResultsUI {
  constructor(uiRoot, { siteId, site, sale, lostCargo, destroyed, time, credits, onContinue }) {
    const siteName = siteId ? locMiningSite(siteId, 'name') : site.name;
    const dot = (oreId) => `<i class="ore-dot" style="background:#${new THREE.Color(ORES[oreId].color).getHexString()}"></i>`;
    const lines = sale.lines.length
      ? sale.lines
          .map(
            (line) => `
          <tr>
            <td>${dot(line.oreId)}${escapeHtml(locOre(line.oreId))}<small>${line.units} × ¤ ${formatCredits(line.price)}</small></td>
            <td class="amount">+ ¤ ${formatCredits(line.amount)}</td>
          </tr>`,
          )
          .join('')
      : `<tr><td colspan="2">${escapeHtml(t('results.noCargo'))}</td></tr>`;

    const lostEntries = Object.entries(lostCargo || {}).filter(([, units]) => units > 0);
    const lostHtml = lostEntries.length
      ? `<p class="mining-lost">${escapeHtml(t('results.lostCargo', {
          items: lostEntries.map(([oreId, units]) => `${units} ${locOre(oreId)}`).join(', '),
        }))}</p>`
      : '';
    const totalUnits = sale.lines.reduce((sum, line) => sum + line.units, 0);

    this.root = createElement(`
      <div class="overlay results">
        <div class="panel results-panel">
          <div class="results-mission">${escapeHtml(siteName)}</div>
          <h1 class="results-title ${destroyed ? 'danger' : 'success'}">${escapeHtml(destroyed ? t('results.miningDestroyed') : t('results.miningSold'))}</h1>
          <div class="results-stats">
            <div><span>${escapeHtml(t('results.time'))}</span><strong>${formatTime(time)}</strong></div>
            <div><span>${escapeHtml(t('results.units'))}</span><strong>${totalUnits}</strong></div>
            <div><span>${escapeHtml(t('results.perMinute'))}</span><strong>¤ ${formatCredits(time > 0 ? (sale.total / time) * 60 : 0)}</strong></div>
            <div><span>${escapeHtml(t('results.shipStatus'))}</span><strong>${escapeHtml(destroyed ? t('results.repaired') : t('results.ok'))}</strong></div>
          </div>
          ${lostHtml}
          <table class="payout">
            <tbody>${lines}</tbody>
            <tfoot><tr><td>${escapeHtml(t('results.totalSale'))}</td><td class="amount">¤ ${formatCredits(sale.total)}</td></tr></tfoot>
          </table>
          <div class="results-balance">${escapeHtml(t('results.balance'))} <strong>¤ ${formatCredits(credits)}</strong></div>
          <button class="btn btn-primary btn-large" data-action="continue">${escapeHtml(t('results.backToHangar'))}</button>
        </div>
      </div>
    `);
    uiRoot.appendChild(this.root);
    this.root.querySelector('[data-action="continue"]').addEventListener('click', onContinue);
  }
}
