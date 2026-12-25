// =====================================================================
//  music.js — música de AÇÃO ESPACIAL gerada na hora (sintetizador).
//
//  Um sequenciador em semicolcheias (16 passos por compasso) toca, a
//  cada passo, as camadas ativas da música:
//    kick / snare / hat -> bateria eletrônica (ruído e osciladores)
//    bass  -> baixo pulsante (serra filtrada), o "motor" da ação
//    arp   -> arpejo dos acordes, com eco (delay) espacial
//    pad   -> acordes longos, largos, com reverb
//    lead  -> melodia heroica (só nos trechos mais intensos)
//
//  Três faixas (SONGS), no mesmo estilo e tom (lá menor), para a troca de
//  cena soar contínua:
//    combat -> 132 BPM, bateria cheia, baixo em semicolcheias, melodia
//    hangar -> 100 BPM, mais leve: aventura espacial, sem melodia forte
//    mining -> 112 BPM, pulsante e ambiente, sem caixa
//  Cada faixa muda de "seção" ao longo de 16 compassos (introdução,
//  parte cheia, respiro), para não ficar repetitiva.
//
//  Agendamento: a cada quadro, agendamos (no relógio do áudio, que é
//  preciso) os passos dos próximos ~0,15 s. Se a aba ficar em segundo
//  plano, o relógio continua e o sequenciador só "pula" para o agora.
// =====================================================================

const LOOKAHEAD = 0.15; // segundos agendados à frente
const midiToHz = (note) => 440 * Math.pow(2, (note - 69) / 12);

// Acordes: [nota fundamental (MIDI), 'min' | 'maj'].
const PROGRESSION_EPIC = [[57, 'min'], [53, 'maj'], [48, 'maj'], [55, 'maj']]; // Lá m – Fá – Dó – Sol
const PROGRESSION_CALM = [[57, 'min'], [52, 'min'], [53, 'maj'], [55, 'maj']]; // Lá m – Mi m – Fá – Sol

// Melodia heroica do combate: 8 colcheias por compasso, uma linha por
// acorde (null = pausa). Notas da escala de lá menor.
const LEAD_COMBAT = [
  [76, null, 81, null, 79, 76, 74, 72],
  [72, null, 77, null, 76, 72, 69, null],
  [72, 76, 79, null, 81, 79, 76, null],
  [79, null, 74, null, 71, 74, 79, 83],
];

const SONGS = {
  combat: {
    bpm: 132,
    progression: PROGRESSION_EPIC,
    // Seções em 16 compassos: 0-1 intro, 2-5 cheia, 6-13 cheia + melodia,
    // 14-15 respiro (sem bateria pesada, com "subida" de ruído).
    section(bar) {
      const b = bar % 16;
      if (b < 2) return { hat: true, arp: true, pad: true, bassSoft: true };
      if (b >= 14) return { hat: b === 15, arp: true, pad: true, riser: b === 15, bassSoft: true };
      return { kick: true, snare: true, hat: true, bass: true, arp: true, pad: true, lead: b >= 6, hat16: b >= 6 };
    },
    kick: [0, 4, 8, 12],
    snare: [4, 12],
    bassPattern: [0, 0, 12, 0, 0, 12, 0, 7, 0, 0, 12, 0, 0, 12, 7, 12],
    arpOctave: 12,
    lead: LEAD_COMBAT,
    volume: 0.9,
  },
  hangar: {
    bpm: 100,
    progression: PROGRESSION_CALM,
    section(bar) {
      const b = bar % 16;
      if (b < 4) return { pad: true, arp: true };
      return { kick: true, snare: b >= 8, hat: true, bass: true, arp: true, pad: true };
    },
    kick: [0, 7, 8],
    snare: [4, 12],
    bassPattern: [0, null, null, 0, null, null, 0, null, 0, null, null, 0, null, null, 12, null],
    arpOctave: 12,
    lead: null,
    volume: 0.75,
  },
  mining: {
    bpm: 112,
    progression: PROGRESSION_CALM,
    section(bar) {
      const b = bar % 16;
      if (b < 4) return { pad: true, arp: true, hat: true };
      return { kick: true, hat: true, bass: true, arp: true, pad: true };
    },
    kick: [0, 8],
    snare: [],
    bassPattern: [0, null, 0, null, 0, null, 0, 12, 0, null, 0, null, 0, null, 7, null],
    arpOctave: 12,
    lead: null,
    volume: 0.7,
  },
};

