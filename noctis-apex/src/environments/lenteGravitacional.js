// =====================================================================
//  lenteGravitacional.js — veio junto com o modelo "Buraco Negro.glb"
//  (pasta do usuário Documents/Blender/Black Hole/lente-gravitacional.js),
//  integrado sem mudar a lógica. A cada quadro:
//   - vira o grupo "Lente_Gravitacional" (o arco lenteado do disco e o
//     anel de fótons, que são planos) para a câmera, girando só em torno
//     do eixo do buraco negro — como a imagem curvada de verdade;
//   - apaga o arco quando a câmera olha muito de cima/baixo;
//   - corrige o tamanho aparente do contorno para câmeras em perspectiva;
//   - gira o disco de acreção bem devagar (0,025 rad/s).
//  Custo: algumas contas de matriz por quadro (nenhum shader extra).
//  Usado em environments/orbit.js (backdrop 'blackHole', missão m08).
// =====================================================================

import { MathUtils, Matrix4, Vector3 } from 'three';

/**
 * const { scene } = await loader.loadAsync('Buraco Negro.glb');
 * mundo.add(scene);
 * const lente = criarLenteGravitacional(scene);
 * // A cada quadro, após mover a câmera e antes de renderizar:
 * lente.atualizar(camera, deltaEmSegundos);
 * // Ao remover o modelo: lente.descartar();
 */
export function criarLenteGravitacional(modelo) {
  const raiz = modelo.getObjectByName('Buraco_Negro');
  const lente = raiz?.getObjectByName('Lente_Gravitacional');
  const arco = lente?.getObjectByName('Imagem_Lenteada_do_Disco');
  const anel = lente?.getObjectByName('Anel_de_Fotons');
  const disco = raiz?.getObjectByName('Disco_de_Acrecao');
  if (!raiz || !arco || !anel || !disco) {
    throw new Error('A cena precisa conter o modelo Buraco Negro.glb.');
  }

  const frente = new Vector3();
  const direita = new Vector3();
  const cima = new Vector3();
  const eixo = new Vector3(0, 1, 0);
  const base = new Matrix4();
  const inversa = new Matrix4();
  const materialOriginal = arco.material;
  const material = materialOriginal.clone();
  arco.material = material;
  const giroInicial = disco.rotation.y;
  const poseInicial = lente.quaternion.clone();
  const escalaArco = arco.scale.clone();
  const escalaAnel = anel.scale.clone();
  const raio = 2.2;

  function atualizar(camera, deltaEmSegundos = 0) {
    raiz.updateWorldMatrix(true, false);
    inversa.copy(raiz.matrixWorld).invert();
    camera.getWorldPosition(frente).applyMatrix4(inversa);
    const distancia = frente.length();
    if (camera.isOrthographicCamera) {
      camera.getWorldDirection(frente).negate().transformDirection(inversa);
    } else if (distancia > 0) {
      frente.divideScalar(distancia);
    } else {
      return;
    }

    direita.crossVectors(eixo, frente);
    if (direita.lengthSq() < 1e-10) direita.set(1, 0, 0);
    direita.normalize();
    cima.crossVectors(frente, direita).normalize();
    lente.quaternion.setFromRotationMatrix(base.makeBasis(direita, cima, frente));
    material.opacity = materialOriginal.opacity *
      (1 - MathUtils.smoothstep(Math.abs(frente.y), 0.38, 0.95));

    // Ajusta o contorno aparente da esfera para câmeras em perspectiva.
    const correcao = camera.isOrthographicCamera ? 1 :
      distancia / Math.sqrt(Math.max(0.01, distancia * distancia - raio * raio));
    for (const malha of [arco, anel]) {
      const escala = malha === arco ? escalaArco : escalaAnel;
      const fator = camera.isOrthographicCamera ? 1 :
        correcao * (1 - malha.position.z / Math.max(raio, distancia));
      malha.scale.set(escala.x * fator, escala.y * fator, escala.z);
    }
    disco.rotation.y = (disco.rotation.y + deltaEmSegundos * 0.025) % (2 * Math.PI);
  }

  function descartar() {
    arco.material = materialOriginal;
    material.dispose();
    disco.rotation.y = giroInicial;
    lente.quaternion.copy(poseInicial);
    arco.scale.copy(escalaArco);
    anel.scale.copy(escalaAnel);
  }

  return { atualizar, descartar };
}
