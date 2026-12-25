import * as THREE from 'three';

// =====================================================================
//  ai.js — IA inimiga de DOGFIGHT.
//
//  Um piloto de verdade não voa reto de encontro ao inimigo: isso é
//  trocar tiros de frente (os dois se acertam) e arriscar colidir. O
//  objetivo do dogfight é chegar ATRÁS do adversário ("na cauda dele") e
//  atirar de lá, onde ele não consegue revidar. Por isso a IA tem estes
//  estados:
//
//    attack  -> já está com o alvo à frente. Persegue em "lag pursuit"
//               (mira um pouco ATRÁS do alvo, o que a encaixa na cauda
//               dele sem passar direto) e, perto e alinhada, troca para
//               "lead pursuit" (mira onde o alvo VAI estar) e atira.
//    turn    -> o alvo saiu da frente: curva fechada na direção dele,
//               reduzindo a velocidade para o raio de curva ficar menor.
//               É aqui que acontece a "briga em círculos" (turn fight).
//    merge   -> os dois estão de frente um para o outro: em vez de
//               colidir, passa DE LADO (com um afastamento lateral),
//               pode dar uns tiros de longe, e depois do cruzamento volta
//               para "turn" para tentar pegar a cauda do jogador.
//    extend  -> perto demais e sem vantagem: acelera para longe para
//               ganhar espaço e voltar à luta numa posição melhor.
//    evade   -> manobra brusca ao levar tiro (quebra a mira do jogador) ou
//               para despistar um laser teleguiado (curva perpendicular a
//               ele, o "beam": quanto mais ágil a nave, maior a chance).
//    retreat -> com pouca vida, foge uma vez (o escudo regenera) e volta.
//
//  ESTILO DE LUTA — cada inimigo usa o seu ponto forte, como caças reais
//  (um F-16 contra um Su-27 não lutam do mesmo jeito):
//
//    'turn'   -> "turn fighter": vira melhor que o adversário. Reduz a
//                velocidade nas curvas e briga em círculos até pegar a
//                cauda do jogador.
//    'energy' -> "energy fighter" (boom & zoom): é mais rápido. Passa em
//                alta velocidade atirando, sobe com boost para longe
//                ("zoom"), faz a volta aberta sem perder velocidade e
//                ataca de novo. Nunca aceita a briga lenta em curva.
//    'auto'   -> escolhe sozinho comparando a nave dele com a do jogador:
//                se a vantagem relativa em curva for maior que a de
//                velocidade, luta em curva; senão, luta com energia.
//
//  Por cima de qualquer estado existe o DESVIO DE COLISÃO: se a IA prevê
//  que vai bater numa nave (jogador ou colega) ou numa rocha nos próximos
//  segundos, ela desvia primeiro e só depois volta ao que estava fazendo.
//  Nenhum inimigo é suicida.
//
//  ATAQUE A ESTRUTURAS (Fase 4, missões "Defender posição"): quem tem
//  brain.assignment = 'structure' ignora o dogfight e faz PASSADAS na
//  estrutura, como um bombardeiro de verdade:
//    run       -> aponta para a estrutura e atira enquanto se aproxima
//    breakaway -> perto demais: arremete para longe, ganha distância e
//                 volta para outra passada
//  Caças mandados à estrutura largam o ataque e vêm atrás do jogador se
//  ele os atingir (distractible); bombardeiros não se distraem.
//
//  TERRENO (atmosfera): por cima de tudo, a IA prevê onde estará em ~2 s
//  e arremete se for passar perto do chão; acima do teto, desce.
//
//  A IA não mexe na nave diretamente: só preenche ship.controls, como o
//  input faz para o jogador. Inimigos usam o mesmo voo e as mesmas armas.
// =====================================================================