export class MusicPlayer {
  constructor(audio, destination) {
    this.audio = audio;
    this.ctx = audio.ctx;
    this.song = null;
    this.mood = null;
    this.step = 0;
    this.nextTime = 0;

    // Volume da faixa (para trocar de música com fade).
    this.trackGain = this.ctx.createGain();
    this.trackGain.gain.value = 0;
    this.trackGain.connect(destination);
    this.dry = this.ctx.createGain();
    this.dry.connect(this.trackGain);

    // Reverb "de espaço": resposta de impulso gerada com ruído decaindo.
    this.reverb = this.ctx.createConvolver();
    this.reverb.buffer = createImpulse(this.ctx, 3.2, 2.6);
    this.reverbSend = this.ctx.createGain();
    this.reverbSend.gain.value = 0.55;
    this.reverbSend.connect(this.reverb).connect(this.trackGain);

    // Eco do arpejo (pingue-pongue simples: um delay com realimentação).
    this.delay = this.ctx.createDelay(1);
    this.delayFeedback = this.ctx.createGain();
    this.delayFeedback.gain.value = 0.38;
    const delayTone = this.ctx.createBiquadFilter();
    delayTone.type = 'lowpass';
    delayTone.frequency.value = 2400;
    this.delay.connect(delayTone).connect(this.delayFeedback).connect(this.delay);
    delayTone.connect(this.trackGain);
    delayTone.connect(this.reverbSend);
  }

  setMood(mood) {
    if (mood === this.mood) return;
    this.mood = mood;
    const t = this.ctx.currentTime;
    // Fade out da faixa atual; a nova começa no compasso seguinte.
    this.trackGain.gain.cancelScheduledValues(t);
    this.trackGain.gain.setTargetAtTime(0, t, 0.35);
    this.song = null;
    this.switchAt = t + 1.2;
  }

  update() {
    const t = this.ctx.currentTime;
    if (!this.song) {
      if (!this.mood || t < (this.switchAt || 0)) return;
      this.song = SONGS[this.mood] || null;
      if (!this.song) return;
      this.step = 0;
      this.nextTime = t + 0.1;
      this.delay.delayTime.value = (60 / this.song.bpm) * 0.75; // eco em colcheia pontuada
      this.trackGain.gain.cancelScheduledValues(t);
      this.trackGain.gain.setTargetAtTime(this.song.volume, t, 0.6);
    }
    // Voltando de segundo plano: não tenta tocar tudo o que "perdeu".
    if (this.nextTime < t - 0.25) this.nextTime = t + 0.05;
    const stepDuration = 60 / this.song.bpm / 4;
    while (this.nextTime < t + LOOKAHEAD) {
      this.playStep(this.step, this.nextTime, stepDuration);
      this.step++;
      this.nextTime += stepDuration;
    }
  }

  playStep(step, t, stepDuration) {
    const song = this.song;
    const bar = Math.floor(step / 16);
    const inBar = step % 16;
    const [root, quality] = song.progression[bar % song.progression.length];
    const third = quality === 'min' ? 3 : 4;
    const layers = song.section(bar);

    // --- Bateria ---
    if (layers.kick && song.kick.includes(inBar)) this.kick(t);
    if (layers.snare && song.snare.includes(inBar)) this.snare(t);
    if (layers.hat && (inBar % 4 === 2 || (layers.hat16 && inBar % 2 === 1))) this.hat(t, inBar % 4 === 2 ? 0.09 : 0.045);
    if (layers.riser && inBar === 0) this.riser(t, stepDuration * 16);

    // --- Baixo (uma oitava abaixo da fundamental) ---
    if (layers.bass || layers.bassSoft) {
      const offset = song.bassPattern[inBar];
      if (offset !== null && offset !== undefined) {
        this.bass(t, midiToHz(root - 24 + offset), stepDuration * 0.9, layers.bassSoft ? 0.5 : 1);
      }
    }

    // --- Arpejo: sobe e desce pelas notas do acorde, em semicolcheias ---
    if (layers.arp) {
      const shape = [0, third, 7, 12, 7, third, 0, 7];
      const note = root + song.arpOctave + shape[inBar % shape.length];
      this.arp(t, midiToHz(note), stepDuration * 0.8, inBar % 4 === 0 ? 0.09 : 0.06);
    }

    // --- Pad: o acorde inteiro, longo, no começo do compasso ---
    if (layers.pad && inBar === 0) {
      const length = stepDuration * 16;
      for (const interval of [0, third, 7, 12]) this.pad(t, midiToHz(root + interval), length);
    }

    // --- Melodia (colcheias: passos pares) ---
    if (layers.lead && song.lead && inBar % 2 === 0) {
      const note = song.lead[bar % song.lead.length][inBar / 2];
      if (note !== null) this.lead(t, midiToHz(note), stepDuration * 1.8);
    }
  }

  // ---------- instrumentos ----------

