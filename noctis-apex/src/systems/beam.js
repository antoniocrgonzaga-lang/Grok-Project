import * as THREE from 'three';
import { applyDamage } from './damage.js';
import { findSockets } from '../assets/AssetRegistry.js';

// =====================================================================
//  beam.js — FEIXE contínuo da boca do nariz (Plasma Mk2 do CV-ACE-01).
//
//  Pedido do usuário: segurando o tiro, a nave dispara o plasma normal;
//  ao SOLTAR, a "boca" do nariz lança um laser constante por ~3 s, com
//  dano concentrado e área grande (nave avançada).
//
//  Regras (campo beam da arma em parts.js):
//   - Segurar o tiro CARREGA o feixe (chargeTime s; a boca acende aos
//     poucos). Soltar antes de carregar não dispara nada — assim tiros
//     curtos no mouse/teclado não gastam o feixe sem querer.
//   - Soltar carregado: feixe por `duration` s, reto pelo nariz, até
//     `range` m. Para na primeira nave inimiga, rocha ou chão no caminho.
//     Acerta quem passar a até `width` m da linha (feixe "grosso").
//   - Dano em pulsos de 0,1 s (dps × 0,1): os eventos de acerto saem no
//     mesmo ritmo de uma arma comum, não 60 por segundo. Cada pulso trava
//     a recarga do escudo do alvo por 1 s.
//   - Depois do feixe, `cooldown` s até poder carregar de novo.
//   - Só o jogador usa (os inimigos não têm a arma).
// =====================================================================

const TICK = 0.1; // intervalo entre os pulsos de dano (s)
const TERRAIN_STEP = 15; // de quantos em quantos metros olhar o chão

const _origin = new THREE.Vector3();
const _direction = new THREE.Vector3();
const _toTarget = new THREE.Vector3();
const _end = new THREE.Vector3();

export class BeamSystem {
  constructor(scene3d, bus) {
    this.scene3d = scene3d;
    this.bus = bus;
    this.visuals = [];
  }

  // Prepara o feixe de uma nave cuja arma primária tem o campo beam.
  attach(ship) {
    const def = ship.weapon && ship.weapon.beam;
    if (!def) return;
    // A boca: vazio beam_mouth no modelo/registro (não pode começar com
    // "muzzle", senão vira um cano da arma comum); senão, o meio dos
    // canhões do nariz.
    const mouth = findSockets(ship.visual, /^beam_mouth/i)[0] || null;
    ship.beam = {
      def,
      mouth,
      charge: 0, // segundos segurando o tiro
      active: false,
      timeLeft: 0,
      cooldown: 0,
      tick: 0,
      visual: this.createVisual(def.color),
    };
  }

