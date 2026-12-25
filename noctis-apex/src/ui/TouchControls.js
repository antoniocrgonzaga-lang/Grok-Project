import { createElement } from './dom.js';
import { t, onLangChange } from '../i18n/index.js';

// =====================================================================
//  TouchControls — joystick virtual + botões táticos multi-touch
//  para jogar Noctis Apex em celulares e tablets.
//
//  Usa Pointer Events com setPointerCapture(pointerId), então o polegar
//  esquerdo controla a nave enquanto a mão direita atira, dá boost,
//  dispara mísseis ou minera ao mesmo tempo.
// =====================================================================

const STICK_DEADZONE = 0.1;
const STICK_CURVE = 1.35;

export class TouchControls {
  constructor(uiRoot, input, { mode = 'mission', onPause = null } = {}) {
    this.onPause = onPause;
    this.uiRoot = uiRoot;
    this.input = input;
    this.mode = mode; // 'mission' | 'mining'
    this.visible = false;

    // Rastreamento independente por pointerId (multi-touch).
    this.stickPointerId = null;
    this.buttonPointers = new Map(); // pointerId -> { action, el, mode }

    this.root = createElement(`
      <div class="touch-controls" style="display:none">
        <button type="button" class="touch-btn touch-pause" data-touch-tap="pause" aria-label="Pause">❚❚</button>

        <div class="touch-left">
          <div class="touch-throttle-row">
            <button type="button" class="touch-pill" data-touch-hold="throttleUp"></button>
            <button type="button" class="touch-pill" data-touch-hold="throttleDown"></button>
          </div>
          <div class="touch-stick-zone">
            <div class="touch-stick-base">
              <div class="touch-stick-cross"></div>
              <div class="touch-stick-nub"></div>
            </div>
          </div>
        </div>

        <div class="touch-right">
          <div class="touch-aux-row">
            <button type="button" class="touch-btn touch-stealth" data-touch-tap="stealth" style="display:none">
              <span class="touch-btn-label"></span>
              <span class="touch-btn-sub"></span>
            </button>
            <button type="button" class="touch-btn touch-target" data-touch-tap="targetNext">
              <span class="touch-btn-label"></span>
            </button>
          </div>
          <div class="touch-action-cluster">
            <button type="button" class="touch-btn touch-boost" data-touch-hold="boost">
              <span class="touch-btn-label"></span>
            </button>
            <button type="button" class="touch-btn touch-secondary" data-touch-secondary>
              <span class="touch-btn-label"></span>
              <span class="touch-btn-sub"></span>
            </button>
            <button type="button" class="touch-btn touch-fire" data-touch-hold="fire">
              <span class="touch-btn-label"></span>
            </button>
          </div>
        </div>
      </div>
    `);

    uiRoot.appendChild(this.root);

    this.stickZone = this.root.querySelector('.touch-stick-zone');
    this.stickBase = this.root.querySelector('.touch-stick-base');
    this.stickNub = this.root.querySelector('.touch-stick-nub');

    this.el = {
      pause: this.root.querySelector('.touch-pause'),
      throttleUp: this.root.querySelector('[data-touch-hold="throttleUp"]'),
      throttleDown: this.root.querySelector('[data-touch-hold="throttleDown"]'),
      stealth: this.root.querySelector('.touch-stealth'),
      stealthLabel: this.root.querySelector('.touch-stealth .touch-btn-label'),
      stealthSub: this.root.querySelector('.touch-stealth .touch-btn-sub'),
      target: this.root.querySelector('.touch-target'),
      targetLabel: this.root.querySelector('.touch-target .touch-btn-label'),
      boost: this.root.querySelector('.touch-boost'),
      boostLabel: this.root.querySelector('.touch-boost .touch-btn-label'),
      secondary: this.root.querySelector('.touch-secondary'),
      secondaryLabel: this.root.querySelector('.touch-secondary .touch-btn-label'),
      secondarySub: this.root.querySelector('.touch-secondary .touch-btn-sub'),
      fire: this.root.querySelector('.touch-fire'),
      fireLabel: this.root.querySelector('.touch-fire .touch-btn-label'),
    };

    this.applyLabels();
    this.bindEvents();
    this.unsubLang = onLangChange(() => this.applyLabels());
  }

  setMode(mode) {
    this.mode = mode;
    this.applyLabels();
  }

  applyLabels() {
    this.el.pause.setAttribute('aria-label', t('touch.pause'));
    this.el.throttleUp.textContent = t('touch.throttle');
    this.el.throttleDown.textContent = t('touch.brake');
    this.el.stealthLabel.textContent = t('touch.stealth');
    this.el.targetLabel.textContent = t('touch.target');
    this.el.boostLabel.textContent = t('touch.boost');
    this.el.fireLabel.textContent = t('touch.fire');
    this.el.secondaryLabel.textContent = this.mode === 'mining' ? t('touch.mine') : t('touch.missile');
    this.el.secondary.classList.toggle('is-mining', this.mode === 'mining');
  }

