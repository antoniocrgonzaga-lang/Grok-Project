import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as proceduralShips from './procedural/ships.js';
import * as proceduralStructures from './procedural/structures.js';

// =====================================================================
//  AssetRegistry — o ÚNICO lugar que sabe de onde vem cada modelo 3D.
//
//  O resto do jogo pede assets.get('ship_vespa') e recebe um Object3D,
//  sem saber se ele foi gerado por código ou carregado de um .glb.
//
//  Campos de uma entrada:
//   glb          -> arquivo em public/models/ (opcional)
//   procedural   -> função que gera o placeholder; também é a reserva se
//                   o .glb falhar ao carregar
//   length       -> comprimento desejado no jogo, em metros. O modelo é
//                   escalado para isso (os modelos do Blender têm o
//                   tamanho "real"; o jogo é calibrado para ~10 m).
//   mergeByMaterial -> junta as peças que usam o mesmo material numa só
//                   malha (um modelo com 300 peças vira ~9 chamadas de
//                   desenho por quadro em vez de 300)
//   emissiveScale -> multiplica o brilho dos materiais emissivos do arquivo
//                   (padrão 0.5). O Blender e o bloom deste jogo têm
//                   calibragens diferentes; sem isso as luzes viram halos.
//   emissiveByMaterial -> { 'nome do material': intensidade } para acertar
//                   o brilho de um material específico (vence emissiveScale)
//   extraEngines -> pontos de motor [x, y, z] (em unidades do arquivo)
//   extraMuzzles -> { nome: [x, y, z] } canos para modelos sem vazios
//                   muzzle_* (o nome decide o grupo: "wing"/"dual" = canhões
//                   laterais; o resto = arma primária)
//                   para modelos que não trazem vazios engine_*
//   userData     -> engineColor / engineSize (tamanho em unidades do arquivo)
//                   flamePrefix: nome das plumas de fogo que JÁ vêm no modelo
//                   (ex.: 'FX_Pluma'); elas crescem com a velocidade e o jogo
//                   não desenha chamas próprias por cima
//
//  Como colocar uma nave nova feita no Blender:
//    1. python tools/otimizar_modelo.py "C:/.../Nave_Final.glb" public/models/nave.glb
//    2. Adicione/edite a entrada abaixo apontando para 'models/nave.glb'.
//    3. No Blender, crie vazios ("Empty") com os nomes que o jogo procura:
//         muzzle_*            -> canos (o par "nose"/"main" é a arma primária;
//                                "wing"/"dual" fica para a arma dupla da Fase 2;
//                                a propriedade extra weapon_group também vale)
//         engine_* / thruster_* -> saídas dos motores (brilho)
//       e modele com o NARIZ apontando para -Z, cima +Y, 1 unidade = 1 m.
// =====================================================================

// Canos medidos na malha (unidades do arquivo; os modelos não trazem
// vazios muzzle_*). "nose" = arma primária; "wing" = teleguiado.
const CORVO_MUZZLES = {
  muzzle_nose_L: [-0.45, -0.3, -3.3], // sob o nariz
  muzzle_nose_R: [0.45, -0.3, -3.3],
  muzzle_wing_L: [-2.6, -0.1, -1.1], // borda das asas, junto ao corpo
  muzzle_wing_R: [2.6, -0.1, -1.1],
};
const CV_ACE_MUZZLES = {
  muzzle_nose_L: [-0.5, -0.45, -3.0], // canhões ventrais
  muzzle_nose_R: [0.5, -0.45, -3.0],
  muzzle_wing_L: [-2.1, -0.48, -1.4], // pontas de ataque sob as asas
  muzzle_wing_R: [2.1, -0.48, -1.4],
  // "Boca" na ponta do bico: de onde sai o FEIXE do Plasma Mk2 (beam.js).
  // Não começa com "muzzle" para não virar um cano da arma comum.
  beam_mouth: [0, -0.3, -5.1],
};

