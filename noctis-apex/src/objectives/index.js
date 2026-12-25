// Registro dos tipos de objetivo. O campo "type" de cada missão
// (missions.js) escolhe uma entrada daqui.

import { createEliminateObjective } from './eliminate.js';
import { createDefendObjective } from './defend.js';

export const OBJECTIVES = {
  eliminate: createEliminateObjective,
  defend: createDefendObjective,
};

// Nomes legíveis para a interface.
export const OBJECTIVE_LABELS = {
  eliminate: 'Eliminar esquadrão',
  defend: 'Defender posição',
};

export const ENVIRONMENT_LABELS = {
  orbit: 'Órbita',
  atmosphere: 'Atmosfera',
};
