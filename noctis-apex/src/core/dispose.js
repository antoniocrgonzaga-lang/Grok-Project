// Liberação de memória de GPU.
//
// Por que existe: no Three.js, geometrias, materiais e texturas ocupam
// memória na placa de vídeo, e o coletor de lixo do JavaScript NÃO libera
// essa memória sozinho. Se cada ida à missão criasse naves novas sem
// liberar as antigas, a memória cresceria a cada partida até travar.
// Por isso toda cena, ao sair, chama disposeObject(this.scene3d).

// Percorre o objeto e todos os filhos liberando o que estiver na GPU.
export function disposeObject(root) {
  root.traverse((obj) => {
    // Modelos .glb guardados no cache do AssetRegistry são compartilhados
    // entre cenas: liberar aqui obrigaria a reenviar tudo à GPU (texturas
    // 2048 inclusas) na próxima cena, causando um engasgo.
    if (obj.userData.keepResources) return;
    if (obj.geometry) {
      obj.geometry.dispose();
    }
    if (obj.material) {
      // Um mesh pode ter um material só ou uma lista de materiais.
      const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const material of materials) {
        disposeMaterial(material);
      }
    }
  });
}

export function disposeMaterial(material) {
  // Texturas ficam guardadas em propriedades do material (map, emissiveMap,
  // normalMap, uniforms de shader...). Procuramos qualquer valor que tenha
  // a marca "isTexture" para não precisar listar todos os nomes possíveis.
  for (const key of Object.keys(material)) {
    const value = material[key];
    if (value && value.isTexture) {
      value.dispose();
    }
  }
  if (material.uniforms) {
    for (const uniform of Object.values(material.uniforms)) {
      if (uniform && uniform.value && uniform.value.isTexture) {
        uniform.value.dispose();
      }
    }
  }
  material.dispose();
}