const ASSETS = {
  // Nave 1 — VX-04 (Vespa)
  ship_vespa: {
    glb: 'models/vx04.glb',
    length: 10,
    procedural: proceduralShips.buildVespa,
    userData: { engineColor: 0x4fd8ff, engineSize: 0.6 },
  },
  // Nave 2 — Nexus Descent (Falcão)
  ship_falcao: {
    glb: 'models/nexus.glb',
    length: 10,
    mergeByMaterial: true,
    // O arquivo não traz vazios de motor: são as saídas das duas naceles.
    extraEngines: [
      [-1.39, 0.35, 5.25],
      [1.39, 0.35, 5.25],
    ],
    procedural: proceduralShips.buildFalcao,
    userData: { engineColor: 0x6ab8ff, engineSize: 0.42 },
  },
  // Nave 3 — CR-09 Obsidian (Bastião)
  ship_bastiao: {
    glb: 'models/cr09.glb',
    length: 12,
    procedural: proceduralShips.buildBastiao,
    userData: { engineColor: 0xff3a2a, engineSize: 0.9 },
  },
  // Nave Sombria V2 - Imperial (nave de luxo, só na concessionária). O
  // arquivo não traz canos: as posições abaixo são as pontas dos canhões
  // medidas na malha (nariz = arma primária; asas = canhões laterais).
  // Os 5 motores já têm plumas de fogo modeladas (FX_Pluma_*).
  ship_sombria: {
    glb: 'models/nave_sombria.glb',
    // 20 m de ponta a ponta (plumas incluídas; o corpo tem ~18 m): 1,4× o
    // tamanho anterior, pedido do usuário. Bem maior que o Bastião (12 m).
    length: 20,
    procedural: proceduralShips.buildBastiao,
    extraMuzzles: {
      muzzle_nose_L: [-1.31, 0.72, -6.1],
      muzzle_nose_R: [1.31, 0.72, -6.1],
      muzzle_wing_L: [-3.43, -0.15, -1.0],
      muzzle_wing_R: [3.43, -0.15, -1.0],
    },
    userData: { flamePrefix: 'FX_Pluma' },
    // Núcleo dos bocais contido (forte demais vira um clarão branco no
    // bloom) e plumas mais vivas, alaranjadas como no render do Blender.
    emissiveByMaterial: {
      '09 | Núcleo incandescente': 1.3,
      '08 | Plasma âmbar': 1.2,
      '10 | Fluxo de plasma': 1.8,
    },
  },
  // Corvo (modelo do usuário, arte conceitual do ChatGPT): a nave do ás
  // pirata "Corvo" e, com outra pintura, uma nave à venda para o jogador.
  // Medidas do arquivo: 9,3 m de comprimento (plumas incluídas), 11,6 m de
  // envergadura. As duas plumas de fogo já vêm modeladas ("15 | Exaustão";
  // o Three.js troca os espaços dos nomes por "_", daí o prefixo "15_|_").
  enemy_ace: {
    glb: 'models/corvo.glb',
    length: 9.3,
    procedural: proceduralShips.buildPirateAce,
    extraMuzzles: CORVO_MUZZLES,
    // Núcleo dos bocais contido (com o valor do Blender, 3,0, vira uma
    // bola estourada no bloom).
    emissiveByMaterial: { '07 | Núcleo de plasma': 1.5, '09 | Exaustão de plasma': 1.2 },
    userData: { flamePrefix: '15_|_Exaust' },
  },
  // Versão do jogador: o mesmo arquivo, com o vermelho trocado por ciano
  // (recolorReds = matiz), para não se confundir com o ás inimigo.
  ship_corvo: {
    glb: 'models/corvo.glb',
    length: 9.3,
    procedural: proceduralShips.buildPirateAce,
    extraMuzzles: CORVO_MUZZLES,
    recolorReds: 0.52,
    // Núcleo dos bocais contido (com o valor do Blender, 3,0, vira uma
    // bola estourada no bloom).
    emissiveByMaterial: { '07 | Núcleo de plasma': 1.5, '09 | Exaustão de plasma': 1.2 },
    userData: { flamePrefix: '15_|_Exaust' },
  },
  // Corvo CV-ACE-01 (modelo do usuário, arte conceitual do Grok): nave
  // avançada, SÓ do jogador. Pedido do usuário: grande como o Bastião
  // (12 m; o arquivo tem 9,3 m e 12,7 m de envergadura). As 6 plumas de
  // fogo vêm numa malha só: splitPlumes separa uma por vazio "Escape_*".
  ship_cv_ace: {
    glb: 'models/cv_ace_01.glb',
    length: 12,
    procedural: proceduralShips.buildPirateAce,
    splitPlumes: { mesh: '15_|_Plumas', sockets: 'Escape_' },
    extraMuzzles: CV_ACE_MUZZLES,
    // Bocais roxos contidos (2,9 e 3,6 no arquivo viravam bolas no bloom)
    // e plumas mais vivas (0,06 no arquivo: quase não apareciam).
    emissiveByMaterial: { '07 | Plasma violeta': 1.4, '08 | Coração ionizado': 1.2, '09 | Exaustão de plasma': 1.5 },
    userData: { flamePrefix: '15_|_Plumas' },
  },
  // Aríete (modelo do Grok no Blender, arte do Buba): canhoneira de
  // assalto. O arquivo já vem no tamanho real (15,65 m, nariz em -Z) com os
  // vazios muzzle_nose_*/muzzle_wing_* (weapon_group 'dual') e engine_L/R/C
  // na boca das 3 tubeiras. Texturas PBR (painéis, desgaste, normal map).
  ship_ariete: {
    glb: 'models/ariete.glb',
    length: 16,
    mergeByMaterial: true, // 68 peças -> 12 materiais
    procedural: proceduralShips.buildBastiao,
    // Núcleo lima contido no bloom (1,5 no Blender).
    emissiveByMaterial: { '09 | Núcleo lima': 1.2 },
    userData: { engineColor: 0xb8e030, engineSize: 0.85 },
  },
  // Cárcere XV (modelo do usuário no Blender): o arquivo tem 300 m
  // (raiz com escala 10, nariz já em -Z) e vira 17 m no jogo (~8 m de
  // largura). Vazios adicionados na cena (unidades do arquivo):
  // engine_* nos 6 escapes (Escape_*), muzzle_nose_L/R e beam_mouth dentro
  // da bocarra (entre as mandíbulas) e muzzle_wing_L/R nas torres
  // dianteiras (Boca_Dianteiro_*). Otimizado: texturas WebP q90.
  ship_carcere: {
    glb: 'models/carcere_xv.glb',
    length: 17,
    procedural: proceduralShips.buildBastiao,
    // Cristal rubro (luzes da bocarra), câmara de íons e plasma dos motores.
    emissiveByMaterial: { '07 • Cristal rubro': 1.7, '08 • Câmara de íons': 1.3, '09 • Plasma incandescente': 1.6 },
    userData: { engineColor: 0xff5020, engineSize: 5 },
  },
  // Noctis Imperator (modelo do usuário no Blender): o arquivo tem 96 m
  // (nariz já em -Z) e vira 19 m no jogo (~5,4 m de largura). Vazios
  // adicionados na cena (unidades do arquivo): engine_* nos 6 escapes
  // (Escape_*), 16 muzzle_* nas pontas das baterias laterais (8 BB + 8 BE)
  // e beam_mouth dentro da boca do dragão. Otimizado: texturas WebP q90
  // + meshopt (25,9 MB -> 10,3 MB), sem mexer no arquivo original.
  ship_noctis_imperator: {
    glb: 'models/noctis_imperator.glb',
    length: 19,
    procedural: proceduralShips.buildBastiao,
    emissiveByMaterial: {
      'IV    /    Sangue de dragão': 1.7,
      'V    /    Fornalha': 1.4,
      'VI    /    Plasma': 1.6,
    },
    userData: { engineColor: 0xff5020, engineSize: 1.7 },
  },
  // Ás Pirata "Gralha" (modelo do usuário no Blender, 38 mil triângulos,
  // texturas PBR WebP 2048). O arquivo já vem com o nariz em -Z, as plumas
  // FX_Plasma_* presas nos vazios Escape_* e 9 m de casco (10,26 m com as
  // plumas). O pré-processamento só acrescentou muzzle_nose_L/R (na ponta da
  // agulha, sem canos visíveis) e engine_L/R. length 10,26 mantém o tamanho
  // real do Blender (escala 1).
  enemy_ace_gralha: {
    glb: 'models/gralha.glb',
    length: 10.26,
    procedural: proceduralShips.buildPirateAceGralha,
    // Brilhos contidos no bloom (no Blender: 2,4 a 5,5; sem isso viram halo).
    emissiveByMaterial: {
      '05 · Núcleo ciano': 1.3,
      '04 · Íons azuis': 1.2,
      '03 · Luz de posição': 0.9,
      '06 · Esteira ionizada': 1.2,
    },
    userData: { flamePrefix: 'FX_Plasma' },
  },
  // Caça Pirata = Interceptor Pirata (modelo do usuário no Blender, 37 mil
  // triângulos, texturas de 1024). O arquivo original tem o nariz em +Z; o
  // pré-processamento (girado 180° em Y) e o otimizador o deixaram em -Z, com
  // os vazios muzzle_nose_L/R (os 2 canos do nariz) e engine_L/R/C. As 3
  // plumas de fogo já vêm no modelo (FX_Jato_*) e esticam com a velocidade.
  // 7 m de corpo + a pluma central = ~8,2 m no arquivo: length 8,2 mantém o
  // tamanho real do Blender (escala 1).
  enemy_fighter: {
    glb: 'models/interceptor_pirata.glb',
    length: 8.2,
    procedural: proceduralShips.buildPirateFighter,
    // Brilhos contidos no bloom (no Blender: 2,1 a 5,5; sem isso viram halo).
    emissiveByMaterial: {
      'L02 | Núcleo incandescente': 1.3,
      'L01 | Plasma âmbar': 1.2,
      'L03 | Brasa vermelha': 0.9,
      'FX | Exaustão': 1.2,
    },
    userData: { flamePrefix: 'FX_Jato' },
  },
  // Lanceiro (modelo do usuário no Blender, 56 mil triângulos, texturas PBR
  // WebP 2048): o caça comum da missão na Lua Crescente. Arquivo já com o
  // nariz (o canhão comprido) em -Z, 8 m de comprimento e 6 m de envergadura
  // (escala 1). O pré-processamento acrescentou muzzle_nose (na boca do
  // canhão, vazio Boca_Canhao) e engine_L/R/C (nos vazios Escape_*). Sem
  // plumas no arquivo: as chamas são as do jogo (laranja).
  enemy_lanceiro: {
    glb: 'models/lanceiro.glb',
    length: 8,
    procedural: proceduralShips.buildPirateFighter,
    // Brilhos contidos no bloom (no Blender: 1,65 a 4,2).
    emissiveByMaterial: {
      'Bobinas | turquesa.001': 1.2,
      'Reator | cerâmica em brasa.001': 1.1,
      'Reator | âmbar.001': 1.3,
      'Instrumentos | rubi.001': 0.9,
    },
    userData: { engineColor: 0xff7a30, engineSize: 0.3 },
  },
  // Ás Pirata "Carcará" (modelo do usuário no Blender, 46 mil triângulos,
  // 14 malhas, texturas PBR WebP 2048). A raiz do arquivo vem girada 180°
  // em Y (escala 0,97): o resultado final já fica com o bico em -Z, 10 m de
  // comprimento e 12 m de envergadura. Os vazios muzzle_nose_L/R (canhões
  // internos dos módulos sob as asas), muzzle_wing_L/R e engine_L/R (nas
  // brasas dos reatores) foram postos direto na cena, fora da raiz girada.
  enemy_ace_carcara: {
    glb: 'models/carcara.glb',
    length: 10,
    procedural: proceduralShips.buildPirateAceGralha,
    emissiveByMaterial: {
      '04 • Âmbar incandescente': 1.3,
      '05 • Cerâmica quente': 1.4,
    },
    userData: { engineColor: 0xff6a20, engineSize: 0.45 },
  },
  // Semi-chefe "Corvo-Rei": o MESMO corvo.glb do ás, 1,25x maior (11,6 m).
  // Fica mais forte pelos números (enemies.js), não pela agilidade.
  enemy_ace_boss: {
    glb: 'models/corvo.glb',
    length: 11.6,
    procedural: proceduralShips.buildPirateAce,
    extraMuzzles: CORVO_MUZZLES,
    emissiveByMaterial: { '07 | Núcleo de plasma': 1.5, '09 | Exaustão de plasma': 1.3 },
    userData: { flamePrefix: '15_|_Exaust' },
  },
  enemy_drone: { procedural: proceduralShips.buildPirateDrone },
  // Bombardeiro Pirata = Corvo Pesado (modelo do usuário no Blender, 33,8 mil
  // triângulos, texturas PBR WebP 2048). O arquivo já vem com o nariz em -Z,
  // as plumas Pluma_D/E presas nos vazios Escape_D/E e 19,5 m de casco (22 m
  // com as plumas, 17,1 m de envergadura). O pré-processamento só acrescentou
  // muzzle_nose_L/R (os 2 canos sob o nariz) e engine_L/R. length 22,03 mantém
  // o tamanho real do Blender (escala 1). O procedural fica de reserva.
  enemy_bomber: {
    glb: 'models/corvo_pesado.glb',
    length: 22.03,
    procedural: proceduralShips.buildPirateBomber,
    // Brilhos contidos no bloom (no Blender: 1,5 a 3,8; sem isso viram halo).
    emissiveByMaterial: {
      '04 • Cerâmica incandescente.001': 0.9,
      '05 • Âmbar das grelhas.001': 1.2,
      '06 • Núcleo de ignição.001': 1.3,
      '07 • Gás de exaustão.001': 1.2,
    },
    userData: { flamePrefix: 'Pluma' },
  },

  // Estruturas defendidas nas missões "Defender posição" (Fase 4).
  structure_station: { procedural: proceduralStructures.buildStation },
  // Base Hangar Orbital: kit modelado no Blender (galpão, pátio, torre de
  // controle, radar, tanques no teto, anexo e 4 torres de defesa) já montado
  // no layout final em UM .glb (texturas compartilhadas, 1,4 MB). Origem = centro
  // do galpão no chão; as portas ficam para +Z (lado em que o jogador nasce).
  // O procedural é a reserva se o .glb não carregar.
  structure_base: {
    glb: 'models/hangar_base.glb',
    mergeByMaterial: true, // 31 peças -> ~12 chamadas de desenho (uma por material)
    // As 4 cabeças das torretas ficam FORA da fusão para girarem sozinhas
    // (systems/turrets.js; custa ~24 chamadas de desenho a mais).
    keepSeparate: /^Torreta_Cabeca_/,
    // Luzes lima/vermelha/de trabalho precisam passar de 1,0 para o bloom
    // pegar (no Blender o brilho vale 1,0 a 2,5; o padrão x0,5 as apagaria).
    emissiveByMaterial: {
      '07 | Luz lima': 2.4,
      '08 | Luz de trabalho': 1.8,
      '10 | Farol vermelho': 3.2,
    },
    anisotropy: 8, // concreto/aço com texturas repetidas, vistos de raspão
    metalnessScale: 0.55,
    procedural: proceduralStructures.buildSurfaceBase,
  },

  // Planetas (feitos pelo usuário no Blender). Sem placeholder aqui: se o
  // .glb não carregar, o ambiente usa o planeta procedural dele (ver
  // environments/orbit.js e miningField.js, que perguntam assets.has()).
  // Planeta vulcânico: o planeta da base (fundo das missões em órbita) e
  // o fundo da Lua Vulcânica na mineração. length = diâmetro em metros.
  planet_volcanic: { glb: 'models/planeta_vulcanico.glb', length: 18000, emissiveScale: 0.8 },
  // Gigante gasoso com anéis de cristal (Fase 4): fundo da missão na
  // refinaria orbital e do local de mineração nos anéis. length = largura
  // dos ANÉIS (o eixo Z do arquivo vai de ponta a ponta do anel); o globo
  // tem ~2/3 disso. Precisa caber no "far" da câmera (40 km) até a borda
  // dos anéis. Brilho contido material a material: com o do Blender, os
  // anéis e os halos viravam um borrão branco no bloom.
  planet_gas_giant: {
    glb: 'models/gigante_gasoso.glb',
    length: 30000,
    emissiveScale: 0.5,
    emissiveByMaterial: {
      'Nuvens | metano, cobalto e turquesa': 0.35,
      'Anéis | poeira de gelo iluminada': 0.4,
      'Dispersão azul 1': 0.25,
      'Dispersão azul 2': 0.25,
      'Dispersão azul 3': 0.25,
      'Cristal | Fenda luminosa': 0.7,
    },
  },
  // Lua Rochosa em Crescente (modelo do usuário no Blender: esfera de 2 m,
  // 36 mil triângulos, cor + relevo (normal) + rugosidade). Fundo da missão
  // "Sombra da Lua Crescente". length = diâmetro em metros. O crescente vem
  // da posição do sol (environments/orbit.js), não do arquivo.
  planet_moon_rock: { glb: 'models/lua_rochosa.glb', length: 16000 },
  // Buraco Negro (modelo do usuário no Blender: disco de acreção, horizonte
  // de eventos, anel de fótons e o arco lenteado do disco; materiais unlit,
  // 46,6 mil triângulos). Fundo da missão "Horizonte de Eventos". length =
  // largura do DISCO (24 km); o horizonte tem ~6,8 km. Brilho, mistura
  // aditiva e a lente gravitacional ficam em environments/orbit.js.
  planet_black_hole: { glb: 'models/buraco_negro.glb', length: 24000 },
};

