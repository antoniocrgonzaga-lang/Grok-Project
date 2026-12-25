import { DEFAULT_BINDINGS } from '../../data/bindings.js';
import { readGamepad } from './gamepad.js';

// =====================================================================
//  InputSystem — junta teclado, mouse, gamepad e toque em "ações".
//
//  O resto do jogo só usa:
//    input.isDown('fire')       -> a ação está ativa agora?
//    input.wasPressed('pause')  -> a ação foi ativada NESTE quadro?
//    input.axis('pitch')        -> eixo de -1 a 1 (pitch, yaw, roll)
//
//  Mouse no voo ("joystick virtual"):
//  Na missão, o cursor fica preso à janela (Pointer Lock) e o movimento do
//  mouse empurra um "cursor virtual" dentro de um círculo. Quanto mais
//  longe do centro, mais rápido a nave gira. O HUD desenha esse cursor.
//  Em telas sensíveis ao toque (ou com controles touch ligados), o Pointer
//  Lock é dispensado e o joystick virtual na tela assume o controle.
// =====================================================================

const MOUSE_RADIUS_PX = 260; // movimento (px) para ir do centro à borda
const MOUSE_DEADZONE = 0.06; // zona morta no centro do joystick virtual
const PAD_DEADZONE = 0.15; // analógicos nunca voltam exatamente ao zero
const UI_ACTIONS = ['uiUp', 'uiDown', 'uiLeft', 'uiRight', 'uiConfirm', 'uiBack'];

export function detectTouchDevice() {
  if (typeof window === 'undefined') return false;
  const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const touchPoints = typeof navigator !== 'undefined' && (navigator.maxTouchPoints || 0) > 0;
  return Boolean(coarse || touchPoints);
}

export class InputSystem {
  constructor(canvas, settings) {
    this.canvas = canvas;
    this.keysDown = new Set(); // teclado + mouse ('KeyW', 'Mouse0'...)
    this.padDown = new Set(); // botões do gamepad ('Pad0'...)
    this.pressed = new Set(); // códigos que ficaram ativos neste quadro
    this.pad = null; // estado do gamepad lido neste quadro

    // Estado dos controles touch (joystick virtual + botões na tela).
    this.touchStick = { x: 0, y: 0 };
    this.touchDown = new Set(); // nomes de ação ('fire', 'boost'...)
    this.touchPressed = new Set(); // nomes de ação disparados neste quadro

    // Joystick virtual do mouse, de -1 a 1 em cada eixo.
    this.mouseStick = { x: 0, y: 0 };
    this.flightMode = false; // true durante a missão
    this.uiMode = false; // true quando há um menu navegável (MenuNavigator)
    this.pointerLocked = false;
    // Funções que a cena pode definir para ser avisada (ex.: pausar
    // quando o jogador aperta Esc e o navegador solta o mouse).
    this.onPointerLockLost = null;

    this.applySettings(settings);
    this.addListeners();
  }

  applySettings(settings) {
    this.settings = settings;
    this.bindings = settings.bindings || DEFAULT_BINDINGS;
  }

  isTouchEnabled() {
    const mode = this.settings?.touchControls || 'auto';
    if (mode === 'on') return true;
    if (mode === 'off') return false;
    return detectTouchDevice();
  }

  // ---------- controles touch (chamados por TouchControls) ----------

  setTouchStick(x, y) {
    this.touchStick.x = x;
    this.touchStick.y = y;
    clampToCircle(this.touchStick);
  }

  setTouchAction(action, active) {
    if (active) {
      if (!this.touchDown.has(action)) this.touchPressed.add(action);
      this.touchDown.add(action);
    } else {
      this.touchDown.delete(action);
    }
  }

  triggerTouchAction(action) {
    this.touchPressed.add(action);
  }

  clearTouch() {
    this.touchStick.x = 0;
    this.touchStick.y = 0;
    this.touchDown.clear();
    this.touchPressed.clear();
  }

  // ---------- consultas usadas pelo jogo ----------

  isDown(action) {
    if (this.touchDown.has(action)) return true;
    const codes = this.bindings.actions[action] || [];
    return codes.some((code) => this.keysDown.has(code) || this.padDown.has(code));
  }

  wasPressed(action) {
    if (this.touchPressed.has(action)) return true;
    const codes = this.bindings.actions[action] || [];
    return codes.some((code) => this.pressed.has(code));
  }

