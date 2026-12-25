import { defineConfig } from 'vite';

function stripGithubPagesRedirect() {
  return {
    name: 'strip-github-pages-redirect',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace(
        /\s*<!--[^]*?github\.io[^]*?-->\s*<script>[^]*?location\.hostname\.endsWith\('\.github\.io'\)[^]*?<\/script>/,
        '',
      );
    },
  };
}

export default defineConfig({
  // base './' gera caminhos relativos no build (ex.: "./assets/index.js"
  // em vez de "/assets/index.js"). Assim a pasta dist funciona em qualquer
  // subpasta de qualquer hospedagem estática (GitHub Pages, itch.io etc.).
  base: './',
  plugins: [stripGithubPagesRedirect()],
  // Porta propria desta versao (Noctis Apex - equipe dos bots), para nao
  // conflitar com a outra versao do jogo, que usa as portas padrao do Vite.
  server: { port: 5280, strictPort: true },
  preview: { port: 4280, strictPort: true },
  build: {
    // O Three.js sozinho passa do limite padrão de aviso (500 kB);
    // subimos o limite para o aviso não virar ruído a cada build.
    chunkSizeWarningLimit: 1200,
  },
});
