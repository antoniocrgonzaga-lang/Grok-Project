import * as THREE from 'three';
import { segmentHitsSphere } from './collision.js';
import { applyDamage } from './damage.js';
import { SingularitySystem } from './singularity.js';

// =====================================================================
//  missiles.js — o laser teleguiado "Fox 2" (arma secundária).
//
//  Visual: um raio de plasma (núcleo brilhante esticado na direção do
//  voo) com um rastro de luz. Mecânica: a de um míssil guiado por calor.
//
//  Guiagem por "perseguição antecipada": a cada quadro o raio mira onde
//  o alvo VAI estar (posição + velocidade × tempo até o encontro) e gira
//  na direção disso, no máximo turnRate rad/s. Como o giro é limitado,
//  uma curva forte do alvo na hora certa faz o raio passar direto. Se o
//  alvo sair do "campo de visão" do raio (seekerCone), ele perde o alvo
//  e segue reto até se apagar — o alvo despistou.
//
//  Eventos no bus da cena:
//    'missileLaunched' { missile }   -> a IA do alvo pode tentar desviar
//    'shipHit' / 'shipDestroyed'     -> via damage.js (kind: 'missile')
//
//  Explosão: ao acertar (ou bater numa rocha) o raio explode. Quem levou
//  o impacto direto sofre o dano cheio; outras naves inimigas dentro de
//  blastRadius levam parte do dano, menos quanto mais longe do centro.
//    'missileExploded' { position, radius, owner, damage } -> efeitos e rochas
//    'rockHit' { rock, damage, source, position } -> acertou um asteroide
// =====================================================================

const TRAIL_POINTS = 28; // quantos pontos o rastro guarda
const TRAIL_SPACING = 0.025; // segundos entre pontos do rastro
const TRAIL_FADE = 0.6; // segundos para o rastro sumir depois do fim

const _desired = new THREE.Vector3();
const _previous = new THREE.Vector3();
const _intercept = new THREE.Vector3();
const _targetQuat = new THREE.Quaternion();
const _forward = new THREE.Vector3();
const _zAxis = new THREE.Vector3(0, 0, -1);

export class MissileSystem {
  constructor(scene3d, bus, effects) {
    this.scene3d = scene3d;
    this.bus = bus;
    this.effects = effects;
    this.active = []; // raios voando (lido também pela IA)
    this.fading = []; // rastros sumindo depois do fim do raio
    // Recursos compartilhados entre todos os raios.
    this.coreGeometry = new THREE.SphereGeometry(0.45, 10, 8);
    this.glowGeometry = new THREE.SphereGeometry(1, 10, 8);
    this.materials = new Map(); // cor -> { core, glow }
    // Mini buracos negros do Fox 2 "Singularidade" (campo singularity).
    this.singularities = new SingularitySystem(scene3d, bus, effects);
  }

  // Dispara a partir de um cano (socket), em direção ao alvo travado.
  launch(owner, muzzle, target, def) {
    const group = new THREE.Group();
    const materials = this.getMaterials(def.color);
    const core = new THREE.Mesh(this.coreGeometry, materials.core);
    const glow = new THREE.Mesh(this.glowGeometry, materials.glow);
    // Esticado ao longo do eixo de voo (-Z): parece um raio, não uma bola.
    core.scale.set(1, 1, 3.2);
    glow.scale.set(1.1, 1.1, 4);
    group.add(core, glow);
    muzzle.getWorldPosition(group.position);
    group.quaternion.copy(owner.quaternion);
    this.scene3d.add(group);

    const missile = {
      def,
      owner,
      target,
      object3d: group,
      // Sai com a velocidade da nave + um empurrão inicial.
      speed: owner.velocity.length() + 40,
      velocity: new THREE.Vector3(),
      life: def.lifetime,
      trail: this.createTrail(group.position, def.color),
      trailTimer: 0,
    };
    missile.velocity.copy(owner.getForward(_forward)).multiplyScalar(missile.speed);
    this.active.push(missile);
    this.bus.emit('missileLaunched', { missile });
    return missile;
  }