export class AssetRegistry {
  constructor() {
    this.cache = new Map(); // id -> modelo .glb já preparado (o "molde")
    this.loader = new GLTFLoader();
    // Os .glb do jogo têm as malhas comprimidas (EXT_meshopt_compression,
    // ver tools/otimizar_modelo.py): o arquivo fica 2 a 6x menor e o
    // decodificador, que já vem com o Three.js, as descomprime ao carregar.
    this.loader.setMeshoptDecoder(MeshoptDecoder);
  }

  // Carrega antes os .glb que a cena vai usar. Chamado no enter() das
  // cenas (que é async quando precisa). Modelos procedurais não precisam.
  async preload(ids) {
    const jobs = ids.map(async (id) => {
      const entry = ASSETS[id];
      if (!entry || !entry.glb || this.cache.has(id)) return;
      try {
        // import.meta.env.BASE_URL respeita o "base" do vite.config.js,
        // então o caminho funciona em qualquer subpasta de hospedagem.
        const gltf = await this.loader.loadAsync(import.meta.env.BASE_URL + entry.glb);
        this.cache.set(id, prepareModel(gltf.scene, entry));
      } catch (error) {
        console.warn(`Falha ao carregar ${entry.glb}; usando placeholder.`, error);
      }
    });
    await Promise.all(jobs);
  }

