import * as THREE from 'three';
import { findEngineSockets } from '../assets/AssetRegistry.js';

// Brilho dos motores: um cone de "chama" + um núcleo em cada socket
// engine_* (ou thruster_*) do modelo.
//
// Por que é criado aqui e não no modelo: assim um .glb só precisa ter os
// vazios dos motores; o efeito (que reage à velocidade) é do jogo.
// O tamanho (engineSize) está nas unidades do modelo: a chama é filha do
// socket e acompanha a escala da nave.
//
// As cores são multiplicadas (multiplyScalar) para passar de 1.0 e o
// bloom fazer o brilho (ver Renderer.js). AdditiveBlending soma a cor ao
// que está atrás, o que dá aspecto de luz em vez de objeto sólido.

export function attachEngineGlows(model) {
  // Modelo com plumas de fogo próprias (ex.: a Nave Sombria): em vez de
  // desenhar chamas do jogo por cima, estica as plumas do modelo.
  const flamePrefix = model.userData.flamePrefix;
  if (flamePrefix) return animateModelFlames(model, flamePrefix);

  const baseColor = new THREE.Color(model.userData.engineColor ?? 0x66ccff);
  const size = model.userData.engineSize ?? 0.7;
  const flames = [];

  const flameMaterial = new THREE.MeshBasicMaterial({
    color: baseColor.clone().multiplyScalar(1.1),
    transparent: true,
    opacity: 0.35,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const coreMaterial = new THREE.MeshBasicMaterial({
    // Núcleo: a cor do motor, só um pouco clareada. Clareada demais (quase
    // branca), vista por trás vira uma "bola" estourada pelo bloom.
    color: baseColor.clone().lerp(new THREE.Color(0xffffff), 0.2).multiplyScalar(0.9),
  });

  // Cone apontando para trás (+Z), com a base no socket. Transladamos a
  // geometria para que esticar o cone (scale.z) só aumente a "cauda".
  const flameLength = size * 4;
  const flameGeometry = new THREE.ConeGeometry(size, flameLength, 8, 1, true);
  flameGeometry.rotateX(Math.PI / 2); // ponta para +Z
  flameGeometry.translate(0, 0, flameLength / 2);
  const coreGeometry = new THREE.SphereGeometry(size * 0.5, 8, 6);

  for (const engineSocket of findEngineSockets(model)) {
    const flame = new THREE.Mesh(flameGeometry, flameMaterial);
    const core = new THREE.Mesh(coreGeometry, coreMaterial);
    core.scale.z = 0.5;
    engineSocket.add(flame);
    engineSocket.add(core);
    flames.push(flame);
  }

  return {
    // thrust: 0 = parado, 1 = velocidade máxima; boosting deixa a chama maior.
    set(thrust, boosting = false) {
      const length = 0.25 + thrust * 0.9 + (boosting ? 0.9 : 0);
      // Pequena oscilação aleatória: o fogo "tremula".
      const flicker = 0.92 + Math.random() * 0.16;
      for (const flame of flames) {
        flame.scale.z = length * flicker;
      }
    },
  };
}

// Plumas que vêm prontas no modelo: o comprimento (scale.z) acompanha a
// velocidade e o boost, com a mesma tremulação das chamas do jogo.
//
// A pluma do Blender tem a origem no MEIO dela (a geometria vai de z -1
// a +1). Esticar só o scale.z encolheria a pluma "para o centro" e a
// base se soltaria do bocal (em marcha lenta, quase 1 m de vão). Por
// isso a posição anda junto, ao longo do eixo da pluma, para a BASE
// (a ponta da frente, z mínimo da geometria) ficar presa no motor.
const _plumeAxis = new THREE.Vector3();

function animateModelFlames(model, prefix) {
  const plumes = [];
  model.traverse((obj) => {
    if (!obj.name.startsWith(prefix)) return;
    let frontZ = -1;
    if (obj.geometry) {
      if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
      frontZ = obj.geometry.boundingBox.min.z;
    }
    plumes.push({
      node: obj,
      baseLength: obj.scale.z,
      basePosition: obj.position.clone(),
      // Eixo z da pluma no espaço do pai (a pluma pode estar girada).
      axis: _plumeAxis.set(0, 0, 1).applyQuaternion(obj.quaternion).clone(),
      frontZ,
    });
  });
  return {
    set(thrust, boosting = false) {
      const length = 0.4 + thrust * 0.6 + (boosting ? 0.6 : 0);
      const flicker = 0.94 + Math.random() * 0.12;
      for (const plume of plumes) {
        const scaleZ = plume.baseLength * length * flicker;
        plume.node.scale.z = scaleZ;
        // Base fixa: base = posição + eixo × scaleZ × frontZ deve ser
        // igual à base original.
        plume.node.position
          .copy(plume.basePosition)
          .addScaledVector(plume.axis, (plume.baseLength - scaleZ) * plume.frontZ);
      }
    },
  };
}