  // ships = naves e estruturas; terrain = chão da atmosfera (ou null).
  update(dt, ships, obstacles, terrain = null) {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const m = this.active[i];
      const obj = m.object3d;
      m.life -= dt;
      m.speed = Math.min(m.def.speed, m.speed + m.def.acceleration * dt);

      // --- Guiagem ---
      if (m.target && m.target.alive) {
        _forward.copy(_zAxis).applyQuaternion(obj.quaternion);
        const toTarget = _desired.subVectors(m.target.position, obj.position);
        const distance = toTarget.length();
        // O "campo de visão" do raio é medido até o ALVO (não até o ponto
        // previsto): se o alvo sair dele, o raio foi despistado.
        const lostTarget = _forward.angleTo(toTarget) > m.def.seekerCone;
        // Ponto de encontro previsto: onde o alvo estará quando o raio
        // chegar. A conta usa a velocidade de cruzeiro do raio (e não a
        // atual, baixa no lançamento) e no máximo 2 s de antecipação —
        // senão o ponto previsto fica longe demais do alvo.
        const timeToHit = Math.min(2, distance / Math.max(m.def.speed * 0.8, m.speed));
        _intercept.copy(m.target.position).addScaledVector(m.target.velocity, timeToHit);
        _desired.subVectors(_intercept, obj.position).normalize();
        if (lostTarget) {
          m.target = null;
        } else {
          // Gira na direção desejada, no máximo turnRate por segundo.
          _targetQuat.setFromUnitVectors(_zAxis, _desired);
          obj.quaternion.rotateTowards(_targetQuat, m.def.turnRate * dt);
        }
      } else {
        m.target = null;
      }

      // --- Movimento ---
      _previous.copy(obj.position);
      _forward.copy(_zAxis).applyQuaternion(obj.quaternion);
      m.velocity.copy(_forward).multiplyScalar(m.speed);
      obj.position.addScaledVector(m.velocity, dt);
      this.updateTrail(m, dt);

      // --- Impacto ---
      // Testa o caminho do quadro inteiro (como os projéteis), contra
      // qualquer nave do outro time — não só o alvo.
      let hit = null;
      for (const ship of ships) {
        if (!ship.alive || ship.team === m.owner.team) continue;
        if (segmentHitsSphere(_previous, obj.position, ship.position, ship.radius + m.def.fuse)) {
          hit = ship;
          break;
        }
      }
      let hitRock = false;
      // O chão conta como rocha: o raio explode nele.
      if (!hit && terrain && obj.position.y < terrain.heightAt(obj.position.x, obj.position.z)) hitRock = true;
      if (!hit && !hitRock) {
        for (const rock of obstacles) {
          if (segmentHitsSphere(_previous, obj.position, rock.position, rock.hitRadius || rock.radius)) {
            hitRock = true;
            // Asteroide (asteroids.js): a cena decide se ele leva dano.
            if (rock.isRock) {
              this.bus.emit('rockHit', { rock, damage: m.def.damage, source: m.owner, position: obj.position.clone() });
            }
            break;
          }
        }
      }

      if (hit) {
        applyDamage(hit, m.def.damage, m.owner, this.bus, 'missile');
        this.blast(m, hit, ships);
        this.explode(i, m.def.blastRadius / 18, true);
      } else if (hitRock) {
        this.blast(m, null, ships);
        this.explode(i, m.def.blastRadius / 25, true);
      } else if (m.life <= 0) {
        if (m.def.shockwave || m.def.singularity) {
          // Ogiva nuclear (Mini-Nuke) SEMPRE detona, mesmo errando o alvo
          // ou sendo despistada: onda de choque e dano em área nos
          // inimigos em volta. Nunca fere o time de quem disparou.
          this.blast(m, null, ships);
          this.explode(i, m.def.blastRadius / 25, true);
        } else {
          this.explode(i, 0.3, false); // raio comum: apaga com um pequeno clarão
        }
      }
    }

    this.singularities.update(dt, ships);

