import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// Renderer: embrulha o WebGLRenderer do Three.js e o pós-processamento.
//
// Por que um módulo próprio: as cenas não precisam saber se existe bloom,
// qual o tamanho da janela etc. Elas só entregam "o que desenhar" (cena 3D
// + câmera) e o Renderer cuida do resto.
//
// Sobre o bloom (brilho em volta de lasers e motores):
// O pós-processamento renderiza a cena numa textura de alta precisão
// (HalfFloat), onde cores podem passar de 1.0. O UnrealBloomPass só faz
// brilhar o que passa do "threshold" (limiar). Por isso lasers e motores
// usam cores multiplicadas (ex.: cor * 4) — eles brilham, e o casco das
// naves, iluminado normalmente, não.

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;

    this.webgl = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    // Telas "retina" têm devicePixelRatio 2 ou 3. Limitamos a 1.5 porque
    // renderizar 4x mais pixels custa caro e o ganho visual é pequeno.
    this.webgl.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    // Tone mapping comprime cores muito claras de forma suave (aparência
    // "cinematográfica"). Com o composer, quem aplica isso é o OutputPass.
    this.webgl.toneMapping = THREE.ACESFilmicToneMapping;
    this.webgl.toneMappingExposure = 1.0;

    this.composer = new EffectComposer(this.webgl);
    // A RenderPass começa sem cena; render() troca a cena/câmera a cada quadro.
    this.renderPass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.8, // força do brilho
      0.45, // raio (quão "espalhado")
      1.0, // limiar: só brilha o que passar desse valor (cores "acima do branco")
    );
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    // Mapa de ambiente: uma "sala" genérica gerada por código, usada só
    // para reflexos. Sem ele, materiais metálicos (os cascos dos modelos
    // do Blender) ficam quase pretos, porque metal só mostra volume
    // refletindo o que está em volta. Gerado uma vez e reaproveitado; as
    // cenas usam com scene3d.environment = game.renderer.environment.
    const pmrem = new THREE.PMREMGenerator(this.webgl);
    this.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.bloomEnabled = true;
    this.camera = null;

    this.resize = this.resize.bind(this);
    window.addEventListener('resize', this.resize);
    this.resize();
  }

  setBloom(enabled) {
    this.bloomEnabled = enabled;
  }

  // Chamado pelo Game a cada quadro com a cena 3D e a câmera da cena atual.
  render(scene3d, camera) {
    if (camera !== this.camera) {
      // A câmera mudou (troca de cena): ajusta a proporção dela à janela.
      this.camera = camera;
      this.updateCameraAspect();
    }
    if (this.bloomEnabled) {
      this.renderPass.scene = scene3d;
      this.renderPass.camera = camera;
      this.composer.render();
    } else {
      // Sem bloom, desenhamos direto na tela: mais barato em PCs fracos.
      this.webgl.render(scene3d, camera);
    }
  }

  resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.webgl.setSize(width, height);
    this.composer.setSize(width, height);
    this.updateCameraAspect();
  }

  updateCameraAspect() {
    if (!this.camera) return;
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
  }
}
