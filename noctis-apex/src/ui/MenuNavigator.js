// =====================================================================
//  MenuNavigator — navegação dos menus por teclado E controle (o mouse
//  continua funcionando do jeito normal, clicando).
//
//  Os três funcionam ao mesmo tempo, sem "trocar de modo":
//   - Mouse: passar por cima de um item move o destaque até ele; clicar
//     funciona como sempre.
//   - Teclado: setas ou WASD movem o destaque; Enter/Espaço confirmam;
//     Esc/Backspace voltam.
//   - Controle: direcional ou analógico esquerdo movem; A confirma; B volta.
//
//  Como funciona: existe UM destaque (a classe CSS "nav-focus") por tela.
//  Ao apertar uma direção, procuramos o item mais próximo naquela direção
//  NA TELA (pela posição real dos elementos), então qualquer layout
//  funciona sem precisar dizer "quem fica embaixo de quem".
//
//  Itens navegáveis: todo <button> e todo elemento com o atributo
//  data-nav. Para um item continuar destacado depois que a tela é
//  redesenhada (innerHTML novo), ele pode ter data-nav-id="algum-id".
//
//  Regiões: um painel com o atributo data-nav-region (ex.: menu lateral,
//  conteúdo da aba) "lembra" o último item destacado dentro dele. Ao
//  entrar num painel vindo de outro, o destaque vai para esse item
//  lembrado ou, na primeira vez, para o PRIMEIRO item do painel — e não
//  para o que estiver por acaso na mesma altura da tela.
//
//  Camadas (pilha): um diálogo de confirmação aberto por cima de um menu
//  vira uma camada nova (push); ao fechar (pop), o destaque volta ao menu
//  de baixo onde estava.
// =====================================================================

const NAVIGABLE = 'button:not([disabled]), [data-nav]';
const REPEAT_DELAY = 0.4; // segurar a direção: espera antes de repetir
const REPEAT_INTERVAL = 0.12; // ...e depois repete neste intervalo
const STICK_THRESHOLD = 0.55; // quanto inclinar o analógico para contar

export class MenuNavigator {
  constructor(input) {
    this.input = input;
    this.stack = []; // camadas: { root, onBack, focused, focusedId }
    this.heldDirection = null;
    this.repeatTimer = 0;
    this.skipFrame = false;
    this.onSound = null; // (nome) => toca um som de menu (o Game liga no áudio)
    this.onMouseMove = this.onMouseMove.bind(this);
  }

  get depth() {
    return this.stack.length;
  }

  get top() {
    return this.stack[this.stack.length - 1] || null;
  }

  // Troca tudo por uma tela nova (ex.: entrou no hangar).
  setRoot(root, options) {
    this.clear();
    this.push(root, options);
  }

  // Abre uma camada por cima (ex.: diálogo de confirmação).
  //   initialFocus -> seletor CSS do item destacado ao abrir
  //   onBack       -> o que fazer com Esc / B (opcional)
  push(root, { initialFocus, onBack } = {}) {
    if (this.top) this.setHighlight(this.top.focused, false);
    const layer = { root, onBack, focused: null, focusedId: null };
    this.stack.push(layer);
    root.addEventListener('mousemove', this.onMouseMove);
    const first = (initialFocus && root.querySelector(initialFocus)) || this.candidates(layer)[0];
    this.focus(first, { scroll: false });
    this.afterLayerChange();
  }

  pop() {
    const layer = this.stack.pop();
    if (!layer) return;
    layer.root.removeEventListener('mousemove', this.onMouseMove);
    this.setHighlight(layer.focused, false);
    if (this.top) this.setHighlight(this.top.focused, true);
    this.afterLayerChange();
  }

  clear() {
    while (this.stack.length > 0) this.pop();
  }

  afterLayerChange() {
    // Ignora a entrada no quadro em que a tela muda: a mesma tecla que
    // abriu o menu (ex.: Esc para pausar) não pode também acionar algo
    // nele (ex.: Esc = voltar, que despausaria na hora).
    this.skipFrame = true;
    // Avisa o input para impedir o navegador de agir sozinho com essas
    // teclas (Espaço "clicar" o botão focado, setas rolarem a página...),
    // o que causaria cliques em dobro.
    this.input.uiMode = this.stack.length > 0;
  }

  // Destaca um elemento da camada de cima.
  focus(element, { scroll = true } = {}) {
    const layer = this.top;
    if (!layer || !element) return;
    this.setHighlight(layer.focused, false);
    layer.focused = element;
    layer.focusedId = element.dataset.navId || null;
    // Reserva: o "pai" navegável mais próximo (ex.: o cartão de um botão
    // "Comprar"). Se o botão sumir ao redesenhar, o destaque vai para ele.
    const parent = element.parentElement && element.parentElement.closest('[data-nav-id]');
    layer.fallbackId = parent ? parent.dataset.navId : null;
    const region = element.closest('[data-nav-region]');
    if (region) region.navLastFocused = element;
    this.setHighlight(element, true);
    // Mantém o item visível em painéis com barra de rolagem.
    if (scroll) element.scrollIntoView({ block: 'nearest' });
    // Avisa a tela que este item ganhou destaque (a loja usa para mostrar
    // a prévia da peça). Vale para mouse, teclado e controle, porque os
    // três passam por aqui.
    element.dispatchEvent(new CustomEvent('navfocus', { bubbles: true }));
  }

  setHighlight(element, on) {
    if (element) element.classList.toggle('nav-focus', on);
  }

