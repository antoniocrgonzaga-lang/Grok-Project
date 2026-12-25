# Hangar Orbital — jogo arcade 3D de naves (Three.js + Vite)

## Visão do jogo
Jogo 3D de naves para navegador, estilo **arcade** (não simulador). O jogador
começa num hangar na superfície de um planeta e, de lá, escolhe missões de
combate ou sai para minerar. Ciclo central:

    Hangar → (Missão de combate OU Mineração) → volta com recompensa →
    melhora/compra naves → missões mais difíceis

- **Economia:** uma moeda só, **Créditos**. Tudo (naves, peças, upgrades) custa
  créditos. Missões pagam mais por minuto, com risco; mineração paga menos, mas é
  previsível (minério é vendido automaticamente ao voltar ao hangar).
- **Missões:** "Eliminar esquadrão" (ondas + ás no fim) e "Defender posição"
  (proteger uma estrutura com vida própria), em **órbita** ou na **atmosfera**.
- **Estilo:** sci-fi low-poly, cores fortes, bloom em lasers/motores; 60 fps num PC médio.

## Como rodar
- Duplo clique em `start.bat` (instala dependências na 1ª vez e abre o navegador), ou:
  - `npm run dev` — desenvolvimento (recarrega ao salvar)
  - `npm run build` + `npm run preview` — testa o build final (`dist/`)
- O `dist/` funciona em qualquer hospedagem estática (`base: './'`). **Não** funciona
  abrindo o `index.html` com duplo clique (`file://` bloqueia ES modules).
- Console do navegador: `game` está exposto (ex.: `game.state.credits = 99999; game.saveGame()`).

## Stack e convenções
- JavaScript puro (ES modules), sem TypeScript. Código legível, sem abstrações
  desnecessárias. **Comentários em português explicando o porquê.**
- Three.js 0.187, Vite 8. Sem motor de física (colisão por esferas).
- UI em HTML/CSS por cima do canvas (`#ui`), nunca desenhada no WebGL.
- **Dados em módulos JS em `src/data/`** (não JSON, para permitir comentários).
  Adicionar nave/missão/inimigo/peça = editar só os dados.
- **Todo valor em créditos fica em `src/data/balance.js`.** Atributos de nave/arma
  ficam nos arquivos de cada coisa.
- **Só `systems/economy.js` altera `state.credits`.** Só `systems/save.js` fala com o localStorage.
- Modelos: frente = **-Z**, cima = +Y, 1 unidade ≈ 1 m. Pontos nomeados
  `muzzle_*` (canos) e `engine_*`/`thruster_*` (motores). Ver "Modelos 3D" abaixo.
- Cores > 1.0 (`color.multiplyScalar(n)`) = brilha no bloom (limiar 1.0).

## Arquitetura
```
src/
  main.js                 registra as cenas e inicia no HANGAR
  core/
    Game.js               contexto compartilhado + loop (dt limitado a 1/30 s)
    SceneManager.js       máquina de estados: change(nome, params), troca no próximo quadro
    BaseScene.js          contrato enter/update/exit; exit() libera GPU e limpa a UI
    Renderer.js           WebGLRenderer + bloom (EffectComposer), resize
    EventBus.js           eventos dentro de uma cena (recriado a cada cena)
    dispose.js            libera geometrias/materiais/texturas
  scenes/                 FlightScene (base de voo), MissionScene, MiningScene, HangarScene, ResultsScene
  environments/           orbit.js (missão no espaço), atmosphere.js (missão sobre o planeta),
                          miningField.js (mineração), hangar.js (hub) + hangarTextures.js
                          (texturas pintadas em canvas), spaceSky.js (céu do
                          espaço: Via Láctea, nebulosas, estrelas), index.js
  objectives/             eliminate.js, defend.js, index.js (registro + rótulos)
  entities/               Ship.js (jogador e inimigos), Structure.js (estrutura defendida), engineGlow.js
  systems/
    input/                InputSystem (ações), gamepad.js
    flight.js             voo arcade parametrizado (env.flight multiplica)
    weapons.js            disparo + pool de projéteis
    missiles.js           laser teleguiado "Fox 2" (guiagem, rastro, impacto)
    asteroids.js          campo de asteroides quebráveis (AsteroidField: vida, quebra, pedaços)
    targeting.js          trava do teleguiado e "travar alvo à frente"
    stealth.js            camuflagem (CV-ACE-01): ligar por tempo, recarga, nave translúcida
    beam.js               feixe da boca do nariz (Plasma Mk2): carregar segurando o tiro, soltar
    aimAssist.js          assistência de mira (peça): alvo perto da mira + ponto de interceptação
    ai.js                 IA de dogfight: estilos turn/energy, desvio de colisão; steerTowards()
    collision.js          esferas: projéteis (segmento), nave×nave, nave×rocha
    damage.js             ponto único de dano → eventos shipHit / shipDestroyed
    effects.js            explosões, faíscas, onda de choque e quebra de rocha (poeira + cascalho)
    chaseCamera.js        câmera de perseguição
    economy.js            pagamentos, loja de peças, concessionária (único que mexe em créditos)
    loadout.js            ficha final da nave: peças + nível (SLOTS, computeLoadout, firepowerOf)
    mining.js             laser de mineração (extração, aquecimento, carga)
    save.js               localStorage (save versionado + settings separados)
    audio/                AudioSystem (contexto, volumes, som posicional), sounds.js (efeitos
                          sintetizados), music.js (música de ação gerada por sequenciador)
  assets/
    AssetRegistry.js      id → { glb, length, procedural... }; prepara .glb (escala, junta peças)
    procedural/ships.js   naves low-poly geradas por código (inimigos + reserva)
    procedural/structures.js  estação orbital e base de superfície (Fase 4)
    procedural/rocks.js   rochas detalhadas por ruído 3D (variantes em cache)
public/models/            .glb otimizados (vx04 5 MB, nexus 0,7 MB, cr09 2,7 MB, nave_sombria 1,1 MB,
                          corvo 1,0 MB, cv_ace_01 1,6 MB, ariete 0,7 MB, interceptor_pirata 1,0 MB, gralha 1,3 MB, planeta_vulcanico 3,2 MB, gigante_gasoso 1,4 MB)
tools/otimizar_modelo.py  prepara um .glb do Blender para o jogo (Python + Pillow + glTF-Transform)
  ui/                     HUD, PauseMenu, HangarUI, NewGameUI, ResultsUI, ConfirmDialog, SlotPicker,
                          MenuNavigator (menus por teclado/controle), shipStats, dom, ui.css
  data/                   balance, ships, parts, enemies, missions, structures, ores, miningSites, bindings
```

### Replay de missão (pedido do usuário)
- Missão concluída pode ser jogada de novo quantas vezes quiser: no hangar o botão vira
  "🔁 Jogar de novo" (com aviso de replay) e a tela de resultado tem "🔁 Jogar de novo" /
  "Tentar de novo" (volta direto para `MISSION { missionId }`, mesma nave e peças). Replay = a
  missão já estava em `completedMissions` ANTES da partida (calculado em `ResultsScene.payMission`):
  paga normalmente, mas a campanha não avança (a lista não muda; nada novo é liberado).

### Estados (cenas)
`HANGAR` → `MISSION { missionId }` → `RESULTS { mode: 'mission', missionId, outcome, stats }` → `HANGAR`.
`HANGAR` → `MINING { siteId }` → `RESULTS { mode: 'mining', siteId, cargo, lostCargo, destroyed, time }` → `HANGAR`.
O ambiente (órbita/atmosfera) **não** é um estado: vem de `mission.environment` e é montado
por `environments/`.
- **FlightScene** é a base de MissionScene e MiningScene: nave, voo, armas, IA, colisões,
  câmera, HUD e pausa ficam nela. A filha chama `await this.enterFlight({ env, extraModels,
  pause })` no enter, e no update `if (!this.handlePause()) return; this.updateFlightWorld(dt)`.
  Sair do voo sempre por `leaveTo()` (só sai uma vez: evita pagar o resultado em dobro).

### Como os sistemas conversam
- Entre cenas: só `game.scenes.change(...)`. Uma cena nunca chama outra.
- Dentro da missão: toda nave tem `ship.controls`; o **input** (jogador) ou a
  **IA** (inimigos) preenchem, e voo/armas só leem `controls`.
- Ordem do quadro na missão: controles → voo → armas → colisões → efeitos/objetivo/câmera/HUD.
- Eventos no `bus` da cena: `shotFired`, `shipHit`, `shipDestroyed`,
  `projectileImpact`, `waveStarted`, `objectiveComplete`, `objectiveFailed`, `missileExploded`,
  `rockHit`.
- Objetivos têm a forma `createX(mission, ctx) → { update(dt), getStatus() }`,
  com `ctx.spawnEnemy(id, pos, { target })`, `ctx.player`, `ctx.structure`, `ctx.bus`, `ctx.arenaRadius`.