const MERGE_RANGE = 450; // distância em que um "de frente" vira cruzamento lateral
const MERGE_BREAK_DISTANCE = 250; // no cruzamento: atira até aqui, depois desvia de lado
const LAG_DISTANCE = 25; // quanto atrás do alvo mirar na perseguição
const COLLISION_HORIZON = 1.5; // segundos à frente para prever colisões (mais que isso
// faria a IA "desviar" de quem ela só está perseguindo e parar de atirar)
// Ao abrir distância (extend), para de fugir e volta à luta ao atingir
// esta distância. O energy fighter abre mais espaço para ganhar velocidade.
const EXTEND_DISTANCE = { turn: 200, energy: 260 };
const SAFETY_MARGIN = 14; // folga extra (unidades) além dos raios das naves
// Passadas na estrutura: arremete a esta distância da superfície dela e
// só volta para outra passada depois de abrir esta distância.
const RUN_BREAK_MARGIN = 140;
const RUN_RESTART_DISTANCE = 480;
// Terreno: altura mínima (acima do chão) que a IA aceita e quantos
// segundos à frente ela olha.
const GROUND_CLEARANCE = 45;
const TERRAIN_HORIZON = 2;

// Cossenos de ângulos (comparar produto escalar é mais barato que acos).
const COS_50 = Math.cos((50 * Math.PI) / 180);
const COS_40 = Math.cos((40 * Math.PI) / 180);

// Vetores reaproveitados (evita criar lixo a cada quadro).
const _forward = new THREE.Vector3();
const _targetForward = new THREE.Vector3();
const _toTarget = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _aimPoint = new THREE.Vector3();
const _side = new THREE.Vector3();
const _local = new THREE.Vector3();
const _inverse = new THREE.Quaternion();
const _point = new THREE.Vector3();
const _rel = new THREE.Vector3();
const _relVel = new THREE.Vector3();
const _away = new THREE.Vector3();
const _flat = new THREE.Vector3();

export function createBrain(aiDef) {
  return {
    def: aiDef,
    state: 'attack',
    stateTimer: 0,
    // Atraso entre "decisões" para a IA não reagir instantaneamente
    // (com reação zero ela pareceria um robô perfeito e injusto).
    decisionTimer: Math.random() * aiDef.reaction,
    evadeDirection: new THREE.Vector3(),
    mergeSide: 1, // +1 passa pela direita do alvo, -1 pela esquerda
    hasRetreated: false,
    extendCooldown: 0, // segundos até poder fugir (extend) de novo
    style: aiDef.style === 'energy' ? 'energy' : 'turn', // recalculado se 'auto'
    // Quem atacar: 'player' (dogfight) ou 'structure' (passadas na
    // estrutura defendida). A onda da missão pode trocar (spawnEnemy).
    assignment: aiDef.target || 'player',
  };
}

// Escolhe o estilo de luta pelo ponto forte da nave em relação ao alvo.
function chooseStyle(ship, target, def) {
  if (def.style === 'turn' || def.style === 'energy') return def.style;
  const turnAdvantage = ship.stats.turnRate / target.stats.turnRate;
  const speedAdvantage = ship.stats.maxSpeed / target.stats.maxSpeed;
  return turnAdvantage >= speedAdvantage ? 'turn' : 'energy';
}

// ctx = { target, arenaRadius, ships, obstacles, missiles, structures, terrain }
export function updateAI(ship, dt, ctx) {
  const brain = ship.brain;
  const def = brain.def;
  const controls = ship.controls;
  controls.fire = false;
  controls.boost = false;
  brain.stateTimer -= dt;
  brain.extendCooldown -= dt;
  brain.decisionTimer -= dt;

  const target = ctx.target && ctx.target.alive ? ctx.target : null;
  ship.getForward(_forward);
  const structure = structureTarget(ship, ctx);

  if (structure && ship.position.length() <= ctx.arenaRadius) {
    attackStructure(ship, structure, ctx);
  } else if (!target) {
    // Sem alvo (jogador destruído): voa em círculos largos pela arena.
    _point.set(0, 0, 0);
    steerTowards(ship, _point);
    controls.yaw = Math.max(controls.yaw, 0.4);
    controls.throttle = 0;
  } else if (ship.position.length() > ctx.arenaRadius) {
    // Fora da arena: volta para o centro, independentemente do estado.
    _point.set(0, 0, 0);
    steerTowards(ship, _point);
    controls.throttle = 1;
  } else if (target.cloaked) {
    // Jogador camuflado (stealth, systems/stealth.js): perdeu o rastro.
    searchFor(ship, target);
  } else {
    if (!brain.lastSeen) brain.lastSeen = new THREE.Vector3();
    brain.lastSeen.copy(target.position);
    brain.searchPoint = null;
    fight(ship, target, dt, ctx);
  }

  // Desvio de colisão tem a palavra final sobre os controles.
  avoidCollisions(ship, ctx);
}

