import { createElement, escapeHtml } from './dom.js';
import { formatCredits, formatTime } from '../systems/economy.js';

// Tela de resultado: estatísticas da missão + pagamento linha a linha.
// Botões: "Voltar ao hangar" (onContinue) e "Jogar de novo" (onReplay:
// a mesma missão outra vez, sem passar pelo hangar).
// replay = a missão já estava concluída antes desta partida: paga
// normalmente, mas a campanha não avança (pedido do usuário).

const TITLES = {
  victory: { text: 'MISSÃO CUMPRIDA', className: 'success' },
  failed: { text: 'MISSÃO FRACASSADA', className: 'danger' },
  abandoned: { text: 'MISSÃO ABANDONADA', className: 'neutral' },
};

export class ResultsUI {
  constructor(uiRoot, { mission, outcome, stats, payout, credits, replay = false, onContinue, onReplay }) {
    const title = TITLES[outcome];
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
          <div class="results-mission">${escapeHtml(mission.name)}${replay ? ' <span class="badge">🔁 Replay</span>' : ''}</div>
          <h1 class="results-title ${title.className}">${title.text}</h1>
          <div class="results-stats">
            <div><span>Tempo</span><strong>${formatTime(stats.time)}</strong></div>
            <div><span>Abates</span><strong>${stats.kills}</strong></div>
            <div><span>Precisão</span><strong>${accuracy}%</strong></div>
            <div><span>Dano no casco</span><strong>${Math.round(stats.hullDamageTaken)}</strong></div>
          </div>
          <table class="payout">
            <tbody>${lines}</tbody>
            <tfoot><tr><td>Total</td><td class="amount">¤ ${formatCredits(payout.total)}</td></tr></tfoot>
          </table>
          <div class="results-balance">Saldo atual: <strong>¤ ${formatCredits(credits)}</strong></div>
          ${replay ? '<p class="hint results-replay">Replay: a missão já estava concluída, então a campanha não avança.</p>' : ''}
          <div class="results-actions">
            <button class="btn btn-primary btn-large" data-action="continue">Voltar ao hangar</button>
            <button class="btn btn-large" data-action="replay">🔁 ${outcome === 'victory' ? 'Jogar de novo' : 'Tentar de novo'}</button>
          </div>
        </div>
      </div>
    `);
    uiRoot.appendChild(this.root);
    this.root.querySelector('[data-action="continue"]').addEventListener('click', onContinue);
    this.root.querySelector('[data-action="replay"]').addEventListener('click', onReplay);
  }
}
