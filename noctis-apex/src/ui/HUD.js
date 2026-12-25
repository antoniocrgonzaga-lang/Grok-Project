import * as THREE from 'three';
import { createElement } from './dom.js';
import { t, locEnemy, locStructure, onLangChange } from '../i18n/index.js';

// =====================================================================
//  HUD da missão (HTML por cima do canvas).
//
//  Elementos:
//   - mira: projeta um ponto 300 unidades à frente do nariz da nave, então
//     indica exatamente para onde os tiros vão (mesmo com a câmera atrasada)
//   - cursor do mouse: o "joystick virtual" (ver InputSystem.js)
//   - marcadores de inimigos: losango sobre cada um na tela; seta na borda
//     para quem está fora da tela
//   - alvo travado: colchetes, nome, distância, barras e o "ponto de
//     antecipação" (onde atirar para acertar um alvo em movimento)
//   - radar: visto de cima, relativo à nave (frente = para cima)
//   - barras de escudo/casco/energia, velocidade, objetivo, mensagens
//   - trava do laser teleguiado: um anel que fecha sobre o alvo enquanto
//     a trava enche; vermelho + "TRAVADO" quando pronto para disparar
//   - cargas do laser teleguiado com a recarga de cada uma
//   - estruturas defendidas (Fase 4): barra de vida sob o objetivo,
//     marcador verde (seta na borda se fora da tela) e quadrado no radar
//   - altímetro (só na atmosfera) e avisos piscando (arena, teto, chão)
//
//  Atualizamos só estilos (transform, width) a cada quadro, que é barato
//  para o navegador; nada de recriar HTML por quadro.
// =====================================================================

const DEFAULT_RADAR_RANGE = 700; // alcance sem peça de radar (ver player.radarRange)
const _vector = new THREE.Vector3();
const _cameraSpace = new THREE.Vector3();
const _inverse = new THREE.Quaternion();

export class HUD {
  constructor(uiRoot) {
    this.root = createElement(`
      <div class="hud">
        <div class="hud-objective">
          <div class="hud-objective-title"></div>
          <div class="hud-objective-detail"></div>
          <div class="hud-structure">
            <span class="hud-structure-name"></span>
            <div class="track"><span class="hull"></span><span class="shield"></span></div>
          </div>
        </div>
        <div class="hud-message"></div>
        <div class="hud-warning"></div>
        <div class="hud-crosshair"></div>
        <div class="hud-mouse"></div>
        <div class="hud-markers"></div>
        <div class="hud-lead"></div>
        <div class="hud-target">
          <div class="hud-lock-ring"></div>
          <div class="hud-target-info">
            <div class="hud-lock-state"></div>
            <div class="hud-target-name"></div>
            <div class="hud-target-distance"></div>
            <div class="hud-mini-bar shield"><span></span></div>
            <div class="hud-mini-bar hull"><span></span></div>
          </div>
        </div>
        <div class="hud-status">
          <div class="hud-bar shield"><label data-i18n="shield"></label><div class="track"><span></span></div></div>
          <div class="hud-bar hull"><label data-i18n="hull"></label><div class="track"><span></span></div></div>
          <div class="hud-bar energy"><label data-i18n="energy"></label><div class="track"><span></span></div></div>
          <div class="hud-missiles"><label data-i18n="guided"></label><div class="hud-missile-pips"></div></div>
          <div class="hud-bar beam" style="display:none"><label data-i18n="beam"></label><div class="track"><span></span></div><em></em></div>
          <div class="hud-bar stealth" style="display:none"><label data-i18n="stealth"></label><div class="track"><span></span></div><em></em></div>
          <div class="hud-speed"><span class="value">0</span> m/s<span class="hud-altitude"></span></div>
        </div>
        <div class="hud-hint"></div>
        <canvas class="hud-radar" width="200" height="200"></canvas>
        <div class="hud-lock-hint"></div>
        <div class="hud-help"></div>
        <div class="hud-damage"></div>
      </div>
    `);
    uiRoot.appendChild(this.root);

    const q = (selector) => this.root.querySelector(selector);
    this.el = {
      objectiveTitle: q('.hud-objective-title'),
      objectiveDetail: q('.hud-objective-detail'),
      message: q('.hud-message'),
      warning: q('.hud-warning'),
      crosshair: q('.hud-crosshair'),
      mouse: q('.hud-mouse'),
      markers: q('.hud-markers'),
      lead: q('.hud-lead'),
      target: q('.hud-target'),
      targetName: q('.hud-target-name'),
      targetDistance: q('.hud-target-distance'),
      targetShield: q('.hud-mini-bar.shield span'),
      targetHull: q('.hud-mini-bar.hull span'),
      shield: q('.hud-bar.shield span'),
      hull: q('.hud-bar.hull span'),
      energy: q('.hud-bar.energy span'),
      beamRow: q('.hud-bar.beam'),
      beam: q('.hud-bar.beam span'),
      beamText: q('.hud-bar.beam em'),
      stealthRow: q('.hud-bar.stealth'),
      stealth: q('.hud-bar.stealth span'),
      stealthText: q('.hud-bar.stealth em'),
      speed: q('.hud-speed .value'),
      altitude: q('.hud-altitude'),
      structure: q('.hud-structure'),
      structureName: q('.hud-structure-name'),
      structureHull: q('.hud-structure .hull'),
      structureShield: q('.hud-structure .shield'),
      lockHint: q('.hud-lock-hint'),
      help: q('.hud-help'),
      lockRing: q('.hud-lock-ring'),
      lockState: q('.hud-lock-state'),
      missilePips: q('.hud-missile-pips'),
      hint: q('.hud-hint'),
      damage: q('.hud-damage'),
    };
    this.radar = q('.hud-radar').getContext('2d');
    this.markerPool = []; // divs reaproveitados para marcadores
    this.messageTimer = 0;
    this.hintTimer = 0;
    this.pips = []; // um indicador por carga do laser teleguiado
    this.damageOpacity = 0;
    this.lastObjectiveText = '';
    this.applyLabels();
    this.unsubLang = onLangChange(() => {
      this.applyLabels();
      this.lastObjectiveText = '';
    });
  }

