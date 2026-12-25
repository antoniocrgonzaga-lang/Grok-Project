import { findAssistTarget } from '../systems/aimAssist.js';
import { createStealth, updateStealth, endStealth, disposeStealth } from '../systems/stealth.js';
import { BeamSystem } from '../systems/beam.js';
import * as THREE from 'three';
import { BaseScene } from '../core/BaseScene.js';
import { Ship } from '../entities/Ship.js';
import { SHIPS } from '../data/ships.js';
import { ENEMIES } from '../data/enemies.js';
import { STRUCTURES } from '../data/structures.js';
import { Structure } from '../entities/Structure.js';
import { PARTS } from '../data/parts.js';
import { getActiveShip } from '../systems/save.js';
import { updateFlight } from '../systems/flight.js';
import { WeaponSystem } from '../systems/weapons.js';
import { MissileSystem } from '../systems/missiles.js';
import { updateLock, pickTargetInFront } from '../systems/targeting.js';
import { computeLoadout } from '../systems/loadout.js';
import { Effects } from '../systems/effects.js';
import { createBrain, updateAI, steerTowards } from '../systems/ai.js';
import { resolveShipCollisions, resolveObstacleCollisions, resolveTerrainCollisions } from '../systems/collision.js';
import { ChaseCamera } from '../systems/chaseCamera.js';
import { HUD } from '../ui/HUD.js';
import { TouchControls } from '../ui/TouchControls.js';
import { PauseMenu } from '../ui/PauseMenu.js';
import { t, locShip, locEnemy, locStructure } from '../i18n/index.js';
import { TurretSystem } from '../systems/turrets.js';

// =====================================================================
//  FlightScene — base comum das cenas em que o jogador PILOTA a nave:
//  a missão de combate (MissionScene) e a mineração (MiningScene).
//
//  Por que existe: as duas cenas têm a mesma nave, o mesmo voo, as
//  mesmas armas, inimigos, colisões, câmera, HUD e pausa. Sem esta base,
//  cada correção (ex.: na pausa) teria que ser feita duas vezes.
//
//  O que a cena filha faz:
//   1. no enter(): super.enter() e
//      await this.enterFlight({ createEnv, extraModels, pause })
//      (createEnv monta o ambiente DEPOIS de os modelos carregarem, para
//      ele poder usar os planetas .glb)
//   2. no update(): if (!this.handlePause()) return;
//      this.updateFlightWorld(dt); depois a lógica própria e o HUD
//   3. marca this.ended = true quando a cena está acabando (a pausa
//      deixa de funcionar; o jogador ainda pilota até a troca de cena)
//
//  Ordem de atualização por quadro (importa!):
//   1. controles (input do jogador, IA dos inimigos)
//   2. voo (move as naves)
//   3. armas (disparos, projéteis e laser teleguiado)
//   4. colisões
//   5. efeitos, câmera, cenário
// =====================================================================

