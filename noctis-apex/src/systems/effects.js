import * as THREE from 'three';

// =====================================================================
//  effects.js — explosões e faíscas de impacto.
//
//  Explosão = clarão (esfera que cresce e some) + partículas (Points)
//  + estilhaços low-poly girando. Faísca = clarãozinho no ponto do tiro.
//  Quebra de asteroide = nuvem de poeira + cascalho de rocha voando.
//
//  Faíscas acontecem muitas vezes por segundo, então usam um pool fixo.
//  Explosões são raras (uma por nave destruída): criamos e liberamos a
//  geometria das partículas de cada uma, o que é barato nessa frequência.
// =====================================================================

const SPARK_POOL_SIZE = 40;

export class Effects {
  constructor(scene3d) {
    this.scene3d = scene3d;
    this.explosions = [];
    this.shockwaves = [];
    this.rockBursts = [];
    // Pontinho redondo e esfumaçado para a poeira (sem ele, os pontos
    // saem quadrados). Uma textura só, liberada com a cena.
    this.dustTexture = createSoftDotTexture();

    // Recursos compartilhados (criados uma vez).
    this.flashGeometry = new THREE.SphereGeometry(1, 12, 8);
    this.debrisGeometry = new THREE.TetrahedronGeometry(1, 0);
    this.debrisMaterial = new THREE.MeshStandardMaterial({ color: 0x3a3d44, flatShading: true });
    this.sparkGeometry = new THREE.SphereGeometry(1, 6, 4);

    // Pool de faíscas: cada uma com seu material (a opacidade é individual).
    this.sparks = [];
    for (let i = 0; i < SPARK_POOL_SIZE; i++) {
      const material = new THREE.MeshBasicMaterial({
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.sparkGeometry, material);
      mesh.visible = false;
      scene3d.add(mesh);
      this.sparks.push({ mesh, life: 0, maxLife: 0.18 });
    }
    this.nextSpark = 0;
  }

  spark(position, color) {
    // Reaproveita em rodízio: se todas estiverem em uso, a mais antiga
    // é reciclada (ninguém nota uma faísca sumindo um pouco antes).
    const spark = this.sparks[this.nextSpark];
    this.nextSpark = (this.nextSpark + 1) % this.sparks.length;
    spark.mesh.position.copy(position);
    spark.mesh.material.color.set(color).multiplyScalar(4);
    spark.mesh.material.opacity = 1;
    spark.mesh.scale.setScalar(1.2);
    spark.mesh.visible = true;
    spark.life = spark.maxLife;
  }

  // scale: 1 = caça comum; maior para naves grandes/ás.
  explosion(position, scale = 1, color = 0xffa040) {
    const group = new THREE.Group();
    group.position.copy(position);
    this.scene3d.add(group);

    // Clarão.
    const flashMaterial = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(5),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const flash = new THREE.Mesh(this.flashGeometry, flashMaterial);
    group.add(flash);

    // Partículas: posições começam no centro; velocidades aleatórias.
    const count = Math.round(60 * scale);
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const dir = randomDirection();
      const speed = (20 + Math.random() * 60) * scale;
      velocities[i * 3] = dir.x * speed;
      velocities[i * 3 + 1] = dir.y * speed;
      velocities[i * 3 + 2] = dir.z * speed;
    }
    const particleGeometry = new THREE.BufferGeometry();
    particleGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const particleMaterial = new THREE.PointsMaterial({
      color: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.3).multiplyScalar(3),
      size: 1.6 * scale,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const particles = new THREE.Points(particleGeometry, particleMaterial);
    group.add(particles);

    // Estilhaços.
    const debris = [];
    for (let i = 0; i < 6; i++) {
      const mesh = new THREE.Mesh(this.debrisGeometry, this.debrisMaterial);
      mesh.scale.setScalar((0.4 + Math.random() * 0.8) * scale);
      group.add(mesh);
      debris.push({
        mesh,
        velocity: randomDirection().multiplyScalar((10 + Math.random() * 25) * scale),
        spin: randomDirection().multiplyScalar(4),
      });
    }

    this.explosions.push({
      group, flash, particles, velocities, debris, scale,
      age: 0, duration: 1.6,
    });
  }

  // Onda de choque: uma esfera translúcida que cresce rápido até "radius"
  // e some, mais um clarão branco no centro. Usada pelo Mini-Nuke.
  shockwave(position, radius, color = 0xfff0a0) {
    const ringMaterial = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(2.5),
      transparent: true,
      opacity: 0.6,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const flashMaterial = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xffffff).multiplyScalar(8),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(this.flashGeometry, ringMaterial);
    const flash = new THREE.Mesh(this.flashGeometry, flashMaterial);
    ring.position.copy(position);
    flash.position.copy(position);
    this.scene3d.add(ring, flash);
    this.shockwaves.push({ ring, flash, radius, age: 0, duration: 0.9 });
  }

