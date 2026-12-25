@echo off
REM ============================================================
REM  start.bat - roda o jogo localmente com um duplo clique.
REM
REM  Por que existe: o build usa ES modules, que o navegador
REM  bloqueia quando o index.html e aberto direto (file://).
REM  Entao sempre precisamos de um servidor local - este script
REM  cuida disso (instala dependencias na primeira vez e sobe
REM  o servidor do Vite, abrindo o navegador sozinho).
REM
REM  Uso:
REM    start.bat          -> pergunta o modo
REM    start.bat dev      -> modo desenvolvimento (recarrega ao salvar)
REM    start.bat preview  -> gera o build final e testa ele
REM ============================================================

REM Garante que os comandos rodem na pasta do projeto, mesmo se o
REM .bat for chamado de outro lugar (ex.: atalho na area de trabalho).
cd /d "%~dp0"

REM --- 1. Node.js instalado? -----------------------------------
where node >nul 2>nul
if errorlevel 1 (
    echo [ERRO] Node.js nao encontrado. Instale em https://nodejs.org e tente de novo.
    pause
    exit /b 1
)

REM --- 2. O projeto ja foi criado? ------------------------------
if not exist "package.json" (
    echo [ERRO] package.json nao encontrado nesta pasta.
    echo        O projeto ainda nao foi gerado - rode isto depois da Fase 1.
    pause
    exit /b 1
)

REM --- 3. Dependencias instaladas? ------------------------------
REM So roda "npm install" se a pasta node_modules nao existir,
REM para nao gastar tempo em toda execucao.
if not exist "node_modules" (
    echo Instalando dependencias pela primeira vez...
    REM "call" e necessario porque npm e um .cmd: sem ele, o
    REM script terminaria logo apos o npm, sem voltar para ca.
    call npm install
    if errorlevel 1 (
        echo [ERRO] Falha no npm install.
        pause
        exit /b 1
    )
)

REM --- 4. Escolha do modo ---------------------------------------
set "MODE=%~1"
if "%MODE%"=="" (
    echo.
    echo   [1] Desenvolvimento  - recarrega sozinho ao salvar arquivos ^(padrao^)
    echo   [2] Build final      - gera a pasta dist e testa como sera publicado
    echo.
    set /p "CHOICE=Escolha [1/2] e Enter: "
)
REM "set /p" dentro do bloco if acima so e lido depois do bloco
REM terminar, por isso a conversao da escolha fica aqui fora.
if "%MODE%"=="" (
    if "%CHOICE%"=="2" (set "MODE=preview") else (set "MODE=dev")
)

echo.
echo Para parar o servidor: Ctrl+C nesta janela.
echo.

if /i "%MODE%"=="preview" (
    call npm run build
    if errorlevel 1 (
        echo [ERRO] O build falhou - veja as mensagens acima.
        pause
        exit /b 1
    )
    call npm run preview -- --open
) else (
    call npm run dev -- --open
)

REM Mantem a janela aberta se o servidor cair, para dar tempo de
REM ler a mensagem de erro.
pause