export class FlightScene extends BaseScene {
  // createEnv   -> função que monta o ambiente (environments/) e o
  //                retorna, com flight, arenaRadius, obstacles,
  //                playerSpawn e update(dt, camera)
  // extraModels -> ids de modelos para pré-carregar além da nave do
  //                jogador (inimigos, planetas)
  // pause       -> opções do PauseMenu (botão de sair etc.)
  async enterFlight({ createEnv, extraModels = [], pause }) {
    const owned = getActiveShip(this.game.state);
    await this.game.assets.preload([SHIPS[owned.shipId].model, ...extraModels]);

    this.env = createEnv();
    // Reflexos para os cascos metálicos; mais fraco que no hangar, porque
    // no espaço a luz principal é o sol.
    this.scene3d.environment = this.game.renderer.environment;
    this.scene3d.environmentIntensity = 0.45;
    this.arenaRadius = this.env.arenaRadius;
    this.weapons = new WeaponSystem(this.scene3d, this.bus);
    this.effects = new Effects(this.scene3d);
    this.missiles = new MissileSystem(this.scene3d, this.bus, this.effects);
    this.beams = new BeamSystem(this.scene3d, this.bus); // feixe do Plasma Mk2
    // Asteroides quebráveis do ambiente (órbita e mineração; a atmosfera
    // não tem). A quebra usa os efeitos da cena (poeira e cascalho).
    this.asteroids = this.env.asteroids || null;
    if (this.asteroids) this.asteroids.effects = this.effects;
    this.chaseCamera = new ChaseCamera(this.camera);

    this.ships = []; // todas as naves (jogador + inimigos)
    this.enemies = [];
    this.structures = []; // estruturas defendidas (missões "Defender posição")
    this.turrets = []; // torretas das estruturas (systems/turrets.js)
    // Chão e teto da atmosfera ({ heightAt(x, z), maxAltitude }) ou null.
    this.terrain = this.env.terrain || null;
    this.player = this.createPlayer(owned);
    this.chaseCamera.snap(this.player);

    this.hud = new HUD(this.game.ui);
    this.touchControls = new TouchControls(this.game.ui, this.game.input, {
      onPause: () => {
        if (!this.ended && this.game.menu.depth <= 1) this.setPaused(true);
      },
    });
    this.pauseMenu = new PauseMenu(this.game.ui, this.game.menu, {
      onResume: () => this.setPaused(false),
      ...pause,
    });
    this.paused = false;
    this.pauseChangedAt = 0;
    this.ended = false;
    // Estado dos sons que dependem do quadro (ver updateFlightSounds).
    this.sound = { lockBeepTimer: 0, warningTimer: 0, wasBoosting: false };

    this.listenToFlightEvents();

    // Esc com o mouse capturado: o navegador solta o mouse e não entrega
    // a tecla ao jogo. Tratamos "perdeu o mouse" como "pausar".
    this.game.input.onPointerLockLost = () => {
      if (!this.ended) this.setPaused(true);
    };
    this.game.input.setFlightMode(true);
  }

  createPlayer(owned) {
    const def = SHIPS[owned.shipId];
    // Atributos com as peças instaladas e o nível da nave: a mesma conta
    // que a loja mostra (systems/loadout.js).
    const loadout = computeLoadout(owned.shipId, owned.equipped, owned.level);
    const ship = new Ship({
      name: locShip(owned.shipId, 'name'),
      model: this.game.assets.get(def.model),
      stats: loadout.stats,
      weapon: loadout.primary,
      secondary: loadout.secondary,
      dualFire: loadout.dualFire,
      aimAssist: loadout.aimAssist,
      radius: def.radius,
      team: 'player',
    });
    ship.radarRange = loadout.radarRange; // usado pelo radar do HUD
    ship.miningLaser = loadout.miningLaser; // usado na mineração
    ship.cargoCapacity = loadout.cargoCapacity;
    // Camuflagem (só naves com o campo stealth em ships.js).
    ship.stealth = createStealth(def.stealth, ship.visual);
    // Feixe da boca do nariz (só armas com o campo beam, ex.: Plasma Mk2).
    this.beams.attach(ship);
    ship.object3d.position.copy(this.env.playerSpawn.position);
    faceTowards(ship, this.env.playerSpawn.lookAt);
    ship.velocity.copy(ship.getForward(new THREE.Vector3())).multiplyScalar(ship.speed);
    this.scene3d.add(ship.object3d);
    this.ships.push(ship);
    return ship;
  }

