import { createElement, escapeHtml } from './dom.js';
import { formatCredits, formatTime } from '../systems/economy.js';
import { t, locMission } from '../i18n/index.js';

const TITLE_CLASSES = {
  victory: 'success',
  failed: 'danger',
  abandoned: 'neutral',
};

export class ResultsUI {
  constructor(uiRoot, { missionId, mission, outcome, stats, payout, credits, replay = false, onContinue, onReplay }) {
    const titleClass = TITLE_CLASSES[outcome];
    const titleText = t(`results.${outcome}`);
    const missionName = missionId ? locMission(missionId, 'name') : mission.name;
    const accuracy = stats.shotsFired > 0 ? Math.round((stats.shotsHit / stats.shotsFired) * 100) : 0;

    const lines = payout.lines
      .map(
        (line) => `
        <tr>
          <td>${escapeHtml(line.label)}<small>${escapeHtml(line.detail)}</small></td>
          <td class="amount">+ ¤ ${formatCredits(line.amount)}</td>
        </tr>`,
      )
      .join('');

    this.root = createElement(`
      <div class="overlay results">
        <div class="panel results-panel">
          <div class="results-mission">${escapeHtml(missionName)}${replay ? ` <span class="badge">${escapeHtml(t('results.replayBadge'))}</span>` : ''}</div>
          <h1 class="results-title ${titleClass}">${escapeHtml(titleText)}</h1>
          <div class="results-stats">
            <div><span>${escapeHtml(t('results.time'))}</span><strong>${formatTime(stats.time)}</strong></div>
            <div><span>${escapeHtml(t('results.kills'))}</span><strong>${stats.kills}</strong></div>
            <div><span>${escapeHtml(t('results.accuracy'))}</span><strong>${accuracy}%</strong></div>
            <div><span>${escapeHtml(t('results.hullDamage'))}</span><strong>${Math.round(stats.hullDamageTaken)}</strong></div>
          </div>
          <table class="payout">
            <tbody>${lines}</tbody>
            <tfoot><tr><td>${escapeHtml(t('results.total'))}</td><td class="amount">¤ ${formatCredits(payout.total)}</td></tr></tfoot>
          </table>
          <div class="results-balance">${escapeHtml(t('results.balance'))} <strong>¤ ${formatCredits(credits)}</strong></div>
          ${replay ? `<p class="hint results-replay">${escapeHtml(t('results.replayNote'))}</p>` : ''}
          <div class="results-actions">
            <button class="btn btn-primary btn-large" data-action="continue">${escapeHtml(t('results.backToHangar'))}</button>
            <button class="btn btn-large" data-action="replay">🔁 ${escapeHtml(outcome === 'victory' ? t('results.playAgain') : t('results.tryAgain'))}</button>
          </div>
        </div>
      </div>
    `);
    uiRoot.appendChild(this.root);
    this.root.querySelector('[data-action="continue"]').addEventListener('click', onContinue);
    this.root.querySelector('[data-action="replay"]').addEventListener('click', onReplay);
  }
}