  // Eixos combinados: teclado (digital) + gamepad (analógico) + mouse + touch.
  // Somamos tudo e limitamos a [-1, 1], então qualquer dispositivo
  // funciona a qualquer momento, sem "trocar de modo".
  axis(name) {
    let value = 0;
    if (name === 'pitch') {
      value += this.digital('pitchUp', 'pitchDown');
      value += this.padAxis('pitch') * (this.settings.invertPadY ? -1 : 1);
      if (this.flightMode) {
        if (!this.isTouchEnabled()) {
          // Mouse para baixo (y positivo na tela) = nariz para baixo.
          const mouseY = applyDeadzone(this.mouseStick, MOUSE_DEADZONE).y;
          value += -mouseY * (this.settings.invertMouseY ? -1 : 1);
        }
        value += -this.touchStick.y * (this.settings.invertMouseY ? -1 : 1);
      }
    } else if (name === 'yaw') {
      value += this.digital('yawRight', 'yawLeft');
      value += this.padAxis('yaw');
      if (this.flightMode) {
        if (!this.isTouchEnabled()) {
          value += applyDeadzone(this.mouseStick, MOUSE_DEADZONE).x;
        }
        value += this.touchStick.x;
      }
    } else if (name === 'roll') {
      value += this.digital('rollRight', 'rollLeft');
      value += this.padAxis('roll');
    }
    return Math.max(-1, Math.min(1, value));
  }

  // Analógico esquerdo "cru" (sem inversão), usado para navegar menus.
  leftStick() {
    if (!this.pad) return { x: 0, y: 0 };
    return { x: this.pad.axes[0] || 0, y: this.pad.axes[1] || 0 };
  }

  // +1 se a ação "positiva" está ativa, -1 se a "negativa", 0 se nenhuma.
  digital(positiveAction, negativeAction) {
    return (this.isDown(positiveAction) ? 1 : 0) - (this.isDown(negativeAction) ? 1 : 0);
  }

  padAxis(name) {
    if (!this.pad) return 0;
    const config = this.bindings.padAxes[name];
    if (!config) return 0;
    let value = this.pad.axes[config.axis] || 0;
    // Zona morta com reescala: abaixo de PAD_DEADZONE vale 0, e acima
    // disso o valor vai de 0 a 1 suavemente (sem "pulo" na borda).
    const magnitude = Math.abs(value);
    value = magnitude < PAD_DEADZONE ? 0 : (Math.sign(value) * (magnitude - PAD_DEADZONE)) / (1 - PAD_DEADZONE);
    return config.invert ? -value : value;
  }

  // ---------- ciclo por quadro (chamado pelo Game) ----------

  update() {
    // O gamepad não gera eventos de botão: é preciso "perguntar" o estado
    // dele a cada quadro (polling).
    this.pad = readGamepad();
    const nowDown = new Set();
    if (this.pad) {
      this.pad.buttons.forEach((isPressed, index) => {
        if (isPressed) nowDown.add(`Pad${index}`);
      });
    }
    for (const code of nowDown) {
      if (!this.padDown.has(code)) this.pressed.add(code);
    }
    this.padDown = nowDown;
  }

  endFrame() {
    this.pressed.clear();
    this.touchPressed.clear();
  }

  // ---------- modo de voo / pointer lock ----------

  setFlightMode(enabled) {
    this.flightMode = enabled;
    this.mouseStick.x = 0;
    this.mouseStick.y = 0;
    if (!enabled) {
      this.clearTouch();
    }
    if (enabled) {
      if (!this.isTouchEnabled()) {
        this.requestPointerLock();
      }
    } else if (document.pointerLockElement) {
      document.exitPointerLock();
    }
  }

  requestPointerLock() {
    if (this.isTouchEnabled()) return;
    if (document.pointerLockElement === this.canvas) return;
    try {
      // Em navegadores novos requestPointerLock retorna uma Promise que
      // pode ser rejeitada (ex.: o jogador acabou de apertar Esc e o
      // Chrome exige ~1 s de espera). Ignoramos: o jogador clica de novo.
      const result = this.canvas.requestPointerLock();
      if (result && result.catch) result.catch(() => {});
    } catch (error) {
      // Navegador sem suporte: o modo "mouse absoluto" continua funcionando.
    }
  }

  // ---------- eventos do navegador ----------

