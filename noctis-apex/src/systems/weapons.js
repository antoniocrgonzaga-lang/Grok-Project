import * as THREE from 'three';
import { segmentHitsSphere } from './collision.js';
import { applyDamage } from './damage.js';
import { interceptDirection } from './aimAssist.js';

// =====================================================================
//  weapons.js — disparo e projéteis.
//
//  POOL de projéteis: em vez de criar um Mesh novo a cada tiro e jogar
//  fora quando ele some (o que gera "lixo" e engasgos do coletor de lixo
//  do JavaScript), guardamos os projéteis inativos e reaproveitamos.
//  Todos ficam dentro da cena (invisíveis quando inativos), então o
//  dispose da cena os libera no fim da missão.
//
//  Eventos emitidos no bus da cena:
//    'shotFired' { ship }                       -> estatística de precisão
//    'shipHit' / 'shipDestroyed'                -> via damage.js
//    'projectileImpact' { position, color }     -> faíscas (effects.js)
// =====================================================================

const _forward = new THREE.Vector3();
const _previous = new THREE.Vector3();
const _zAxis = new THREE.Vector3(0, 0, 1);

export class WeaponSystem {
  constructor(scene3d, bus) {
    this.scene3d = scene3d;
    this.bus = bus;
    this.active = []; // projéteis voando
    this.pool = []; // projéteis guardados para reuso
    // Uma geometria só para todos os projéteis (cubo esticado no update).
    this.geometry = new THREE.BoxGeometry(1, 1, 1);
    this.materials = new Map(); // cor -> material (reaproveitado)
  }

  // Tenta disparar a arma primária da nave. Respeita cadência e energia.
  // Normal: os canhões do nariz se revezam (esquerdo, direito...).
  // DISPARO DUPLO (peça do encaixe 'fireMod'): os dois canhões do nariz
  // atiram juntos, com a mesma arma — dobro de dano e de energia. Sem
  // energia para os dois, sai um tiro só.
  tryFire(ship) {
    const weapon = ship.weapon;
    if (!weapon || ship.fireCooldown > 0 || ship.energy < weapon.energyCost) return;
    ship.energy -= weapon.energyCost;
    ship.fireCooldown = 1 / weapon.fireRate;

    // Salva simultânea (ex.: os 16 canhões laterais da Noctis Imperator):
    // todos os canos disparam juntos, pagando a energia e o som uma vez.
    if (weapon.salvoAll) {
      for (let i = 0; i < ship.muzzles.length; i++) {
        this.spawnShot(ship, ship.muzzles[i], weapon, i === 0);
      }
      return;
    }

    const muzzle = ship.muzzles[ship.muzzleIndex % ship.muzzles.length];
    ship.muzzleIndex++;
    this.spawnShot(ship, muzzle, weapon);

    if (ship.dualFire && ship.energy >= weapon.energyCost) {
      // O outro canhão do nariz (se a nave só tiver um, um das asas).
      const other =
        ship.muzzles.length > 1
          ? ship.muzzles[ship.muzzleIndex % ship.muzzles.length]
          : ship.dualMuzzles[0] || muzzle;
      ship.muzzleIndex++;
      ship.energy -= weapon.energyCost;
      this.spawnShot(ship, other, weapon);
    }
  }

  // Cria um projétil saindo de um cano, na direção do nariz da nave.
  spawnShot(ship, muzzle, weapon, emitEvent = true) {
    const projectile = this.obtain(weapon);
    muzzle.getWorldPosition(projectile.mesh.position);
    ship.getForward(_forward);
    // Assistência de mira: com um inimigo perto do centro da mira (a cena
    // escolheu em ship.assistTarget), o tiro sai do cano já na direção do
    // ponto de interceptação, em vez de reto pelo nariz.
    const target = ship.assistTarget;
    if (target && target.alive) {
      interceptDirection(projectile.mesh.position, ship.velocity, weapon.projectileSpeed, target, _forward);
    }
    // O tiro herda a velocidade da nave: atirando enquanto voa rápido,
    // o projétil não "fica para trás".
    projectile.velocity.copy(_forward).multiplyScalar(weapon.projectileSpeed).add(ship.velocity);
    projectile.mesh.quaternion.setFromUnitVectors(_zAxis, _forward);
    projectile.owner = ship;
    projectile.damage = weapon.damage;
    projectile.hitRadius = weapon.hitRadius || 0;
    projectile.shieldDisrupt = weapon.shieldDisrupt || 0;
    projectile.color = weapon.color;
    projectile.life = weapon.range / weapon.projectileSpeed;

    if (emitEvent) this.bus.emit('shotFired', { ship });
  }