  // Asteroide se partindo: poeira que se espalha e some, e pedrinhas (a
  // própria geometria de rocha, bem pequena) voando e girando até
  // encolherem. Sem clarão: rocha não explode, esfarela.
  //   size     -> tamanho da rocha (mais poeira e pedras nas grandes)
  //   geometry/material -> os da rocha (cascalho com a mesma cara)
  //   dustColor -> cor da poeira
  rockBreak(position, size, { geometry, material, dustColor }) {
    const group = new THREE.Group();
    group.position.copy(position);
    this.scene3d.add(group);

    const count = Math.min(220, Math.round(50 + size * 8));
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const dir = randomDirection();
      const start = Math.random() * size * 0.6;
      const speed = size * (0.4 + Math.random() * 1.4) + 4;
      positions.set([dir.x * start, dir.y * start, dir.z * start], i * 3);
      velocities.set([dir.x * speed, dir.y * speed, dir.z * speed], i * 3);
    }
    const dustGeometry = new THREE.BufferGeometry();
    dustGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const dust = new THREE.Points(
      dustGeometry,
      new THREE.PointsMaterial({
        color: dustColor,
        map: this.dustTexture,
        size: Math.max(2, size * 0.35),
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      }),
    );
    group.add(dust);

    const fragments = [];
    const pieces = Math.min(18, Math.round(5 + size * 0.8));
    for (let i = 0; i < pieces; i++) {
      const mesh = new THREE.Mesh(geometry, material);
      const scale = size * (0.05 + Math.random() * 0.12);
      mesh.scale.setScalar(scale);
      mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      const dir = randomDirection();
      mesh.position.copy(dir).multiplyScalar(Math.random() * size * 0.5);
      group.add(mesh);
      fragments.push({
        mesh,
        scale,
        velocity: dir.multiplyScalar(size * (0.6 + Math.random() * 1.6) + 6),
        spin: randomDirection().multiplyScalar(2 + Math.random() * 4),
      });
    }