  applyLabels() {
    this.root.querySelector('[data-i18n="shield"]').textContent = t('hud.shield');
    this.root.querySelector('[data-i18n="hull"]').textContent = t('hud.hull');
    this.root.querySelector('[data-i18n="energy"]').textContent = t('hud.energy');
    this.root.querySelector('[data-i18n="guided"]').textContent = t('hud.guided');
    this.root.querySelector('[data-i18n="beam"]').textContent = t('hud.beam');
    this.root.querySelector('[data-i18n="stealth"]').textContent = t('hud.stealth');
    this.el.lockHint.textContent = t('hud.lockHint');
    this.el.help.innerHTML = `${t('hud.helpLine1')}<br>${t('hud.helpLine2')}`;
  }

  destroy() {
    if (this.unsubLang) this.unsubLang();
    this.root.remove();
  }

  // Mensagem grande no centro (ex.: "ONDA 2"). style: '' | 'danger' | 'success'
  showMessage(text, duration = 2.5, style = '') {
    this.el.message.textContent = text;
    this.el.message.className = `hud-message visible ${style}`;
    this.messageTimer = duration;
  }

  // Aviso curto e discreto abaixo da mira (ex.: "SEM TRAVA").
  showHint(text, duration = 1.4) {
    this.el.hint.textContent = text;
    this.el.hint.classList.add('visible');
    this.hintTimer = duration;
  }

  // Pisca vermelho nas bordas da tela; o update() faz o brilho sumir.
  flashDamage(strength) {
    this.damageOpacity = Math.min(0.8, Math.max(this.damageOpacity, 0.25 + strength));
    this.el.damage.style.opacity = String(this.damageOpacity);
  }

  setVisible(visible) {
    this.root.style.display = visible ? '' : 'none';
  }