  // true se o .glb deste id já está carregado (pronto para get()).
  has(id) {
    return this.cache.has(id);
  }

  // Retorna uma CÓPIA nova do modelo (cada nave na cena precisa da sua).
  get(id) {
    const entry = ASSETS[id];
    if (!entry) throw new Error(`Asset desconhecido: ${id}`);

    const template = this.cache.get(id);
    if (template) {
      // clone(true) copia a hierarquia; geometrias e materiais são
      // compartilhados com o molde (mais leve). Por isso as malhas do
      // molde são marcadas "keepResources": o dispose das cenas não as
      // libera, e o modelo continua pronto na memória para a próxima cena.
      return template.clone(true);
    }
    if (entry.procedural) {
      // Modelos procedurais são baratos: geramos um novo a cada pedido.
      return entry.procedural();
    }
    throw new Error(`Asset ${id} sem .glb carregado nem placeholder.`);
  }
}

// ---------------------------------------------------------------------
//  Preparação de um .glb carregado (feita uma vez, no molde do cache)
// ---------------------------------------------------------------------

function prepareModel(scene, entry) {
  scene.updateMatrixWorld(true);
  let model = scene;
  if (entry.mergeByMaterial) model = mergeByMaterial(scene, entry.keepSeparate);
  if (entry.splitPlumes) splitMeshBySockets(model, entry.splitPlumes.mesh, entry.splitPlumes.sockets);

  const recolored = new Set();
  const scaledMetal = new Set();
  model.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.userData.keepResources = true; // ver get() e core/dispose.js
    const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const material of materials) {
      if (entry.recolorReds !== undefined && !recolored.has(material)) {
        recolored.add(material);
        recolorReds(material, entry.recolorReds);
      }
      // Sem mapa de ambiente na atmosfera, metal puro fica escuro: o fator
      // reduz o metálico do arquivo (a textura MR continua mandando no resto).
      if (entry.metalnessScale !== undefined && !scaledMetal.has(material)) {
        scaledMetal.add(material);
        material.metalness *= entry.metalnessScale;
      }
      if (entry.anisotropy) {
        for (const key of ['map', 'normalMap', 'metalnessMap', 'roughnessMap']) {
          if (material[key]) material[key].anisotropy = entry.anisotropy;
        }
      }
      if (material.emissiveIntensity !== undefined) {
        material.emissiveIntensity *= entry.emissiveScale ?? 0.5;
        const exact = entry.emissiveByMaterial && entry.emissiveByMaterial[material.name];
        if (exact !== undefined) material.emissiveIntensity = exact;
      }
      // Vidro com "transmission" obriga o Three.js a renderizar a cena
      // inteira mais uma vez por quadro, só para o vidro. Trocamos por um
      // vidro escuro e brilhante opaco (como o da CR-09), bem mais barato.
      if (material.transmission > 0) {
        material.transmission = 0;
        material.roughness = Math.min(material.roughness, 0.15);
      }
    }
  });

  // Pontos de motor extras (para modelos que não trazem vazios engine_*).
  // Canos extras (para modelos que não trazem vazios muzzle_*).
  for (const [name, [x, y, z]] of Object.entries(entry.extraMuzzles || {})) {
    const socket = new THREE.Object3D();
    socket.name = name;
    socket.position.set(x, y, z);
    model.add(socket);
  }

  for (const [x, y, z] of entry.extraEngines || []) {
    const socket = new THREE.Object3D();
    socket.name = `engine_extra_${model.children.length}`;
    socket.position.set(x, y, z);
    model.add(socket);
  }

  // Escala para o comprimento desejado. O modelo fica dentro de um grupo
  // ("wrapper") para que escala/ajustes não briguem com a pose do arquivo.
  const wrapper = new THREE.Group();
  wrapper.add(model);
  if (entry.length) {
    const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
    model.scale.multiplyScalar(entry.length / size.z);
  }
  wrapper.userData = { ...(entry.userData || {}) };
  return wrapper;
}