    this.rockBursts.push({ group, dust, velocities, fragments, age: 0, duration: 2.4 });
  }

  // Libera o que não está pendurado na cena (o dispose da cena não acha).
  dispose() {
    this.dustTexture.dispose();
  }

  update(dt) {
    for (let i = this.rockBursts.length - 1; i >= 0; i--) {
      const b = this.rockBursts[i];
      b.age += dt;
      const t = b.age / b.duration;
      // Poeira: espalha, freia e some.
      const positions = b.dust.geometry.attributes.position.array;
      const drag = Math.exp(-1.2 * dt);
      for (let k = 0; k < positions.length; k++) {
        b.velocities[k] *= drag;
        positions[k] += b.velocities[k] * dt;
      }
      b.dust.geometry.attributes.position.needsUpdate = true;
      b.dust.material.opacity = 0.85 * (1 - t);
      // Cascalho: voa girando e encolhe no fim (some sem "piscar").
      const shrink = t < 0.6 ? 1 : Math.max(0, 1 - (t - 0.6) / 0.4);
      for (const f of b.fragments) {
        f.mesh.position.addScaledVector(f.velocity, dt);
        f.mesh.rotation.x += f.spin.x * dt;
        f.mesh.rotation.y += f.spin.y * dt;
        f.mesh.scale.setScalar(f.scale * shrink);
      }
      if (t >= 1) {
        // Só a poeira é exclusiva; a geometria/material do cascalho são
        // os do campo de asteroides (liberados com a cena).
        this.scene3d.remove(b.group);
        b.dust.geometry.dispose();
        b.dust.material.dispose(); // a textura é compartilhada: fica
        this.rockBursts.splice(i, 1);
      }
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const w = this.shockwaves[i];
      w.age += dt;
      const t = Math.min(1, w.age / w.duration);
      // A onda desacelera ao crescer (1 - (1-t)^3): rápida no começo.
      const grow = 1 - Math.pow(1 - t, 3);
      w.ring.scale.setScalar(Math.max(0.1, w.radius * grow));
      w.ring.material.opacity = 0.6 * (1 - t);
      const flashT = Math.min(1, w.age / 0.25);
      w.flash.scale.setScalar(4 + flashT * w.radius * 0.35);
      w.flash.material.opacity = 1 - flashT;
      if (t >= 1) {
        this.scene3d.remove(w.ring, w.flash);
        w.ring.material.dispose();
        w.flash.material.dispose();
        this.shockwaves.splice(i, 1);
      }
    }

    for (const spark of this.sparks) {
      if (spark.life <= 0) continue;
      spark.life -= dt;
      const t = Math.max(0, spark.life / spark.maxLife);
      spark.mesh.material.opacity = t;
      spark.mesh.scale.setScalar(1.2 + (1 - t) * 1.5);
      if (spark.life <= 0) spark.mesh.visible = false;
    }

    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const e = this.explosions[i];
      e.age += dt;
      const t = e.age / e.duration; // 0 -> 1 ao longo da explosão

      // Clarão cresce rápido e some no primeiro terço.
      const flashT = Math.min(1, e.age / 0.45);
      e.flash.scale.setScalar((2 + flashT * 10) * e.scale);
      e.flash.material.opacity = 1 - flashT;
      e.flash.visible = flashT < 1;

      // Partículas andam e desaceleram (atrito fictício) enquanto somem.
      const positions = e.particles.geometry.attributes.position.array;
      const drag = Math.exp(-1.5 * dt);
      for (let p = 0; p < positions.length; p++) {
        e.velocities[p] *= drag;
        positions[p] += e.velocities[p] * dt;
      }
      e.particles.geometry.attributes.position.needsUpdate = true;
      e.particles.material.opacity = 1 - t;

      for (const d of e.debris) {
        d.mesh.position.addScaledVector(d.velocity, dt);
        d.mesh.rotation.x += d.spin.x * dt;
        d.mesh.rotation.y += d.spin.y * dt;
      }

      if (t >= 1) {
        // Libera só o que é exclusivo desta explosão (o compartilhado
        // fica para as próximas e é liberado com a cena).
        this.scene3d.remove(e.group);
        e.particles.geometry.dispose();
        e.particles.material.dispose();
        e.flash.material.dispose();
        this.explosions.splice(i, 1);
      }
    }
  }
}

// Textura de um ponto redondo com borda suave (degradê radial), desenhada
// num canvas pequeno: poeira parece fumaça, não quadradinhos.
function createSoftDotTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.45, 'rgba(255,255,255,0.55)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(canvas);
}

function randomDirection() {
  // Ponto aleatório numa esfera (distribuição uniforme).
  const theta = Math.random() * Math.PI * 2;
  const z = Math.random() * 2 - 1;
  const r = Math.sqrt(1 - z * z);
  return new THREE.Vector3(r * Math.cos(theta), r * Math.sin(theta), z);
}