// Alvo camuflado: vai até o último lugar em que o viu e procura em volta
// (pontos sorteados a até 250 m dali), devagar e SEM atirar. Quando o
// stealth acaba, o combate normal recomeça de onde o inimigo estiver.
function searchFor(ship, target) {
  const brain = ship.brain;
  const controls = ship.controls;
  if (!brain.lastSeen) brain.lastSeen = target.position.clone();
  if (!brain.searchPoint) brain.searchPoint = brain.lastSeen.clone();
  if (ship.position.distanceTo(brain.searchPoint) < 80) {
    brain.searchPoint
      .set(Math.random() - 0.5, (Math.random() - 0.5) * 0.4, Math.random() - 0.5)
      .normalize()
      .multiplyScalar(80 + Math.random() * 170)
      .add(brain.lastSeen);
  }
  steerTowards(ship, brain.searchPoint);
  controls.throttle = 0;
  controls.fire = false;
}

// Decide e executa o comportamento de combate contra "target".
function fight(ship, target, dt, ctx) {
  const brain = ship.brain;
  const def = brain.def;
  const controls = ship.controls;

  // --- Geometria do combate ---
  _toTarget.subVectors(target.position, ship.position);
  const distance = _toTarget.length();
  _dir.copy(_toTarget).divideScalar(distance || 1);
  target.getForward(_targetForward);
  // noseOn: 1 = o alvo está bem à frente do MEU nariz; -1 = atrás de mim.
  const noseOn = _forward.dot(_dir);
  // targetNoseOn: 1 = o alvo está apontando para MIM.
  const targetNoseOn = -_targetForward.dot(_dir);
  // onTail: o alvo voa para longe de mim = estou na cauda dele (vantagem).
  const onTail = _targetForward.dot(_dir) > 0.3;
  const weaponRange = ship.weapon ? ship.weapon.range * 0.85 : 500;
  const fighting = brain.state === 'attack' || brain.state === 'turn';
  const geometry = { noseOn, targetNoseOn, onTail, distance, weaponRange };

  // --- Decisões (só quando "dá tempo de pensar") ---
  if (brain.decisionTimer <= 0) {
    brain.decisionTimer = def.reaction;
    brain.style = chooseStyle(ship, target, def);
    const hullFraction = ship.hull / ship.maxHull;

    const incoming = incomingMissile(ship, ctx.missiles);
    if (incoming && brain.state !== 'evade') {
      // Laser teleguiado vindo: prioridade máxima, curva para despistar.
      startMissileDefense(ship, brain, incoming);
    } else if (brain.state !== 'retreat' && !brain.hasRetreated && hullFraction < def.retreatAtHull) {
      // Recua uma vez por vida: fugir para sempre seria chato de caçar.
      enterState(brain, 'retreat', def.retreatTime);
      brain.hasRetreated = true;
    } else if (fighting && ship.justHit && Math.random() < def.dodgeChance) {
      startEvade(ship, brain, 0.8 + Math.random() * 0.8);
    } else if (fighting && noseOn > 0.6 && targetNoseOn > 0.6 && distance < MERGE_RANGE && distance > 150) {
      // Vindo de frente de longe: passe de frente com cruzamento lateral,
      // nunca colisão. (Mais perto que isso, já no meio da briga em
      // curva, quem evita a batida é o desvio de colisão.)
      brain.mergeSide = Math.random() < 0.5 ? 1 : -1;
      enterState(brain, 'merge', 6);
    } else if (fighting && brain.style === 'energy' && distance < (def.minRange ?? 50) && !onTail && brain.extendCooldown <= 0) {
      // Energy fighter perto demais sem estar na cauda: abre distância.
      // (O turn fighter NÃO faz isso: briga de perto é o ponto forte dele.)
      enterState(brain, 'extend', 1.2 + Math.random());
    }
    ship.justHit = false;
  }

  // Estados temporários acabam em "turn" (volta a procurar o alvo).
  if (!fighting && brain.state !== 'merge' && brain.stateTimer <= 0) {
    brain.state = 'turn';
  }

  // --- Comportamento do estado atual ---
  switch (brain.state) {
    case 'attack': {
      if (brain.style === 'energy') {
        energyAttack(ship, target, geometry);
        break;
      }
      if (noseOn < COS_50) {
        brain.state = 'turn';
        turnTowards(ship, target, geometry);
        break;
      }
      pursueTail(ship, target, geometry);
      break;
    }

    case 'turn':
      turnTowards(ship, target, geometry);
      break;

    case 'merge': {
      controls.throttle = 1;
      if (distance > MERGE_BREAK_DISTANCE) {
        // Ainda longe: aponta para onde o alvo vai estar e atira (o tiro
        // de frente de longe, como num passe real).
        const projectileSpeed = ship.weapon ? ship.weapon.projectileSpeed : 300;
        _aimPoint.copy(target.position).addScaledVector(target.velocity, (distance / projectileSpeed) * def.leadSkill);
        const local = steerTowards(ship, _aimPoint);
        controls.fire = distance < weaponRange && angleOf(local) < fireCone(ship, target, distance);
      } else {
        // Perto: mira num ponto AO LADO do alvo, e os dois se cruzam com
        // folga. "_side" = direção perpendicular à linha entre as naves.
        _side.set(1, 0, 0).applyQuaternion(ship.quaternion);
        _side.addScaledVector(_dir, -_side.dot(_dir)).normalize().multiplyScalar(brain.mergeSide);
        _aimPoint.copy(target.position).addScaledVector(_side, def.mergeOffset ?? 70);
        steerTowards(ship, _aimPoint);
      }
      // O alvo ficou de lado ou para trás: cruzamento feito, hora de virar.
      if (noseOn < 0.2 || brain.stateTimer <= 0) brain.state = 'turn';
      break;
    }

    case 'extend':
      // Abre espaço voando PARA LONGE do alvo (misturado com a direção
      // atual, para não dar meia-volta brusca), subindo e com boost. O
      // energy fighter sobe mais (o "zoom" do boom & zoom).
      _point.set(0, 1, 0).applyQuaternion(ship.quaternion).multiplyScalar(brain.style === 'energy' ? 80 : 40);
      _point.addScaledVector(_forward, 100).addScaledVector(_dir, -200).add(ship.position);
      steerTowards(ship, _point);
      controls.throttle = 1;
      controls.boost = ship.energy > 40;
      // Já abriu espaço suficiente (ou o tempo acabou): volta para a luta.
      // O cooldown impede emendar uma fuga na outra: sem ele, a nave
      // ficaria "fugindo" para sempre sem nunca atirar.
      if (distance > EXTEND_DISTANCE[brain.style] || brain.stateTimer <= 0) {
        brain.state = 'turn';
        brain.extendCooldown = 4;
      }
      break;

    case 'evade':
      _point.copy(ship.position).addScaledVector(brain.evadeDirection, 200);
      steerTowards(ship, _point);
      controls.throttle = 1;
      controls.boost = ship.energy > 20;
      break;

    case 'retreat':
      // Foge na direção oposta ao alvo, com um "zigue-zague" lateral para
      // não ser um alvo fácil pelas costas.
      _point.copy(ship.position).sub(target.position).normalize().multiplyScalar(200);
      _point.addScaledVector(brain.evadeDirection, 60 * Math.sin(brain.stateTimer * 2.5));
      _point.add(ship.position);
      steerTowards(ship, _point);
      controls.throttle = 1;
      controls.boost = ship.energy > 40;
      break;
  }
}