  addListeners() {
    window.addEventListener('keydown', (event) => {
      // Tecla segurada gera keydown repetido; só conta como "apertou"
      // na primeira vez.
      if (!this.keysDown.has(event.code)) this.pressed.add(event.code);
      this.keysDown.add(event.code);
      if (this.shouldBlockDefault(event.code)) event.preventDefault();
    });

    window.addEventListener('keyup', (event) => {
      this.keysDown.delete(event.code);
      // O Espaço "clica" no botão focado ao SOLTAR a tecla; bloqueamos
      // também aqui para o MenuNavigator não receber um clique em dobro.
      if (this.shouldBlockDefault(event.code)) event.preventDefault();
    });

    window.addEventListener('mousedown', (event) => {
      const code = `Mouse${event.button}`;
      // Fora do voo, cliques são da interface (botões HTML), não do jogo.
      if (!this.flightMode) return;
      // Em controles touch, ignorar cliques nos botões/joystick virtuais ou eventos emulados de toque.
      if (event.target?.closest?.('.touch-controls')) return;
      if (event.sourceCapabilities?.firesTouchEvents) return;
      if (this.isTouchEnabled()) return;
      if (!this.keysDown.has(code)) this.pressed.add(code);
      this.keysDown.add(code);
    });

    window.addEventListener('mouseup', (event) => {
      this.keysDown.delete(`Mouse${event.button}`);
    });

    window.addEventListener('mousemove', (event) => {
      if (!this.flightMode) return;
      if (this.isTouchEnabled()) return;
      const sensitivity = this.settings.mouseSensitivity;
      if (this.pointerLocked) {
        // Com o cursor preso, movementX/Y dizem quanto o mouse andou.
        this.mouseStick.x += (event.movementX * sensitivity) / MOUSE_RADIUS_PX;
        this.mouseStick.y += (event.movementY * sensitivity) / MOUSE_RADIUS_PX;
      } else {
        // Sem pointer lock (navegador recusou): usa a posição do cursor
        // em relação ao centro da tela.
        this.mouseStick.x = ((event.clientX - window.innerWidth / 2) * sensitivity) / MOUSE_RADIUS_PX;
        this.mouseStick.y = ((event.clientY - window.innerHeight / 2) * sensitivity) / MOUSE_RADIUS_PX;
      }
      clampToCircle(this.mouseStick);
    });

    // Clique no canvas durante o voo recaptura o mouse (apenas em desktop).
    this.canvas.addEventListener('click', () => {
      if (this.flightMode && !this.pointerLocked && !this.isTouchEnabled()) {
        this.requestPointerLock();
      }
    });

    // Botão direito é "próximo alvo"; sem isto abriria o menu do navegador.
    window.addEventListener('contextmenu', (event) => {
      if (this.flightMode) event.preventDefault();
    });

    document.addEventListener('pointerlockchange', () => {
      const wasLocked = this.pointerLocked;
      this.pointerLocked = document.pointerLockElement === this.canvas;
      if (wasLocked && !this.pointerLocked && this.onPointerLockLost) {
        this.onPointerLockLost();
      }
    });

    // Ao trocar de janela (Alt+Tab) o navegador não envia keyup das teclas
    // seguradas; sem limpar, a nave continuaria "acelerando sozinha".
    window.addEventListener('blur', () => {
      this.keysDown.clear();
      this.clearTouch();
    });
  }

  // Impede o comportamento padrão do navegador para teclas que o jogo usa:
  // no voo, espaço/setas rolariam a página; nos menus, Enter/Espaço
  // clicariam o botão focado pelo navegador ALÉM do clique do
  // MenuNavigator, e as setas mexeriam em sliders por conta própria.
  shouldBlockDefault(code) {
    if (this.flightMode) return this.isBoundCode(code);
    if (this.uiMode) return UI_ACTIONS.some((action) => (this.bindings.actions[action] || []).includes(code));
    return false;
  }

  isBoundCode(code) {
    return Object.values(this.bindings.actions).some((codes) => codes.includes(code));
  }
}

// Mantém o ponto {x, y} dentro do círculo de raio 1.
function clampToCircle(point) {
  const length = Math.hypot(point.x, point.y);
  if (length > 1) {
    point.x /= length;
    point.y /= length;
  }
}

// Zona morta circular com reescala (mesma ideia do gamepad).
function applyDeadzone(point, deadzone) {
  const length = Math.hypot(point.x, point.y);
  if (length < deadzone) return { x: 0, y: 0 };
  const scale = (length - deadzone) / (1 - deadzone) / length;
  return { x: point.x * scale, y: point.y * scale };
}