- Input: o jogo pergunta por **ações** (`isDown('fire')`, `axis('pitch')`), nunca
  por teclas. Mapeamento em `data/bindings.js`.

### Menus: mouse, teclado e controle ao mesmo tempo
- Todo menu tem que funcionar pelos **três** dispositivos, sem trocar de modo.
  O mouse clica normalmente; teclado (setas/WASD, Enter/Espaço, Esc/Backspace) e
  controle (direcional/analógico esquerdo, A, B) passam pelo `game.menu`
  (`ui/MenuNavigator.js`), usando as ações `uiUp/uiDown/uiLeft/uiRight/uiConfirm/uiBack`.
- Navegável = todo `<button>` e todo elemento com `data-nav`. Use `data-nav-id`
  para o destaque sobreviver a um `innerHTML` novo e `data-nav-region` em painéis
  (lembra o último item; ao entrar, começa no primeiro).
- Uma tela nova chama `game.menu.setRoot(root, { initialFocus, onBack })`;
  diálogos por cima usam `push`/`pop` (ver `ui/ConfirmDialog.js`).
  `BaseScene.exit()` limpa o menu.
- **Nunca use `confirm()`/`alert()` do navegador**: não funcionam com controle.
  Use `showConfirm(...)`.
- Sliders mudam de valor com ←/→; rótulos de checkbox com `data-nav` alternam com confirmar.

### IA inimiga (dogfight)
- Inimigos **nunca** vão de frente para colidir: buscam a cauda do jogador, como
  caças reais. Estados: `attack` (lag pursuit longe, lead pursuit perto),
  `turn`, `merge` (passe de frente: atira de longe e cruza de lado), `extend`
  (abre distância para longe do alvo, com cooldown de 4 s), `evade`, `retreat`.
- **Estilo de luta** (`ai.style` em `enemies.js`): `turn` (briga em curva fechada,
  reduz velocidade), `energy` (boom & zoom: passa rápido atirando e sobe), ou
  `auto` (compara curva × velocidade com a nave do jogador e usa o ponto forte).
  Caça pirata = rápido (tende a `energy`); ás = ágil (tende a `turn`).
- **Desvio de colisão** tem prioridade sobre qualquer estado: prevê o ponto de
  maior aproximação com naves (1,5 s à frente) e olha rochas à frente.
- Mudou a IA? Rode a simulação no console (ver histórico do commit da IA) e
  confira: colisões com o jogador ≈ 0, jogador parado dura ~20–70 s, piloto
  automático conclui a missão em ~1–2,5 min tomando algum dano.

### Modelos 3D (feitos pelo usuário no Blender)
- Originais em `C:\Users\User\Documents\Blender` (as versões `*_Final.glb` são as finais;
  o resto da pasta são etapas de criação). **Nunca alterar os originais.**
- Naves do jogador: Vespa = **VX-04** (`Nave nova/VX04_Final.glb`), Falcão = **Nexus Descent**
  (`nave Nexus Descent/nave_nexus_lasers_nariz.glb`), Bastião = **CR-09 Obsidian**
  (`Nave nova/CR09_Final.glb`). Nave de luxo (não inicial, ¤ 30.000 na concessionária):
  **Sombria** = `Nave sombria/Nave sombria V2 - Imperial.glb` — a maior nave: 20 m de ponta a
  ponta (plumas incluídas; corpo ~18 m), raio 7,7 (pedido do usuário: 1,4× a versão anterior,
  bem mais comprida que o Bastião), a melhor curva do hangar (2,15) e o teleguiado exclusivo
  **Fox 2 "Mini-Nuke"**. Naves de raio > 5 afastam a câmera de perseguição na proporção
  (`CAMERA_BASE_RADIUS` em chaseCamera.js); na tela de resultado, naves > 13 m encolhem.
- Modelo sem vazios `muzzle_*`: use `extraMuzzles` no registro (a Sombria tem as pontas dos
  canhões medidas na malha). Plumas de fogo já modeladas: `userData.flamePrefix` (ex.:
  'FX_Pluma') faz o jogo esticar as plumas do modelo em vez de desenhar chamas próprias. A
  origem da pluma do Blender fica no MEIO dela: `engineGlow.js` move a pluma junto com o
  `scale.z` para a base (z mínimo da geometria) ficar presa no bocal.
  Brilho por material: `emissiveByMaterial` (vence `emissiveScale`).
- Pipeline: `python tools/otimizar_modelo.py "<original>.glb" public/models/<nome>.glb`
  (extra `pivot` → `pivotNote`, texturas → WebP ≤ 2048, malhas → meshopt via
  `@gltf-transform/cli`, devDependency). Depois, entrada no `AssetRegistry`.
- O loader usa `MeshoptDecoder` (vem com o Three.js). Malhas comprimidas são quantizadas
  (inteiros normalizados): qualquer código que transforme geometria deve converter para
  Float32 antes (ver `toFloatGeometry` em `AssetRegistry.js`).
- Contrato dos sockets: `muzzle_*` com grupo `primary` (nariz/main, arma primária; todas as
  naves do jogador têm 2) ou `dual` (asas, de onde sai o laser teleguiado) — pela extra
  `weapon_group` ou pelo nome (`wing`/`dual`). Motores: `engine_*`/`thruster_*`, ou `extraEngines` no registro.
- No carregamento: escala para `length` (m), `mergeByMaterial` (Nexus: 308 peças → 11),
  emissivos × `emissiveScale` (0,5), vidro com transmission vira opaco, malhas marcadas
  `keepResources` (o dispose das cenas não libera o cache).
- Cenas com .glb têm `enter()` async e chamam `game.assets.preload([...])`; o SceneManager
  mostra "Carregando…". Mapa de ambiente (RoomEnvironment) em `game.renderer.environment`.
- **Vitrine do hangar**: naves em PROPORÇÃO ao tamanho real × `DISPLAY_SCALE` (1,25); a câmera
  se afasta para naves grandes (`orbitRadius`). A Sombria tem que parecer maior que as iniciais.
- **Planetas** (também do usuário): `planet_volcanic` = `paneta vulcanico/Lua Vulcânica.glb`,
  usado como o planeta da base (fundo das missões em órbita, `ORBIT_MODELS` em orbit.js) e como o
  fundo da Lua Vulcânica na mineração (`BACKDROP_MODELS` em miningField.js). Ambientes recebem
  `(scene3d, { assets })` e usam o modelo só se `assets.has(id)`; senão, o procedural. As cenas de
  voo montam o ambiente por `createEnv` DEPOIS do preload. `length` = diâmetro (18.000 m).
  A **face frontal** do planeta (a do render do usuário, com os vulcões maiores) é o lado **+Z** do
  arquivo: o ambiente faz `lookAt(centro da área)` para virá-la ao jogador, sem rotação contínua.
- Gigante gasoso = `planeta com anéis/Gigante gasoso.glb` → `planet_gas_giant` (ver Fase 4).
- **Cuidado:** a extra `pivot` em texto quebra o Three.js recente (posição NaN).
- **Corvo** (`Corvo/Corvo.glb`, arte do ChatGPT) → `models/corvo.glb`: o modelo do **ás inimigo**
  (`enemy_ace`) e, repintado, a nave do jogador **Corvo** (`ship_corvo`, `recolorReds: 0.52`: troca
  vermelho/laranja forte por ciano em cores e texturas, pixel a pixel, para não confundir com o
  ás). Na concessionária só depois de `m03_ninho` (campo `requires` em ships.js,
  `isShipUnlocked` em economy.js), ¤ 18.000, curva 2,1, blindagem leve, Disparo Duplo de fábrica.
- **Corvo CV-ACE-01** (`Corvo/CV-ACE-01/Corvo CV-ACE-01.glb`, arte do Grok) → `models/cv_ace_01.glb`:
  SÓ nave do jogador (nunca inimiga). Pedido do usuário: 12 m como o Bastião, agilidade da Sombria
  (2,15), casco 245 (acima da Sombria), **escudo igual ao do Bastião (138)**, **stealth**, assistência
  de mira de fábrica e o **Plasma Mk2 "Corvo"** (`plasma_cannon_mk2`, exclusivo): o plasma do Bastião
  evoluído — mesma bola larga (hitRadius 5) e dano 22, cadência 4,5/s (Mk1: 3), violeta como os
  motores — com o **FEIXE** (`systems/beam.js`, campo `beam` da arma): segurar o tiro carrega
  (1,5 s, a boca do nariz acende); soltar carregado dispara um laser contínuo por 3 s (60 dano/s,
  em pulsos de 0,1 s; acerta quem passar a 6 m da linha; para na 1ª nave, rocha ou chão; 750 m);
  recarga de 10 s. Boca = vazio `beam_mouth` (não pode começar com "muzzle"). Medido: 186 de dano
  em 3 s num alvo a 200 m. Preço ¤ 80.000 (o usuário sugeriu 80 a 100 mil). As 6 plumas vêm numa malha só:
  `splitPlumes` (AssetRegistry) separa uma por vazio `Escape_*` para cada uma esticar presa ao
  bocal. Atenção: o Three.js troca espaços dos nomes de NÓS por "_" (`15_|_Plumas`); nomes de
  MATERIAIS ficam como no Blender.