// ---------------------------------------------------------------------
//  Ataque a estruturas (missões "Defender posição")
// ---------------------------------------------------------------------

// A estrutura que esta nave deve atacar, ou null (= dogfight normal).
function structureTarget(ship, ctx) {
  const brain = ship.brain;
  if (brain.assignment !== 'structure') return null;
  const structure = (ctx.structures || []).find((s) => s.alive);
  if (!structure) {
    brain.assignment = 'player';
    return null;
  }
  // Distração: um caça que leva tiro larga a estrutura e vai revidar.
  // É a ferramenta do jogador para proteger a estação: chamar a atenção.
  if (ship.justHit && brain.def.distractible !== false) {
    brain.assignment = 'player';
    enterState(brain, 'turn', 0);
    return null;
  }
  return structure;
}

// Passadas de ataque: aproxima atirando, arremete perto da estrutura,
// abre distância e volta. Sem "briga em curva": a estrutura não foge.
function attackStructure(ship, structure, ctx) {
  const brain = ship.brain;
  const def = brain.def;
  const controls = ship.controls;
  _toTarget.subVectors(structure.position, ship.position);
  const distance = _toTarget.length();
  _dir.copy(_toTarget).divideScalar(distance || 1);

  if (brain.decisionTimer <= 0) {
    brain.decisionTimer = def.reaction;
    const incoming = incomingMissile(ship, ctx.missiles);
    if (incoming && brain.state !== 'evade') {
      startMissileDefense(ship, brain, incoming);
    } else if (ship.justHit && brain.state === 'run' && Math.random() < def.dodgeChance) {
      startEvade(ship, brain, 0.6 + Math.random() * 0.6);
    }
    ship.justHit = false;
  }
  // Vindo do dogfight (ou de um estado que não existe aqui): começa uma passada.
  if (brain.state !== 'run' && brain.state !== 'breakaway' && brain.state !== 'evade') brain.state = 'run';

  if (brain.state === 'evade') {
    if (brain.stateTimer > 0) {
      _point.copy(ship.position).addScaledVector(brain.evadeDirection, 200);
      steerTowards(ship, _point);
      controls.throttle = 1;
      controls.boost = ship.energy > 20;
      return;
    }
    brain.state = 'run';
  }

  if (brain.state === 'breakaway') {
    // Foge da estrutura numa curva: mistura "para longe" com o lado
    // sorteado ao arremeter (sem dar meia-volta seca).
    _away.subVectors(ship.position, structure.position).normalize().add(brain.evadeDirection).normalize();
    _point.copy(ship.position).addScaledVector(_away, 300);
    steerTowards(ship, _point);
    controls.throttle = 1;
    controls.boost = ship.energy > 40;
    const farEnough = distance > structure.radius + RUN_RESTART_DISTANCE;
    if ((brain.stateTimer <= 0 && farEnough) || brain.stateTimer < -6) brain.state = 'run';
    return;
  }

  // --- Passada (run) ---
  const local = steerTowards(ship, structure.position);
  const weaponRange = ship.weapon ? ship.weapon.range * 0.9 : 500;
  controls.throttle = distance > 700 ? 1 : 0;
  controls.boost = distance > 900 && ship.energy > 50;
  // Alvo grande: o cone de tiro é o tamanho aparente da estrutura.
  const cone = Math.max(def.aimCone, Math.atan((structure.radius * 0.8) / Math.max(distance, 1)));
  controls.fire = distance < weaponRange && angleOf(local) < cone;

  if (distance < structure.radius + RUN_BREAK_MARGIN) {
    // Arremete para um lado sorteado, puxando um pouco para cima.
    brain.evadeDirection.set(Math.random() - 0.5, 0, Math.random() - 0.5);
    brain.evadeDirection.addScaledVector(_dir, -brain.evadeDirection.dot(_dir));
    brain.evadeDirection.normalize().add(_flat.set(0, 0.35, 0)).normalize();
    enterState(brain, 'breakaway', 3 + Math.random() * 2);
  }
}

