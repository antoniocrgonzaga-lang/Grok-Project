// Gera as texturas do chão árido fora da thread principal (ver aridTerrain.js).
import { generateGroundData, generateRockData, generateMacroData } from './aridTextures.js';

const ground = generateGroundData(1024);
const rock = generateRockData(1024);
const macro = generateMacroData(512);
self.postMessage({ ground, rock, macro }, [ground.data.buffer, rock.data.buffer, macro.data.buffer]);