- **Aríete** (canhoneira de assalto; modelo do Grok no Blender, arte do Buba; original em
  `Documents/Blender/Ariete/Ariete.blend`, scripts em `Documents/blender_scripts/ariete*.py`) →
  `models/ariete.glb` (0,7 MB, texturas PBR WebP 1024: painéis, desgaste, normal map). 15,65 m no
  arquivo, `length: 16`, `radius` 6,6. Vazios no arquivo: `muzzle_nose_L/R` (boca dos 2 canos ocos),
  `muzzle_wing_L/R` (lançadores Fox 2, `weapon_group: dual`) e `engine_L/R/C` (3 tubeiras, lima
  `0xb8e030`). Decisão do usuário: MESMA arma do Bastião (Plasma Mk1, alternado, assistência de
  mira, Fox 2 comum) e MESMA agilidade (curva 1,7), casco e escudo 1,3× o Bastião (244 e 179).
  ¤ 45.000, só depois de `m04_refinaria`. Projeto: `design/CANHONEIRA_DESIGN.md` (fora do repo).
- **Stealth** (`systems/stealth.js`, campo `stealth: { duration: 10, cooldown: 40 }` em ships.js):
  botão Q / Y (ação `stealth`). Ligado, `ship.cloaked`: inimigos que caçavam o jogador vão ao
  último ponto em que o viram e procuram em volta SEM atirar (`searchFor` em ai.js); quem ataca a
  estrutura continua. Atirar (canhão ou teleguiado) REVELA a nave; desligar ou acabar o tempo
  começa a recarga. A nave fica translúcida (materiais COPIADOS só para o jogador; liberados no
  exit). HUD: barra violeta "STEALTH". Sons `stealthOn`/`stealthOff`. Testado: 76 tiros inimigos
  em 8 s antes, 0 nos 10 s camuflado.
- **Caça Pirata** (`pirate_fighter`, `enemy_fighter`) = **Interceptor Pirata** do Blender (`Documents/Blender/Interceptor pirata/Interceptor Pirata.glb`) ->
  `models/interceptor_pirata.glb` (1,0 MB, 37 mil triângulos, 12 malhas, texturas WebP 1024). O original tem o nariz em +Z
  (extra `frente_gltf: +Z`): foi girado 180° em Y num pré-processamento (glTF-Transform, vértices e nós; as plumas
  `FX_Jato_*` ficam com a base no z mínimo, como o `engineGlow.js` espera) e ganhou os vazios `muzzle_nose_L/R`,
  `engine_L/R/C`. 8,2 m com a pluma central (corpo 7 m, envergadura 5,4 m), `radius` 3,3 (era 3). Stats e IA não mudaram.
- **Ás Pirata "Gralha"** (`pirate_ace_gralha`, `enemy_ace_gralha`) = modelo do Blender (`Documents/Blender/Gralha/Gralha.glb`) ->
  `models/gralha.glb` (1,3 MB, 38 mil triângulos, 7 malhas, texturas PBR WebP 2048). O original já tem o nariz em -Z,
  as plumas `FX_Plasma_*` nos vazios `Escape_*` e 9 m de casco (10,26 m com as plumas). O pré-processamento só acrescentou
  `muzzle_nose_L/R` (ponta da agulha) e `engine_L/R`. `radius` 4,5 (era 4). Stats e IA não mudaram. Textura principal mantida em 2048:
  no close-up, WebP 1024 suavizava o desgaste; WebP 2048 q90 ficou quase igual ao original.
- **Bombardeiro Pirata** (`pirate_bomber`, `enemy_bomber`) = **Corvo Pesado** do Blender (`Documents/Blender/corvo pesado/Corvo Pesado.glb`) ->
  `models/corvo_pesado.glb` (1,5 MB, 33,8 mil triângulos, 3 malhas, texturas PBR WebP 2048 q90; original 3,9 MB). O original já tem o
  nariz em -Z, as plumas `Pluma_D/E` nos vazios `Escape_D/E`, 19,5 m de casco (22 m com plumas) e 17,1 m de envergadura (escala 1,
  `length` 22,03). O pré-processamento só acrescentou `muzzle_nose_L/R` (os 2 canos sob o nariz) e `engine_L/R`.
  `radius` 8,5 (era 5). `flamePrefix: 'Pluma'`. Stats e IA não mudaram. O procedural `buildPirateBomber` continua de reserva.
  Backups: `*.pre-corvopesado.bak`.
- Os outros inimigos ainda são procedurais (só o drone; o bombardeiro agora é o Corvo Pesado).
- **Missão na Lua Crescente** (`m07_lua`, "Sombra da Lua Crescente", dificuldade 4, libera após `m06_cerco`): órbita com
  `backdrop: 'moon'`. Modelos do usuário (originais em `Documents/Blender/lua`, `Lancer`, `Carcará`), otimizados com
  `tools/otimizar_modelo.py --max 2048 --quality 90`:
  - `models/lua_rochosa.glb` (`planet_moon_rock`, 36 mil tri, 1,25 MB; original 4,1 MB, cor 4096 -> 2048). Esfera de 2 m;
    `length` 16000 (diâmetro) a 21 km. `placeMoon()` em `environments/orbit.js`: o CRESCENTE vem de uma iluminação
    própria no shader da lua (onBeforeCompile: só sol + relevo; luz ambiente quase zero), com o sol da cena em
    `MOON_SUN_DIRECTION` (~67° da lua, ~30% acesa). Céu: preset `'grey'` do spaceSky.
  - `models/lanceiro.glb` (`enemy_lanceiro` -> `pirate_lanceiro`, 56 mil tri, 2,0 MB; original 5,9 MB). Nariz já em -Z,
    8 x 6 m. Acrescentados `muzzle_nose` (Boca_Canhao) e `engine_L/R/C` (Escape_*). Chamas do jogo (laranja, engineSize 0,3).
  - `models/carcara.glb` (`enemy_ace_carcara` -> `pirate_ace_carcara`, 46 mil tri, 2,0 MB; original 7,8 MB). A RAIZ vem
    girada 180° em Y (escala 0,97); o resultado já fica com o bico em -Z (10 x 12 m). Vazios `muzzle_nose_L/R`,
    `muzzle_wing_L/R`, `engine_L/R` postos direto na CENA (fora da raiz girada). Arma própria `pirate_cannon_carcara`.
  - Semi-chefe **Corvo-Rei** (`pirate_boss_corvo`, `enemy_ace_boss` = corvo.glb 1,25x): mais casco/escudo/arma, MESMA
    agilidade do Corvo ou menos (pedido do usuário). `bossAnnounce` em enemies.js -> `eliminate.js` manda `boss` no
    `waveStarted` -> MissionScene mostra o aviso. Arma `pirate_blaster_boss`.
  - Backups desta etapa: `*.pre-lua.bak`.
  O **drone fica por código** (decisão do usuário): `buildPirateDrone` segue o estilo da facção
  combinado para as artes (cinza-chumbo remendado, faixas vermelho-ferrugem, avisos amarelos,
  motores vermelho-laranja), com um olho vermelho que pulsa (`onBeforeRender`) e 4 propulsores em X.

### Fase 4: "Defender posição" e atmosfera
- **Estruturas** (`data/structures.js`): `refinery_station` (Refinaria Áurea, em órbita) e
  `surface_base` (a base do Hangar Orbital, na superfície, `onGround`). `entities/Structure.js`
  fala a mesma "língua" de dano das naves (alive, team 'player', radius, takeDamage), então tiros,
  teleguiado e `damage.js` funcionam sem caso especial; fica FORA de `ships` (não voa) e entra
  na lista de alvos (`ships.concat(structures)`) e em `env.obstacles`. Escudo regenera, casco não.
- **Objetivo `defend`** (`objectives/defend.js`): por ondas, ou por tempo (`duration` +
  `waveInterval`; a lista de ondas recomeça). Estrutura destruída → `objectiveFailed` → missão
  falha. Bônus "estrutura preservada" proporcional à vida restante (`MISSION_BONUS.structureFraction`);
  missões por tempo não têm bônus de tempo.