  // Cria uma estrutura para defender (structures.js) e a coloca na cena.
  // Ela vira obstáculo (naves batem nela e a IA desvia) e alvo dos tiros
  // inimigos (entra na lista de alvos em updateFlightWorld).
  addStructure(structureId, position) {
    const def = STRUCTURES[structureId];
    const structure = new Structure({
      name: locStructure(structureId),
      model: this.game.assets.get(def.model),
      stats: def.stats,
      radius: def.radius,
    });
    structure.structureId = structureId;
    structure.object3d.position.copy(position);
    if (def.onGround && this.terrain) {
      structure.object3d.position.y = this.terrain.heightAt(position.x, position.z);
    }
    this.scene3d.add(structure.object3d);
    // Esfera de colisão um pouco menor que a de tiro: raspar na antena
    // não deve parecer bater num "campo invisível".
    if (def.obstacles) {
      // Contorno por várias esferas (ver structures.js), fixas no mundo.
      for (const [x, y, z, radius] of def.obstacles) {
        this.env.obstacles.push({ position: structure.position.clone().add(new THREE.Vector3(x, y, z)), radius });
      }
    } else {
      this.env.obstacles.push({ position: structure.position, radius: def.radius * 0.8 });
    }
    this.structures.push(structure);
    // Torretas da estrutura (se o structures.js definir): atiram nos atacantes.
    if (def.turrets) {
      this.turrets.push(
        new TurretSystem({ structure, config: def.turrets, weapons: this.weapons, bus: this.bus, effects: this.effects, terrain: this.terrain }),
      );
    }
    return structure;
  }

  // Cria um inimigo (usado pelos objetivos da missão e pelos ataques de
  // drones da mineração). options.target troca quem ele ataca
  // ('player' ou 'structure'; ver ai.js).
  spawnEnemy(enemyId, position, options = {}) {
    const def = ENEMIES[enemyId];
    if (this.terrain) {
      // Na atmosfera, nunca nascer dentro do morro nem acima do teto.
      const ground = this.terrain.heightAt(position.x, position.z);
      position.y = Math.min(Math.max(position.y, ground + 120), this.terrain.maxAltitude - 60);
    }
    const ship = new Ship({
      name: locEnemy(enemyId, 'name'),
      model: this.game.assets.get(def.model),
      stats: def.stats,
      weapon: PARTS[def.weapon],
      radius: def.radius,
      team: 'enemy',
      isAce: !!def.isAce,
    });
    ship.enemyId = enemyId;
    ship.brain = createBrain(def.ai);
    if (options.target) ship.brain.assignment = options.target;
    ship.object3d.position.copy(position);
    faceTowards(ship, this.player.position);
    this.scene3d.add(ship.object3d);
    this.ships.push(ship);
    this.enemies.push(ship);
    return ship;
  }

