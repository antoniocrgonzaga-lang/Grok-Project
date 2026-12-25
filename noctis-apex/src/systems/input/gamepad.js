// Leitura do gamepad (Gamepad API).
//
// Retorna o primeiro controle conectado como um objeto simples:
//   { id, axes: [números -1..1], buttons: [true/false] }
// ou null se não houver controle.
//
// Observação: por segurança, os navegadores só "mostram" o controle
// depois que o jogador aperta algum botão nele com a página aberta.

export function readGamepad() {
  if (!navigator.getGamepads) return null;
  const pads = navigator.getGamepads();
  for (const pad of pads) {
    if (pad && pad.connected) {
      return {
        id: pad.id,
        axes: pad.axes,
        // Gatilhos (LT/RT) são analógicos: consideramos "apertado"
        // a partir da metade do curso.
        buttons: pad.buttons.map((button) => button.pressed || button.value > 0.5),
      };
    }
  }
  return null;
}
