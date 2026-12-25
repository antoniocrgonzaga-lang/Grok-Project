import * as THREE from 'three';
import { ENEMIES } from '../data/enemies.js';
import { t, locEnemy } from '../i18n/index.js';

// =====================================================================
//  Objetivo "Eliminar esquadrão": ondas de inimigos; a missão termina
//  quando a última onda é destruída.
//
//  Um objetivo recebe a missão (dados) e a cena (ctx), e conversa com a
//  cena só por:
//    ctx.spawnEnemy(enemyId, position)  -> cria um inimigo
//    ctx.player                         -> nave do jogador
//    ctx.bus                            -> eventos
//  Emite no bus:
//    'waveStarted'        { index, total, hasAce, boss }
//                         (boss = texto do anúncio, se a onda traz um
//                          inimigo com bossAnnounce em enemies.js)
//    'objectiveComplete'
//
//  Fase 4: "defend.js" seguirá a mesma forma (createX(mission, ctx) ->
//  { update, getStatus }), então a MissionScene não muda.
// =====================================================================

const FIRST_WAVE_DELAY = 2.5; // segundos até a primeira onda
const BETWEEN_WAVES_DELAY = 4; // pausa entre ondas (respiro + escudo volta)

export function createEliminateObjective(mission, ctx) {
  const waves = mission.waves;
  let waveIndex = -1; // nenhuma onda ainda
  let aliveInWave = 0;
  let waitTimer = FIRST_WAVE_DELAY;
  let complete = false;

  ctx.bus.on('shipDestroyed', ({ ship }) => {
    if (ship.team === 'enemy') aliveInWave--;
  });

  function spawnWave(index) {
    const wave = waves[index];
    // A onda surge num ponto à frente do jogador (com variação), a
    // "spawnDistance" dele, para o combate começar logo.
    const player = ctx.player;
    const forward = player.getForward(new THREE.Vector3());
    const direction = forward
      .add(new THREE.Vector3(Math.random() - 0.5, (Math.random() - 0.5) * 0.4, Math.random() - 0.5).multiplyScalar(1.2))
      .normalize();
    const center = player.position.clone().addScaledVector(direction, mission.spawnDistance);
    // Mantém o grupo dentro da arena.
    if (center.length() > ctx.arenaRadius * 0.8) center.setLength(ctx.arenaRadius * 0.8);

    let hasAce = false;
    let boss = null;
    let n = 0;
    for (const group of wave) {
      if (ENEMIES[group.enemy].bossAnnounce) boss = locEnemy(group.enemy, 'bossAnnounce');
      for (let i = 0; i < group.count; i++) {
        // Formação solta: cada nave a até ~60 unidades do centro.
        const offset = new THREE.Vector3(
          (Math.random() - 0.5) * 120,
          (Math.random() - 0.5) * 50,
          (Math.random() - 0.5) * 120,
        );
        const enemy = ctx.spawnEnemy(group.enemy, center.clone().add(offset));
        if (enemy.isAce) hasAce = true;
        n++;
      }
    }
    aliveInWave = n;
    waveIndex = index;
    ctx.bus.emit('waveStarted', { index, total: waves.length, hasAce, boss });
  }

  return {
    update(dt) {
      if (complete) return;
      const waveActive = waveIndex >= 0 && aliveInWave > 0;
      if (waveActive) return;

      const isLastWave = waveIndex === waves.length - 1;
      if (waveIndex >= 0 && isLastWave) {
        complete = true;
        ctx.bus.emit('objectiveComplete');
        return;
      }
      // Entre ondas: conta o tempo até a próxima.
      waitTimer -= dt;
      if (waitTimer <= 0) {
        spawnWave(waveIndex + 1);
        waitTimer = BETWEEN_WAVES_DELAY;
      }
    },

    // Texto para o topo do HUD.
    getStatus() {
      if (waveIndex < 0) return { title: t('objectiveStatus.awaitingContact'), detail: t('objectiveStatus.enemiesApproaching') };
      if (aliveInWave <= 0 && !complete) {
        return { title: t('objectiveStatus.waveCleared', { index: waveIndex + 1, total: waves.length }), detail: t('objectiveStatus.nextWaveIncoming') };
      }
      return {
        title: t('objectiveStatus.wave', { index: waveIndex + 1, total: waves.length }),
        detail: t('objectiveStatus.enemiesRemaining', { count: Math.max(0, aliveInWave) }),
      };
    },
  };
}