  // Reações comuns a qualquer cena de voo (a cena filha pode registrar
  // mais ouvintes no mesmo bus).
  listenToFlightEvents() {
    const audio = this.game.audio;
    // Tiros: o do jogador "na cabeça"; os dos inimigos vêm do lugar deles.
    this.bus.on('shotFired', ({ ship }) => {
      const weapon = ship.weapon;
      if (!weapon || !weapon.sound) return;
      if (ship === this.player) {
        audio.play(weapon.sound, { volume: 0.55, pitch: weapon.soundPitch });
      } else {
        audio.playAt(weapon.sound, ship.position, { volume: 0.5, pitch: weapon.soundPitch, range: 900 });
      }
    });
    this.bus.on('shipHit', ({ ship, hullDamage, source, kind }) => {
      if (ship === this.player) {
        if (kind === 'collision') audio.play('impact', { volume: 0.8 });
        else audio.play(hullDamage > 0 ? 'hitHull' : 'hitShield', { volume: 0.7 });
      } else if (source === this.player && kind === 'projectile') {
        audio.play('hitConfirm', { volume: 0.6 }); // seu tiro acertou
      }
      if (ship !== this.player) return;
      this.hud.flashDamage(hullDamage > 0 ? 0.35 : 0.1);
      this.chaseCamera.addShake(hullDamage > 0 ? 0.6 : 0.25);
    });
    this.bus.on('missileLaunched', ({ missile }) => {
      if (missile.owner === this.player) audio.play('missileLaunch', { volume: 0.8 });
    });
    this.bus.on('projectileImpact', ({ position, color }) => {
      this.effects.spark(position, color);
    });
    // Asteroides: só os tiros (e o teleguiado) do JOGADOR quebram rochas.
    // Os tiros inimigos param nelas (a rocha serve de cobertura), mas não
    // as desgastam.
    this.bus.on('rockHit', ({ rock, damage, source }) => {
      if (source !== this.player || !this.asteroids) return;
      if (this.asteroids.damage(rock, damage)) audio.playAt('rockBreak', rock.position, { size: rock.size, volume: 0.9 });
    });
    // Explosões grandes (Mini-Nuke) chacoalham a câmera, mais forte quanto
    // mais perto do jogador.
    this.bus.on('missileExploded', ({ position, radius, owner, damage }) => {
      // Mini-Nuke: estrondo enorme, ouvido de longe; os outros, uma pancada.
      if (radius >= 40) audio.playAt('nuke', position, { range: 4000 });
      else audio.playAt('blast', position, { volume: 0.8, range: 1400 });
      // A explosão do teleguiado do jogador também parte rochas em volta.
      if (owner === this.player && this.asteroids && radius > 0) this.asteroids.blast(position, radius, damage * 0.6);
      if (radius < 40) return;
      const distance = position.distanceTo(this.player.position);
      const strength = Math.max(0, 1 - distance / (radius * 8));
      if (strength > 0) this.chaseCamera.addShake(1.4 * strength);
    });
    this.bus.on('shipDestroyed', ({ ship }) => {
      if (ship.isStructure) {
        audio.playAt('explosion', ship.position, { size: 5, range: 5000 });
        // Estrutura: explosão enorme em cadeia, com onda de choque.
        this.effects.explosion(ship.position, 5, 0xffa040);
        this.effects.shockwave(ship.position, ship.radius * 3);
        this.chaseCamera.addShake(1.2);
        ship.object3d.visible = false;
        return;
      }
      this.effects.explosion(ship.position, ship.isAce ? 2 : 1.2, ship.isAce ? 0xff50e0 : 0xffa040);
      if (ship === this.player) audio.play('explosion', { size: 2.5 });
      else audio.playAt('explosion', ship.position, { size: ship.isAce ? 1.8 : 1, range: 2000 });
      ship.object3d.visible = false;
      if (ship === this.player) this.chaseCamera.addShake(1.5);
      if (this.player.target === ship) this.player.target = null;
    });
  }

  // Pausa (Esc / Start). Retorna false se o jogo está pausado (a cena
  // filha não deve simular nada neste quadro).
  // A pequena espera (250 ms) evita que o mesmo Esc pause pelo pointer
  // lock e despause pela tecla no mesmo instante. Com um diálogo aberto
  // por cima da pausa (menu.depth > 1), o Esc fecha o diálogo, não a pausa.
  handlePause() {
    const input = this.game.input;
    const dialogOpen = this.game.menu.depth > 1;
    if (input.wasPressed('pause') && !this.ended && !dialogOpen && performance.now() - this.pauseChangedAt > 250) {
      this.setPaused(!this.paused);
    }
    return !this.paused;
  }