  // Chamado todo quadro pela MissionScene.
  // structures: estruturas defendidas ([] fora do "Defender posição").
  // warning: texto do aviso piscando ('' = nenhum).
  // altitude: metros acima do chão (null fora da atmosfera).
  update(dt, { player, enemies, structures = [], camera, objective, input, warning = '', altitude = null }) {
    const width = window.innerWidth;
    const height = window.innerHeight;

    // --- Mensagens ---
    if (this.messageTimer > 0) {
      this.messageTimer -= dt;
      if (this.messageTimer <= 0) this.el.message.classList.remove('visible');
    }
    if (this.hintTimer > 0) {
      this.hintTimer -= dt;
      if (this.hintTimer <= 0) this.el.hint.classList.remove('visible');
    }
    if (this.damageOpacity > 0) {
      this.damageOpacity = Math.max(0, this.damageOpacity - dt * 1.5);
      this.el.damage.style.opacity = String(this.damageOpacity);
    }
    if (this.el.warning.textContent !== warning) this.el.warning.textContent = warning;
    this.el.altitude.textContent = altitude === null ? '' : ` · ${t('hud.alt')} ${Math.max(0, Math.round(altitude))} m`;
    this.el.altitude.classList.toggle('low', altitude !== null && altitude < 60);
    this.updateStructureBar(structures);

    // --- Objetivo (só mexe no DOM quando o texto muda) ---
    const status = objective.getStatus();
    const objectiveText = status.title + '|' + status.detail;
    if (objectiveText !== this.lastObjectiveText) {
      this.el.objectiveTitle.textContent = status.title;
      this.el.objectiveDetail.textContent = status.detail;
      this.lastObjectiveText = objectiveText;
    }

    // --- Barras do jogador ---
    this.el.shield.style.width = `${(player.shield / player.maxShield) * 100}%`;
    this.el.hull.style.width = `${(player.hull / player.maxHull) * 100}%`;
    this.el.energy.style.width = `${(player.energy / player.maxEnergy) * 100}%`;
    this.el.speed.textContent = Math.round(player.velocity.length());
    this.updateMissilePips(player);
    this.updateStealth(player);
    this.updateBeam(player);

    // --- Mira: ponto à frente do nariz projetado na tela ---
    const showCombat = player.alive;
    this.el.crosshair.style.display = showCombat ? '' : 'none';
    // Mira laranja = a assistência de mira está ajudando (alvo no cone).
    this.el.crosshair.classList.toggle('assist', !!player.assistTarget);
    if (showCombat) {
      _vector.copy(player.getForward(_vector)).multiplyScalar(300).add(player.position);
      const screen = projectToScreen(_vector, camera, width, height);
      if (screen.onScreen) placeAt(this.el.crosshair, screen.x, screen.y);
    }

    // --- Cursor do mouse (joystick virtual), relativo ao centro ---
    const touchOn = input.isTouchEnabled();
    this.root.classList.toggle('touch-mode', touchOn);
    const showMouse = input.flightMode && showCombat && !touchOn;
    this.el.mouse.style.display = showMouse ? '' : 'none';
    if (showMouse) {
      const radius = Math.min(width, height) * 0.22;
      placeAt(this.el.mouse, width / 2 + input.mouseStick.x * radius, height / 2 + input.mouseStick.y * radius);
    }
    this.el.lockHint.style.display = input.flightMode && !input.pointerLocked && !touchOn ? '' : 'none';

    // --- Marcadores de inimigos ---
    let used = 0;
    for (const enemy of enemies) {
      if (!enemy.alive) continue;
      const marker = this.getMarker(used++);
      const screen = projectToScreen(enemy.position, camera, width, height);
      const isTarget = enemy === player.target;
      marker.className = `hud-marker${enemy.isAce ? ' ace' : ''}${isTarget ? ' target' : ''}`;
      if (screen.onScreen) {
        marker.classList.add('onscreen');
        placeAt(marker, screen.x, screen.y);
      } else {
        // Fora da tela: seta presa à borda, apontando para o inimigo.
        marker.classList.add('offscreen');
        const edge = edgePosition(screen.dirX, screen.dirY, width, height);
        placeAt(marker, edge.x, edge.y, Math.atan2(screen.dirY, screen.dirX));
      }
    }
    // Estruturas defendidas: marcador verde (amigo).
    for (const structure of structures) {
      if (!structure.alive) continue;
      const marker = this.getMarker(used++);
      const screen = projectToScreen(structure.position, camera, width, height);
      marker.className = 'hud-marker friendly';
      if (screen.onScreen) {
        marker.classList.add('onscreen');
        placeAt(marker, screen.x, screen.y);
      } else {
        marker.classList.add('offscreen');
        const edge = edgePosition(screen.dirX, screen.dirY, width, height);
        placeAt(marker, edge.x, edge.y, Math.atan2(screen.dirY, screen.dirX));
      }
    }
    // Esconde marcadores que sobraram (inimigos mortos).
    for (let i = used; i < this.markerPool.length; i++) this.markerPool[i].style.display = 'none';

    // --- Alvo travado ---
    const target = player.target && player.target.alive ? player.target : null;
    let targetVisible = false;
    if (target && showCombat) {
      const screen = projectToScreen(target.position, camera, width, height);
      if (screen.onScreen) {
        targetVisible = true;
        // Colchetes do tamanho aparente da nave (maior quando perto).
        const distance = target.position.distanceTo(camera.position);
        const size = Math.max(36, Math.min(160, (target.radius * 2.6 * height) / Math.max(1, distance)));
        this.el.target.style.width = `${size}px`;
        this.el.target.style.height = `${size}px`;
        placeAt(this.el.target, screen.x, screen.y);
        this.el.targetName.textContent = target.enemyId ? locEnemy(target.enemyId, 'name') : target.name;
        this.el.targetDistance.textContent = `${Math.round(target.position.distanceTo(player.position))} m`;
        this.el.targetShield.style.width = target.maxShield > 0 ? `${(target.shield / target.maxShield) * 100}%` : '0%';
        this.el.targetHull.style.width = `${(target.hull / target.maxHull) * 100}%`;
        this.el.target.classList.toggle('ace', target.isAce);
        this.updateLockDisplay(player, size);

        // Ponto de antecipação: onde o alvo estará quando o tiro chegar.
        const projectileSpeed = player.weapon.projectileSpeed;
        const timeToHit = target.position.distanceTo(player.position) / projectileSpeed;
        _vector.copy(target.velocity).sub(player.velocity).multiplyScalar(timeToHit).add(target.position);
        const lead = projectToScreen(_vector, camera, width, height);
        this.el.lead.style.display = lead.onScreen ? '' : 'none';
        if (lead.onScreen) placeAt(this.el.lead, lead.x, lead.y);
      }
    }
    this.el.target.style.display = targetVisible ? '' : 'none';
    if (!targetVisible) this.el.lead.style.display = 'none';

    this.drawRadar(player, enemies, structures);
  }