// Perseguição pela cauda (a posição de vantagem do dogfight).
//  - Longe: "lag pursuit", mirando um pouco ATRÁS do alvo para se encaixar
//    na cauda dele sem ultrapassá-lo (mirar direto nele faz passar por ele
//    e ficar na frente, virando o alvo).
//  - Perto ou já alinhado: "lead pursuit", puxando a mira para ONDE O
//    ALVO VAI ESTAR, que é o que permite atirar numa briga em curva.
function pursueTail(ship, target, { noseOn, distance, weaponRange }) {
  const def = ship.brain.def;
  const controls = ship.controls;
  const inRange = distance < weaponRange;
  if (inRange && (noseOn > 0.85 || distance < def.preferredRange)) {
    const projectileSpeed = ship.weapon ? ship.weapon.projectileSpeed : 300;
    const timeToHit = distance / projectileSpeed;
    _aimPoint.copy(target.position).addScaledVector(target.velocity, timeToHit * def.leadSkill);
  } else {
    _aimPoint.copy(target.position).addScaledVector(_targetForward, -LAG_DISTANCE);
  }
  const local = steerTowards(ship, _aimPoint);

  // Controle de distância: aproxima se longe; se perto, segura a
  // velocidade (em vez de ultrapassar o alvo e ficar na frente dele).
  if (distance > def.preferredRange * 1.4) {
    controls.throttle = 1;
    controls.boost = distance > 500 && ship.energy > 50;
  } else if (distance < def.preferredRange * 0.7) {
    controls.throttle = -1;
  } else {
    controls.throttle = 0;
  }
  controls.fire = angleOf(local) < fireCone(ship, target, distance) && inRange && distance > 15;
}

