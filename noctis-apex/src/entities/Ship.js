import * as THREE from 'three';
import { findWeaponSockets } from '../assets/AssetRegistry.js';
import { attachEngineGlows } from './engineGlow.js';
import { createLockState } from '../systems/targeting.js';

// =====================================================================
//  Ship — qualquer nave em voo: a do jogador e as inimigas.
//
//  A ideia central: toda nave tem um objeto "controls" (arfagem, guinada,
//  rolagem, acelerador, boost, tiro). Para o jogador, quem preenche é o
//  input; para inimigos, é a IA. O sistema de voo e o de armas só leem
//  "controls" — não sabem (nem precisam saber) quem está pilotando.
// =====================================================================

const _forward = new THREE.Vector3();

export class Ship {
  constructor({ name, model, stats, weapon, secondary = null, dualFire = false, aimAssist = false, radius, team, isAce = false }) {
    this.name = name;
    this.team = team; // 'player' ou 'enemy'
    this.isAce = isAce;
    this.stats = stats; // atributos (ver ships.js / enemies.js)
    this.weapon = weapon; // dado da arma primária (ver parts.js)
    // Arma secundária (parts.js): o laser teleguiado (ou null).
    this.secondary = secondary;
    this.missile = secondary && secondary.type === 'missile' ? secondary : null;
    // Disparo Duplo (peça do encaixe 'fireMod'): os dois canhões do nariz
    // atiram juntos (ver weapons.js).
    this.dualFire = dualFire;
    // Assistência de mira (peça 'aim_assist'): a cena escolhe a cada quadro
    // o inimigo perto da mira (assistTarget) e weapons.js mira nele.
    this.aimAssist = aimAssist;
    this.assistTarget = null;
    this.radius = radius; // esfera de colisão

    // object3d é a "raiz" que se move e gira. O modelo fica dentro de
    // "visual", que inclina sozinho nas curvas (efeito puramente visual,
    // não afeta o voo).
    this.object3d = new THREE.Group();
    this.visual = new THREE.Group();
    this.visual.add(model);
    this.object3d.add(this.visual);

    this.engines = attachEngineGlows(model);
    // Canos: o par "primary" (nariz) dispara a arma primária. O par
    // "dual" (asas) lança o laser teleguiado.
    const weaponSockets = findWeaponSockets(model);
    this.muzzles = weaponSockets.primary;
    this.dualMuzzles = weaponSockets.dual;
    if (this.muzzles.length === 0) this.muzzles = this.dualMuzzles;
    if (this.muzzles.length === 0) {
      // Modelo sem canos definidos: atira do nariz.
      const nose = new THREE.Object3D();
      nose.position.set(0, 0, -4);
      model.add(nose);
      this.muzzles.push(nose);
    }
    this.muzzleIndex = 0; // alterna entre os canos a cada tiro

    // Estado de combate.
    this.maxHull = stats.hull;
    this.maxShield = stats.shield;
    this.maxEnergy = stats.energy;
    this.hull = stats.hull;
    this.shield = stats.shield;
    this.energy = stats.energy;
    this.timeSinceDamage = 999;
    this.justHit = false; // a IA usa para decidir se desvia
    this.alive = true;
    this.fireCooldown = 0;

    // Estado de voo.
    this.velocity = new THREE.Vector3();
    this.speed = stats.cruiseSpeed;
    this.boosting = false;

    this.controls = { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false, fire: false };

    // Cargas do laser teleguiado: uma por canhão lateral. "reload" é o
    // tempo que falta para a carga voltar (0 = pronta). Cada carga
    // recarrega sozinha depois de usada.
    this.missileSlots = [];
    for (let i = 0; i < (this.missile ? this.missile.ammo : 0); i++) {
      this.missileSlots.push({ reload: 0 });
    }

    this.target = null; // alvo acompanhado (jogador) ou perseguido (IA)
    this.lock = createLockState(); // trava do laser teleguiado (targeting.js)
    this.brain = null; // estado da IA (só inimigos; ver ai.js)
  }

  get position() {
    return this.object3d.position;
  }

  get quaternion() {
    return this.object3d.quaternion;
  }

  // Direção para onde o nariz aponta (-Z local convertido para o mundo).
  getForward(out = _forward) {
    return out.set(0, 0, -1).applyQuaternion(this.object3d.quaternion);
  }

  // Aplica dano: o escudo absorve primeiro, o resto vai para o casco.
  // Retorna quanto foi para cada um (o HUD e as estatísticas usam).
  takeDamage(amount) {
    if (!this.alive) return { shieldDamage: 0, hullDamage: 0, killed: false };
    this.timeSinceDamage = 0;
    this.justHit = true;
    const shieldDamage = Math.min(this.shield, amount);
    this.shield -= shieldDamage;
    const hullDamage = Math.min(this.hull, amount - shieldDamage);
    this.hull -= hullDamage;
    const killed = this.hull <= 0;
    if (killed) this.alive = false;
    return { shieldDamage, hullDamage, killed };
  }

  // Escudo desestabilizado (tiro de plasma): não regenera por "seconds".
  // Sem isso, acertos espaçados de uma arma lenta nunca passavam do escudo
  // de um ás, que voltava inteiro entre um acerto e outro.
  disruptShield(seconds) {
    this.shieldLockout = Math.max(this.shieldLockout || 0, seconds);
  }

  // Regeneração e temporizadores. Chamado uma vez por quadro.
  updateTimers(dt) {
    this.timeSinceDamage += dt;
    if (this.shieldLockout > 0) this.shieldLockout -= dt;
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    for (const slot of this.missileSlots) slot.reload = Math.max(0, slot.reload - dt);

    // O escudo só volta depois de um tempo sem levar dano: isso
    // recompensa recuar e quebrar a linha de tiro do inimigo.
    if (this.timeSinceDamage > this.stats.shieldRegenDelay && !(this.shieldLockout > 0)) {
      this.shield = Math.min(this.maxShield, this.shield + this.stats.shieldRegen * dt);
    }
    // Energia regenera sempre, exceto durante o boost (que a consome).
    if (!this.boosting) {
      this.energy = Math.min(this.maxEnergy, this.energy + this.stats.energyRegen * dt);
    }
  }
}