  // Barra da estrutura sob o objetivo: casco (laranja) + escudo (azul),
  // piscando enquanto ela está sob ataque.
  updateStructureBar(structures) {
    const structure = structures[0];
    this.el.structure.style.display = structure ? '' : 'none';
    if (!structure) return;
    const sName = structure.structureId ? locStructure(structure.structureId) : structure.name;
    if (this.el.structureName.textContent !== sName) this.el.structureName.textContent = sName;
    const total = structure.maxHull + structure.maxShield;
    this.el.structureHull.style.width = `${(Math.max(0, structure.hull) / total) * 100}%`;
    this.el.structureShield.style.width = `${(Math.max(0, structure.shield) / total) * 100}%`;
    this.el.structure.classList.toggle('under-attack', structure.alive && structure.timeSinceDamage < 0.6);
  }

  // Anel de trava: começa grande (2,2× os colchetes) e fecha até o
  // tamanho dos colchetes conforme a trava enche. Travado: fica vermelho.
  updateLockDisplay(player, size) {
    const lock = player.lock;
    const hasSecondary = !!player.missile;
    this.el.lockRing.style.display = hasSecondary && lock.progress > 0 ? '' : 'none';
    this.el.target.classList.toggle('locked', lock.locked);
    if (!hasSecondary) {
      this.el.lockState.textContent = '';
      return;
    }
    const ringSize = size * (2.2 - 1.2 * lock.progress);
    this.el.lockRing.style.width = `${ringSize}px`;
    this.el.lockRing.style.height = `${ringSize}px`;
    if (lock.locked) {
      this.el.lockState.textContent = t('hud.locked');
    } else if (lock.progress > 0) {
      this.el.lockState.textContent = t('hud.locking', { pct: Math.round(lock.progress * 100) });
    } else {
      this.el.lockState.textContent = '';
    }
  }

