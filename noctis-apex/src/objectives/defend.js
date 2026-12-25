import * as THREE from 'three';
import { t, locStructure } from '../i18n/index.js';

// =====================================================================
//  Objetivo "Defender posição" (Fase 4): proteger uma estrutura (estação,
//  base) que tem vida própria. Se ela for destruída, a missão falha.
//
//  Dois modos, escolhidos pelos dados da missão (missions.js):
//   - por ONDAS (sem "duration"): vence ao destruir a última onda, como
//     o "Eliminar esquadrão";
//   - por TEMPO ("duration" em segundos): vence ao resistir até o fim. As
//     ondas da lista chegam a cada "waveInterval" segundos (ou antes, se
//     o céu ficar limpo), recomeçando da primeira quando acabam.
//
//  Cada grupo de uma onda pode dizer quem atacar: { enemy, count,
//  target: 'structure' | 'player' }. Sem "target", vale o padrão do tipo
//  de inimigo (enemies.js, ai.target): bombardeiros vão na estrutura,
//  caças vêm atrás do jogador.
//
//  Conversa com a cena por ctx (a MissionScene):
//    ctx.structure, ctx.spawnEnemy(id, posição, { target }), ctx.bus,
//    ctx.arenaRadius
//  Emite no bus: 'waveStarted', 'objectiveComplete', 'objectiveFailed'.
// =====================================================================

const FIRST_WAVE_DELAY = 3;
const BETWEEN_WAVES_DELAY = 5;
const CLEAR_SKY_DELAY = 6; // modo tempo: céu limpo antecipa a próxima onda

export function createDefendObjective(mission, ctx) {
  const structure = ctx.structure;
  const waves = mission.waves;
  const timed = !!mission.duration;
  let waveIndex = -1; // última onda lançada (no modo tempo, só conta)
  let wavesLaunched = 0;
  let alive = 0; // inimigos vivos (de todas as ondas)
  let waitTimer = FIRST_WAVE_DELAY;
  let elapsed = 0;
  let finished = false;

  ctx.bus.on('shipDestroyed', ({ ship }) => {
    if (ship === structure) {
      if (!finished) {
        finished = true;
        const sName = structure.structureId ? locStructure(structure.structureId) : structure.name;
        ctx.bus.emit('objectiveFailed', { reason: t('objectiveStatus.structureDestroyed', { structure: sName.toUpperCase() }) });
      }
    } else if (ship.team === 'enemy') {
      alive--;
    }
  });

  function spawnWave(index) {
    const wave = waves[index % waves.length];
    // A onda chega de uma direção aleatória, mais ou menos horizontal,
    // a "spawnDistance" da estrutura (o ponto de encontro é ela, não o
    // jogador: ele precisa ir interceptar).
    const angle = Math.random() * Math.PI * 2;
    const direction = new THREE.Vector3(Math.cos(angle), 0.15 + Math.random() * 0.25, Math.sin(angle)).normalize();
    const center = structure.position.clone().addScaledVector(direction, mission.spawnDistance);
    if (center.length() > ctx.arenaRadius * 0.9) center.setLength(ctx.arenaRadius * 0.9);

    let hasAce = false;
    for (const group of wave) {
      for (let i = 0; i < group.count; i++) {
        const offset = new THREE.Vector3((Math.random() - 0.5) * 140, (Math.random() - 0.5) * 50, (Math.random() - 0.5) * 140);
        const enemy = ctx.spawnEnemy(group.enemy, center.clone().add(offset), { target: group.target });
        if (enemy.isAce) hasAce = true;
        alive++;
      }
    }
    waveIndex = index;
    wavesLaunched++;
    ctx.bus.emit('waveStarted', { index, total: timed ? null : waves.length, hasAce });
  }

  function complete() {
    finished = true;
    ctx.bus.emit('objectiveComplete');
  }

  return {
    update(dt) {
      if (finished) return;
      if (timed) {
        elapsed += dt;
        if (elapsed >= mission.duration) {
          complete();
          return;
        }
        // Próxima onda: no intervalo, ou antes se não sobrou ninguém.
        waitTimer -= dt;
        if (alive <= 0 && wavesLaunched > 0) waitTimer = Math.min(waitTimer, CLEAR_SKY_DELAY);
        if (waitTimer <= 0) {
          spawnWave(waveIndex + 1);
          waitTimer = mission.waveInterval;
        }
        return;
      }

      // Modo ondas: igual ao "Eliminar esquadrão".
      if (waveIndex >= 0 && alive > 0) return;
      if (waveIndex === waves.length - 1) {
        complete();
        return;
      }
      waitTimer -= dt;
      if (waitTimer <= 0) {
        spawnWave(waveIndex + 1);
        waitTimer = BETWEEN_WAVES_DELAY;
      }
    },

    // Texto para o topo do HUD. A barra de vida da estrutura o HUD
    // desenha à parte (ver HUD.js, structures).
    getStatus() {
      const sName = structure.structureId ? locStructure(structure.structureId) : structure.name;
      const title = t('objectiveStatus.defendTitle', { structure: sName });
      const enemies = t('objectiveStatus.enemiesCount', { count: Math.max(0, alive) });
      if (timed) {
        const left = Math.max(0, mission.duration - elapsed);
        const clock = `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`;
        return { title, detail: t('objectiveStatus.holdOut', { clock, enemies }) };
      }
      if (waveIndex < 0) return { title, detail: t('objectiveStatus.enemiesApproaching') };
      if (alive <= 0) return { title, detail: t('objectiveStatus.defendWaveCleared', { index: waveIndex + 1, total: waves.length }) };
      return { title, detail: t('objectiveStatus.defendWave', { index: waveIndex + 1, total: waves.length, enemies }) };
    },
  };
}