  // ships   -> tudo que pode levar tiro (naves e estruturas)
  // terrain -> chão da atmosfera ({ heightAt }) ou null no espaço
  // rocks   -> asteroides (asteroids.js) ou null: param QUALQUER tiro (dão
  //            cobertura); quem decide se a rocha leva dano é a cena, pelo
  //            evento 'rockHit' { rock, damage, source, position }
  update(dt, ships, terrain = null, rocks = null) {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const p = this.active[i];
      _previous.copy(p.mesh.position);
      p.mesh.position.addScaledVector(p.velocity, dt);
      p.life -= dt;

      // Tiro que entra no chão some com uma faísca.
      const position = p.mesh.position;
      if (terrain && position.y < terrain.heightAt(position.x, position.z)) {
        this.bus.emit('projectileImpact', { position: position.clone(), color: p.color });
        this.release(i);
        continue;
      }

      let hit = false;
      for (const ship of ships) {
        // Não acerta a si mesmo nem o próprio time.
        if (!ship.alive || ship.team === p.owner.team) continue;
        // hitRadius (bola de plasma larga) aumenta a esfera de acerto só
        // contra naves/estruturas; contra rochas o tiro continua fino.
        if (segmentHitsSphere(_previous, p.mesh.position, ship.position, ship.radius + p.hitRadius)) {
          applyDamage(ship, p.damage, p.owner, this.bus, 'projectile');
          if (p.shieldDisrupt && ship.disruptShield) ship.disruptShield(p.shieldDisrupt);
          // Acerto "de raspão": a faísca aparece no casco (lado de onde o
          // tiro veio), não no ar a metros da nave — senão parece que errou.
          const impact = p.hitRadius > 0
            ? _previous.clone().sub(ship.position).setLength(ship.radius * 0.8).add(ship.position)
            : p.mesh.position.clone();
          this.bus.emit('projectileImpact', { position: impact, color: p.color });
          hit = true;
          break;
        }
      }

      if (!hit && rocks) {
        for (const rock of rocks) {
          if (!segmentHitsSphere(_previous, position, rock.position, rock.hitRadius)) continue;
          // Faísca na superfície, do lado de onde o tiro veio.
          const impact = _previous.clone().sub(rock.position).setLength(rock.hitRadius).add(rock.position);
          this.bus.emit('projectileImpact', { position: impact, color: p.color });
          this.bus.emit('rockHit', { rock, damage: p.damage, source: p.owner, position: impact });
          hit = true;
          break;
        }
      }

      if (hit || p.life <= 0) {
        this.release(i);
      }
    }
  }

  // Pega um projétil do pool (ou cria um se o pool estiver vazio).
  obtain(weapon) {
    let projectile = this.pool.pop();
    if (!projectile) {
      const mesh = new THREE.Mesh(this.geometry);
      this.scene3d.add(mesh);
      projectile = { mesh, velocity: new THREE.Vector3(), owner: null, damage: 0, hitRadius: 0, shieldDisrupt: 0, life: 0, color: 0 };
    }
    const mesh = projectile.mesh;
    mesh.material = this.getMaterial(weapon.color);
    // Comprimento proporcional à velocidade: tiros rápidos parecem
    // "riscos" de luz, o que ajuda a ler a direção do disparo.
    mesh.scale.set(weapon.size, weapon.size, Math.min(14, weapon.projectileSpeed * 0.022));
    mesh.visible = true;
    this.active.push(projectile);
    return projectile;
  }

  release(index) {
    const projectile = this.active[index];
    projectile.mesh.visible = false;
    // Remoção rápida: troca com o último e tira o último (a ordem da
    // lista não importa, e isso evita deslocar o array inteiro).
    this.active[index] = this.active[this.active.length - 1];
    this.active.pop();
    this.pool.push(projectile);
  }

  getMaterial(color) {
    if (!this.materials.has(color)) {
      // Cor multiplicada por 4: passa do limiar do bloom e brilha.
      const material = new THREE.MeshBasicMaterial({
        color: new THREE.Color(color).multiplyScalar(4),
      });
      this.materials.set(color, material);
    }
    return this.materials.get(color);
  }
}