// Ataque do energy fighter.
//  - Já está na cauda do alvo: aproveita a vantagem e persegue como
//    qualquer caça (não há por que fugir de quem está de costas).
//  - O alvo está virado para ele ou cruzando: passada rápida ("boom"),
//    atirando com mira antecipada; ao chegar perto ou passar do alvo, sobe
//    para longe ("zoom") em vez de entrar numa briga lenta em curva.
function energyAttack(ship, target, geometry) {
  const { noseOn, onTail, distance, weaponRange } = geometry;
  const brain = ship.brain;
  const def = brain.def;
  const controls = ship.controls;
  if (onTail && noseOn > COS_50 && distance > (def.minRange ?? 50)) {
    pursueTail(ship, target, geometry);
    return;
  }
  const projectileSpeed = ship.weapon ? ship.weapon.projectileSpeed : 300;
  const timeToHit = distance / projectileSpeed;
  _aimPoint.copy(target.position).addScaledVector(target.velocity, timeToHit * def.leadSkill);
  const local = steerTowards(ship, _aimPoint);
  controls.throttle = 1;
  controls.boost = distance > 300 && ship.energy > 50;
  controls.fire = angleOf(local) < fireCone(ship, target, distance) && distance < weaponRange && distance > 15;
  // Passou do alvo (ele ficou de lado/atrás e perto) ou chegou perto
  // demais: sai para ganhar distância e altura. Se o alvo saiu do nariz
  // mas está longe, só faz a curva de volta.
  const passed = distance < (def.minRange ?? 50) * 1.5 || (noseOn < COS_50 && distance < 250);
  if (passed && brain.extendCooldown <= 0) {
    enterState(brain, 'extend', 1 + Math.random() * 0.6);
  } else if (noseOn < COS_50) {
    brain.state = 'turn';
  }
}

// Volta na direção do alvo depois de um cruzamento ou de perdê-lo de vista.
//  - turn fighter: curva FECHADA, reduzindo a velocidade (o "turn fight").
//  - energy fighter: curva ABERTA mantendo a velocidade; se o alvo estiver
//    na cauda dele e perto, usa o boost para escapar (extend) em vez de
//    brigar devagar — mas só com energia para isso; sem energia, briga.
function turnTowards(ship, target, { noseOn, targetNoseOn, distance, weaponRange }) {
  const brain = ship.brain;
  const controls = ship.controls;
  const local = steerTowards(ship, target.position);
  if (brain.style === 'energy') {
    controls.throttle = ship.speed < ship.stats.cruiseSpeed ? 1 : 0;
    if (distance < 200 && noseOn < 0.3 && targetNoseOn > 0.7 && ship.energy > 60 && brain.extendCooldown <= 0) {
      enterState(brain, 'extend', 1.5 + Math.random());
      return;
    }
  } else {
    // Raio de curva = velocidade / taxa de giro: devagar, a nave vira
    // mais fechado. Com o alvo muito fora do nariz, reduz para dentro da
    // curva; quase alinhado, mantém a velocidade de cruzeiro.
    controls.throttle = noseOn < 0.3 ? -1 : 0;
  }
  // Tiro oportunista se, no meio da curva, o alvo cruzar a mira.
  controls.fire = angleOf(local) < fireCone(ship, target, distance) && distance < weaponRange && distance > 15;
  if (noseOn > COS_40) brain.state = 'attack';
}

// ---------------------------------------------------------------------
//  Desvio de colisão
// ---------------------------------------------------------------------

