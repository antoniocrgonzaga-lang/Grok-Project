// SceneManager: a máquina de estados das cenas.
//
// Estados (nomes registrados em main.js):
//   HANGAR  -> hub principal
//   MISSION -> missão de combate (o ambiente vem do dado da missão:
//              'orbit' agora, 'atmosphere' na Fase 4)
//   RESULTS -> tela de resultado
//   MINING  -> mineração num dos locais de data/miningSites.js
//
// Regra de ouro: uma cena NUNCA chama outra diretamente. Ela pede
// game.scenes.change('NOME', params) e o SceneManager faz a troca.

// Tela "Carregando…" (a <div id="loading"> do index.html). Sem ela, o
// último quadro da cena anterior ficaria congelado enquanto os modelos
// .glb baixam, parecendo que o jogo travou.
function setLoadingScreen(visible) {
  const element = document.getElementById('loading');
  if (element) element.hidden = !visible;
}

export class SceneManager {
  constructor(game) {
    this.game = game;
    this.sceneClasses = new Map(); // nome -> classe da cena
    this.current = null; // instância da cena ativa
    this.currentName = null;
    this.pending = null; // troca agendada para o próximo quadro
    this.loading = false; // true enquanto um enter() assíncrono não termina
  }

  register(name, SceneClass) {
    this.sceneClasses.set(name, SceneClass);
  }

  // Agenda a troca de cena. Por que não trocar na hora: change() costuma
  // ser chamado NO MEIO de um update() (ex.: "o último inimigo morreu").
  // Se a cena fosse destruída ali, o resto daquele update rodaria sobre
  // objetos já liberados. Adiar para o início do próximo quadro evita isso.
  change(name, params = {}) {
    if (!this.sceneClasses.has(name)) {
      throw new Error(`Cena desconhecida: ${name}`);
    }
    this.pending = { name, params };
  }

  // Chamado pelo Game a cada quadro.
  update(dt) {
    if (this.pending && !this.loading) {
      const { name, params } = this.pending;
      this.pending = null;
      this.switchTo(name, params);
    }
    if (this.current && !this.loading) {
      this.current.update(dt);
    }
  }

  async switchTo(name, params) {
    if (this.current) {
      this.current.exit();
    }
    const SceneClass = this.sceneClasses.get(name);
    this.current = new SceneClass(this.game);
    this.currentName = name;
    try {
      const result = this.current.enter(params);
      // enter() async (retorna uma Promise): pausa o update/render até
      // terminar. Para enter() normal não esperamos nada — assim a cena
      // nova já é desenhada neste mesmo quadro, sem "piscar".
      if (result && typeof result.then === 'function') {
        this.loading = true;
        setLoadingScreen(true);
        await result;
      }
    } catch (error) {
      console.error(`Erro ao entrar na cena ${name}:`, error);
    }
    this.loading = false;
    setLoadingScreen(false);
  }
}