  bindEvents() {
    // Evita menu de contexto ou seleção acidental ao segurar botões no celular.
    this.root.addEventListener('contextmenu', (e) => e.preventDefault());

    // --- Joystick virtual esquerdo ---
    const updateStickFromEvent = (event) => {
      const rect = this.stickBase.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const maxRadius = rect.width * 0.42;
      const dx = event.clientX - cx;
      const dy = event.clientY - cy;
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(dist, maxRadius);
      const angle = Math.atan2(dy, dx);
      const visualX = Math.cos(angle) * clamped;
      const visualY = Math.sin(angle) * clamped;

      this.stickNub.style.transform = `translate(${visualX.toFixed(1)}px, ${visualY.toFixed(1)}px)`;

      const norm = maxRadius > 0 ? clamped / maxRadius : 0;
      if (norm < STICK_DEADZONE) {
        this.input.setTouchStick(0, 0);
      } else {
        const rescaled = (norm - STICK_DEADZONE) / (1 - STICK_DEADZONE);
        const curved = Math.pow(rescaled, STICK_CURVE);
        this.input.setTouchStick(Math.cos(angle) * curved, Math.sin(angle) * curved);
      }
    };

    const resetStick = () => {
      this.stickPointerId = null;
      this.stickBase.classList.remove('active');
      this.stickNub.style.transform = 'translate(0px, 0px)';
      this.input.setTouchStick(0, 0);
    };

    this.stickZone.addEventListener('pointerdown', (event) => {
      if (this.stickPointerId !== null) return;
      event.preventDefault();
      event.stopPropagation();
      this.stickPointerId = event.pointerId;
      this.stickBase.classList.add('active');
      try {
        this.stickZone.setPointerCapture(event.pointerId);
      } catch {
        // Ignora se pointer capture não for suportado pelo evento sintético.
      }
      updateStickFromEvent(event);
    });

    this.stickZone.addEventListener('pointermove', (event) => {
      if (event.pointerId !== this.stickPointerId) return;
      event.preventDefault();
      updateStickFromEvent(event);
    });

    const onStickUp = (event) => {
      if (event.pointerId !== this.stickPointerId) return;
      event.preventDefault();
      resetStick();
    };
    this.stickZone.addEventListener('pointerup', onStickUp);
    this.stickZone.addEventListener('pointercancel', onStickUp);

    // --- Botões de segurar (hold) ---
    this.root.querySelectorAll('[data-touch-hold]').forEach((btn) => {
      const action = btn.dataset.touchHold;
      this.bindHoldButton(btn, () => action);
    });

    // --- Botão secundário (Míssil na missão / Laser na mineração) ---
    this.bindHoldButton(this.el.secondary, () => 'fireMissile');

    // --- Botões de toque único (tap: pause, target, stealth) ---
    this.root.querySelectorAll('[data-touch-tap]').forEach((btn) => {
      const action = btn.dataset.touchTap;
      btn.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        event.stopPropagation();
        btn.classList.add('pressed');
        if (action === 'pause' && this.onPause) {
          this.onPause();
        } else {
          this.input.triggerTouchAction(action);
        }
      });
      const clearTap = () => btn.classList.remove('pressed');
      btn.addEventListener('pointerup', clearTap);
      btn.addEventListener('pointercancel', clearTap);
      btn.addEventListener('pointerleave', clearTap);
    });
  }

  bindHoldButton(btn, getAction) {
    btn.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const action = getAction();
      this.buttonPointers.set(event.pointerId, { action, btn });
      btn.classList.add('pressed');
      this.input.setTouchAction(action, true);
      try {
        btn.setPointerCapture(event.pointerId);
      } catch {
        // Ignora se pointer capture não for suportado.
      }
    });

    const release = (event) => {
      const entry = this.buttonPointers.get(event.pointerId);
      if (!entry) return;
      this.buttonPointers.delete(event.pointerId);
      // Só solta a ação se nenhum outro dedo estiver segurando o mesmo botão.
      const stillHeld = Array.from(this.buttonPointers.values()).some((e) => e.action === entry.action);
      if (!stillHeld) {
        entry.btn.classList.remove('pressed');
        this.input.setTouchAction(entry.action, false);
      }
    };
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
  }

  resetAll() {
    this.stickPointerId = null;
    this.stickBase.classList.remove('active');
    this.stickNub.style.transform = 'translate(0px, 0px)';
    for (const { btn } of this.buttonPointers.values()) {
      btn.classList.remove('pressed');
    }
    this.buttonPointers.clear();
    this.input.clearTouch();
  }

  update(player, { visible = true } = {}) {
    const shouldShow = Boolean(visible && this.input.isTouchEnabled());
    if (shouldShow !== this.visible) {
      this.visible = shouldShow;
      this.root.style.display = shouldShow ? '' : 'none';
      if (!shouldShow) this.resetAll();
    }
    if (!shouldShow || !player) return;

    // Botão Stealth: só aparece se a nave tiver sistema de camuflagem.
    const s = player.stealth;
    if (s) {
      this.el.stealth.style.display = '';
      this.el.stealth.classList.toggle('active', s.active);
      this.el.stealth.classList.toggle('cooldown', !s.active && s.recharge > 0);
      if (s.active) {
        this.el.stealthSub.textContent = `${Math.ceil(s.remaining)}s`;
      } else if (s.recharge > 0) {
        this.el.stealthSub.textContent = `${Math.ceil(s.recharge)}s`;
      } else {
        this.el.stealthSub.textContent = '';
      }
    } else {
      this.el.stealth.style.display = 'none';
    }

    // Botão secundário: estado de trava/cargas (missão) vs laser (mineração).
    if (this.mode === 'mining') {
      this.el.secondary.style.display = '';
      this.el.secondary.classList.remove('locked');
      this.el.secondarySub.textContent = '';
    } else if (player.missile) {
      this.el.secondary.style.display = '';
      const ready = player.missileSlots.filter((cd) => cd <= 0).length;
      const locked = Boolean(player.target && player.target.alive && player.lockProgress >= 1);
      this.el.secondary.classList.toggle('locked', locked && ready > 0);
      this.el.secondarySub.textContent = `${ready}/${player.missileSlots.length}`;
    } else {
      this.el.secondary.style.display = 'none';
    }
  }

  destroy() {
    this.resetAll();
    if (this.unsubLang) this.unsubLang();
    this.root.remove();
  }
}
