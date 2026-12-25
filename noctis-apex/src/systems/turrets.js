import { Vector3, Quaternion, Euler } from 'three';

// =====================================================================
//  turrets.js — torres de defesa da base (missão "Cerco ao Hangar").
//
//  As 4 torretas do modelo hangar_base.glb atiram nos atacantes. Cada
//  uma tem a cabeça (nó "Torreta_Cabeca_*", mantida SEPARADA no registro
//  de assets com a opção keepSeparate) que gira de verdade em direção
//  ao alvo, com dois canos que se revezam.
//
//  Tudo que se ajusta (alcance, dano, cadência, precisão) fica em
//  data/structures.js, no campo "turrets" da estrutura.
//
//  Os tiros reutilizam o POOL de projéteis do WeaponSystem (nenhum mesh
//  novo por tiro). O "dono" do tiro é um falso piloto do time do
//  jogador ({ isTurret: true }): assim o tiro acerta só inimigos, o som
//  e o clarão saem do cano, e o abate é creditado à torreta (MissionScene
//  conta em stats.turretKills, separado dos abates do jogador).
// =====================================================================

const _target = new Vector3();
const _aim = new Vector3();
const _dir = new Vector3();
const _muzzle = new Vector3();
const _offset = new Vector3();
const _from = new Vector3();
const _sample = new Vector3();
const _quat = new Quaternion();
const _euler = new Euler(0, 0, 0, 'YXZ');
const _forwardZ = new Vector3(0, 0, 1);

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export class TurretSystem {
  // structure -> Structure (a base); config -> def.turrets de structures.js;
  // terrain   -> { heightAt } ou null (linha de visão)
  constructor({ structure, config, weapons, bus, effects, terrain }) {
    this.structure = structure;
    this.config = config;
    this.weapons = weapons;
    this.bus = bus;
    this.effects = effects;
    this.terrain = terrain;
    this.weapon = config.weapon;
    this.turrets = [];

    const pivotOffset = new Vector3(...config.pivotOffset);
    const muzzles = config.muzzles.map((m) => new Vector3(...m));
    let index = 0;
    structure.object3d.traverse((obj) => {
      if (!config.heads.includes(obj.name)) return;
      const restPosition = obj.position.clone();
      const turret = {
        head: obj,
        restPosition,
        restQuaternion: obj.quaternion.clone(),
        // pivô (eixo de giro) em coordenadas locais da estrutura
        pivot: restPosition.clone().add(pivotOffset),
        headOffset: pivotOffset.clone().negate(), // do pivô ao centro da malha
        muzzles,
        yaw: 0,
        pitch: 0.12,
        cooldown: Math.random() * 0.5,
        retarget: (index * 0.13) % config.retargetEvery,
        target: null,
        barrel: 0,
        // "piloto" falso dono dos tiros (ver topo do arquivo)
        owner: {
          isTurret: true,
          alive: true,
          name: 'Torreta',
          team: 'player',
          weapon: config.weapon,
          position: new Vector3(),
          velocity: new Vector3(),
        },
      };
      this.turrets.push(turret);
      index++;
      this.applyPose(turret);
    });
    this.shots = 0;
  }

  // Posição de mundo do pivô.
  pivotWorld(turret, out) {
    return out.copy(turret.pivot).add(this.structure.position);
  }

  applyPose(turret) {
    _euler.set(-turret.pitch, turret.yaw, 0);
    _quat.setFromEuler(_euler); // gira o "+Z" para a direção de mira
    turret.aimQuaternion = (turret.aimQuaternion || new Quaternion()).copy(_quat);
    // O nó da cabeça tem o cano para o -Z local (rotação de 180° no arquivo).
    turret.head.quaternion.copy(_quat).multiply(turret.restQuaternion);
    // A malha fica deslocada do pivô; gira em volta do pivô, não do centro dela.
    _offset.copy(turret.headOffset).applyQuaternion(_quat);
    turret.head.position.copy(turret.pivot).add(_offset);
  }

  hasLineOfSight(from, to) {
    if (!this.terrain) return true;
    for (let k = 1; k <= 8; k++) {
      _sample.lerpVectors(from, to, k / 9);
      if (_sample.y < this.terrain.heightAt(_sample.x, _sample.z) + 2) return false;
    }
    return true;
  }

  chooseTarget(turret, enemies) {
    const range = this.config.range;
    this.pivotWorld(turret, _from);
    _from.y += 2;
    let best = null;
    let bestDistance = range;
    for (const enemy of enemies) {
      if (!enemy.alive) continue;
      const d = enemy.position.distanceTo(_from);
      if (d >= bestDistance) continue;
      if (!this.hasLineOfSight(_from, enemy.position)) continue;
      best = enemy;
      bestDistance = d;
    }
    return best;
  }

  update(dt, enemies) {
    // Base destruída: as torres calam.
    if (!this.structure.alive) return;
    const config = this.config;
    for (const turret of this.turrets) {
      turret.cooldown -= dt;
      turret.retarget -= dt;
      if (turret.retarget <= 0) {
        turret.retarget = config.retargetEvery;
        turret.target = this.chooseTarget(turret, enemies);
      }
      if (turret.target && (!turret.target.alive || this.pivotWorld(turret, _from).distanceTo(turret.target.position) > config.range * 1.05)) {
        turret.target = null;
      }
      const target = turret.target;
      if (!target) continue;

      // Ponto de mira: onde o alvo estará (antecipação parcial, leadSkill).
      this.pivotWorld(turret, _from);
      const distance = _from.distanceTo(target.position);
      const time = distance / this.weapon.projectileSpeed;
      _aim.copy(target.position).addScaledVector(target.velocity, time * config.leadSkill);
      _dir.subVectors(_aim, _from);
      const flat = Math.hypot(_dir.x, _dir.z);
      const wantedYaw = Math.atan2(_dir.x, _dir.z);
      const wantedPitch = Math.min(config.maxPitch, Math.max(config.minPitch, Math.atan2(_dir.y, flat)));
      const yawError = wrapAngle(wantedYaw - turret.yaw);
      const pitchError = wantedPitch - turret.pitch;
      const step = config.turnRate * dt;
      turret.yaw = wrapAngle(turret.yaw + Math.max(-step, Math.min(step, yawError)));
      turret.pitch += Math.max(-step, Math.min(step, pitchError));
      this.applyPose(turret);

      if (turret.cooldown <= 0 && Math.abs(yawError) < config.aimTolerance && Math.abs(pitchError) < config.aimTolerance) {
        this.fire(turret);
        turret.cooldown = 1 / this.weapon.fireRate;
      }
    }
  }

  fire(turret) {
    const owner = turret.owner;
    const muzzle = turret.muzzles[turret.barrel % turret.muzzles.length];
    turret.barrel++;
    // posição do cano em coordenadas de mundo
    _muzzle.copy(muzzle).applyQuaternion(turret.aimQuaternion).add(turret.pivot).add(this.structure.position);
    owner.position.copy(_muzzle);

    const projectile = this.weapons.obtain(this.weapon);
    projectile.mesh.position.copy(_muzzle);
    // Direção real do cano + um pouco de imprecisão (cone de dispersão).
    _dir.copy(_forwardZ).applyQuaternion(turret.aimQuaternion);
    const spread = this.config.spread;
    _dir.x += (Math.random() - 0.5) * 2 * spread;
    _dir.y += (Math.random() - 0.5) * 2 * spread;
    _dir.z += (Math.random() - 0.5) * 2 * spread;
    _dir.normalize();
    projectile.velocity.copy(_dir).multiplyScalar(this.weapon.projectileSpeed);
    projectile.mesh.quaternion.setFromUnitVectors(_forwardZ, _dir);
    projectile.owner = owner;
    projectile.damage = this.weapon.damage;
    projectile.hitRadius = this.weapon.hitRadius || 0;
    projectile.shieldDisrupt = 0;
    projectile.color = this.weapon.color;
    projectile.life = this.weapon.range / this.weapon.projectileSpeed;
    this.shots++;
    // som (FlightScene.listenToFlightEvents toca no cano) e clarão
    this.bus.emit('shotFired', { ship: owner });
    if (this.effects) this.effects.spark(_muzzle, this.weapon.color);
  }
}