- **IA contra estruturas** (`ai.js`): `brain.assignment` = 'player' | 'structure' (padrão em
  `enemies.js` `ai.target`; a onda troca com `{ target }`). Atacando a estrutura: passadas
  `run` (atira se aproximando) → `breakaway` (arremete a `radius + 140` m, volta após abrir 480 m).
  Caças largam a estrutura se o jogador os atingir (`distractible`); o **Bombardeiro Pirata**
  (`pirate_bomber`, torpedos lentos de 16 de dano) não se distrai.
- **Atmosfera** (`environments/atmosphere.js`): terreno por função de altura `terrainHeightAt`
  (a mesma monta a malha e responde à colisão/IA), vale plano no centro para a base, lava nos
  baixios, serra nas bordas, céu de entardecer + neblina da cor do horizonte, nuvens instanciadas.
  `env.terrain = { heightAt, maxAltitude }`; `env.flight.atmosphere` = gravidade leve
  (`climbSpeedChange`: mergulho ganha / subida perde velocidade; `liftSpeed`/`maxSink`: devagar
  demais, afunda). Chão dá dano só pela velocidade VERTICAL do impacto (> 12 m/s). Acima do teto
  (450 m), aviso; +80 m, piloto automático desce. A IA olha 2 s à frente e arremete a < 45 m do chão.
  `spawnEnemy` nunca nasce dentro do morro. Tiros e teleguiado explodem no chão.
- **Gigante gasoso** (`planet_gas_giant`, `models/gigante_gasoso.glb`): fundo da órbita com
  `mission.backdrop: 'gasGiant'` e do local de mineração "Anéis de Cristal" (`rings`). `length` =
  largura dos anéis (30 km), dentro do far da câmera (40 km). Brilho contido por
  `emissiveByMaterial` (com o do Blender, anéis e halos viravam borrão branco no bloom).
- Missões novas: `m04_refinaria` (defesa, órbita, dif. 2), `m05_canions` (eliminar, atmosfera,
  dif. 2), `m06_cerco` (resistir 4 min, atmosfera, dif. 3).
- Medido (piloto automático de mira perfeita, Vespa nível 1): refinaria vencida em ~4m50s com
  93% da estação; cânions em ~3m50s; cerco vencido ou perdido (a Vespa morre às vezes). Sem
  defesa, a refinaria cai em ~50 s e a base em ~75 s. Jogador parado na atmosfera: 22–106 s
  (órbita: 16 s a > 150 s); nenhum inimigo bateu no chão nos testes.
- Depois, jogando de verdade, o usuário achou a refinaria difícil de defender: vida dobrada
  (casco 900 → 1.800, escudo 400 → 800) e, depois de vencer, mais +20% (2.160 e 960), porque
  o ás distrai o jogador enquanto os bombardeiros atacam a estação.

### Asteroides detalhados e quebráveis (pedido do usuário)
- **Modelo** (`assets/procedural/rocks.js`): esfera subdividida deformada por ruído simplex 3D —
  calombos (fbm), cristas e rachaduras (ruído "ridged"), grão fino, 2–5 crateras com borda e 1–3
  cortes planos (faces de fratura). Cor nos vértices: fendas/crateras escuras, cristas claras,
  manchas e pontinhos de mineral; o material do local tinge (cinza-marrom, gelo nos anéis).
  6 variantes grandes (5.120 triângulos) e 6 pequenas (1.280), geradas uma vez (~0,2 s) e
  guardadas em cache; raio médio normalizado em 1. Atenção: no Three.js atual o `detail` do
  IcosahedronGeometry é "partes por aresta" (20 × (detail+1)² triângulos), não recursivo.
- **Campo** (`systems/asteroids.js`, `AsteroidField`): um InstancedMesh por variante; cada rocha
  é `{ position, radius (colisão de nave = menor eixo × 0,9), hitRadius (tiros = eixo médio),
  size, hp, breakable, velocity, spinSpeed, wrap }` e ENTRA em `env.obstacles` (colisão, desvio
  da IA e teleguiado leem dali). Só as que se movem/giram são atualizadas por quadro.
- **Quebra:** vida = 3 × size^1,6 (rocha de 23 m ≈ 8,5 s de laser de fábrica). Size ≥ 8 parte em
  2–4 pedaços (40–60% do tamanho) que voam, giram, freiam até ficar à deriva e também quebram;
  menores viram poeira (pontos redondos esfumaçados) + cascalho (`effects.rockBreak`).
- **Quem quebra:** só os tiros e o teleguiado do JOGADOR (evento `rockHit`, decidido na
  FlightScene); a explosão do teleguiado do jogador também parte rochas em volta. Tiros
  INIMIGOS param nas rochas (cobertura de verdade, como diz o briefing da m02) mas não as
  desgastam. Mineração: as rochas com cristais são inquebráveis (o minério não pode sumir num
  tiro sem querer); os cristais nascem na superfície real da rocha (`surfacePoint`, raycast).
- Usado na órbita (120 rochas) e na mineração (rochas + pedras à deriva). A atmosfera não usa (ver "Chão árido de cânion").

### Base Hangar Orbital — kit modelado no Blender (missão `m06_cerco`)
- `structure_base` (AssetRegistry) agora usa **`public/models/hangar_base.glb`** (1,4 MB, ~21,9 mil triângulos,
  12 materiais, 9 texturas WebP compartilhadas: aço/oliva/normal em 2048, resto 1024). O procedural
  (`buildSurfaceBase`) continua como reserva se o .glb não carregar (testado: renomear o .glb → warning + placeholder).
- É UM glb com o layout já montado (galpão, pátio/pista, torre de controle, radar, tanques no teto, anexo e
  **4 torres de defesa como instâncias de malha**). `mergeByMaterial: true` junta tudo em ~12 malhas (1 por material).
  Origem = centro do galpão no chão; 1 m = 1 unidade. Blender (x,y,z) → jogo (x, z, −y): portas para **−Y no Blender = +Z
  no jogo** (o jogador nasce em z = +950; a base não é rotacionada). Pátio ocupa z = +29…+109, raio máx. ~112 m do centro,
  dentro do vale plano (`terrainHeightAt` é exatamente plana até r = 140; `structureSpot` = (0, GROUND_LEVEL, 0) segue valendo).
- Layout (Blender, m): galpão (0,0,0) · pátio (0,−69,0) · tanques (−11,0,28,9) · torre (40,−20,0) · radar (−46,8,0) ·
  anexo (−38,6;−12) · torres de defesa (±24,−36) e (±24,−102), z = 0,4. Vazios `muzzle_L/R_*` ficam nas bocas dos canos
  (hoje sem uso: as torres são só cenário; se um dia atirarem, `findSockets(model, /^muzzle/)` já as acha).
- Brilho: `emissiveByMaterial` {'07 | Luz lima': 2,4, '08 | Luz de trabalho': 1,8, '10 | Farol vermelho': 3,2} (o padrão ×0,5 apagaria
  as luzes; precisam passar de 1,0 para o bloom). Novas opções de entrada no registro: `anisotropy` (8; texturas repetidas vistas
  de raspão) e `metalnessScale` (0,55; a atmosfera não tem mapa de ambiente, então metal puro fica escuro).
- `data/structures.js` `surface_base`: `radius` 40 → **62** (esfera de tiro/IA; cobre galpão e torre), casco 2200 / escudo 300
  inalterados. Novo campo opcional **`obstacles`** [[x, altura, z, raio]…]: esferas de colisão de NAVE que substituem a esfera
  única 0,8×radius (`FlightScene.addStructure`): 4 nos cantos do galpão + 1 no cume, 3 nos tanques, 2 na torre, 2 no radar,
  1 no anexo. Pátio e torres de defesa **não colidem** (dá para sobrevoar a pista). Estruturas sem `obstacles` (refinaria) seguem iguais.