  // Barra do feixe (só armas com feixe, ex.: Plasma Mk2): enche enquanto
  // o jogador segura o tiro; cheia = "SOLTE!"; depois do feixe, recarga.
  updateBeam(player) {
    const b = player.beam;
    if (!b) return;
    this.el.beamRow.style.display = '';
    let fraction;
    let text;
    if (b.active) {
      fraction = b.timeLeft / b.def.duration;
      text = t('hud.beamFiring');
    } else if (b.cooldown > 0) {
      fraction = 1 - b.cooldown / b.def.cooldown;
      text = `${Math.ceil(b.cooldown)} s`;
    } else if (b.charge >= b.def.chargeTime) {
      fraction = 1;
      text = t('hud.beamRelease');
    } else if (b.charge > 0) {
      fraction = b.charge / b.def.chargeTime;
      text = t('hud.beamCharging');
    } else {
      fraction = 0;
      text = t('hud.beamHold');
    }
    this.el.beam.style.width = `${fraction * 100}%`;
    this.el.beamRow.classList.toggle('active', b.active || b.charge >= b.def.chargeTime);
    this.el.beamRow.classList.toggle('ready', b.cooldown <= 0);
    if (text !== this.lastBeamText) {
      this.el.beamText.textContent = text;
      this.lastBeamText = text;
    }
  }

  // Barra do stealth (só naves com camuflagem): ligada = esvaziando com o
  // tempo restante; desligada = enchendo com a recarga; cheia = pronta.
  updateStealth(player) {
    const s = player.stealth;
    if (!s) return;
    this.el.stealthRow.style.display = '';
    let fraction;
    let text;
    if (s.active) {
      fraction = s.timeLeft / s.duration;
      text = t('hud.stealthActive', { sec: Math.ceil(s.timeLeft) });
    } else if (s.recharge > 0) {
      fraction = 1 - s.recharge / s.cooldown;
      text = `${Math.ceil(s.recharge)} s`;
    } else {
      fraction = 1;
      text = t('hud.stealthReady');
    }
    this.el.stealth.style.width = `${fraction * 100}%`;
    this.el.stealthRow.classList.toggle('active', s.active);
    this.el.stealthRow.classList.toggle('ready', !s.active && s.recharge <= 0);
    if (text !== this.lastStealthText) {
      this.el.stealthText.textContent = text;
      this.lastStealthText = text;
    }
  }

  // Indicadores das cargas: cheio = pronta; enchendo = recarregando.
  // Sem teleguiado (na mineração), a linha some.
  updateMissilePips(player) {
    if (!this.secondaryLabelSet) {
      this.secondaryLabelSet = true;
      if (!player.missile) {
        this.el.missilePips.parentElement.style.display = 'none';
      }
    }
    if (!player.missile) return;
    const slots = player.missileSlots;
    while (this.pips.length < slots.length) {
      const pip = document.createElement('div');
      pip.className = 'hud-missile-pip';
      pip.innerHTML = '<span></span><em></em>';
      this.el.missilePips.appendChild(pip);
      this.pips.push(pip);
    }
    slots.forEach((slot, i) => {
      const pip = this.pips[i];
      const reloadTime = player.missile.reloadTime;
      const ready = slot.reload <= 0;
      pip.classList.toggle('ready', ready);
      pip.firstChild.style.height = `${(1 - slot.reload / reloadTime) * 100}%`;
      pip.lastChild.textContent = ready ? '' : Math.ceil(slot.reload);
    });
  }

  getMarker(index) {
    if (!this.markerPool[index]) {
      const marker = document.createElement('div');
      this.el.markers.appendChild(marker);
      this.markerPool[index] = marker;
    }
    const marker = this.markerPool[index];
    marker.style.display = '';
    return marker;
  }

