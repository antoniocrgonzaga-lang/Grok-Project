# Noctis Apex

Jogo arcade 3D de naves espaciais para navegador, feito com **Three.js** e **Vite**.
O jogador começa num hangar na superfície de um planeta e, de lá, escolhe missões de
combate ou sai para minerar. Com os créditos ganhos, compra e melhora naves e peças.

## Jogar online

**[▶ Jogar Noctis Apex](https://antoniocrgonzaga-lang.github.io/Grok-Project/noctis-apex/dist/)**

Recomendado: computador com mouse, teclado ou controle e navegador com WebGL
(Chrome, Edge ou Firefox).

## Idiomas

O jogo tem três idiomas: **English** (idioma inicial), **Português (Brasil)** e **Deutsch**.
Para trocar, use o seletor **EN | PT | DE** dentro do jogo. A escolha fica salva no navegador.

## Controles

| Ação | Teclado / mouse | Controle |
|---|---|---|
| Dirigir a nave | Mouse (funciona como joystick) | Analógico esquerdo |
| Atirar | Clique esquerdo / Espaço | RT |
| Míssil (com alvo travado) | F / clique direito | LT |
| Boost | Shift esquerdo | A |
| Acelerar / frear | W / S | RB / LB |
| Rolar | A / D | Direcional esquerda / direita |
| Nariz e direção | Setas | Analógico |
| Travar alvo | T / clique do meio | R3 |
| Camuflagem (naves com stealth) | Q | Y |
| Pausar | Esc / P | Start |

Nos menus: mouse, setas ou WASD, Enter/Espaço para confirmar e Esc para voltar.

## Rodar no computador

1. Baixe o repositório: botão verde **Code → Download ZIP** e extraia.
2. Abra a pasta `noctis-apex`.
3. Dê dois cliques em **`start.bat`**. Ele instala as dependências na primeira vez e abre o jogo no navegador. Precisa ter o [Node.js](https://nodejs.org) instalado.

Ou pelo terminal, dentro de `noctis-apex/`:

```sh
npm install
npm run dev       # modo desenvolvimento
npm run build     # gera a pasta dist/
npm run preview   # testa o build final
```

Abrir o `index.html` com dois cliques não funciona, porque o navegador bloqueia os módulos quando o arquivo é aberto direto (`file://`). Use o `start.bat` ou um servidor local.

## Organização da pasta

```text
noctis-apex/
├── index.html        entrada do Vite (no GitHub Pages, redireciona para dist/)
├── dist/             build pronto, servido pelo GitHub Pages
├── src/              código-fonte do jogo
├── public/models/    modelos 3D (.glb) das naves, planetas e estruturas
├── tools/            scripts de apoio (otimização de modelos)
├── start.bat         abre o jogo no Windows
├── package.json      dependências e comandos
└── vite.config.js    configuração do Vite (base './', caminhos relativos)
```

Depois de mudar o código em `src/`, rode `npm run build` e envie também a pasta `dist/` atualizada, para o jogo online ficar igual.
