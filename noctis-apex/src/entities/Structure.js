import * as THREE from 'three';

// =====================================================================
//  Structure — estrutura parada que o jogador defende (estação, base).
//
//  Fala a mesma "língua" de uma nave para os sistemas de dano: tem
//  alive, team, radius, position, velocity, hull/shield e takeDamage().
//  Por isso os tiros (weapons.js), o teleguiado (missiles.js) e o
//  damage.js funcionam com ela sem nenhum caso especial. O que ela NÃO
//  tem é voo nem controles: fica fora da lista de naves da cena.
//
//  isStructure = true deixa a IA, o HUD e o objetivo reconhecê-la.
// =====================================================================

const _forward = new THREE.Vector3();

export class Structure {
  constructor({ name, model, stats, radius, team = 'player' }) {
    this.name = name;
    this.team = team;
    this.isStructure = true;
    this.isAce = false;
    this.stats = stats;
    this.radius = radius;
    this.object3d = new THREE.Group();
    this.object3d.add(model);
    this.velocity = new THREE.Vector3(); // parada (a IA mira sem antecipar)

    this.maxHull = stats.hull;
    this.maxShield = stats.shield;
    this.hull = stats.hull;
    this.shield = stats.shield;
    this.timeSinceDamage = 999;
    this.alive = true;
  }

  get position() {
    return this.object3d.position;
  }

  get quaternion() {
    return this.object3d.quaternion;
  }

  getForward(out = _forward) {
    return out.set(0, 0, -1).applyQuaternion(this.object3d.quaternion);
  }

  // Mesma regra das naves: o escudo absorve primeiro.
  takeDamage(amount) {
    if (!this.alive) return { shieldDamage: 0, hullDamage: 0, killed: false };
    this.timeSinceDamage = 0;
    const shieldDamage = Math.min(this.shield, amount);
    this.shield -= shieldDamage;
    const hullDamage = Math.min(this.hull, amount - shieldDamage);
    this.hull -= hullDamage;
    const killed = this.hull <= 0;
    if (killed) this.alive = false;
    return { shieldDamage, hullDamage, killed };
  }

  // O escudo volta depois de um tempo sem ataques: matar os atacantes
  // depressa dá um respiro à estrutura. O casco não regenera.
  update(dt) {
    this.timeSinceDamage += dt;
    if (this.alive && this.timeSinceDamage > this.stats.shieldRegenDelay) {
      this.shield = Math.min(this.maxShield, this.shield + this.stats.shieldRegen * dt);
    }
  }

  // Fração de vida total (escudo + casco), para o HUD e o pagamento.
  get healthFraction() {
    return (this.hull + this.shield) / (this.maxHull + this.maxShield);
  }
}