// Junta todas as malhas que usam o mesmo material numa malha só.
// As geometrias são levadas para o espaço do modelo (aplicando a posição,
// rotação e escala de cada peça) antes de juntar. Vazios (canos, motores)
// são mantidos, com a mesma posição que tinham.
//   keepSeparate (opcional, RegExp) -> nós com esse nome NÃO são fundidos: ficam
//   inteiros (e podem ser girados pelo código), com a mesma posição no modelo.
function mergeByMaterial(scene, keepSeparate = null) {
  const groups = new Map(); // chave -> { material, geometries[] }
  const sockets = [];
  const separate = [];
  if (keepSeparate) {
    scene.traverse((obj) => {
      if (obj !== scene && keepSeparate.test(obj.name)) separate.push(obj);
    });
  }
  const isSeparate = (obj) => {
    for (let node = obj; node && node !== scene; node = node.parent) if (separate.includes(node)) return true;
    return false;
  };
  scene.traverse((obj) => {
    if (isSeparate(obj)) return; // peça mantida à parte (ver acima)
    if (obj.isMesh && !obj.isInstancedMesh && !obj.isSkinnedMesh) {
      const geometry = toFloatGeometry(obj.geometry).applyMatrix4(obj.matrixWorld);
      // Só dá para juntar geometrias com os mesmos atributos (posição,
      // normal, UV...) e o mesmo tipo (indexada ou não).
      const signature = Object.keys(geometry.attributes).sort().join(',') + (geometry.index ? '|i' : '|n');
      const key = `${obj.material.uuid}|${signature}`;
      if (!groups.has(key)) groups.set(key, { material: obj.material, geometries: [] });
      groups.get(key).geometries.push(geometry);
    } else if (!obj.isMesh && obj !== scene && obj.children.length === 0) {
      sockets.push(obj); // vazio "folha": canos, motores, câmera...
    }
  });

  const merged = new THREE.Group();
  merged.name = scene.name;
  for (const { material, geometries } of groups.values()) {
    const geometry = geometries.length === 1 ? geometries[0] : mergeGeometries(geometries, false);
    for (const g of geometries) if (g !== geometry) g.dispose();
    if (!geometry) continue;
    merged.add(new THREE.Mesh(geometry, material));
  }
  // Peças mantidas à parte: levam a posição de mundo para o grupo novo.
  for (const node of separate) merged.attach(node);
  for (const socket of sockets) {
    const copy = new THREE.Object3D();
    copy.name = socket.name;
    copy.userData = { ...socket.userData };
    socket.matrixWorld.decompose(copy.position, copy.quaternion, copy.scale);
    merged.add(copy);
  }
  return merged;
}

