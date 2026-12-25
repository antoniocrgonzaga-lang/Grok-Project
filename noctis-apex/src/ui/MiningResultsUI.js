import * as THREE from 'three';
import { ORES } from '../data/ores.js';
import { createElement, escapeHtml } from './dom.js';
import { formatCredits, formatTime } from '../systems/economy.js';

// Resumo da mineração: a carga vendida automaticamente, linha a linha
// (quantidade × preço de cada minério), e o que se perdeu se a nave foi
// destruída.

export class MiningResultsUI {
  constructor(uiRoot, { site, sale, lostCargo, destroyed, time, credits, onContinue }) {
    const dot = (oreId) => `<i class="ore-dot" style="background:#${new THREE.Color(ORES[oreId].color).getHexString()}"></i>`;
    const lines = sale.lines.length
      ? sale.lines
          .map(
            (line) => `
          <tr>
            <td>${dot(line.oreId)}${escapeHtml(line.label)}<small>${line.units} × ¤ ${formatCredits(line.price)}</small></td>
            <td class="amount">+ ¤ ${formatCredits(line.amount)}</td>
          </tr>`,
          )
          .join('')
      : '<tr><td colspan="2">Nenhum minério na carga.</td></tr>';

    const lostEntries = Object.entries(lostCargo || {}).filter(([, units]) => units > 0);
    const lostHtml = lostEntries.length
      ? `<p class="mining-lost">Perdido na destruição: ${lostEntries
          .map(([oreId, units]) => `${units} ${escapeHtml(ORES[oreId].name)}`)
          .join(', ')}</p>`
      : '';
    const totalUnits = sale.lines.reduce((sum, line) => sum + line.units, 0);

    this.root = createElement(`
      <div class="overlay results">
        <div class="panel results-panel">
          <div class="results-mission">${escapeHtml(site.name)}</div>
          <h1 class="results-title ${destroyed ? 'danger' : 'success'}">${destroyed ? 'NAVE DESTRUÍDA' : 'CARGA VENDIDA'}</h1>
          <div class="results-stats">
            <div><span>Tempo</span><strong>${formatTime(time)}</strong></div>
            <div><span>Unidades</span><strong>${totalUnits}</strong></div>
            <div><span>Por minuto</span><strong>¤ ${formatCredits(time > 0 ? (sale.total / time) * 60 : 0)}</strong></div>
            <div><span>Nave</span><strong>${destroyed ? 'reparada' : 'ok'}</strong></div>
          </div>
          ${lostHtml}
          <table class="payout">
            <tbody>${lines}</tbody>
            <tfoot><tr><td>Total da venda</td><td class="amount">¤ ${formatCredits(sale.total)}</td></tr></tfoot>
          </table>
          <div class="results-balance">Saldo atual: <strong>¤ ${formatCredits(credits)}</strong></div>
          <button class="btn btn-primary btn-large" data-action="continue">Voltar ao hangar</button>
        </div>
      </div>
    `);
    uiRoot.appendChild(this.root);
    this.root.querySelector('[data-action="continue"]').addEventListener('click', onContinue);
  }
}
