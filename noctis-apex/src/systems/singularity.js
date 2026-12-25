import * as THREE from 'three';
import { applyDamage } from './damage.js';

// =====================================================================
//  singularity.js — o mini buraco negro do Fox 2 "Singularidade"
//  (exclusivo do Cárcere XV; ver parts.js, campo singularity).
//
//  Quando o teleguiado detona (acerto, rocha ou fim do tempo), abre um
//  buraco negro pequeno no ponto do impacto, por def.duration segundos:
//   - SUCÇÃO: naves inimigas dentro de def.radius são puxadas para o
//     centro, mais forte quanto mais perto (pullEdge na borda até
//     pullCenter no meio, em m/s, somado ao voo delas). Quem acelera
//     para fora na borda ainda escapa; perto do centro, não.
//   - DANO CONTÍNUO: def.dps, aplicado em "pulsos" a cada TICK segundos,
//     SÓ enquanto a nave estiver dentro do raio de sucção.
//   - Nunca afeta o time de quem disparou nem as estruturas.
//
//  Visual (tudo barato: 4 malhas + 1 nuvem de pontos por buraco):
//   - núcleo: esfera preta pequena (coreRadius) — o "horizonte";
//   - anel de fótons: casca um pouco maior com brilho de borda
//     (fresnel) vermelho-alaranjado, aditivo;
//   - disco de acreção: anel plano com shader de faixas girando
//     (mais rápido perto do centro), do laranja-claro ao vermelho;
//   - poeira sendo sugada: pontos em espiral até o núcleo;
//   - zona de sucção: casca quase transparente do tamanho do raio.
//  Cresce em GROW s, encolhe nos últimos SHRINK s e some com um clarão.
// =====================================================================

const TICK = 0.25; // s entre pulsos de dano
const GROW = 0.35;
const SHRINK = 0.5;
const DUST = 90; // pontos sugados por buraco

const _dir = new THREE.Vector3();

export class SingularitySystem {
  constructor(scene3d, bus, effects) {
    this.scene3d = scene3d;
    this.bus = bus;
    this.effects = effects;
    this.active = [];
    this.time = 0;
    // Recursos compartilhados.
    this.sphere = new THREE.SphereGeometry(1, 32, 20);
    this.diskGeometry = new THREE.RingGeometry(1.15, 3.6, 96, 1);
    this.coreMaterial = new THREE.MeshBasicMaterial({ color: 0x000000 });
    this.materials = new Map(); // cor -> { rim, disk, zone, dust }
  }

  // def: o objeto singularity da peça; owner: quem disparou.
  spawn(position, owner, def) {
    const mats = this.getMaterials(def.color);
    const group = new THREE.Group();
    group.position.copy(position);
    const core = new THREE.Mesh(this.sphere, this.coreMaterial);
    core.scale.setScalar(def.coreRadius);
    const rim = new THREE.Mesh(this.sphere, mats.rim);
    rim.scale.setScalar(def.coreRadius * 1.28);
    const disk = new THREE.Mesh(this.diskGeometry, mats.disk);
    disk.scale.setScalar(def.coreRadius);
    // Disco inclinado ao acaso (cada buraco aparece de um jeito).
    disk.rotation.set(-Math.PI / 2 + (Math.random() - 0.5) * 0.9, 0, Math.random() * Math.PI);
    const zone = new THREE.Mesh(this.sphere, mats.zone);
    zone.scale.setScalar(def.radius);
    // Poeira em espiral (posições recalculadas a cada quadro).
    const seeds = [];
    const positions = new Float32Array(DUST * 3);
    for (let i = 0; i < DUST; i++) {
      seeds.push({ angle: Math.random() * Math.PI * 2, tilt: (Math.random() - 0.5) * 0.7, phase: Math.random() });
    }
    const dustGeometry = new THREE.BufferGeometry();
    dustGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const dust = new THREE.Points(dustGeometry, mats.dust);
    dust.frustumCulled = false;
    group.add(zone, disk, rim, core, dust);
    group.scale.setScalar(0.01);
    this.scene3d.add(group);
    this.active.push({ def, owner, group, disk, dust, seeds, life: def.duration, age: 0, tick: 0 });
    this.bus.emit('singularityOpened', { position: group.position.clone(), radius: def.radius, owner });
  }

