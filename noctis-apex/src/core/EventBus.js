// EventBus: um "quadro de avisos" simples.
//
// Por que existe: os sistemas da missão (armas, IA, HUD, objetivo) precisam
// saber de coisas que acontecem em outros sistemas — "um inimigo morreu",
// "o jogador levou dano". Em vez de um sistema chamar o outro diretamente
// (o que amarraria todo mundo), quem descobre o fato faz emit('nome', dados)
// e quem se interessa fez on('nome', funcao) antes.
//
// Cada cena cria o SEU EventBus no enter() e descarta no exit(). Assim
// nenhum "ouvinte" esquecido de uma missão continua ativo no hangar.

export class EventBus {
  constructor() {
    // Map: nome do evento -> lista de funções ouvintes
    this.listeners = new Map();
  }

  // Registra um ouvinte. Retorna uma função que, se chamada, remove o
  // ouvinte (prático para quem precisa se desinscrever depois).
  on(eventName, callback) {
    if (!this.listeners.has(eventName)) {
      this.listeners.set(eventName, []);
    }
    this.listeners.get(eventName).push(callback);
    return () => this.off(eventName, callback);
  }

  off(eventName, callback) {
    const list = this.listeners.get(eventName);
    if (!list) return;
    const index = list.indexOf(callback);
    if (index !== -1) list.splice(index, 1);
  }

  emit(eventName, data) {
    const list = this.listeners.get(eventName);
    if (!list) return;
    // Copiamos a lista ([...list]) porque um ouvinte pode se remover
    // durante o emit, e alterar um array enquanto o percorremos pula itens.
    for (const callback of [...list]) {
      callback(data);
    }
  }

  clear() {
    this.listeners.clear();
  }
}