  // Um passo da simulação de voo: controles, IA, voo, armas, colisões,
  // efeitos, câmera e cenário.
  updateFlightWorld(dt) {
    const input = this.game.input;

    // --- 1. Controles ---
    this.updatePlayerControls(input);
    // Stealth antes da IA: com ele ligado, os inimigos perdem o rastro.
    const stealthEvent = updateStealth(this.player, dt, this.player.alive && input.wasPressed('stealth'));
    if (stealthEvent) this.onStealthEvent(stealthEvent);
    const aiContext = {
      target: this.player,
      arenaRadius: this.arenaRadius,
      ships: this.ships, // para desviar de colisões com naves
      obstacles: this.env.obstacles, // e com rochas
      missiles: this.missiles.active, // e para tentar despistar lasers teleguiados
      structures: this.structures, // alvos das passadas de ataque
      terrain: this.terrain, // chão e teto (atmosfera)
    };
    for (const enemy of this.enemies) {
      if (enemy.alive) updateAI(enemy, dt, aiContext);
    }

    // Assistência de mira (só o jogador, se a nave tiver a peça): qual
    // inimigo está perto do centro da mira neste quadro.
    const player = this.player;
    player.assistTarget = player.aimAssist && player.alive ? findAssistTarget(player, this.enemies) : null;

    // --- 2 e 3. Voo e disparo ---
    for (const ship of this.ships) {
      if (!ship.alive) continue;
      updateFlight(ship, dt, this.env.flight);
      ship.updateTimers(dt);
      if (ship.controls.fire) this.weapons.tryFire(ship);
    }
    // Tudo que pode levar dano: naves e estruturas (que falam a mesma
    // "língua" de dano; ver entities/Structure.js).
    for (const turret of this.turrets) turret.update(dt, this.enemies); // antes dos projéteis andarem
    const targets = this.structures.length > 0 ? this.ships.concat(this.structures) : this.ships;
    this.weapons.update(dt, targets, this.terrain, this.asteroids ? this.asteroids.rocks : null);
    updateLock(this.player, dt);
    const beamEvent = this.beams.update(dt, this.player, targets, this.asteroids ? this.asteroids.rocks : null, this.terrain);
    if (beamEvent) this.onBeamEvent(beamEvent);
    this.missiles.update(dt, targets, this.env.obstacles, this.terrain);
    for (const structure of this.structures) structure.update(dt);

    // --- 4. Colisões ---
    resolveShipCollisions(this.ships, this.bus);
    resolveObstacleCollisions(this.ships, this.env.obstacles, this.bus);
    if (this.terrain) resolveTerrainCollisions(this.ships, this.terrain, this.bus);

    // --- 5. Restante ---
    this.removeDeadEnemies();
    this.effects.update(dt);
    this.chaseCamera.update(dt, this.player);
    this.env.update(dt, this.camera);
    this.game.audio.setListener(this.camera);
    this.updateFlightSounds(dt);
  }

  // Sons contínuos e de estado: motor, boost, trava do teleguiado e avisos.
  updateFlightSounds(dt) {
    const audio = this.game.audio;
    const player = this.player;
    const state = this.sound;
    const alive = player.alive;

    const engine = audio.loop('engine');
    if (engine) engine.set(alive ? player.speed / player.stats.maxSpeed : 0, alive && player.boosting);
    if (alive && player.boosting && !state.wasBoosting) audio.play('boost', { volume: 0.7 });
    state.wasBoosting = player.boosting;

    // Trava: bipes cada vez mais rápidos enquanto enche; travado = tom
    // contínuo (o "growl" clássico de míssil pronto).
    const lock = player.lock;
    const lockTone = audio.loop('lock');
    if (lockTone) lockTone.set(alive && lock.locked);
    if (alive && !lock.locked && lock.progress > 0) {
      state.lockBeepTimer -= dt;
      if (state.lockBeepTimer <= 0) {
        audio.play('lockBeep', { progress: lock.progress });
        state.lockBeepTimer = 0.32 - lock.progress * 0.22;
      }
    } else {
      state.lockBeepTimer = 0;
    }

    // Avisos de voo (arena, teto, terreno): bipe-bipe a cada segundo.
    if (this.flightWarning()) {
      state.warningTimer -= dt;
      if (state.warningTimer <= 0) {
        audio.play('warning', { volume: 0.8 });
        state.warningTimer = 1;
      }
    } else {
      state.warningTimer = 0;
    }
  }

  // Atualiza o HUD. "status" = { getStatus() } com o texto do topo.
  updateHud(dt, status) {
    this.hud.update(dt, {
      player: this.player,
      enemies: this.enemies,
      structures: this.structures,
      camera: this.camera,
      objective: status,
      input: this.game.input,
      warning: this.flightWarning(),
      altitude: this.terrain && this.player.alive ? this.altitudeAboveGround() : null,
    });
    if (this.touchControls) {
      this.touchControls.update(this.player, { visible: !this.paused && !this.ended && this.player.alive });
    }
  }

  // Altura da nave do jogador acima do chão (metros).
  altitudeAboveGround() {
    const p = this.player.position;
    return p.y - this.terrain.heightAt(p.x, p.z);
  }

