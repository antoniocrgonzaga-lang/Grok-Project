import * as THREE from 'three';

// Câmera de perseguição: fica atrás e um pouco acima da nave e a segue
// com um leve atraso. O atraso é o que dá sensação de velocidade e peso:
// no boost a nave "se afasta" da câmera; nas curvas ela se inclina antes
// da câmera acompanhar.

const OFFSET = new THREE.Vector3(0, 3.4, 14); // atrás (+Z) e acima (+Y)
// Naves maiores que isto (raio de colisão) afastam a câmera na mesma
// proporção: a Sombria (20 m) não pode encostar a cauda na lente. Até
// este raio (todas as iniciais), a câmera fica onde sempre esteve.
const CAMERA_BASE_RADIUS = 5;
const _offset = new THREE.Vector3();

function offsetFor(ship) {
  return _offset.copy(OFFSET).multiplyScalar(Math.max(1, ship.radius / CAMERA_BASE_RADIUS));
}
const BASE_FOV = 64;
const BOOST_FOV = 76; // abrir o campo de visão no boost exagera a velocidade

const _desired = new THREE.Vector3();
const _shakeOffset = new THREE.Vector3();

export class ChaseCamera {
  constructor(camera) {
    this.camera = camera;
    this.shake = 0; // intensidade do tremor (cai sozinha com o tempo)
  }

  // Posiciona a câmera atrás da nave sem atraso (início da missão).
  snap(ship) {
    _desired.copy(offsetFor(ship)).applyQuaternion(ship.quaternion).add(ship.position);
    this.camera.position.copy(_desired);
    this.camera.quaternion.copy(ship.quaternion);
  }

  addShake(amount) {
    this.shake = Math.min(1.5, this.shake + amount);
  }

  update(dt, ship) {
    // Posição desejada = deslocamento girado junto com a nave.
    _desired.copy(offsetFor(ship)).applyQuaternion(ship.quaternion).add(ship.position);
    this.camera.position.lerp(_desired, 1 - Math.exp(-12 * dt));
    this.camera.quaternion.slerp(ship.quaternion, 1 - Math.exp(-7 * dt));

    const targetFov = ship.boosting ? BOOST_FOV : BASE_FOV;
    this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-4 * dt));
    this.camera.updateProjectionMatrix();

    if (this.shake > 0.001) {
      _shakeOffset.set(Math.random() - 0.5, Math.random() - 0.5, 0).multiplyScalar(this.shake);
      this.camera.position.add(_shakeOffset);
      this.shake *= Math.exp(-6 * dt);
    }
    // O HUD projeta posições 3D na tela usando a câmera; garantimos que
    // as matrizes dela estejam atualizadas neste quadro.
    this.camera.updateMatrixWorld();
  }
}