- Fontes: `.blend`/`.glb` por peça e `Hangar_Conjunto.blend` em `C:\Users\User\Documents\Blender\Hangar\`; scripts em
  `C:\Users\User\Documents\blender_scripts\` (`hangar_lib.py`, `hangar_*.py`; `hangar_conjunto.py` monta e `hangar_conjunto_export.py`
  exporta `hangar_conjunto_raw.glb`). Para regerar: Blender em segundo plano
  (`blender -b Hangar_Conjunto.blend --python hangar_conjunto_export.py`) →
  `python tools/otimizar_modelo.py <raw.glb> public/models/hangar_base.glb --max 2048 --quality 90`.
- Arquivos alterados (backups `*.pre-hangarkit.bak`): `AssetRegistry.js`, `data/structures.js`, `scenes/FlightScene.js`, `CLAUDE.md`.

### Torretas da base atiram (missão `m06_cerco`; pedido do usuário)
- As 4 torres de defesa do pátio do `hangar_base.glb` agora **giram e atiram** nos atacantes. `systems/turrets.js`
  (`TurretSystem`, criado em `FlightScene.addStructure` quando a estrutura tem o campo `turrets` em `data/structures.js`;
  atualizado em `updateFlightWorld` antes dos projéteis). Só `surface_base` tem; refinaria e outras estruturas não mudam.
- **Cabeças separadas:** `AssetRegistry` ganhou a opção `keepSeparate` (RegExp) para `mergeByMaterial`: os nós `Torreta_Cabeca_*`
  ficam FORA da fusão (6 malhas por cabeça, +24 chamadas de desenho) e giram em yaw/pitch em volta do eixo da torre
  (`pivotOffset` = centro da malha → eixo, `muzzles` = bocas dos 2 canos que se revezam; medidos dos vazios `muzzle_*` do arquivo).
  Se regerar o .glb, mantenha os nomes `Torreta_Cabeca_0f/1f/0b/1b` e a cabeça com o cano para -Z local (giro de 180° do nó).
- **Comportamento:** cada torre escolhe o inimigo mais PRÓXIMO a cada 0,4 s (alcance 700 m, com linha de visão contra o terreno), gira
  a 2,2 rad/s e só atira com a mira a ≤ 0,07 rad. Antecipação parcial (`leadSkill` 0,5) + dispersão (`spread` 0,012): acerta ~27%.
  Para de atirar quando a base é destruída. O escudo da base abaixado NÃO desliga as torres (de propósito, simples).
- **Tiros:** reutilizam o pool do `WeaponSystem` (`weapons.obtain`) com dono falso `{ isTurret: true, team: 'player' }`: acertam só inimigos;
  o evento `shotFired` toca o som no cano e `effects.spark` faz o clarão. Abates das torretas contam em **`stats.turretKills`**
  (MissionScene), SEPARADO de `stats.kills` (que paga a consolação ao jogador); o objetivo "Defender" conta o inimigo morto normalmente.
- **Equilíbrio (todos os números em `structures.js` → `surface_base.turrets`):** dano 4, 1,6 tiros/s por torre (≈25 de dano/s no total
  se acertassem tudo; na prática ~7), velocidade do tiro 520 m/s. Medido (simulação sem render, jogador PARADO e invulnerável, 8 sementes):
  antes a base caía em ~91 s (84–97 s); agora em ~185 s (158–240 s, 7 de 8 caem antes dos 4 min) e as torres matam ~5 inimigos por partida (~1–2 por onda).
  Dano 5–7 deixava a base resistir os 4 min sozinha (forte demais). Ajuste `damage`/`fireRate` para mexer na dificuldade.
- Arquivos alterados (backups `*.pre-torretas.bak`): `data/structures.js`, `assets/AssetRegistry.js`, `scenes/FlightScene.js`,
  `scenes/MissionScene.js`, `CLAUDE.md`; novo: `systems/turrets.js`.

### Chão árido de cânion (atmosfera: `m05_canions` e `m06_cerco`; pedido do usuário)
- Os DOIS ambientes de atmosfera compartilham `environments/atmosphere.js`: a melhora vale para as duas missões.
- **Terreno**: malha 300² (24 m), normais SUAVES calculadas da grade (nada de faceta/`flatShading`; pedido: visual arredondado,
  sem pontas). Atributos por vértice: `color` (cor regional: areia/ocre/argila/basalto/chão batido) e `zone` = (lava, chão batido da
  base, cinza do alto, leito seco). Fendas e ranhuras são TEXTURA + bump no shader, não geometria.
- `terrainHeightAt` (colisão/IA/tiros) agora = `baseHeight` (vale plano r < 140 INALTERADO, morros, erosão suave > 300 m de comprimento de
  onda, **leitos secos** `washAt` gaussianos de 9 m de fundo, serra) + **14 mesas** (`MESAS`, semente fixa; platôs arredondados de 55–150 m
  com 2–3 degraus macios; fora da pista de chegada |x| < ~330 com z > −300 e a > 450 m da base). Diferença média vs. antes: 7 m na arena;
  na pista de chegada (|x| < 110) no máx. 11 m. Estatísticas das naves/missões não mudaram.
- **Shader** (`environments/aridTerrain.js`, MeshStandardMaterial + `onBeforeCompile`): chão = barro seco rachado em 3 escalas
  (7 m, 42 m, 275 m), manchas de areia solta com ondulações, leito seco claro; encostas (normal fora do prumo) = rocha em 3 projeções
  com **estratos coloridos pela altura**; lava só nas fendas das zonas baixas (brilha, > 1.0); bump em metros (as fendas pegam a luz rasante
  do sol). Detalhe fino some com a distância (sem moiré).
- **Texturas** (`aridTextures.js`): geradas por código (nenhum arquivo, +0 MB): chão 1024², rocha 1024², macro 512². A geração leva ~4 s, por
  isso roda num **Web Worker** (`aridWorker.js`) disparado quando o jogo abre (`prepareAridTextures()` no import de atmosphere.js); se o worker
  falhar, gera na hora (com aviso no console). Antes de ficarem prontas o terreno usa texturas neutras e troca sozinho.
- **Enfeites** (`aridProps.js`, SEM colisão, semente 20261210, tudo `InstancedMesh`): 650 pedregulhos (2–8 m, 320 tri), 42 rochas grandes (9–16 m),
  900 pedras pequenas, 32 hoodoos (coluna com chapéu), 320 arbustos secos, 3 depósitos (contêineres/caixas/tambores) a ≥ 150 m da base, e
  sombras de mancha esticadas na direção do sol baixo sob as pedras maiores. Nada a menos de 135 m do centro, na pista de chegada
  (|x| < 110, z de 0 a 1250) nem na lava. Formas arredondadas: ruído suave de baixa frequência + normais suaves.
- Desempenho (Edge headless, software GL): ~60 fps; ~0,7 M triângulos por quadro no total (terreno 180 mil, enfeites ~450 mil, resto da cena).
- Arquivos alterados (backups `*.pre-arido.bak`): `environments/atmosphere.js`, `CLAUDE.md`. Novos: `aridTextures.js`, `aridTerrain.js`,
  `aridWorker.js`, `aridProps.js`. Prévias em `design/render/arido_*.png` (no workspace do Grok Noctis).

### Nuvens = névoa macia (atmosfera; pedido do usuário: "pareciam sólidas")
- `environments/atmosphereMist.js` (`createMist`) substitui as nuvens de icosaedros facetados. Cada nuvem é um BANCO de 12 manchas
  (billboards) sobrepostas; 40 bancos, mais 80 manchas de **neblina rasteira** (achatadas, só giram em Y) nos leitos secos/baixios,
  longe da base (r > 320) e da pista de chegada. Tudo em UMA chamada de desenho (`InstancedBufferGeometry` + `ShaderMaterial`).
- Shader: alfa que cai suave até 0 na borda, rendado por uma textura de ruído 256² gerada por código (nenhum arquivo); luz falsa (lado do
  sol quente e claro, miolo/baixo arroxeados; neblina rasteira cor de poeira); mistura com a neblina do cenário (`fog: true`).
- De perto a mancha se dissolve e, se a câmera entra nela, o plano é empurrado para a frente e vira um véu (voar para dentro = névoa,
  sem recorte no plano de corte). Perto do chão o alfa cai (fade calculado na CPU com `terrainHeightAt`, em lotes de 1/8 por quadro):
  nenhuma mancha corta o morro com linha dura. Manchas ordenadas de trás para a frente a cada quadro (480 elementos: custo desprezível).
- Sem colisão, sem depth texture. `depthWrite: false`. Overdraw: poucos quadrados grandes, quase todos longe (pequenos na tela).
- Ajustes rápidos no topo do arquivo: `BANKS`, `PUFFS_PER_BANK`, `MIST_PUFFS`; opacidade (`0.8` nuvem, `0.6` neblina) no fragment shader.
- Arquivos: novo `atmosphereMist.js`; `atmosphere.js` alterado (backup `atmosphere.js.pre-nuvens.bak`). Prévias: `design/render/nuvens_*.png`.

### Hangar detalhado e reflexos (pedido do usuário)
- Texturas pintadas por código em `<canvas>` (`environments/hangarTextures.js`, em cache entre
  visitas): piso (placas de 5 m, emendas, parafusos, arranhões, derrapagens, óleo, pintura gasta:
  faixas amarelas, anel zebrado em volta da plataforma, soleira zebrada, setas, "07"), detalhe fino
  do piso/parede (usado como `bumpMap` e `roughnessMap`, repetido), parede (painéis com rebites,
  grades, avisos, fuligem), teto, placas/letreiros (`signCanvas`: sign/warning/danger/exit), telas
  de console, rocha e chão de fora.
- Detalhes 3D: faixas de luz frias nas colunas e paredes, letreiro "HANGAR 07" aceso, placas de
  aviso, porta de serviço com "SAÍDA", canos e dutos cromados, consoles com telas e botões, giroflex
  vermelho piscando na porta, rodapé zebrado, tambores cromados, caixas com chapa pintada.
- **Reflexos:** (1) mapa de ambiente = "retrato" 360° do PRÓPRIO hangar (`PMREMGenerator.fromScene`
  do meio do galpão, a 7 m de altura, antes da nave chegar) → `scene.environment` da HangarScene
  (os metais e a nave refletem o galpão, não uma sala genérica); (2) piso POLIDO: `Reflector`
  (espelho, 60% da resolução) num círculo de 16 m sob o piso, que é semitransparente no miolo
  (`alphaMap` radial). Ambos liberados em `set.dispose()` no exit da cena.
- **Cuidado com o bloom:** teto metálico refletindo as faixas de luz e tampo da plataforma polido
  demais (espelhando a lâmpada de cima) criavam um véu claro na tela inteira. Teto fosco (metal
  0,3, rugosidade 0,85), tampo escovado (0,5) e piso com `envMapIntensity` 0,45 (sem isso, olhando
  para a porta, o piso virava um clarão do céu). Medir: % de pixels > 1,0 antes do bloom.
- **Montanhas suaves:** cordilheira num arco de 3 rad atrás da porta (230–1500 m), malha polar com
  normais suaves; altura = 60% cristas largas ("ridged" em baixa frequência) + 40% morros
  arredondados, subindo da planície e descendo nas pontas; cor por vértice (rocha avermelhada,
  escura nas encostas íngremes, neve acima de ~170 m onde é pouco inclinado) × textura de rocha.
  Neblina quente de 700 a 2800 m dá profundidade.
- Custo medido: o hangar desenha em ~3–7 ms por quadro (o espelho é a maior parte).

### Áudio (Fase 5)
- **Tudo sintetizado** com Web Audio (sem arquivos): `systems/audio/`. `game.audio` (AudioSystem):
  barramentos efeitos + música → volume geral → compressor. O contexto nasce no 1º gesto do
  jogador (clique/tecla; regra dos navegadores) — antes disso, tocar é ignorado.
- `audio.play(nome, { volume, pan, pitch, size })`, `audio.playAt(nome, posição, { range })` (some
  com a distância e vem do lado certo, relativo à câmera — `setListener(camera)` a cada quadro),
  `audio.loop('engine' | 'lock' | 'mining')` (contínuos com `set/mute/dispose`), `setMusic(mood)`,
  `setPaused` (cala os contínuos, música a 45%), `stopLoops()` no fim do voo. Limite de vozes iguais
  (`MAX_VOICES`) para tiros de muitos inimigos não virarem ruído.
- **Efeitos** (`sounds.js`, receitas `(audio, out, t, opts) → duração`): uma por arma (campo
  `sound`/`soundPitch` em parts.js: laser, ion, plasma, railgun, enemyBlaster, torpedo), impactos
  (escudo, casco, colisão, confirmação de acerto), explosões por tamanho, Mini-Nuke, teleguiado
  (lançamento, bipe da trava cada vez mais rápido, tom contínuo travado), boost, rocha quebrando,
  alarmes (onda, ás, avisos de voo a cada 1 s), vitória/derrota, mineração (laser contínuo que sobe
  de tom ao esquentar, "plim" do minério, superaquecimento) e menus (mover, confirmar, voltar,
  compra, erro). Envelopes começam MUDOS (`gain.value = 0.0001`): um envelope atrasado sem isso
  dá um estalo alto.
- **Música** (`music.js`): ação espacial em lá menor, sequenciador em semicolcheias agendado
  ~0,15 s à frente no relógio do áudio. Camadas: bumbo/caixa/chimbal, baixo pulsante (filtro abre e
  fecha), arpejo com eco, pads com reverb (impulso gerado), melodia heroica. Faixas: `combat`
  (132 BPM, cheia, melodia nos compassos 6–13 de cada 16, respiro com "subida" de ruído), `hangar`
  (100 BPM, mais leve; também na tela de resultado) e `mining` (112 BPM, pulsante, sem caixa).
- **Volumes** na aba Configurações (geral 80%, música 60%, efeitos 90%; `settings.masterVolume`,
  `musicVolume`, `sfxVolume`). Medido offline: picos dos efeitos ≤ ~1,6 (Mini-Nuke) e da música
  ≤ ~1,3 antes dos volumes; o compressor segura o resto.

### Céu do espaço (pedido do usuário)
- `environments/spaceSky.js`, usado pela órbita e pela mineração (a atmosfera tem céu próprio).
  Duas camadas: (1) **fundo pintado** por um shader (ruído simplex 3D em GLSL): faixa da Via
  Láctea com nuvens, núcleo mais claro e faixas escuras de poeira, duas nebulosas coloridas e
  milhares de estrelinhas finas (mais densas na faixa) — desenhado UMA vez num cubemap 1024
  (sRGB 8 bits + ruído de 1/255 contra degraus) e usado como `scene.background`; só um céu fica
  em cache por vez (~33 MB); (2) **estrelas brilhantes** em pontos 3D presos à câmera: 1.800,
  com tamanho, cor (temperatura) e cintilação próprios; as 3% mais fortes passam de 1.0 (bloom)
  e têm brilho em cruz. 40% delas se concentram perto da faixa.
- Paletas (`SKY_PRESETS`): `volcanic` (roxo + laranja, perto do planeta da base), `gasGiant`
  (azul + ciano, a paleta da `Nebulosa.jpg` do usuário — a imagem em si é uma "moldura" com
  centro vazio, não serve de skybox) e `grey` (neutro, luas cinza). A órbita usa `gasGiant`
  quando `mission.backdrop === 'gasGiant'`; a mineração usa `site.backdrop`.
- Os ambientes de espaço recebem `renderer` (o WebGLRenderer) em `createEnv` para pintar o céu.

### Peças, loja e concessionária (Fase 2)
- **Encaixes** por nave (`SLOTS` em `loadout.js`): `primary`, `fireMod` (modo de disparo),
  `aimComputer` (computador de mira),
  `secondary` (teleguiado), `missileMod` (melhora o teleguiado), `shield`, `engine`, `radar`,
  `miningLaser`, `cargo`.
- Peças em `parts.js`; preços em `balance.js` (`PART_PRICES`, `SHIP_PRICES`). Peça sem preço
  não é vendida; `stock: true` = de fábrica (todo jogador tem).
- Melhorias por **multiplicador** (1.35 = +35%): `modifiers` (atributos da nave),
  `missileModifiers` (teleguiado), `radarRange` (metros). Tudo calculado em
  `computeLoadout()` — a missão, as barras e a prévia da loja usam a MESMA conta.
- **Peças são POR NAVE** (decisão do usuário, revendo a da Fase 2): `ownedShips[].ownedParts`.
  Cada nave tem as peças de fábrica do PRÓPRIO modelo (`defaultLoadout`) e as compradas para ela;
  comprar o Laser Mk2 para a Vespa não o dá ao Falcão. A Sombria (nave de luxo) traz Laser Mk2 e
  Mini-Nuke de fábrica só para ela. `ownsPart(ownedShip, partId)`, `buyPart(state, shipUid, partId)`.
- Comprar peça já instala na nave ativa; comprar nave já a torna ativa. Cada nave guarda as
  próprias peças (`ownedShips[].equipped`).
- **Disparo Duplo** (peça `dual_cannons`, encaixe próprio `fireMod`, ¤ 6.000, comprado por
  nave): os DOIS canhões do nariz disparam juntos com a arma primária instalada (qualquer uma),
  dobro de dano e de energia (`weapons.js`, `ship.dualFire`). Decisão do usuário: NÃO ocupa o
  lugar do teleguiado — a Sombria tem Mini-Nuke E pode ter disparo duplo (é o charme dela).
  De fábrica: `fire_single` (canhões se revezam). Antes era a "Arma Dupla" no encaixe secundário
  (canhões das asas, no lugar do teleguiado); o id `dual_cannons` foi mantido para os saves.
- Telas: `HangarUI` (abas Loja e Concessionária). Cartões com `data-nav`; confirmar no cartão
  aciona o botão dele. O `MenuNavigator` emite `navfocus` ao destacar um item (prévia da
  peça e da nave na plataforma, igual para mouse/teclado/controle).
- Missões novas (só dados): `m02_emboscada` (dif. 2) e `m03_ninho` (dif. 3, com os dois ases:
  "Corvo", turn fighter, e "Gralha", energy fighter).

- **Assistência de Mira** (peça `aim_assist`, encaixe `aimComputer`, ¤ 5.000; de fábrica
  `aim_manual`). Decisão do usuário: vem de fábrica SÓ no Bastião; as outras naves compram (por
  nave). Motivo: o público (Second Life) é casual e joga só de teclado, onde a nave vira "tudo ou
  nada". Com um inimigo dentro de `ASSIST_CONE` (0,07 rad + tamanho aparente do alvo) do nariz, a
  FlightScene marca `player.assistTarget` e `weapons.js` dispara cada tiro do cano direto para o
  ponto de interceptação (`interceptDirection`, alvo em linha reta). A mira do HUD fica laranja
  (`.hud-crosshair.assist`). Inimigos não têm assistência.
  Medido (piloto "casual" de TECLADO: comandos tudo-ou-nada, reação 0,25 s, antecipa 70%, mira
  tremendo; só canhão, contra o Corvo, 150 s): Bastião com assistência 8/8 (16–31 s), sem 2/6;
  Vespa sem 0/6, com 6/6 (21–66 s).

### Mineração (Fase 3)
- Locais em `miningSites.js` (Vésper ★, Cinturão ★★, Lua Vulcânica ★★★); minérios em `ores.js`
  (Ferro, Titânio, Hélio-3, Iridita rara); preços em `balance.js` (`ORE_PRICES`).
- Nós = cachos de cristais nas rochas grandes. Segurar o **botão secundário** (F / mouse dir. /
  LT) perto de um cristal (alcance do laser, cone de 0,3 rad) extrai: 1 unidade a cada
  `1,6 s × dureza ÷ potência`. Esquenta (`heatRate`); em 100% trava (`overheatLockout`).
  Soltar o botão **não** perde o progresso (só trocar de cristal).
- Na mineração a nave pode **parar** ao frear (`env.flight.allowHover`); bater em rocha a menos
  de 15 m/s não dá dano (`ROCK_SAFE_SPEED` em collision.js). O teleguiado fica desligado.
- Drones piratas (`pirate_drone`) atacam pelo `drones` do local. Nave destruída: perde
  `MINING_DEATH_CARGO_LOSS` (50%) da carga e volta; a nave não é perdida.
- Pausa → "Voltar ao hangar e vender a carga". Venda automática em `computeCargoSale`.
- Medido (piloto de teste, carga 20): Vésper ~¤ 385/min, Cinturão ~¤ 512/min, Vulcânica
  ~¤ 583/min; missões ~¤ 1.500/min com o mesmo piloto.
- **Upgrades**: nave nível 1–5 (`MAX_SHIP_LEVEL`, `LEVEL_BONUS` em ships.js; custos em
  `SHIP_UPGRADE_COSTS`). Cada nível: +10% casco/escudo, +3% velocidade/curva, +5% dano.
  Só a nave sobe de nível (peças evoluem com as versões da loja).
- Encaixes novos: `miningLaser` (Padrão, Mk2, Refrigerado) e `cargo` (20/35/55 unidades).

### Laser teleguiado "Fox 2" (arma secundária)
- Peça `missile_fox2` (slot `secondary`) em `parts.js`; todas as naves iniciais têm de fábrica.
  Visual de raio de plasma; mecânica de míssil guiado por calor (o código chama de "missile").
- 2 cargas, uma por canhão lateral (sockets `dual`); cada uma recarrega `reloadTime` (30 s)
  depois de usada (`ship.missileSlots`).
- Só dispara com **trava**: alvo dentro de `lockCone` e `lockRange` por `lockTime` (1 s);
  cone para manter a trava é 1,6× maior (histerese). Estado em `ship.lock`.
- Guiagem por perseguição antecipada com giro limitado (`turnRate`); se o alvo sair do
  `seekerCone` do raio, ele é despistado. **Explode no impacto**: dano cheio no alvo e até 60%
  em quem estiver dentro de `blastRadius` (caindo até zero na borda). A IA faz "beam" (curva perpendicular) ao ver um
  raio vindo a < 500 m. Medido: ~100% contra o ás de perto, ~46% contra caças rápidos.
- **Mini-Nuke** (`missile_nuke`, exclusivo da Sombria): dano 140, `blastRadius` 60, `shockwave: true`
  (clarão branco + onda de choque em `effects.shockwave`, e tremor de câmera perto da explosão).
  O Mini-Nuke (`shockwave: true`) **sempre detona**, mesmo errando ou despistado: no fim do
  `lifetime` explode com onda de choque e dano em área. O dano em área (e o direto) nunca atinge
  o time de quem disparou — o jogador não se fere com a própria ogiva.
  Peças com `exclusiveTo: ['sombria']` só aparecem na loja e só instalam nas naves listadas
  (`fitsShip` em economy.js); a loja também lista peças que o jogador já tem (para reinstalar).
- Controles: `fireMissile` (F, mouse dir., LT) e `targetNext` = travar no inimigo mais perto
  da mira, alternando se já for ele (T, clique do meio, R3 = Pad11).

### Save
- **5 slots** (pedido do usuário): `hangar-orbital/slot/1..5` (progresso, com `version` e `savedAt`),
  `hangar-orbital/last-slot` (qual abrir ao iniciar) e `hangar-orbital/settings` (comum a todos).
  O save antigo de um slot só (`hangar-orbital/save`) vira o Slot 1 sozinho (`moveLegacySave`).
- O jogo aberto fica ligado a um slot (`game.slot`) e é gravado nele a cada compra/missão
  (`game.saveGame()` → `saveToSlot`). Ao abrir o jogo: o último slot; se sumiu, o save mais recente.
- Aba **💾 Jogo** no hangar (substitui o "Apagar save" das Configurações) e `ui/SlotPicker.js`:
  - **Salvar jogo…**: o destaque começa no 1º slot VAZIO (nunca grava por cima sem o jogador
    escolher); slot com jogo pede "Sobrescrever?" (Cancelar destacado). Grava uma cópia e o jogo
    passa a usar aquele slot. Sem vaga, começa no slot atual.
  - **Novo jogo**: não apaga o atual; a escolha de nave tem "Voltar ao jogo atual" (e Esc/B). O
    jogo novo vai sozinho para o 1º slot vazio; sem vaga, abre a tela para escolher qual
    sobrescrever.
  - **Carregar jogo…**: slots vazios não são escolhíveis; cada slot com jogo tem Carregar/Continuar
    e Apagar (com confirmação). Apagar o jogo aberto volta para a escolha de nave, que mostra
    "Carregar jogo…" quando há saves.
- Tudo navegável por mouse, teclado e controle (testado com teclado simulado).
- Naves do jogador por instância (`uid`), cada uma com `level` e `equipped`.
- Mudou o formato? Suba `SAVE_VERSION` e adicione um passo em `migrate()`.
- Versão atual: **8**. v1 → v2: `equipped.secondary` (teleguiado). v2 → v3 (Fase 2): encaixes
  `shield`, `engine`, `missileMod`, `radar` com peças de fábrica e `ownedParts: []`.
  v3 → v4 (Fase 3): `miningLaser` e `cargo`. v4 → v5 (Fase 4): peças por nave — cada nave recebe
  as compras antigas (pagas) que cabem nela; peças que vieram de graça da fábrica de OUTRA nave
  saem e o encaixe volta à peça de fábrica. v5 → v6: encaixe `fireMod`; quem tinha a Arma Dupla
  no `secondary` fica com ela no `fireMod` e recebe de volta o teleguiado de fábrica.
  v6 → v7: encaixe `aimComputer` com o de fábrica de cada modelo (Bastião: `aim_assist`).
  v7 → v8: CV-ACE-01 comprado antes recebe o Plasma Mk2 e a assistência de mira de fábrica.

## Decisões tomadas (com o usuário)
- Upgrades custam créditos (não existe segunda moeda). "Recursos" = carga durante a mineração.
- Um único estado `MISSION`, parametrizado pelo ambiente.
- Consolação proporcional aos abates; abandonar paga zero.
- Energia: gasta por tiros e boost, regenera (exceto durante o boost).
- Mouse = joystick virtual com pointer lock. Esc solta o mouse → missão pausa.
- Fora da arena: aviso; além de 1,2× o raio, piloto automático vira a nave de volta.
- O jogo inteiro (menus incluídos) funciona com mouse, teclado e controle, todos ao mesmo tempo.
- IA de dogfight: cada inimigo usa o ponto forte contra a nave do jogador (como F-16 × Su-27);
  nenhum inimigo é suicida (desvio de colisão sempre ativo).

## Status das fases
- [x] **Fase 1** — estrutura, máquina de estados, hangar com menu, escolha das 3
  naves iniciais, save/load, missão "Eliminar esquadrão" em órbita (voo, tiro,
  IA, HUD com mira/radar/alvos fora da tela/barras, pausa) e tela de resultado.
  Menus navegáveis por teclado e controle, além do mouse.
- [x] **Fase 2** — loja de peças (6 encaixes, 17 peças à venda) com prévia e comparação,
  concessionária (comprar e trocar nave ativa), Arma Dupla, módulos do teleguiado com
  explosão em área, radares, 2 missões novas e o ás "Gralha". Save v3.
- [x] **Fase 3** — mineração (3 locais, 4 minérios, laser com superaquecimento, carga, drones,
  perda de carga ao morrer, venda automática com resumo), upgrades de nível 1–5, peças de
  mineração, base comum FlightScene. Save v4.
- [x] **Fase 4** — "Defender posição" (estruturas, IA de passadas, bombardeiro), atmosfera
  (terreno, céu, nuvens, gravidade, teto), gigante gasoso (órbita + mineração nos anéis),
  3 missões novas, peças por nave e Mini-Nuke sempre detonando. Save v5.
- [ ] **Fase 5** — [x] áudio (efeitos + música sintetizados, volumes); [x] asteroides detalhados e
  quebráveis; [x] céu com Via Láctea e nebulosas; [x] hangar detalhado com reflexos; [x] 5 slots de save; [ ] tela de remapear controles; [ ] balanceamento
  com humano; [ ] mais missões; [ ] inimigos em .glb.

### Pendências conhecidas (Fases 1 e 2)
- Teste de duelo (Bastião × Corvo, só canhão, ás começando atrás): ás na mira 65% com motor
  padrão, 71% com Manobra, 73% com Militar.
- Duelo Fase 4 (jogador começando na cauda do Corvo, 8 rodadas, mira perfeita): com curva 1,35
  o Bastião abatia em 5/8 (às vezes travava num círculo sem pôr o ás na mira); o usuário pediu
  mais agilidade (com 1,6: 7/8 só no canhão, 8/8 com teleguiado). Depois de jogar, o usuário
  notou que um humano não antecipa a curva do ás como o piloto de teste e que, desacelerando
  para acompanhá-lo, o Bastião apanha dos outros caças → **curvas finais: Bastião 1,7 (rolagem
  2,5), Falcão 1,8, Vespa 2,0, Sombria 2,15** (ás Corvo 1,9). Para compensar o peso, o
  Bastião tem +25% de casco e escudo (188 e 138; eram 150 e 110), e a Sombria ficou com 1,25×
  o Bastião (235 e 172; eram 165 e 120) para continuar acima de todas as iniciais. Vespa, Falcão e Sombria abatiam
  o ás em 8–22 s no duelo simulado. O piloto de teste tem mira perfeita: serve para
  COMPARAR peças, não para medir dificuldade real.
- **Plasma do Bastião mais fácil de acertar** (o usuário venceu o Corvo só guardando os 2
  teleguiados para uma falha dele; o público do Second Life é casual). Campos novos de arma:
  `hitRadius` (raio extra de acerto, somado ao do alvo; só contra naves/estruturas, rochas não)
  e `shieldDisrupt` (s sem o escudo do alvo regenerar, `Ship.disruptShield`). Plasma Mk1:
  velocidade 380 → 470, `hitRadius` 5, `shieldDisrupt` 6, bola maior (size 1,3); a faísca do
  acerto de raspão aparece no casco. Medido com um piloto "casual" (reação 0,25 s, antecipa 70%,
  mira tremendo; ver commit), só canhão, jogador invulnerável: antes 0/6 abates em 150 s (2% de
  acerto; o escudo voltava entre acertos); agora 8/8 (19–134 s, mediana ~35 s, 21% de acerto).
  Piloto pior (reação 0,35 s, tremor 1,4×): 1/6, mas o casco do ás cai — o teleguiado completa.
  Só com hitRadius 4 sem shieldDisrupt: 0/5 (7–9%).
- Não dá para vender peças ou naves (não pedido). Upgrades de nível ficam para a Fase 3.
- Preços e ritmo de ganho ainda sem teste com humano (meta: ~10 min de jogo por nave nova).
- Mineração: Vésper e Cinturão ainda usam a lua cinza procedural. O HUD de ajuda no rodapé ainda
  cita o teleguiado também na mineração.
- Balanceamento validado por simulação com a IA de dogfight: piloto automático
  (mira perfeita) vence em 61–140 s; com o Bastião termina com pouco casco.
  Jogador parado dura ~20–70 s. Precisa de teste com humano.
- Inimigos não usam o laser teleguiado (só o jogador).
- Sons e música são sintetizados e ainda não foram ouvidos/ajustados pelo usuário; a estrutura
  aceita trocar uma receita por arquivo de áudio no futuro.
- Mineração: a Lua Vésper (fundo da Vésper e do Cinturão) é a lua cinza procedural; o usuário
  pode modelá-la no Blender.
- Repetir uma missão concluída paga o valor cheio (avaliar redução na Fase 2/5).
- Na atmosfera, as mesas (platôs de rocha) são terreno e colidem; os enfeites (pedras, hoodoos, arbustos, depósito) NÃO têm colisão.
- Missão de defesa só com uma estrutura por vez (o HUD mostra a barra da primeira).
- `npm audit` aponta 4 avisos moderados em dependências do glTF-Transform (glob/minimatch);
  é ferramenta só de desenvolvimento, não vai para o build do jogo.
- Navegação por controle testada com controle simulado; falta teste com um controle físico.
- Ao voltar da pausa pelo controle, o navegador não recaptura o mouse (exige um
  clique); o controle funciona normalmente, e o HUD pede o clique só para quem usa mouse.


## Cárcere XV (nave do jogador, a mais avançada)
- Modelo: `public/models/carcere_xv.glb` (de `Documents/Blender/Cárcere/Cárcere XV.glb`; 300 m no arquivo → 17 m no jogo, ~8 m de largura). Vazios adicionados na CENA (unidades do arquivo, raiz com escala 10): `engine_UL/UC/UR/LL/LC/LR` nos 6 escapes, `beam_mouth` (0,−7,−112) e `muzzle_nose_L/R` (±6,−7,−122) dentro da bocarra, `muzzle_wing_L/R` nas torres dianteiras (saída do teleguiado). Otimizado com tools/otimizar_modelo.py (2048, WebP q90, sem decimação): 5,9 MB → 1,6 MB, 55.364 triângulos.
- Registro: `ship_carcere` em AssetRegistry.js (length 17, emissiveByMaterial nos materiais 07/08/09, engineColor 0xff5020, engineSize 5).
- ships.js `carcere`: casco 320, escudo 235 (1,7× Bastião), voo/energia iguais ao CV-ACE-01 (curva 2,15; 110 m/s), stealth { duration 10, cooldown 40 }, radius 7. Preço 120.000 (balance.js).
- Armas exclusivas (parts.js): `plasma_cannon_rubro` "Plasma Rubro" (números do Plasma Mk2, cor 0xff3a2a, feixe vermelho da bocarra) e `missile_singularity` Fox 2 "Singularidade" (dano 45, área 14 m, sempre detona; campo singularity).
- Singularidade: `src/systems/singularity.js` (SingularitySystem, criado dentro do MissileSystem). Buraco negro de 4 s: puxa naves inimigas a até 70 m (12 m/s na borda → 40 m/s no centro) e dá 25 dano/s em pulsos de 0,25 s só dentro do raio (~94 no máximo por nave). Nunca afeta o time de quem disparou nem estruturas. Visual: esfera preta (3,2 m), anel de fótons fresnel, disco de acreção com shader girando, 90 pontos em espiral, casca da zona de sucção quase invisível.


## Buraco Negro + missão m08_buraco_negro "Horizonte de Eventos"
- Modelo: `public/models/buraco_negro.glb` (de `Documents/Blender/Black Hole/Buraco Negro.glb`; 46.624 triângulos preservados; 6,4 MB → 1,0 MB, texturas WebP 2048 q90 + meshopt). Registro `planet_black_hole` (length 24000 = largura do disco; horizonte ~6,8 km).
- environments/orbit.js: backdrop `'blackHole'` → `placeBlackHole()` a ~22 km à frente (direção (0.2, 0.1, −0.97)), inclinado (rotateX 0.16, rotateZ −0.14). Horizonte preto opaco; disco/anel/arco com mistura aditiva, sem depthWrite e brilho por material (BLACK_HOLE_GLOW: 1,35 / 1,8 / 1,25, com setScalar porque o material é compartilhado com o molde). Luz "do sol" laranja vinda do disco, sem disco solar.
- environments/lenteGravitacional.js: o script do usuário (lente-gravitacional.js), sem mudar a lógica. Vira o arco lenteado e o anel de fótons para a câmera, apaga o arco visto muito de cima, corrige a escala do contorno e gira o disco a 0,025 rad/s. Chamado em env.update(dt, camera).
- Céu: preset `abyss` em spaceSky.js (azul quase preto, roxo bem escuro e ciano discreto).
- Missão (missions.js): requires m07_lua, dificuldade 5, rewardMultiplier 0.85 (7.650), parTime 480, spawnDistance 780, 5 ondas: [5 Lanceiros + 2 Caças], [4 Lanceiros + 2 Bombardeiros + 2 Caças], [Corvo-Rei + 3 Lanceiros + 1 Ás], [6 Lanceiros + 2 Caças], [2 Carcarás + 1 Ás + 3 Lanceiros].