  drawRadar(player, enemies, structures = []) {
    const ctx = this.radar;
    const size = ctx.canvas.width;
    const half = size / 2;
    ctx.clearRect(0, 0, size, size);

    // Fundo e anéis de distância.
    ctx.fillStyle = 'rgba(8, 20, 35, 0.55)';
    ctx.beginPath();
    ctx.arc(half, half, half - 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(90, 200, 255, 0.35)';
    ctx.lineWidth = 1;
    for (const r of [0.33, 0.66, 0.98]) {
      ctx.beginPath();
      ctx.arc(half, half, (half - 2) * r, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Cone de visão (para onde o nariz aponta = para cima).
    ctx.fillStyle = 'rgba(90, 200, 255, 0.08)';
    ctx.beginPath();
    ctx.moveTo(half, half);
    ctx.arc(half, half, half - 2, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55);
    ctx.fill();

    // Jogador no centro.
    ctx.fillStyle = '#7fe0ff';
    ctx.beginPath();
    ctx.moveTo(half, half - 6);
    ctx.lineTo(half - 4, half + 4);
    ctx.lineTo(half + 4, half + 4);
    ctx.fill();

    // Inimigos no referencial da nave: x = lateral, z = frente/trás.
    _inverse.copy(player.quaternion).invert();
    // Alcance vem da peça de radar instalada (parts.js). Inimigos além
    // dele aparecem só como um ponto apagado na borda, indicando a direção.
    const range = player.radarRange || DEFAULT_RADAR_RANGE;
    const scale = (half - 6) / range;

    // Estruturas defendidas: quadrado verde (sempre visível, mesmo longe).
    for (const structure of structures) {
      if (!structure.alive) continue;
      _vector.subVectors(structure.position, player.position).applyQuaternion(_inverse);
      let x = _vector.x * scale;
      let y = _vector.z * scale;
      const length = Math.hypot(x, y);
      if (length > half - 8) {
        x = (x / length) * (half - 8);
        y = (y / length) * (half - 8);
      }
      ctx.fillStyle = '#5dffa0';
      ctx.fillRect(half + x - 5, half + y - 5, 10, 10);
    }
    for (const enemy of enemies) {
      if (!enemy.alive) continue;
      _vector.subVectors(enemy.position, player.position).applyQuaternion(_inverse);
      let x = _vector.x * scale;
      let y = _vector.z * scale; // frente (z negativo) fica para cima
      const length = Math.hypot(x, y);
      const outOfRange = length > half - 6;
      if (outOfRange) {
        // Fora do alcance: prende na borda do radar, apagado.
        x = (x / length) * (half - 6);
        y = (y / length) * (half - 6);
      }
      ctx.globalAlpha = outOfRange ? 0.35 : 1;
      const isTarget = enemy === player.target;
      ctx.fillStyle = enemy.isAce ? '#ff50e0' : isTarget ? '#ffdd44' : '#ff4455';
      // Triângulo para cima = inimigo acima de você; para baixo = abaixo.
      const px = half + x;
      const py = half + y;
      const s = isTarget ? 5 : 4;
      ctx.beginPath();
      if (_vector.y > 25) {
        ctx.moveTo(px, py - s); ctx.lineTo(px - s, py + s); ctx.lineTo(px + s, py + s);
      } else if (_vector.y < -25) {
        ctx.moveTo(px, py + s); ctx.lineTo(px - s, py - s); ctx.lineTo(px + s, py - s);
      } else {
        ctx.arc(px, py, s * 0.8, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  destroy() {
    this.root.remove();
  }
}

// Converte uma posição 3D em pixels na tela.
// Retorna { x, y, onScreen, dirX, dirY }; dirX/dirY é a direção (na tela)
// do centro até o ponto, válida mesmo se ele estiver atrás da câmera.
function projectToScreen(worldPosition, camera, width, height) {
  _cameraSpace.copy(worldPosition).applyMatrix4(camera.matrixWorldInverse);
  const behind = _cameraSpace.z > 0; // a câmera olha para -Z
  _vector.copy(worldPosition).project(camera); // coordenadas de -1 a 1
  const x = (_vector.x * 0.5 + 0.5) * width;
  const y = (-_vector.y * 0.5 + 0.5) * height;
  const onScreen = !behind && Math.abs(_vector.x) < 0.96 && Math.abs(_vector.y) < 0.94;
  // Direção pela posição no espaço da câmera (funciona atrás também).
  let dirX = _cameraSpace.x;
  let dirY = -_cameraSpace.y;
  const length = Math.hypot(dirX, dirY) || 1;
  dirX /= length;
  dirY /= length;
  return { x, y, onScreen, dirX, dirY };
}

// Ponto na borda de uma elipse (um pouco para dentro da tela).
function edgePosition(dirX, dirY, width, height) {
  return {
    x: width / 2 + dirX * (width / 2 - 40),
    y: height / 2 + dirY * (height / 2 - 40),
  };
}

// Centraliza o elemento em (x, y) usando transform (rápido: não força o
// navegador a recalcular o layout da página). rotation em radianos.
function placeAt(element, x, y, rotation = 0) {
  element.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) rotate(${rotation}rad)`;
}