// Separa uma malha que junta várias peças soltas (ex.: as 6 plumas de fogo
// do CV-ACE-01 exportadas como UM objeto) em uma malha por vazio: cada
// triângulo vai para o vazio mais próximo (no plano X/Y, olhando de trás).
// Por quê: o jogo estica cada pluma a partir da BASE dela (engineGlow.js);
// numa malha única, as plumas com bases em profundidades diferentes se
// soltariam dos bocais. As peças novas ficam com o nome original + " #n".
function splitMeshBySockets(model, meshPrefix, socketPrefix) {
  let source = null;
  const sockets = [];
  model.traverse((obj) => {
    if (obj.isMesh && !source && obj.name.startsWith(meshPrefix)) source = obj;
    else if (!obj.isMesh && obj.name.startsWith(socketPrefix)) sockets.push(obj);
  });
  if (!source || sockets.length < 2 || !source.parent) return;
  const parent = source.parent;
  // Geometria no espaço do pai (o mesmo dos vazios), em Float32.
  source.updateMatrix();
  const geometry = toFloatGeometry(source.geometry).applyMatrix4(source.matrix);
  const centers = sockets.map((socket) => socket.position);
  const position = geometry.attributes.position;
  const index = geometry.index ? geometry.index.array : null;
  const triangleCount = (index ? index.length : position.count) / 3;
  const groups = centers.map(() => []);
  for (let t = 0; t < triangleCount; t++) {
    let cx = 0;
    let cy = 0;
    for (let k = 0; k < 3; k++) {
      const v = index ? index[t * 3 + k] : t * 3 + k;
      cx += position.getX(v) / 3;
      cy += position.getY(v) / 3;
    }
    let best = 0;
    let bestDistance = Infinity;
    centers.forEach((c, i) => {
      const d = (cx - c.x) ** 2 + (cy - c.y) ** 2;
      if (d < bestDistance) {
        bestDistance = d;
        best = i;
      }
    });
    groups[best].push(t);
  }
  groups.forEach((triangles, i) => {
    if (triangles.length === 0) return;
    // Geometria compacta (só os vértices desta peça): a caixa envolvente
    // dela precisa ser só da pluma, porque engineGlow.js usa o z mínimo.
    const part = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(geometry.attributes)) {
      const size = attribute.itemSize;
      const array = new Float32Array(triangles.length * 3 * size);
      let o = 0;
      for (const t of triangles) {
        for (let k = 0; k < 3; k++) {
          const v = index ? index[t * 3 + k] : t * 3 + k;
          for (let c = 0; c < size; c++) array[o++] = attribute.getComponent(v, c);
        }
      }
      part.setAttribute(name, new THREE.BufferAttribute(array, size));
    }
    const mesh = new THREE.Mesh(part, source.material);
    mesh.name = `${source.name} #${i}`;
    parent.add(mesh);
  });
  parent.remove(source);
  geometry.dispose();
}

