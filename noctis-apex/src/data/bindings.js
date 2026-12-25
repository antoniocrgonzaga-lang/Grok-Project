// =====================================================================
//  bindings.js — controles padrão.
//
//  O jogo nunca pergunta "a tecla W está apertada?". Ele pergunta "a ação
//  throttleUp está ativa?". Este arquivo diz quais teclas/botões disparam
//  cada ação. Por isso, trocar controles (a tela de remapear vem depois)
//  não exige mexer em nenhuma lógica.
//
//  Códigos aceitos:
//   - Teclado: KeyboardEvent.code ('KeyW', 'Space', 'ShiftLeft', 'ArrowUp'...)
//   - Mouse:   'Mouse0' (esquerdo), 'Mouse1' (meio), 'Mouse2' (direito)
//   - Gamepad: 'Pad0'...'Pad16' (mapeamento "standard" de controle Xbox):
//       Pad0=A  Pad1=B  Pad2=X  Pad3=Y  Pad4=LB  Pad5=RB  Pad6=LT  Pad7=RT
//       Pad8=Back  Pad9=Start  Pad12-15=direcional
// =====================================================================

export const DEFAULT_BINDINGS = {
  actions: {
    fire: ['Mouse0', 'Space', 'Pad7'],
    fireMissile: ['KeyF', 'Mouse2', 'Pad6'], // só dispara com o alvo travado
    boost: ['ShiftLeft', 'Pad0'],
    throttleUp: ['KeyW', 'Pad5'],
    throttleDown: ['KeyS', 'Pad4'],
    rollLeft: ['KeyA', 'Pad14'],
    rollRight: ['KeyD', 'Pad15'],
    pitchUp: ['ArrowUp'],
    pitchDown: ['ArrowDown'],
    yawLeft: ['ArrowLeft'],
    yawRight: ['ArrowRight'],
    // Trava no inimigo mais perto da mira; apertando de novo, passa para o
    // próximo à frente. Pad11 = clique do analógico direito (R3).
    targetNext: ['KeyT', 'Mouse1', 'Pad11'],
    // Camuflagem (só naves com stealth, como o Corvo CV-ACE-01). Pad3 = Y.
    stealth: ['KeyQ', 'Pad3'],
    pause: ['Escape', 'KeyP', 'Pad9'],

    // Menus (ver ui/MenuNavigator.js). O analógico esquerdo também navega.
    // Algumas teclas repetem as do voo (W, Espaço, Esc...): não há
    // conflito porque menus e voo nunca estão ativos ao mesmo tempo.
    uiUp: ['ArrowUp', 'KeyW', 'Pad12'],
    uiDown: ['ArrowDown', 'KeyS', 'Pad13'],
    uiLeft: ['ArrowLeft', 'KeyA', 'Pad14'],
    uiRight: ['ArrowRight', 'KeyD', 'Pad15'],
    uiConfirm: ['Enter', 'Space', 'Pad0'],
    uiBack: ['Escape', 'Backspace', 'Pad1'],
  },

  // Eixos analógicos do gamepad. "invert" existe porque na Gamepad API o
  // analógico para CIMA dá valor NEGATIVO; invertendo, "para cima" vira
  // "nariz para cima".
  padAxes: {
    yaw: { axis: 0, invert: false },
    pitch: { axis: 1, invert: true },
    roll: { axis: 2, invert: false },
  },
};

// Nomes legíveis das ações (para a tela de configurações).
export const ACTION_LABELS = {
  fire: 'Atirar',
  fireMissile: 'Disparar míssil',
  boost: 'Boost',
  throttleUp: 'Acelerar',
  throttleDown: 'Frear',
  rollLeft: 'Rolar à esquerda',
  rollRight: 'Rolar à direita',
  pitchUp: 'Nariz para cima',
  pitchDown: 'Nariz para baixo',
  yawLeft: 'Virar à esquerda',
  yawRight: 'Virar à direita',
  targetNext: 'Travar alvo à frente',
  stealth: 'Stealth (camuflagem)',
  pause: 'Pausar',
  uiUp: 'Menu: para cima',
  uiDown: 'Menu: para baixo',
  uiLeft: 'Menu: esquerda',
  uiRight: 'Menu: direita',
  uiConfirm: 'Menu: confirmar',
  uiBack: 'Menu: voltar',
};
