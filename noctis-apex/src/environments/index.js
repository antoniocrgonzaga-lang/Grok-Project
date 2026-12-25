// Registro dos ambientes de missão. O campo "environment" de cada missão
// (missions.js) escolhe uma entrada daqui.
//
// Todo ambiente é uma função (scene3d, { assets, backdrop }) => objeto com:
//   flight       -> multiplicadores do modelo de voo (ver flight.js)
//   arenaRadius  -> raio da área de combate
//   obstacles    -> [{ position, radius }] para colisão
//   playerSpawn  -> { position, lookAt }
//   update(dt, camera) -> animações do cenário
// e, opcionalmente:
//   terrain       -> { heightAt(x, z), maxAltitude } (chão e teto; atmosfera)
//   structureSpot -> onde fica a estrutura das missões "Defender posição"
//
// assets serve para usar os planetas .glb, se estiverem carregados;
// backdrop (mission.backdrop) escolhe o planeta ao fundo da órbita.

import { createOrbitEnvironment, orbitModels } from './orbit.js';
import { createAtmosphereEnvironment } from './atmosphere.js';

export const ENVIRONMENTS = {
  orbit: createOrbitEnvironment,
  atmosphere: createAtmosphereEnvironment,
};

// Modelos .glb que o ambiente vai usar (a cena pré-carrega antes de montar).
export function environmentModels(envName, backdrop) {
  if (envName === 'orbit') return orbitModels(backdrop);
  return []; // a atmosfera é toda gerada por código
}