// Se houver risco de bater em algo, sobrescreve os controles com uma
// manobra de desvio. Retorna true se desviou.
function avoidCollisions(ship, ctx) {
  // 0. Terreno e teto (só na atmosfera).
  if (ctx.terrain && avoidTerrain(ship, ctx.terrain)) return true;

  // 1. Rochas à frente: olha um "tubo" na direção do voo.
  const lookAhead = Math.max(80, ship.speed * 2.5);
  for (const rock of ctx.obstacles || []) {
    _rel.subVectors(rock.position, ship.position);
    const along = _rel.dot(_forward); // distância à frente
    if (along <= 0 || along > lookAhead + rock.radius) continue;
    // Distância lateral entre o centro da rocha e a linha de voo.
    _away.copy(_rel).addScaledVector(_forward, -along);
    const clearance = rock.radius + ship.radius + 10;
    if (_away.lengthSq() < clearance * clearance) {
      // Desvia para o lado oposto ao centro da rocha.
      _away.negate();
      if (_away.lengthSq() < 1) _away.set(0, 1, 0).applyQuaternion(ship.quaternion);
      steerAway(ship, _away.normalize());
      return true;
    }
  }

  // 2. Outras naves (jogador e colegas): prevê o ponto de MAIOR
  // APROXIMAÇÃO das duas trajetórias nos próximos segundos. Se nesse
  // momento elas estiverem perto demais, desvia agora.
  for (const other of ctx.ships || []) {
    if (other === ship || !other.alive) continue;
    _rel.subVectors(other.position, ship.position);
    if (_rel.lengthSq() > 300 * 300) continue;
    _relVel.subVectors(other.velocity, ship.velocity);
    const speedSq = _relVel.lengthSq();
    // t = instante da maior aproximação (0 se já estão se afastando).
    let t = speedSq > 1 ? -_rel.dot(_relVel) / speedSq : 0;
    t = Math.max(0, Math.min(COLLISION_HORIZON, t));
    // Onde a outra nave estará em relação a mim nesse instante.
    _away.copy(_rel).addScaledVector(_relVel, t);
    const safe = ship.radius + other.radius + SAFETY_MARGIN;
    if (_away.lengthSq() < safe * safe) {
      _away.negate(); // fugir do ponto onde ela vai estar
      if (_away.lengthSq() < 1) {
        // Rota exatamente de frente: escolhe a direita da própria nave.
        _away.set(1, 0, 0).applyQuaternion(ship.quaternion);
      }
      steerAway(ship, _away.normalize());
      return true;
    }
  }
  return false;
}

// Chão: olha onde a nave está e onde estará em TERRAIN_HORIZON segundos;
// se qualquer um dos dois ficar abaixo da altura mínima, arremete (nariz
// para cima, motor no máximo: subir em atmosfera custa velocidade).
// Teto: acima de maxAltitude, desce suavemente.
function avoidTerrain(ship, terrain) {
  const pos = ship.position;
  _point.copy(pos).addScaledVector(ship.velocity, TERRAIN_HORIZON);
  const ground = Math.max(terrain.heightAt(pos.x, pos.z), terrain.heightAt(_point.x, _point.z));
  const floor = ground + GROUND_CLEARANCE + ship.radius;
  // Direção de voo "achatada" (sem subir/descer), para o ponto de mira.
  _flat.set(_forward.x, 0, _forward.z);
  if (_flat.lengthSq() < 0.01) _flat.set(ship.velocity.x, 0, ship.velocity.z);
  if (_flat.lengthSq() < 0.01) _flat.set(0, 0, -1);
  _flat.normalize();

  if (pos.y < floor || _point.y < floor) {
    _point.copy(pos).addScaledVector(_flat, 120).add(_away.set(0, 160, 0));
    steerTowards(ship, _point);
    ship.controls.throttle = 1;
    ship.controls.fire = false;
    return true;
  }
  if (terrain.maxAltitude !== undefined && pos.y > terrain.maxAltitude - 30) {
    _point.copy(pos).addScaledVector(_flat, 200).add(_away.set(0, -90, 0));
    steerTowards(ship, _point);
    return true;
  }
  return false;
}

function steerAway(ship, awayDirection) {
  // Ponto um pouco à frente e bem para o lado do perigo: a nave faz uma
  // curva para fora sem dar meia-volta.
  _point.copy(ship.position).addScaledVector(_forward, 60).addScaledVector(awayDirection, 150);
  steerTowards(ship, _point);
  ship.controls.throttle = 0;
  ship.controls.fire = false;
}