  kick(t) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(160, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.9, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    o.connect(g).connect(this.dry);
    o.start(t);
    o.stop(t + 0.4);
  }

  snare(t) {
    const ctx = this.ctx;
    const n = this.noise(t, 0.22);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1900;
    bp.Q.value = 0.8;
    const g = envelopeGain(ctx, t, 0.002, 0.45, 0.18);
    n.connect(bp).connect(g);
    g.connect(this.dry);
    g.connect(this.reverbSend);
    const body = ctx.createOscillator();
    body.type = 'triangle';
    body.frequency.setValueAtTime(200, t);
    body.frequency.exponentialRampToValueAtTime(120, t + 0.1);
    const bg = envelopeGain(ctx, t, 0.002, 0.3, 0.1);
    body.connect(bg).connect(this.dry);
    body.start(t);
    body.stop(t + 0.15);
  }

  hat(t, level) {
    const ctx = this.ctx;
    const n = this.noise(t, 0.06);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 8000;
    const g = envelopeGain(ctx, t, 0.001, level, 0.04);
    n.connect(hp).connect(g).connect(this.dry);
  }

  // "Subida" de ruído no fim do respiro: prepara a volta da bateria.
  riser(t, length) {
    const ctx = this.ctx;
    const n = this.noise(t, length);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.2;
    bp.frequency.setValueAtTime(300, t);
    bp.frequency.exponentialRampToValueAtTime(6000, t + length);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.22, t + length);
    g.gain.linearRampToValueAtTime(0, t + length + 0.02);
    n.connect(bp).connect(g);
    g.connect(this.dry);
    g.connect(this.reverbSend);
  }

  bass(t, frequency, length, level) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = frequency;
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.value = frequency / 2;
    // Filtro que abre e fecha a cada nota: o "pulso" típico do baixo.
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 4;
    lp.frequency.setValueAtTime(1400 * level, t);
    lp.frequency.exponentialRampToValueAtTime(180, t + length);
    const g = envelopeGain(ctx, t, 0.004, 0.32 * level, length);
    o.connect(lp);
    sub.connect(lp);
    lp.connect(g).connect(this.dry);
    o.start(t);
    sub.start(t);
    o.stop(t + length + 0.05);
    sub.stop(t + length + 0.05);
  }

  arp(t, frequency, length, level) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.value = frequency;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(3200, t);
    lp.frequency.exponentialRampToValueAtTime(700, t + length);
    const g = envelopeGain(ctx, t, 0.003, level, length);
    o.connect(lp).connect(g);
    g.connect(this.dry);
    g.connect(this.delay);
    o.start(t);
    o.stop(t + length + 0.05);
  }

  pad(t, frequency, length) {
    const ctx = this.ctx;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1100;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.045, t + length * 0.3);
    g.gain.linearRampToValueAtTime(0.035, t + length * 0.8);
    g.gain.linearRampToValueAtTime(0.0001, t + length + 0.3);
    lp.connect(g);
    g.connect(this.dry);
    g.connect(this.reverbSend);
    // Duas serras levemente desafinadas: som largo, "cósmico".
    for (const detune of [-9, 8]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = frequency;
      o.detune.value = detune;
      o.connect(lp);
      o.start(t);
      o.stop(t + length + 0.4);
    }
  }

  lead(t, frequency, length) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = frequency;
    // Vibrato leve que entra depois do ataque.
    const vibrato = ctx.createOscillator();
    vibrato.frequency.value = 5.5;
    const vibratoDepth = ctx.createGain();
    vibratoDepth.gain.setValueAtTime(0, t);
    vibratoDepth.gain.linearRampToValueAtTime(frequency * 0.012, t + length * 0.6);
    vibrato.connect(vibratoDepth).connect(o.frequency);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2600;
    lp.Q.value = 2;
    const g = envelopeGain(ctx, t, 0.02, 0.11, length);
    o.connect(lp).connect(g);
    g.connect(this.dry);
    g.connect(this.reverbSend);
    g.connect(this.delay);
    o.start(t);
    vibrato.start(t);
    o.stop(t + length + 0.05);
    vibrato.stop(t + length + 0.05);
  }

  noise(t, duration) {
    const source = this.ctx.createBufferSource();
    source.buffer = this.audio.noiseBuffer;
    source.loop = true;
    source.start(t, Math.random() * 1.5);
    source.stop(t + duration + 0.05);
    return source;
  }
}

function envelopeGain(ctx, t, attack, peak, decay) {
  const g = ctx.createGain();
  g.gain.value = 0.0001; // mudo até a nota começar (ver sounds.js)
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  return g;
}

// Resposta de impulso do reverb: ruído estéreo que decai (sala enorme).
function createImpulse(ctx, seconds, decay) {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
  }
  return buffer;
}