    // Rastros que ficaram para trás vão sumindo.
    for (let i = this.fading.length - 1; i >= 0; i--) {
      const trail = this.fading[i];
      trail.fade -= dt;
      trail.line.material.opacity = Math.max(0, trail.fade / TRAIL_FADE);
      if (trail.fade <= 0) {
        this.scene3d.remove(trail.line);
        trail.line.geometry.dispose();
        trail.line.material.dispose();
        this.fading.splice(i, 1);
      }
    }
  }

  // Dano de área: naves inimigas perto do ponto da explosão (exceto a que
  // levou o impacto direto) levam até 60% do dano, caindo até zero na
  // borda do raio.
  blast(m, directHit, ships) {
    const radius = m.def.blastRadius || 0;
    if (radius <= 0) return;
    const center = m.object3d.position;
    for (const ship of ships) {
      if (ship === directHit || !ship.alive || ship.team === m.owner.team) continue;
      const distance = Math.max(0, ship.position.distanceTo(center) - ship.radius);
      if (distance >= radius) continue;
      const damage = m.def.damage * 0.6 * (1 - distance / radius);
      applyDamage(ship, damage, m.owner, this.bus, 'missile');
    }
  }

  // detonated = explodiu de verdade (acerto, rocha ou ogiva nuclear no
  // fim do tempo); false = um raio comum que se apagou sozinho.
  explode(index, scale, detonated) {
    const m = this.active[index];
    const position = m.object3d.position.clone();
    this.effects.explosion(position, scale, m.def.color);
    // Mini-nuke (e outras ogivas com shockwave): clarão branco e onda de
    // choque do tamanho do raio da explosão, sempre que detona.
    if (m.def.shockwave && detonated) this.effects.shockwave(position, m.def.blastRadius, m.def.color);
    // Singularidade: abre o mini buraco negro no ponto da detonação.
    if (m.def.singularity && detonated) this.singularities.spawn(position, m.owner, m.def.singularity);
    // owner/damage: a cena usa para a explosão também partir asteroides.
    this.bus.emit('missileExploded', {
      position,
      radius: detonated ? m.def.blastRadius || 0 : 0,
      owner: m.owner,
      damage: m.def.damage,
    });
    this.scene3d.remove(m.object3d);
    // O rastro continua no lugar e some aos poucos.
    m.trail.fade = TRAIL_FADE;
    this.fading.push(m.trail);
    this.active.splice(index, 1);
  }

  // ---------- rastro ----------

  // Linha com os últimos TRAIL_POINTS pontos por onde o raio passou. As
  // cores dos vértices vão do brilho (perto do raio) ao preto (no fim);
  // com mistura aditiva, preto = invisível, então o rastro "desbota".
  createTrail(start, color) {
    const positions = new Float32Array(TRAIL_POINTS * 3);
    const colors = new Float32Array(TRAIL_POINTS * 3);
    const base = new THREE.Color(color).multiplyScalar(2.5);
    for (let i = 0; i < TRAIL_POINTS; i++) {
      positions.set([start.x, start.y, start.z], i * 3);
      const t = 1 - i / (TRAIL_POINTS - 1); // 1 no início, 0 no fim
      colors.set([base.r * t, base.g * t, base.b * t], i * 3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const material = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const line = new THREE.Line(geometry, material);
    line.frustumCulled = false; // os pontos mudam todo quadro
    this.scene3d.add(line);
    return { line, fade: 0 };
  }

  updateTrail(m, dt) {
    const positions = m.trail.line.geometry.attributes.position.array;
    m.trailTimer -= dt;
    if (m.trailTimer <= 0) {
      // Empurra todos os pontos uma casa para trás (o último é descartado).
      positions.copyWithin(3, 0, (TRAIL_POINTS - 1) * 3);
      m.trailTimer = TRAIL_SPACING;
    }
    // O primeiro ponto sempre acompanha o raio.
    const p = m.object3d.position;
    positions[0] = p.x;
    positions[1] = p.y;
    positions[2] = p.z;
    m.trail.line.geometry.attributes.position.needsUpdate = true;
  }

  // Libera os recursos compartilhados (chamado no exit da cena; o que
  // ainda estiver na cena é liberado pelo dispose da própria cena).
  dispose() {
    this.singularities.dispose();
    this.coreGeometry.dispose();
    this.glowGeometry.dispose();
    for (const { core, glow } of this.materials.values()) {
      core.dispose();
      glow.dispose();
    }
    this.materials.clear();
  }

  getMaterials(color) {
    if (!this.materials.has(color)) {
      this.materials.set(color, {
        // Núcleo quase branco e muito acima de 1.0: brilho forte no bloom.
        core: new THREE.MeshBasicMaterial({
          color: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.5).multiplyScalar(5),
        }),
        // Halo colorido e translúcido em volta.
        glow: new THREE.MeshBasicMaterial({
          color: new THREE.Color(color).multiplyScalar(2),
          transparent: true,
          opacity: 0.35,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      });
    }
    return this.materials.get(color);
  }
}