// ---------------------------------------------------------------------
//  Utilitários
// ---------------------------------------------------------------------

function enterState(brain, state, duration) {
  brain.state = state;
  brain.stateTimer = duration;
}

// Laser teleguiado perseguindo esta nave e a menos de 500 m (ou null).
function incomingMissile(ship, missiles) {
  for (const missile of missiles || []) {
    if (missile.target !== ship) continue;
    if (missile.object3d.position.distanceToSquared(ship.position) < 500 * 500) return missile;
  }
  return null;
}

// Defesa contra o laser teleguiado: curva forte até voar PERPENDICULAR
// à linha entre a nave e o raio. Assim o raio precisa girar o máximo
// possível para acompanhar e pode perder o alvo do campo de visão.
// Escolhe o lado mais próximo da direção atual (a curva mais curta).
function startMissileDefense(ship, brain, missile) {
  const lineOfSight = new THREE.Vector3().subVectors(missile.object3d.position, ship.position).normalize();
  const heading = ship.getForward(new THREE.Vector3());
  brain.evadeDirection.copy(heading).addScaledVector(lineOfSight, -heading.dot(lineOfSight));
  if (brain.evadeDirection.lengthSq() < 0.01) {
    // Raio vindo exatamente de frente ou de trás: qualquer lado serve.
    brain.evadeDirection.set(0, 1, 0).applyQuaternion(ship.quaternion).cross(lineOfSight);
  }
  brain.evadeDirection.normalize();
  enterState(brain, 'evade', 2.5);
}

function startEvade(ship, brain, duration) {
  // Direção aleatória mais ou menos perpendicular ao nariz.
  const forward = ship.getForward(new THREE.Vector3());
  brain.evadeDirection.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
  brain.evadeDirection.addScaledVector(forward, -brain.evadeDirection.dot(forward)).normalize();
  enterState(brain, 'evade', duration);
}

// Ângulo entre o nariz e uma direção local (normalizada) da nave.
function angleOf(local) {
  return Math.acos(Math.max(-1, Math.min(1, -local.z)));
}

// Cone de tiro: o do piloto (aimCone) ou, de perto, o tamanho aparente
// da nave alvo — a 30 m um caça ocupa bem mais que 5° na mira.
function fireCone(ship, target, distance) {
  return Math.max(ship.brain.def.aimCone, Math.atan(target.radius / Math.max(distance, 1)));
}

// Ajusta arfagem/guinada/rolagem da nave para apontar o nariz para "point".
// Retorna a direção do ponto no espaço LOCAL da nave (normalizada), que
// serve para saber o ângulo até o alvo.
//
// Exportada porque o piloto automático do jogador (quando sai da arena)
// usa a mesma lógica.
export function steerTowards(ship, point) {
  // Converte o ponto para o referencial da nave: x>0 = à direita,
  // y>0 = acima, z<0 = à frente.
  _local.subVectors(point, ship.position);
  _inverse.copy(ship.quaternion).invert();
  _local.applyQuaternion(_inverse).normalize();

  const controls = ship.controls;
  // Quanto "força" a curva por unidade de erro. Alto o bastante para usar
  // a curva máxima já com ~12° de erro: com ganho baixo, contra um alvo
  // que não para de virar, a nave ficaria sempre um pouco atrás dele
  // (erro constante) e nunca alinharia a mira.
  const gain = 5;
  controls.yaw = clamp(_local.x * gain);
  controls.pitch = clamp(_local.y * gain);
  if (_local.z > 0) {
    // Alvo atrás: curva máxima para o lado onde ele está.
    controls.yaw = _local.x >= 0 ? 1 : -1;
    if (Math.abs(_local.y) > Math.abs(_local.x)) controls.pitch = _local.y >= 0 ? 1 : -1;
  }
  // Rolar um pouco para o lado da curva deixa a manobra mais natural
  // ("inclina e puxa", como um avião).
  controls.roll = clamp(_local.x * 1.2) * 0.6;
  return _local;
}

function clamp(value) {
  return Math.max(-1, Math.min(1, value));
}