  // Aviso piscando no meio da tela (ou '' se está tudo bem).
  flightWarning() {
    const player = this.player;
    if (!player.alive) return '';
    if (player.position.length() > this.arenaRadius) return t('hud.warnOutOfBounds');
    if (this.terrain) {
      if (player.position.y > this.terrain.maxAltitude) return t('hud.warnMaxAltitude');
      // Chão perto e descendo rápido: hora de puxar o nariz.
      if (this.altitudeAboveGround() < 60 && player.velocity.y < -8) return '⚠ TERRENO — SUBA!';
    }
    return '';
  }

  updatePlayerControls(input) {
    const player = this.player;
    if (!player.alive) return;
    const controls = player.controls;
    controls.pitch = input.axis('pitch');
    controls.yaw = input.axis('yaw');
    controls.roll = input.axis('roll');
    controls.throttle = (input.isDown('throttleUp') ? 1 : 0) - (input.isDown('throttleDown') ? 1 : 0);
    controls.boost = input.isDown('boost');
    controls.fire = input.isDown('fire');
    this.handleSecondaryButton(input);

    // Muito longe da arena: piloto automático vira a nave de volta.
    // (Um "muro invisível" seria frustrante; uma curva forçada avisa
    // sem punir.)
    if (player.position.length() > this.arenaRadius * 1.2) {
      steerTowards(player, new THREE.Vector3(0, 0, 0));
    }
    // Acima do teto da atmosfera: o mesmo piloto automático, descendo.
    if (this.terrain && player.position.y > this.terrain.maxAltitude + 80) {
      const ahead = player.getForward(new THREE.Vector3()).setY(0).normalize();
      steerTowards(player, player.position.clone().addScaledVector(ahead, 200).add(new THREE.Vector3(0, -120, 0)));
    }

    // Botão de travar: pega o inimigo mais perto da mira (apertando de
    // novo, alterna para o próximo à frente). Sem alvo: escolhe sozinho.
    if (input.wasPressed('targetNext')) player.target = pickTargetInFront(player, this.enemies);
    if (!player.target || !player.target.alive) player.target = this.pickBestTarget();
  }

  // Botão secundário (F / mouse direito / LT). Na missão dispara o laser
  // teleguiado; a MiningScene troca por laser de mineração.
  handleSecondaryButton(input) {
    if (input.wasPressed('fireMissile')) this.tryFireMissile(this.player);
  }

