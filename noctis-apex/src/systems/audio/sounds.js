// =====================================================================
//  sounds.js — receitas dos efeitos sonoros (síntese com Web Audio).
//
//  Cada receita é uma função (audio, out, t, opts) que monta osciladores,
//  ruído e filtros, liga tudo em "out" (volume e lado já ajustados pelo
//  AudioSystem), agenda o som a partir do instante t e retorna quanto
//  tempo ele dura (em segundos).
//
//  Ingredientes:
//   - oscilador (sine/square/sawtooth/triangle) com a frequência caindo
//     ou subindo = "pew", "zing", "boom"
//   - ruído filtrado = explosão, impacto, cascalho, vento do boost
//   - envelope de volume (ataque rápido, queda exponencial) = forma do som
//
//  Sons contínuos (nome terminado em "Loop") retornam um objeto com
//  set(...), mute(bool) e dispose().
// =====================================================================

// ---------- utilitários ----------

function osc(audio, type, frequency, t) {
  const node = audio.ctx.createOscillator();
  node.type = type;
  node.frequency.setValueAtTime(frequency, t);
  return node;
}

// Envelope: sobe até "peak" em "attack" s e cai até quase zero em "decay" s.
function envelope(audio, t, attack, peak, decay) {
  const gain = audio.ctx.createGain();
  // Mudo desde já: sem isto, se o envelope começa DEPOIS da fonte (ex.:
  // ronco que entra 0,1 s após o estrondo), o volume ficaria no máximo
  // até lá — um estalo alto.
  gain.gain.value = 0.0001;
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.linearRampToValueAtTime(peak, t + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  return gain;
}

function filter(audio, type, frequency, q = 0.7) {
  const node = audio.ctx.createBiquadFilter();
  node.type = type;
  node.frequency.value = frequency;
  node.Q.value = q;
  return node;
}

// Ruído (trecho aleatório do buffer de 2 s) tocando de t até t + duração.
function noise(audio, t, duration) {
  const source = audio.ctx.createBufferSource();
  source.buffer = audio.noiseBuffer;
  source.loop = true;
  source.start(t, Math.random() * 1.5);
  source.stop(t + duration + 0.05);
  return source;
}

function play(node, t, duration) {
  node.start(t);
  node.stop(t + duration + 0.05);
}

// Variação pequena de altura: 20 tiros iguais seguidos soam "de máquina".
const jitter = (amount = 0.05) => 1 + (Math.random() * 2 - 1) * amount;

// ---------- armas ----------
// O som de cada arma vem do campo "sound" dela em parts.js.

export const SOUNDS = {
  // Laser pulsante: "pew" brilhante, varredura de agudo para grave.
  laser(audio, out, t, opts) {
    const p = (opts.pitch ?? 1) * jitter();
    const amp = envelope(audio, t, 0.003, 0.28, 0.11);
    const lp = filter(audio, 'lowpass', 5200);
    lp.connect(amp).connect(out);
    const a = osc(audio, 'sawtooth', 1500 * p, t);
    a.frequency.exponentialRampToValueAtTime(260 * p, t + 0.11);
    const b = osc(audio, 'square', 1530 * p, t);
    b.frequency.exponentialRampToValueAtTime(250 * p, t + 0.11);
    const bGain = audio.ctx.createGain();
    bGain.gain.value = 0.35;
    a.connect(lp);
    b.connect(bGain).connect(lp);
    play(a, t, 0.13);
    play(b, t, 0.13);
    return 0.15;
  },

  // Repetidor de íons: estalo curtinho e agudo (dispara muito).
  ion(audio, out, t) {
    const p = jitter(0.08);
    const amp = envelope(audio, t, 0.002, 0.2, 0.05);
    amp.connect(out);
    const a = osc(audio, 'triangle', 2300 * p, t);
    a.frequency.exponentialRampToValueAtTime(700 * p, t + 0.05);
    a.connect(amp);
    play(a, t, 0.06);
    return 0.07;
  },

  // Canhão de plasma: "whomp" grave e encorpado.
  plasma(audio, out, t) {
    const p = jitter(0.04);
    const amp = envelope(audio, t, 0.004, 0.55, 0.22);
    amp.connect(out);
    const body = osc(audio, 'sine', 260 * p, t);
    body.frequency.exponentialRampToValueAtTime(55, t + 0.2);
    body.connect(amp);
    const buzz = osc(audio, 'sawtooth', 130 * p, t);
    buzz.frequency.exponentialRampToValueAtTime(45, t + 0.18);
    const buzzFilter = filter(audio, 'lowpass', 900);
    const buzzGain = audio.ctx.createGain();
    buzzGain.gain.value = 0.4;
    buzz.connect(buzzFilter).connect(buzzGain).connect(amp);
    const hiss = noise(audio, t, 0.12);
    const hissAmp = envelope(audio, t, 0.002, 0.25, 0.1);
    hiss.connect(filter(audio, 'bandpass', 2400, 1.2)).connect(hissAmp).connect(out);
    play(body, t, 0.24);
    play(buzz, t, 0.22);
    return 0.26;
  },

  // Canhão ferroviário: estalo seco + zumbido elétrico que despenca.
  railgun(audio, out, t) {
    const crack = noise(audio, t, 0.06);
    const crackAmp = envelope(audio, t, 0.001, 0.45, 0.06);
    crack.connect(filter(audio, 'highpass', 2500)).connect(crackAmp).connect(out);
    const zap = osc(audio, 'sawtooth', 3200, t);
    zap.frequency.exponentialRampToValueAtTime(90, t + 0.4);
    const zapAmp = envelope(audio, t, 0.002, 0.35, 0.42);
    zap.connect(filter(audio, 'lowpass', 6000)).connect(zapAmp).connect(out);
    const boom = osc(audio, 'sine', 140, t);
    boom.frequency.exponentialRampToValueAtTime(40, t + 0.35);
    const boomAmp = envelope(audio, t, 0.003, 0.4, 0.35);
    boom.connect(boomAmp).connect(out);
    play(zap, t, 0.45);
    play(boom, t, 0.4);
    return 0.5;
  },

  // Blaster pirata: "pew" mais grave e sujo que o do jogador.
  enemyBlaster(audio, out, t, opts) {
    const p = (opts.pitch ?? 1) * jitter(0.06);
    const amp = envelope(audio, t, 0.003, 0.24, 0.13);
    amp.connect(out);
    const a = osc(audio, 'sawtooth', 950 * p, t);
    a.frequency.exponentialRampToValueAtTime(180 * p, t + 0.13);
    const b = osc(audio, 'sawtooth', 975 * p, t);
    b.frequency.exponentialRampToValueAtTime(175 * p, t + 0.13);
    const lp = filter(audio, 'lowpass', 2600);
    a.connect(lp);
    b.connect(lp);
    lp.connect(amp);
    play(a, t, 0.15);
    play(b, t, 0.15);
    return 0.16;
  },

  // Torpedo do bombardeiro: grave ondulando.
  torpedo(audio, out, t) {
    const amp = envelope(audio, t, 0.01, 0.4, 0.35);
    amp.connect(out);
    const a = osc(audio, 'square', 180, t);
    a.frequency.exponentialRampToValueAtTime(70, t + 0.35);
    const wobble = osc(audio, 'sine', 18, t);
    const wobbleGain = audio.ctx.createGain();
    wobbleGain.gain.value = 25;
    wobble.connect(wobbleGain).connect(a.frequency);
    a.connect(filter(audio, 'lowpass', 1200)).connect(amp);
    play(a, t, 0.38);
    play(wobble, t, 0.38);
    return 0.4;
  },

  // ---------- impactos ----------

  // Tiro no escudo do jogador: "zing" elétrico.
  hitShield(audio, out, t) {
    const amp = envelope(audio, t, 0.002, 0.3, 0.16);
    amp.connect(out);
    const a = osc(audio, 'sine', 1900 * jitter(), t);
    a.frequency.exponentialRampToValueAtTime(700, t + 0.16);
    a.connect(amp);
    const fizz = noise(audio, t, 0.1);
    const fizzAmp = envelope(audio, t, 0.002, 0.18, 0.09);
    fizz.connect(filter(audio, 'highpass', 4000)).connect(fizzAmp).connect(out);
    play(a, t, 0.18);
    return 0.2;
  },

  // Tiro no casco do jogador: pancada metálica.
  hitHull(audio, out, t) {
    const clang = noise(audio, t, 0.2);
    const clangAmp = envelope(audio, t, 0.001, 0.6, 0.18);
    clang.connect(filter(audio, 'bandpass', 700 * jitter(0.15), 4)).connect(clangAmp).connect(out);
    const thud = osc(audio, 'square', 120, t);
    thud.frequency.exponentialRampToValueAtTime(50, t + 0.15);
    const thudAmp = envelope(audio, t, 0.002, 0.35, 0.15);
    thud.connect(filter(audio, 'lowpass', 600)).connect(thudAmp).connect(out);
    play(thud, t, 0.18);
    return 0.22;
  },

  // Batida em rocha / nave (colisão): baque surdo.
  impact(audio, out, t) {
    const thud = osc(audio, 'sine', 90, t);
    thud.frequency.exponentialRampToValueAtTime(35, t + 0.3);
    const amp = envelope(audio, t, 0.002, 0.8, 0.3);
    thud.connect(amp).connect(out);
    const grit = noise(audio, t, 0.2);
    const gritAmp = envelope(audio, t, 0.001, 0.4, 0.18);
    grit.connect(filter(audio, 'lowpass', 900)).connect(gritAmp).connect(out);
    play(thud, t, 0.32);
    return 0.35;
  },

  // Seu tiro acertou um inimigo: "tic" discreto de confirmação.
  hitConfirm(audio, out, t) {
    const amp = envelope(audio, t, 0.001, 0.12, 0.05);
    amp.connect(out);
    const a = osc(audio, 'square', 2600, t);
    a.connect(filter(audio, 'bandpass', 2600, 3)).connect(amp);
    play(a, t, 0.06);
    return 0.07;
  },

  // ---------- explosões ----------

  // Explosão de nave: estrondo de ruído que vai abafando + grave longo.
  // opts.size: 1 = caça; 2 = ás / jogador; 4+ = estrutura.
  explosion(audio, out, t, opts) {
    const size = opts.size ?? 1;
    const length = 0.9 + size * 0.45;
    const roar = noise(audio, t, length);
    const lp = filter(audio, 'lowpass', 3000);
    lp.frequency.setValueAtTime(2600 + size * 400, t);
    lp.frequency.exponentialRampToValueAtTime(140, t + length);
    const roarAmp = envelope(audio, t, 0.005, 0.65, length);
    roar.connect(lp).connect(roarAmp).connect(out);
    const sub = osc(audio, 'sine', 110, t);
    sub.frequency.exponentialRampToValueAtTime(28, t + length * 0.8);
    const subAmp = envelope(audio, t, 0.004, 0.55, length * 0.8);
    sub.connect(subAmp).connect(out);
    play(sub, t, length);
    // Estalos (destroços) espalhados no começo.
    for (let i = 0; i < 2 + size * 2; i++) {
      const at = t + 0.05 + Math.random() * 0.35 * size;
      const crack = noise(audio, at, 0.05);
      const crackAmp = envelope(audio, at, 0.001, 0.25, 0.05);
      crack.connect(filter(audio, 'bandpass', 1200 + Math.random() * 2000, 2)).connect(crackAmp).connect(out);
    }
    return length + 0.1;
  },

  // Teleguiado estourando (comum): pancada curta.
  blast(audio, out, t) {
    return SOUNDS.explosion(audio, out, t, { size: 0.6 });
  },

  // Mini-Nuke: clarão (agudo rasgado), estrondo enorme e um ronco que
  // demora a sumir.
  nuke(audio, out, t) {
    const flash = noise(audio, t, 0.3);
    const flashAmp = envelope(audio, t, 0.001, 0.8, 0.3);
    flash.connect(filter(audio, 'highpass', 1800)).connect(flashAmp).connect(out);
    SOUNDS.explosion(audio, out, t, { size: 3.5 });
    const rumble = noise(audio, t, 3.2);
    const rumbleAmp = envelope(audio, t + 0.1, 0.4, 0.6, 2.8);
    rumble.connect(filter(audio, 'lowpass', 160)).connect(rumbleAmp).connect(out);
    return 3.4;
  },

  // ---------- teleguiado e voo ----------

  // Lançamento do teleguiado: "fshhh" subindo.
  missileLaunch(audio, out, t) {
    const hiss = noise(audio, t, 0.7);
    const bp = filter(audio, 'bandpass', 600, 1.5);
    bp.frequency.setValueAtTime(500, t);
    bp.frequency.exponentialRampToValueAtTime(4000, t + 0.6);
    const amp = envelope(audio, t, 0.02, 1.0, 0.65);
    hiss.connect(bp).connect(amp).connect(out);
    const tone = osc(audio, 'sawtooth', 300, t);
    tone.frequency.exponentialRampToValueAtTime(1200, t + 0.5);
    const toneAmp = envelope(audio, t, 0.01, 0.2, 0.5);
    tone.connect(filter(audio, 'lowpass', 2000)).connect(toneAmp).connect(out);
    play(tone, t, 0.55);
    return 0.75;
  },

  // Bipe da trava enchendo (tocado mais rápido conforme a trava enche).
  lockBeep(audio, out, t, opts) {
    const amp = envelope(audio, t, 0.002, 0.14, 0.06);
    amp.connect(out);
    const a = osc(audio, 'sine', 880 + (opts.progress ?? 0) * 440, t);
    a.connect(amp);
    play(a, t, 0.07);
    return 0.08;
  },

  // Boost: rajada de vento que abre.
  boost(audio, out, t) {
    const air = noise(audio, t, 0.7);
    const lp = filter(audio, 'lowpass', 400);
    lp.frequency.setValueAtTime(300, t);
    lp.frequency.exponentialRampToValueAtTime(3500, t + 0.35);
    lp.frequency.exponentialRampToValueAtTime(800, t + 0.7);
    const amp = envelope(audio, t, 0.05, 0.9, 0.6);
    air.connect(lp).connect(amp).connect(out);
    return 0.75;
  },

  // Feixe carregado: dois bipes agudos subindo ("pronto, pode soltar").
  beamCharged(audio, out, t) {
    [0, 0.08].forEach((delay, i) => {
      const tone = osc(audio, 'sine', 1200 + i * 500, t + delay);
      const amp = envelope(audio, t + delay, 0.005, 0.35, 0.09);
      tone.connect(amp).connect(out);
      play(tone, t + delay, 0.12);
    });
    return 0.25;
  },

  // Feixe (3 s): zumbido grave e cheio (serra filtrada + subgrave) com um
  // chiado elétrico por cima; abre de uma vez e some no fim.
  beam(audio, out, t) {
    const duration = 3;
    const buzz = osc(audio, 'sawtooth', 110, t);
    const lp = filter(audio, 'lowpass', 1600, 2);
    lp.frequency.setValueAtTime(2600, t);
    lp.frequency.exponentialRampToValueAtTime(900, t + duration);
    const buzzAmp = audio.ctx.createGain();
    buzzAmp.gain.value = 0.0001;
    buzzAmp.gain.setValueAtTime(0.0001, t);
    buzzAmp.gain.exponentialRampToValueAtTime(0.35, t + 0.04);
    buzzAmp.gain.setValueAtTime(0.35, t + duration - 0.2);
    buzzAmp.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    buzz.connect(lp).connect(buzzAmp).connect(out);
    play(buzz, t, duration + 0.05);
    const sub = osc(audio, 'sine', 55, t);
    sub.connect(buzzAmp);
    play(sub, t, duration + 0.05);
    const hiss = noise(audio, t, duration);
    const band = filter(audio, 'bandpass', 5000, 1.5);
    const hissAmp = audio.ctx.createGain();
    hissAmp.gain.value = 0.0001;
    hissAmp.gain.setValueAtTime(0.0001, t);
    hissAmp.gain.exponentialRampToValueAtTime(0.12, t + 0.05);
    hissAmp.gain.setValueAtTime(0.12, t + duration - 0.2);
    hissAmp.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    hiss.connect(band).connect(hissAmp).connect(out);
    return duration + 0.1;
  },

  // Stealth ligando: "brilho" que desce e some, como a nave se apagando
  // (dois tons levemente desafinados = efeito de fase) + sopro filtrado.
  stealthOn(audio, out, t) {
    for (const detune of [1, 1.013]) {
      const tone = osc(audio, 'triangle', 1400 * detune, t);
      tone.frequency.exponentialRampToValueAtTime(180 * detune, t + 0.7);
      const amp = envelope(audio, t, 0.02, 0.35, 0.7);
      tone.connect(amp).connect(out);
      play(tone, t, 0.8);
    }
    const air = noise(audio, t, 0.8);
    const band = filter(audio, 'bandpass', 3000, 2);
    band.frequency.exponentialRampToValueAtTime(400, t + 0.7);
    const airAmp = envelope(audio, t, 0.05, 0.25, 0.7);
    air.connect(band).connect(airAmp).connect(out);
    return 0.85;
  },

  // Stealth desligando: o contrário, um tom que sobe e "acende" a nave.
  stealthOff(audio, out, t) {
    for (const detune of [1, 1.013]) {
      const tone = osc(audio, 'triangle', 220 * detune, t);
      tone.frequency.exponentialRampToValueAtTime(1100 * detune, t + 0.35);
      const amp = envelope(audio, t, 0.01, 0.3, 0.4);
      tone.connect(amp).connect(out);
      play(tone, t, 0.5);
    }
    return 0.5;
  },

  // Rocha se partindo: cascalho (vários estalos) + baque grave.
  rockBreak(audio, out, t, opts) {
    const size = Math.min(3, (opts.size ?? 6) / 10);
    for (let i = 0; i < 6 + size * 6; i++) {
      const at = t + Math.random() * (0.25 + size * 0.2);
      const grit = noise(audio, at, 0.08);
      const amp = envelope(audio, at, 0.001, 0.3, 0.06 + Math.random() * 0.08);
      grit.connect(filter(audio, 'bandpass', 500 + Math.random() * 1800, 1.5)).connect(amp).connect(out);
    }
    const thud = osc(audio, 'sine', 120 - size * 25, t);
    thud.frequency.exponentialRampToValueAtTime(30, t + 0.4 + size * 0.2);
    const thudAmp = envelope(audio, t, 0.003, 0.6 + size * 0.15, 0.4 + size * 0.2);
    thud.connect(thudAmp).connect(out);
    play(thud, t, 0.7 + size * 0.2);
    return 0.9 + size * 0.2;
  },

  // ---------- avisos ----------

  // Nova onda: sirene de dois tons.
  alarmWave(audio, out, t) {
    for (let i = 0; i < 2; i++) {
      for (const [k, freq] of [[0, 523], [1, 659]]) {
        const at = t + i * 0.5 + k * 0.22;
        const amp = envelope(audio, at, 0.01, 0.2, 0.2);
        const a = osc(audio, 'square', freq, at);
        a.connect(filter(audio, 'lowpass', 2200)).connect(amp).connect(out);
        play(a, at, 0.22);
      }
    }
    return 1.1;
  },

  // Ás inimigo: buzina grave e ameaçadora, três vezes.
  alarmAce(audio, out, t) {
    for (let i = 0; i < 3; i++) {
      const at = t + i * 0.45;
      const amp = envelope(audio, at, 0.02, 0.32, 0.32);
      for (const freq of [110, 116.5]) {
        const a = osc(audio, 'sawtooth', freq, at);
        a.connect(filter(audio, 'lowpass', 900)).connect(amp);
        play(a, at, 0.36);
      }
      amp.connect(out);
    }
    return 1.4;
  },

  // Aviso de voo (arena, teto, terreno): bipe-bipe.
  warning(audio, out, t) {
    for (let i = 0; i < 2; i++) {
      const at = t + i * 0.14;
      const amp = envelope(audio, at, 0.003, 0.16, 0.08);
      const a = osc(audio, 'square', 1040, at);
      a.connect(filter(audio, 'lowpass', 3000)).connect(amp).connect(out);
      play(a, at, 0.1);
    }
    return 0.35;
  },

  // Missão cumprida: arpejo maior subindo, com brilho.
  success(audio, out, t) {
    [523, 659, 784, 1047].forEach((freq, i) => {
      const at = t + i * 0.11;
      const amp = envelope(audio, at, 0.005, 0.22, i === 3 ? 0.9 : 0.3);
      const a = osc(audio, 'triangle', freq, at);
      const b = osc(audio, 'square', freq * 2, at);
      const bGain = audio.ctx.createGain();
      bGain.gain.value = 0.08;
      a.connect(amp);
      b.connect(bGain).connect(amp);
      amp.connect(out);
      play(a, at, 1);
      play(b, at, 1);
    });
    return 1.4;
  },

  // Missão fracassada: arpejo menor descendo, grave.
  failure(audio, out, t) {
    [392, 311, 262, 196].forEach((freq, i) => {
      const at = t + i * 0.18;
      const amp = envelope(audio, at, 0.01, 0.25, i === 3 ? 1.2 : 0.35);
      const a = osc(audio, 'sawtooth', freq, at);
      a.connect(filter(audio, 'lowpass', 1400)).connect(amp).connect(out);
      play(a, at, 1.3);
    });
    return 1.9;
  },

  // ---------- mineração ----------

  // Unidade de minério coletada: "plim" de cristal.
  ore(audio, out, t) {
    for (const [freq, peak] of [[1568, 0.18], [2349, 0.1], [3136, 0.05]]) {
      const amp = envelope(audio, t, 0.002, peak, 0.6);
      const a = osc(audio, 'sine', freq, t);
      a.connect(amp).connect(out);
      play(a, t, 0.62);
    }
    return 0.65;
  },

  // Laser superaquecido: zumbido caindo e chiado de vapor.
  overheat(audio, out, t) {
    const a = osc(audio, 'sawtooth', 400, t);
    a.frequency.exponentialRampToValueAtTime(60, t + 0.6);
    const amp = envelope(audio, t, 0.005, 0.3, 0.6);
    a.connect(filter(audio, 'lowpass', 1500)).connect(amp).connect(out);
    const steam = noise(audio, t, 0.8);
    const steamAmp = envelope(audio, t + 0.05, 0.05, 0.2, 0.75);
    steam.connect(filter(audio, 'highpass', 3000)).connect(steamAmp).connect(out);
    play(a, t, 0.62);
    return 0.9;
  },

  // ---------- menus ----------

  uiMove(audio, out, t) {
    const amp = envelope(audio, t, 0.001, 0.07, 0.035);
    const a = osc(audio, 'sine', 1500, t);
    a.connect(amp).connect(out);
    play(a, t, 0.04);
    return 0.05;
  },

  uiConfirm(audio, out, t) {
    [880, 1320].forEach((freq, i) => {
      const at = t + i * 0.05;
      const amp = envelope(audio, at, 0.002, 0.13, 0.08);
      const a = osc(audio, 'triangle', freq, at);
      a.connect(amp).connect(out);
      play(a, at, 0.1);
    });
    return 0.18;
  },

  uiBack(audio, out, t) {
    [990, 660].forEach((freq, i) => {
      const at = t + i * 0.05;
      const amp = envelope(audio, at, 0.002, 0.11, 0.08);
      const a = osc(audio, 'triangle', freq, at);
      a.connect(amp).connect(out);
      play(a, at, 0.1);
    });
    return 0.18;
  },

  // Compra feita: "tlim-tlim" de caixa.
  purchase(audio, out, t) {
    [[988, 0], [1319, 0.09], [1976, 0.18]].forEach(([freq, delay]) => {
      const at = t + delay;
      const amp = envelope(audio, at, 0.002, 0.16, 0.35);
      const a = osc(audio, 'square', freq, at);
      a.connect(filter(audio, 'lowpass', 4000)).connect(amp).connect(out);
      play(a, at, 0.4);
    });
    return 0.6;
  },

  // Operação negada (sem créditos...): "bzz" grave.
  error(audio, out, t) {
    const amp = envelope(audio, t, 0.005, 0.18, 0.25);
    const a = osc(audio, 'sawtooth', 140, t);
    const b = osc(audio, 'sawtooth', 147, t);
    const lp = filter(audio, 'lowpass', 900);
    a.connect(lp);
    b.connect(lp);
    lp.connect(amp).connect(out);
    play(a, t, 0.28);
    play(b, t, 0.28);
    return 0.3;
  },

  // ---------- sons contínuos ----------

  // Motor da nave do jogador: ronco grave (dois osciladores levemente
  // desafinados) + chiado de exaustão. set(thrust 0..1, boosting).
  engineLoop(audio, destination) {
    const ctx = audio.ctx;
    const out = ctx.createGain();
    out.gain.value = 0;
    out.connect(destination);
    const lp = filter(audio, 'lowpass', 400, 1.5);
    lp.connect(out);
    const a = osc(audio, 'sawtooth', 50, ctx.currentTime);
    const b = osc(audio, 'sawtooth', 50.7, ctx.currentTime);
    a.connect(lp);
    b.connect(lp);
    const exhaust = ctx.createBufferSource();
    exhaust.buffer = audio.noiseBuffer;
    exhaust.loop = true;
    const exhaustFilter = filter(audio, 'bandpass', 500, 0.8);
    const exhaustGain = ctx.createGain();
    exhaustGain.gain.value = 0.3;
    exhaust.connect(exhaustFilter).connect(exhaustGain).connect(out);
    a.start();
    b.start();
    exhaust.start();
    let muted = false;
    let level = 0.11;
    return {
      set(thrust, boosting) {
        const t = ctx.currentTime;
        const pitch = 42 + thrust * 38 + (boosting ? 18 : 0);
        a.frequency.setTargetAtTime(pitch, t, 0.15);
        b.frequency.setTargetAtTime(pitch * 1.013, t, 0.15);
        lp.frequency.setTargetAtTime(250 + thrust * 700 + (boosting ? 900 : 0), t, 0.15);
        exhaustFilter.frequency.setTargetAtTime(400 + thrust * 900 + (boosting ? 1400 : 0), t, 0.15);
        exhaustGain.gain.setTargetAtTime(0.2 + thrust * 0.25 + (boosting ? 0.45 : 0), t, 0.15);
        level = 0.07 + thrust * 0.06 + (boosting ? 0.06 : 0);
        if (!muted) out.gain.setTargetAtTime(level, t, 0.1);
      },
      mute(on) {
        muted = on;
        out.gain.setTargetAtTime(on ? 0 : level, ctx.currentTime, 0.05);
      },
      dispose() {
        out.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
        setTimeout(() => {
          a.stop();
          b.stop();
          exhaust.stop();
          out.disconnect();
        }, 300);
      },
    };
  },

  // Trava do teleguiado completa: tom agudo contínuo, pulsando.
  // set(on).
  lockLoop(audio, destination) {
    const ctx = audio.ctx;
    const out = ctx.createGain();
    out.gain.value = 0;
    out.connect(destination);
    const tone = osc(audio, 'square', 1320, ctx.currentTime);
    const pulse = ctx.createGain();
    pulse.gain.value = 0.5;
    const lfo = osc(audio, 'square', 12, ctx.currentTime);
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.5;
    lfo.connect(lfoGain).connect(pulse.gain);
    tone.connect(filter(audio, 'lowpass', 3000)).connect(pulse).connect(out);
    tone.start();
    lfo.start();
    let on = false;
    let muted = false;
    const apply = () => out.gain.setTargetAtTime(on && !muted ? 0.07 : 0, ctx.currentTime, 0.02);
    return {
      set(value) {
        if (value === on) return;
        on = value;
        apply();
      },
      mute(value) {
        muted = value;
        apply();
      },
      dispose() {
        out.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
        setTimeout(() => {
          tone.stop();
          lfo.stop();
          out.disconnect();
        }, 200);
      },
    };
  },

  // Laser de mineração ligado: zumbido elétrico com chiado. set(on, heat).
  miningLoop(audio, destination) {
    const ctx = audio.ctx;
    const out = ctx.createGain();
    out.gain.value = 0;
    out.connect(destination);
    const a = osc(audio, 'sawtooth', 220, ctx.currentTime);
    const b = osc(audio, 'square', 331, ctx.currentTime);
    const lp = filter(audio, 'lowpass', 1600, 2);
    const bGain = ctx.createGain();
    bGain.gain.value = 0.3;
    a.connect(lp);
    b.connect(bGain).connect(lp);
    const wobble = osc(audio, 'sine', 9, ctx.currentTime);
    const wobbleGain = ctx.createGain();
    wobbleGain.gain.value = 300;
    wobble.connect(wobbleGain).connect(lp.frequency);
    lp.connect(out);
    const fizz = ctx.createBufferSource();
    fizz.buffer = audio.noiseBuffer;
    fizz.loop = true;
    const fizzGain = ctx.createGain();
    fizzGain.gain.value = 0.25;
    fizz.connect(filter(audio, 'highpass', 5000)).connect(fizzGain).connect(out);
    a.start();
    b.start();
    wobble.start();
    fizz.start();
    let on = false;
    let muted = false;
    return {
      set(value, heat = 0) {
        const t = ctx.currentTime;
        // Esquentando, o zumbido sobe (aviso sonoro antes de travar).
        a.frequency.setTargetAtTime(220 + heat * 1.6, t, 0.1);
        b.frequency.setTargetAtTime(331 + heat * 2.4, t, 0.1);
        if (value !== on) {
          on = value;
          out.gain.setTargetAtTime(on && !muted ? 0.09 : 0, t, 0.03);
        }
      },
      mute(value) {
        muted = value;
        out.gain.setTargetAtTime(on && !muted ? 0.09 : 0, ctx.currentTime, 0.03);
      },
      dispose() {
        out.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
        setTimeout(() => {
          a.stop();
          b.stop();
          wobble.stop();
          fizz.stop();
          out.disconnect();
        }, 200);
      },
    };
  },
};