  createVisual(colorHex) {
    const color = new THREE.Color(colorHex);
    // Cilindro aberto deitado no eixo -Z, de 0 a -1 (esticado pelo scale.z).
    const geometry = new THREE.CylinderGeometry(1, 1, 1, 14, 1, true);
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(0, 0, -0.5);
    const glow = new THREE.MeshBasicMaterial({
      color: color.clone().multiplyScalar(1.6),
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const core = new THREE.MeshBasicMaterial({
      // Miolo quase branco: cores acima de 1 brilham no bloom.
      color: color.clone().lerp(new THREE.Color(0xffffff), 0.6).multiplyScalar(2.2),
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const group = new THREE.Group();
    const outer = new THREE.Mesh(geometry, glow);
    const inner = new THREE.Mesh(geometry, core);
    group.add(outer, inner);
    // Brilho na boca (cresce enquanto carrega) e na ponta do feixe.
    const sphere = new THREE.SphereGeometry(1, 12, 8);
    const mouthGlow = new THREE.Mesh(sphere, glow);
    const endGlow = new THREE.Mesh(sphere, core);
    group.visible = false;
    mouthGlow.visible = false;
    this.scene3d.add(group, mouthGlow, endGlow);
    endGlow.visible = false;
    const visual = { group, outer, inner, mouthGlow, endGlow, geometry, sphere, materials: [glow, core] };
    this.visuals.push(visual);
    return visual;
  }

  // Um passo do feixe da nave. targets = tudo que leva tiro (naves e
  // estruturas); rocks e terrain podem ser null. Retorna 'charged'
  // (acabou de carregar), 'fired' (feixe saiu) ou null — para som e aviso.
  update(dt, ship, targets, rocks, terrain) {
    const b = ship.beam;
    if (!b) return null;
    const def = b.def;
    let event = null;
    b.cooldown = Math.max(0, b.cooldown - dt);

    if (!ship.alive) {
      b.active = false;
      b.charge = 0;
    } else if (b.active) {
      b.timeLeft -= dt;
      if (b.timeLeft <= 0) {
        b.active = false;
        b.cooldown = def.cooldown;
      }
    } else if (ship.controls.fire) {
      if (b.cooldown <= 0) {
        const wasCharged = b.charge >= def.chargeTime;
        b.charge = Math.min(def.chargeTime, b.charge + dt);
        if (!wasCharged && b.charge >= def.chargeTime) event = 'charged';
      }
    } else {
      // Soltou o tiro: carregado, dispara.
      if (b.charge >= def.chargeTime && b.cooldown <= 0) {
        b.active = true;
        b.timeLeft = def.duration;
        b.tick = 0;
        event = 'fired';
      }
      b.charge = 0;
    }

    this.mouthPosition(ship, _origin);
    ship.getForward(_direction);

    if (b.active) {
      const hit = this.trace(ship, _origin, _direction, def, targets, rocks, terrain);
      b.length = hit.distance;
      b.tick -= dt;
      if (b.tick <= 0) {
        b.tick += TICK;
        const damage = def.dps * TICK;
        _end.copy(_origin).addScaledVector(_direction, hit.distance);
        if (hit.target) {
          applyDamage(hit.target, damage, ship, this.bus, 'projectile');
          if (hit.target.disruptShield) hit.target.disruptShield(1);
          this.bus.emit('projectileImpact', { position: _end.clone(), color: def.color });
        } else if (hit.rock) {
          this.bus.emit('projectileImpact', { position: _end.clone(), color: def.color });
          this.bus.emit('rockHit', { rock: hit.rock, damage, source: ship, position: _end.clone() });
        } else if (hit.ground) {
          this.bus.emit('projectileImpact', { position: _end.clone(), color: def.color });
        }
      }
    }
    this.updateVisual(b, _origin, ship);
    return event;
  }

  // Posição da boca no mundo.
  mouthPosition(ship, out) {
    const b = ship.beam;
    if (b.mouth) return b.mouth.getWorldPosition(out);
    out.set(0, 0, 0);
    for (const muzzle of ship.muzzles) out.add(muzzle.getWorldPosition(_end));
    return out.divideScalar(Math.max(1, ship.muzzles.length));
  }

  // Até onde o feixe vai: primeira nave inimiga (a até width m da linha),
  // rocha ou chão. Retorna { distance, target?, rock?, ground? }.
  trace(ship, origin, direction, def, targets, rocks, terrain) {
    let best = { distance: def.range };
    for (const target of targets) {
      if (!target.alive || target.team === ship.team) continue;
      _toTarget.subVectors(target.position, origin);
      const along = _toTarget.dot(direction);
      if (along < 0 || along > best.distance + target.radius) continue;
      const sideSq = _toTarget.lengthSq() - along * along;
      const reach = target.radius + def.width;
      if (sideSq > reach * reach) continue;
      // O feixe termina no casco (ou no ponto mais perto, se pegou de raspão).
      const inside = target.radius * target.radius - sideSq;
      const distance = Math.max(0, inside > 0 ? along - Math.sqrt(inside) : along);
      if (distance < best.distance) best = { distance, target };
    }
    if (rocks) {
      for (const rock of rocks) {
        _toTarget.subVectors(rock.position, origin);
        const along = _toTarget.dot(direction);
        if (along < 0 || along > best.distance + rock.hitRadius) continue;
        const sideSq = _toTarget.lengthSq() - along * along;
        const inside = rock.hitRadius * rock.hitRadius - sideSq;
        if (inside < 0) continue;
        const distance = Math.max(0, along - Math.sqrt(inside));
        if (distance < best.distance) best = { distance, rock };
      }
    }
    if (terrain) {
      for (let d = TERRAIN_STEP; d < best.distance; d += TERRAIN_STEP) {
        const x = origin.x + direction.x * d;
        const y = origin.y + direction.y * d;
        const z = origin.z + direction.z * d;
        if (y < terrain.heightAt(x, z)) {
          best = { distance: d, ground: true };
          break;
        }
      }
    }
    return best;
  }

  updateVisual(b, origin, ship) {
    const v = b.visual;
    const now = performance.now() * 0.001;
    // Boca acendendo enquanto carrega (e acesa durante o feixe).
    const chargeFraction = b.active ? 1 : b.charge / b.def.chargeTime;
    v.mouthGlow.visible = chargeFraction > 0.02;
    if (v.mouthGlow.visible) {
      const pulse = chargeFraction >= 1 ? 1 + Math.sin(now * 30) * 0.15 : 1;
      v.mouthGlow.position.copy(origin);
      v.mouthGlow.scale.setScalar((0.3 + chargeFraction * 0.9) * pulse);
    }
    v.group.visible = b.active;
    v.endGlow.visible = b.active;
    if (!b.active) return;
    // Começa e termina "abrindo"/"fechando" (0,15 s) e tremula.
    const opening = Math.min(1, (b.def.duration - b.timeLeft) / 0.15, b.timeLeft / 0.15);
    const flicker = 0.85 + Math.random() * 0.3;
    const length = Math.max(0.1, b.length);
    v.group.position.copy(origin);
    v.group.quaternion.copy(ship.object3d.quaternion);
    v.outer.scale.set(1.5 * opening * flicker, 1.5 * opening * flicker, length);
    v.inner.scale.set(0.45 * opening, 0.45 * opening, length);
    v.endGlow.position.copy(origin).addScaledVector(_direction, length);
    v.endGlow.scale.setScalar(2.2 * opening * flicker);
  }

  dispose() {
    for (const v of this.visuals) {
      this.scene3d.remove(v.group, v.mouthGlow, v.endGlow);
      v.geometry.dispose();
      v.sphere.dispose();
      for (const material of v.materials) material.dispose();
    }
    this.visuals = [];
  }
}