// Troca o VERMELHO (e o laranja forte) de um material por outro tom,
// mantendo claro/escuro e saturação: cores (color, emissive) e as texturas
// de cor e de brilho, pixel a pixel. Usado para a versão do JOGADOR do
// Corvo: o mesmo modelo do ás pirata, mas com os destaques em outra cor,
// para não confundir as duas naves. Roxo, preto, cinza e a ferrugem
// (pouco saturada) não mudam.
const _hsl = { h: 0, s: 0, l: 0 };
function isRedHue(h) {
  return h < 0.075 || h > 0.94;
}
function recolorReds(material, hue) {
  for (const key of ['color', 'emissive']) {
    const color = material[key];
    if (!color) continue;
    color.getHSL(_hsl);
    if (_hsl.s > 0.5 && isRedHue(_hsl.h)) color.setHSL(hue, _hsl.s, _hsl.l);
  }
  for (const key of ['map', 'emissiveMap']) {
    const texture = material[key];
    if (texture && texture.image) recolorTexture(texture, hue);
  }
}
const _recoloredImages = new WeakMap(); // imagem original -> canvas pronto
function recolorTexture(texture, hue) {
  const image = texture.image;
  if (_recoloredImages.has(image)) {
    texture.image = _recoloredImages.get(image);
    texture.needsUpdate = true;
    return;
  }
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const data = pixels.data;
  const color = new THREE.Color();
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    // Atalho barato: só pixels em que o vermelho domina com folga.
    if (r < 40 || r < g * 1.4 || r < b * 1.3) continue;
    color.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
    color.getHSL(_hsl, THREE.SRGBColorSpace);
    if (_hsl.s < 0.45 || !isRedHue(_hsl.h)) continue;
    color.setHSL(hue, _hsl.s, _hsl.l, THREE.SRGBColorSpace);
    color.getRGB(color, THREE.SRGBColorSpace);
    data[i] = Math.round(color.r * 255);
    data[i + 1] = Math.round(color.g * 255);
    data[i + 2] = Math.round(color.b * 255);
  }
  context.putImageData(pixels, 0, 0);
  _recoloredImages.set(image, canvas);
  texture.image = canvas;
  texture.needsUpdate = true;
}