  // Alvo automático: o inimigo mais "à frente" do nariz, ponderando a
  // distância (ninguém quer travar num inimigo a 1 km atrás).
  pickBestTarget() {
    const forward = this.player.getForward(new THREE.Vector3());
    const toEnemy = new THREE.Vector3();
    let best = null;
    let bestScore = -Infinity;
    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;
      toEnemy.subVectors(enemy.position, this.player.position);
      const distance = toEnemy.length();
      const alignment = toEnemy.divideScalar(distance || 1).dot(forward); // 1 = bem à frente
      const score = alignment * 2 - distance / 800;
      if (score > bestScore) {
        bestScore = score;
        best = enemy;
      }
    }
    return best;
  }

  // Dispara o laser teleguiado, se houver trava e carga pronta. Sai do
  // canhão lateral correspondente à carga (esquerda, direita...).
  tryFireMissile(ship) {
    if (!ship.alive) return;
    if (!ship.missile) return;
    if (!ship.lock.locked) {
      this.hud.showHint(t('hud.hintNoLock'));
      return;
    }
    const index = ship.missileSlots.findIndex((slot) => slot.reload <= 0);
    if (index === -1) {
      this.hud.showHint(t('hud.hintMissileReload'));
      return;
    }
    const muzzles = ship.dualMuzzles.length > 0 ? ship.dualMuzzles : ship.muzzles;
    const muzzle = muzzles[index % muzzles.length];
    this.missiles.launch(ship, muzzle, ship.lock.target, ship.missile);
    // Lançar o teleguiado também revela a nave camuflada.
    const revealed = endStealth(ship, 'revealed');
    if (revealed) this.onStealthEvent(revealed);
    ship.missileSlots[index].reload = ship.missile.reloadTime;
  }

  // Tira da lista os inimigos mortos (o modelo já foi escondido e a
  // explosão está tocando; os recursos são liberados no fim da cena).
  removeDeadEnemies() {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      if (!this.enemies[i].alive) {
        const dead = this.enemies[i];
        this.enemies.splice(i, 1);
        this.ships.splice(this.ships.indexOf(dead), 1);
      }
    }
  }

  setPaused(paused) {
    if (this.paused === paused) return;
    this.paused = paused;
    this.pauseChangedAt = performance.now();
    if (paused) {
      if (this.touchControls) this.touchControls.update(this.player, { visible: false });
      this.pauseMenu.show();
      // Menu navegável por teclado/controle; Esc/B volta ao jogo.
      this.game.menu.setRoot(this.pauseMenu.root, {
        initialFocus: '[data-action="resume"]',
        onBack: () => this.setPaused(false),
      });
    } else {
      this.pauseMenu.hide();
      this.game.menu.clear();
    }
    // Pausado: solta o mouse para clicar nos botões. Voltando: recaptura
    // (funciona porque o clique em "Continuar" é um gesto do usuário).
    this.game.input.setFlightMode(!paused);
    // Som: motor e trava calam; a música fica mais baixa.
    this.game.audio.setPaused(paused);
  }

  // Troca de cena saindo do voo (resultado da missão, resumo da mineração).
  leaveTo(sceneName, params) {
    // Só sai uma vez: um segundo pedido (ex.: dois cliques rápidos) poderia
    // fazer a tela de resultado abrir de novo e pagar em dobro.
    if (this.leaving) return;
    this.leaving = true;
    // Evita que o pointerlockchange de sair do voo tente pausar.
    this.game.input.onPointerLockLost = null;
    this.game.scenes.change(sceneName, params);
  }

  // Avisos e sons do feixe (ver systems/beam.js).
  onBeamEvent(event) {
    const audio = this.game.audio;
    if (event === 'charged') {
      audio.play('beamCharged', { volume: 0.6 });
    } else if (event === 'fired') {
      this.hud.showHint(t('hud.hintBeam'));
      audio.play('beam', { volume: 0.8 });
      this.chaseCamera.addShake(0.25);
    }
  }

  // Avisos e sons do stealth (ver systems/stealth.js).
  onStealthEvent(event) {
    const audio = this.game.audio;
    const s = this.player.stealth;
    if (event === 'on') {
      this.hud.showHint(t('hud.hintStealthOn'));
      audio.play('stealthOn', { volume: 0.8 });
    } else if (event === 'off') {
      this.hud.showHint(t('hud.hintStealthOff'));
      audio.play('stealthOff', { volume: 0.7 });
    } else if (event === 'revealed') {
      this.hud.showHint(t('hud.hintStealthBroken'));
      audio.play('stealthOff', { volume: 0.7 });
    } else if (event === 'denied') {
      this.hud.showHint(t('hud.hintStealthCooldown', { sec: Math.ceil(s.recharge) }));
      audio.play('error', { volume: 0.5 });
    }
  }

  exit() {
    if (this.player) disposeStealth(this.player);
    this.game.audio.stopLoops();
    this.game.audio.setPaused(false);
    this.game.input.onPointerLockLost = null;
    this.game.input.setFlightMode(false);
    if (this.missiles) this.missiles.dispose();
    if (this.beams) this.beams.dispose();
    if (this.asteroids) this.asteroids.dispose();
    if (this.effects) this.effects.dispose();
    if (this.touchControls) this.touchControls.destroy();
    if (this.hud) this.hud.destroy();
    if (this.pauseMenu) this.pauseMenu.destroy();
    super.exit(); // libera tudo da cena 3D e limpa a UI
  }
}

// Gira a nave para o nariz (-Z) apontar para "point". O lookAt do Three.js
// aponta o +Z dos objetos comuns, por isso giramos 180° depois.
export function faceTowards(ship, point) {
  ship.object3d.lookAt(point);
  ship.object3d.rotateY(Math.PI);
}
