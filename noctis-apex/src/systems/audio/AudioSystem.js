import * as THREE from 'three';
import { SOUNDS } from './sounds.js';
import { MusicPlayer } from './music.js';

// =====================================================================
//  AudioSystem — todo o som do jogo, gerado por código (Web Audio API).
//
//  Não há arquivos de som: cada efeito é "sintetizado" na hora com
//  osciladores, ruído e filtros (sounds.js), e a música é tocada por um
//  sequenciador (music.js). Para trocar um som por um arquivo no futuro,
//  basta outra receita em sounds.js que toque um AudioBuffer.
//
//  Ligações:
//    efeitos ─┐
//             ├─> volume geral ─> compressor ─> alto-falantes
//    música ──┘
//  Volumes (configurações): masterVolume, musicVolume, sfxVolume (0 a 1).
//
//  Navegadores só liberam som depois de um gesto do jogador (clique ou
//  tecla). Por isso o contexto de áudio nasce no primeiro gesto; antes
//  disso, tocar é simplesmente ignorado.
//
//  Uso:
//    audio.play('uiConfirm')                      -> som "na cabeça"
//    audio.playAt('explosion', posição, { size }) -> som no espaço: mais
//        baixo de longe e vindo do lado certo (esquerda/direita)
//    audio.setListener(camera)                    -> de onde se ouve
//    audio.setMusic('combat' | 'hangar' | 'mining' | null)
//    audio.loop('engine')                         -> som contínuo (motor...)
// =====================================================================

// Quantos sons iguais podem tocar ao mesmo tempo (tiros de 10 inimigos
// viram ruído e gastam processamento sem acrescentar nada).
const MAX_VOICES = { default: 6, laser: 5, enemyBlaster: 6, hitShield: 3, hitHull: 3, uiMove: 2, rockBreak: 4, explosion: 5 };

const _local = new THREE.Vector3();
const _inverse = new THREE.Quaternion();

export class AudioSystem {
  constructor(settings) {
    this.ctx = null;
    this.settings = settings;
    this.listenerPosition = new THREE.Vector3();
    this.listenerQuaternion = new THREE.Quaternion();
    this.voices = new Map(); // nome -> quantos tocando agora
    this.loops = new Map(); // nome -> som contínuo
    this.music = null;
    this.musicMood = null; // pedido antes do áudio liberar fica guardado
    this.paused = false;

    // Primeiro gesto do jogador: cria o áudio (e retoma se o navegador
    // suspendeu, por exemplo ao trocar de aba).
    const unlock = () => this.unlock();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
  }

  unlock() {
    if (!this.ctx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      this.ctx = new AudioContextClass();
      this.build();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  build() {
    const ctx = this.ctx;
    // Compressor no fim: muitos sons juntos (explosões + tiros + música)
    // não estouram; os picos são achatados com suavidade.
    this.compressor = ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -14;
    this.compressor.ratio.value = 4;
    this.compressor.connect(ctx.destination);
    this.masterBus = ctx.createGain();
    this.masterBus.connect(this.compressor);
    this.sfxBus = ctx.createGain();
    this.sfxBus.connect(this.masterBus);
    this.musicBus = ctx.createGain();
    this.musicBus.connect(this.masterBus);

    // Ruído branco (2 s) reaproveitado por explosões, impactos e bateria.
    const length = ctx.sampleRate * 2;
    this.noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;

    this.applySettings(this.settings);
    this.music = new MusicPlayer(this, this.musicBus);
    if (this.musicMood) this.music.setMood(this.musicMood);
  }

  applySettings(settings) {
    this.settings = settings;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.masterBus.gain.setTargetAtTime(settings.masterVolume ?? 0.8, t, 0.05);
    this.sfxBus.gain.setTargetAtTime(settings.sfxVolume ?? 0.9, t, 0.05);
    this.musicBus.gain.setTargetAtTime((settings.musicVolume ?? 0.6) * (this.paused ? 0.45 : 1), t, 0.05);
  }

  get ready() {
    return !!this.ctx && this.ctx.state === 'running';
  }

  // Chamado pelo Game a cada quadro.
  update(dt) {
    if (!this.ready) return;
    if (this.music) this.music.update();
  }

  // ---------- efeitos ----------

  // Toca um efeito. opts: volume, pan (-1 esquerda .. 1 direita), pitch,
  // size (explosões e rochas), e o que a receita pedir.
  play(name, opts = {}) {
    if (!this.ready) return;
    const recipe = SOUNDS[name];
    if (!recipe) return;
    const limit = MAX_VOICES[name] ?? MAX_VOICES.default;
    const playing = this.voices.get(name) || 0;
    if (playing >= limit) return;

    const ctx = this.ctx;
    const out = ctx.createGain();
    out.gain.value = opts.volume ?? 1;
    let tail = out;
    if (opts.pan) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = THREE.MathUtils.clamp(opts.pan, -1, 1);
      out.connect(panner);
      tail = panner;
    }
    tail.connect(this.sfxBus);
    const duration = recipe(this, out, ctx.currentTime, opts) || 1;

    this.voices.set(name, playing + 1);
    setTimeout(() => {
      this.voices.set(name, (this.voices.get(name) || 1) - 1);
      tail.disconnect();
      if (tail !== out) out.disconnect();
    }, (duration + 0.25) * 1000);
  }

  // Efeito num ponto do mundo: some com a distância (até opts.range
  // metros) e vem do lado em que está em relação à câmera.
  playAt(name, position, opts = {}) {
    if (!this.ready) return;
    const range = opts.range ?? 1100;
    const distance = position.distanceTo(this.listenerPosition);
    if (distance > range) return;
    const fade = 1 - distance / range;
    _inverse.copy(this.listenerQuaternion).invert();
    _local.subVectors(position, this.listenerPosition).applyQuaternion(_inverse);
    const pan = distance > 1 ? (_local.x / distance) * 0.85 : 0;
    this.play(name, { ...opts, volume: (opts.volume ?? 1) * fade * fade, pan });
  }

  setListener(camera) {
    this.listenerPosition.copy(camera.position);
    this.listenerQuaternion.copy(camera.quaternion);
  }

  // ---------- sons contínuos ----------

  // Som contínuo por nome (criado na primeira vez): motor, trava do
  // teleguiado, laser de mineração. Cada um tem set(...) e stop().
  loop(name) {
    if (!this.ready) return null;
    if (!this.loops.has(name)) {
      const factory = SOUNDS[`${name}Loop`];
      if (!factory) return null;
      this.loops.set(name, factory(this, this.sfxBus));
    }
    return this.loops.get(name);
  }

  // Cala e descarta os sons contínuos (fim de cena).
  stopLoops() {
    for (const loop of this.loops.values()) loop.dispose();
    this.loops.clear();
  }

  // Pausa do jogo: sons contínuos mudos e a música mais baixa.
  setPaused(paused) {
    this.paused = paused;
    for (const loop of this.loops.values()) loop.mute(paused);
    this.applySettings(this.settings);
  }

  // ---------- música ----------

  setMusic(mood) {
    this.musicMood = mood;
    if (this.music) this.music.setMood(mood);
  }
}