// Cópia da geometria com todos os atributos em Float32 comum.
// Por que: arquivos comprimidos (KHR_mesh_quantization) guardam posições
// como inteiros "normalizados" entre -1 e 1, e a escala real fica no nó.
// Aplicar a transformação do nó direto nesses inteiros estoura o limite
// de ±1 e achata a malha. Convertendo antes, a conta fica exata (e juntar
// geometrias exige atributos do mesmo tipo, de qualquer forma).
function toFloatGeometry(source) {
  const geometry = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(source.attributes)) {
    const size = attribute.itemSize;
    const array = new Float32Array(attribute.count * size);
    for (let i = 0; i < attribute.count; i++) {
      // getX/getY... já desfazem a normalização dos inteiros.
      for (let c = 0; c < size; c++) array[i * size + c] = attribute.getComponent(i, c);
    }
    geometry.setAttribute(name, new THREE.BufferAttribute(array, size));
  }
  if (source.index) geometry.setIndex(Array.from(source.index.array));
  return geometry;
}

// ---------------------------------------------------------------------
//  Pontos nomeados ("sockets")
// ---------------------------------------------------------------------

// Procura dentro do modelo os objetos cujo nome casa com a expressão.
// Ex.: findSockets(modelo, /^muzzle/i) -> [muzzle_L, muzzle_R]
export function findSockets(model, pattern) {
  const found = [];
  model.traverse((obj) => {
    if (pattern.test(obj.name)) found.push(obj);
  });
  return found;
}

// Canos das armas separados por grupo:
//   primary -> arma primária (par do nariz / "main")
//   dual    -> par extra das asas, para a arma dupla (Fase 2)
// Vale a propriedade extra weapon_group do Blender; sem ela, o nome decide.
export function findWeaponSockets(model) {
  const primary = [];
  const dual = [];
  for (const socket of findSockets(model, /^muzzle/i)) {
    const group = socket.userData.weapon_group || (/dual|wing/i.test(socket.name) ? 'dual' : 'primary');
    (group === 'dual' ? dual : primary).push(socket);
  }
  return { primary, dual };
}

// Saídas dos motores (aceita os dois nomes usados nos modelos).
export function findEngineSockets(model) {
  return findSockets(model, /^(engine|thruster)/i);
}