  update(dt, ships) {
    this.time += dt;
    for (const mats of this.materials.values()) mats.disk.uniforms.time.value = this.time;
    for (let i = this.active.length - 1; i >= 0; i--) {
      const s = this.active[i];
      const def = s.def;
      s.life -= dt;
      s.age += dt;
      const center = s.group.position;

      // --- Escala: cresce, segura, encolhe ---
      const grow = Math.min(1, s.age / GROW);
      const shrink = Math.min(1, Math.max(0, s.life) / SHRINK);
      const k = (1 - Math.pow(1 - grow, 3)) * shrink;
      s.group.scale.setScalar(Math.max(0.01, k));
      s.disk.rotation.z += dt * 1.2;

      // --- Sucção e dano ---
      s.tick -= dt;
      const pulse = s.tick <= 0;
      if (pulse) s.tick += TICK;
      if (s.life > SHRINK * 0.5) {
        for (const ship of ships) {
          if (!ship.alive || ship.isStructure || ship.team === s.owner.team) continue;
          _dir.subVectors(center, ship.position);
          const distance = _dir.length();
          if (distance - ship.radius >= def.radius) continue; // fora do raio: nada
          const closeness = 1 - Math.min(1, distance / def.radius); // 0 na borda, 1 no centro
          const pull = def.pullEdge + (def.pullCenter - def.pullEdge) * closeness;
          if (distance > 0.5) ship.position.addScaledVector(_dir.divideScalar(distance), Math.min(pull * dt, distance - 0.5));
          if (pulse) applyDamage(ship, def.dps * TICK, s.owner, this.bus, 'singularity');
        }
      }

      // --- Poeira em espiral ---
      const outer = def.coreRadius * 6;
      const arr = s.dust.geometry.attributes.position.array;
      for (let p = 0; p < DUST; p++) {
        const seed = s.seeds[p];
        const t = (seed.phase + this.time * 0.45) % 1; // 0 = fora, 1 = chegou
        const r = def.coreRadius * 1.1 + (outer - def.coreRadius * 1.1) * (1 - t) * (1 - t);
        const a = seed.angle + t * 7 + this.time * 0.3;
        arr[p * 3] = Math.cos(a) * r;
        arr[p * 3 + 1] = Math.sin(seed.tilt) * r * 0.5;
        arr[p * 3 + 2] = Math.sin(a) * r;
      }
      s.dust.geometry.attributes.position.needsUpdate = true;

      if (s.life <= 0) {
        this.effects.explosion(center.clone(), 0.9, def.color);
        this.scene3d.remove(s.group);
        s.dust.geometry.dispose();
        this.active.splice(i, 1);
      }
    }
  }

  dispose() {
    for (const s of this.active) {
      this.scene3d.remove(s.group);
      s.dust.geometry.dispose();
    }
    this.active = [];
    this.sphere.dispose();
    this.diskGeometry.dispose();
    this.coreMaterial.dispose();
    for (const m of this.materials.values()) for (const mat of Object.values(m)) mat.dispose();
    this.materials.clear();
  }

  getMaterials(color) {
    if (this.materials.has(color)) return this.materials.get(color);
    const base = new THREE.Color(color);
    const hot = base.clone().lerp(new THREE.Color(0xffd080), 0.6);
    // Anel de fótons: só a BORDA brilha (fresnel), o meio fica transparente.
    const rim = new THREE.ShaderMaterial({
      uniforms: { glow: { value: hot.clone().multiplyScalar(3.2) } },
      vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 p = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
      fragmentShader: 'uniform vec3 glow; varying vec3 vN; varying vec3 vV; void main(){ float f = 1.0 - abs(dot(vN, vV)); float a = pow(f, 4.0); gl_FragColor = vec4(glow * a, a); }',
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    // Disco de acreção: faixas em espiral que giram mais rápido por dentro.
    const disk = new THREE.ShaderMaterial({
      uniforms: {
        time: { value: 0 },
        inner: { value: hot.clone().multiplyScalar(2.6) },
        outer: { value: base.clone().multiplyScalar(1.6) },
      },
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: [
        'uniform float time; uniform vec3 inner; uniform vec3 outer; varying vec2 vP;',
        'void main(){',
        '  float r = length(vP); float t = clamp((r - 1.15) / 2.45, 0.0, 1.0);',
        '  float a = atan(vP.y, vP.x);',
        '  float swirl = a * 3.0 + time * (3.5 - 2.5 * t) + r * 2.2;',
        '  float bands = 0.55 + 0.45 * sin(swirl) * sin(swirl * 0.5 + r * 5.0);',
        '  float edge = smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.55, 1.0, t));',
        '  vec3 c = mix(inner, outer, t);',
        '  float alpha = edge * bands;',
        '  gl_FragColor = vec4(c * alpha, alpha);',
        '}',
      ].join('\n'),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    // Zona de sucção: casca quase invisível, só para ler o tamanho.
    const zone = new THREE.MeshBasicMaterial({
      color: base.clone().multiplyScalar(0.25),
      transparent: true,
      opacity: 0.05,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.BackSide,
    });
    const dust = new THREE.PointsMaterial({
      color: hot.clone().multiplyScalar(2),
      size: 0.45,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mats = { rim, disk, zone, dust };
    this.materials.set(color, mats);
    return mats;
  }
}