  // Chamado pelo Game a cada quadro.
  update(dt) {
    const layer = this.top;
    if (!layer) return;
    const input = this.input;
    const direction = this.readDirection();

    if (this.skipFrame) {
      this.skipFrame = false;
      // Uma direção que já estava segurada não move nada até ser solta.
      this.heldDirection = direction;
      this.repeatTimer = REPEAT_DELAY;
      return;
    }

    // A tela foi redesenhada e o item destacado sumiu do documento:
    // tenta achar o "mesmo" item novo pelo data-nav-id.
    if (!layer.focused || !layer.focused.isConnected) {
      const byId = (id) => id && layer.root.querySelector(`[data-nav-id="${id}"]`);
      const again = byId(layer.focusedId) || byId(layer.fallbackId);
      this.focus(again || this.candidates(layer)[0], { scroll: false });
    }

    // Direção: move ao apertar e repete enquanto estiver segurada.
    if (direction && direction !== this.heldDirection) {
      this.move(direction);
      this.repeatTimer = REPEAT_DELAY;
    } else if (direction) {
      this.repeatTimer -= dt;
      if (this.repeatTimer <= 0) {
        this.move(direction);
        this.repeatTimer = REPEAT_INTERVAL;
      }
    }
    this.heldDirection = direction;

    if (input.wasPressed('uiConfirm')) {
      this.activate();
    } else if (input.wasPressed('uiBack') && layer.onBack) {
      this.sound('uiBack');
      layer.onBack();
    }
  }

  // Lê teclado/direcional (ações ui*) e o analógico esquerdo do controle.
  readDirection() {
    const input = this.input;
    if (input.isDown('uiUp')) return 'up';
    if (input.isDown('uiDown')) return 'down';
    if (input.isDown('uiLeft')) return 'left';
    if (input.isDown('uiRight')) return 'right';
    const stick = input.leftStick();
    if (Math.max(Math.abs(stick.x), Math.abs(stick.y)) < STICK_THRESHOLD) return null;
    // O eixo mais inclinado vence (diagonal conta como a direção dominante).
    if (Math.abs(stick.x) > Math.abs(stick.y)) return stick.x > 0 ? 'right' : 'left';
    return stick.y > 0 ? 'down' : 'up';
  }

  move(direction) {
    const layer = this.top;
    const current = layer.focused;

    // Sliders: esquerda/direita mudam o valor em vez de sair do item.
    const range = current && findRange(current);
    if (range && (direction === 'left' || direction === 'right')) {
      const step = Number(range.step) || 1;
      const value = Number(range.value) + (direction === 'right' ? step : -step);
      range.value = String(Math.min(Number(range.max), Math.max(Number(range.min), value)));
      // Dispara o mesmo evento que o mouse dispararia, para a tela reagir.
      range.dispatchEvent(new Event('input', { bubbles: true }));
      this.sound('uiMove');
      return;
    }

    if (!current) {
      this.focus(this.candidates(layer)[0]);
      return;
    }

    // Procura o item mais próximo na direção pedida. A distância "de lado"
    // pesa mais que a distância "para a frente", para preferir o item
    // alinhado (ex.: o de baixo na mesma coluna, não um na diagonal).
    const from = centerOf(current);
    let best = null;
    let bestScore = Infinity;
    for (const candidate of this.candidates(layer)) {
      if (candidate === current) continue;
      const to = centerOf(candidate);
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const forward = { right: dx, left: -dx, down: dy, up: -dy }[direction];
      if (forward <= 1) continue; // está para o outro lado
      const sideways = direction === 'left' || direction === 'right' ? Math.abs(dy) : Math.abs(dx);
      const score = forward + sideways * 2.5;
      if (score < bestScore) {
        bestScore = score;
        best = candidate;
      }
    }
    if (!best) return;

    // Mudou de painel? Vai para o item lembrado daquele painel, ou para
    // o primeiro dele.
    const fromRegion = current.closest('[data-nav-region]');
    const toRegion = best.closest('[data-nav-region]');
    if (toRegion && toRegion !== fromRegion) {
      const remembered = toRegion.navLastFocused;
      const inRegion = this.candidates(layer).filter((el) => toRegion.contains(el));
      best = remembered && inRegion.includes(remembered) ? remembered : inRegion[0];
    }
    this.focus(best);
    this.sound('uiMove');
  }

  sound(name) {
    if (this.onSound) this.onSound(name);
  }

  activate() {
    const element = this.top.focused;
    if (!element || !element.isConnected) return;
    // Slider não tem "clique"; o resto (botões, cartões, rótulos de
    // checkbox) reage exatamente como a um clique de mouse.
    if (findRange(element)) return;
    element.click();
  }

  // Itens navegáveis visíveis da camada.
  candidates(layer) {
    return [...layer.root.querySelectorAll(NAVIGABLE)].filter((el) => el.getClientRects().length > 0);
  }

  // Mouse por cima de um item: o destaque vai até ele. Assim o mouse e o
  // teclado/controle nunca mostram dois itens "selecionados" diferentes.
  onMouseMove(event) {
    const layer = this.top;
    if (!layer) return;
    const element = event.target.closest(NAVIGABLE);
    if (element && element !== layer.focused && layer.root.contains(element)) {
      this.focus(element, { scroll: false });
      this.sound('uiMove');
    }
  }
}

function centerOf(element) {
  const rect = element.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

function findRange(element) {
  if (element.matches('input[type="range"]')) return element;
  return element.querySelector('input[type="range"]');
}
