// Ponto único para causar dano a uma nave.
//
// Por que existe: dano vem de projéteis (weapons.js) e de colisões
// (collision.js). Passando tudo por aqui, os eventos 'shipHit' e
// 'shipDestroyed' são emitidos sempre do mesmo jeito, e quem escuta
// (HUD, estatísticas, objetivo da missão) não precisa saber a origem.
//
//   source -> a nave que causou o dano (ou null)
//   kind   -> 'projectile' | 'collision'

export function applyDamage(ship, amount, source, bus, kind) {
  if (!ship.alive) return;
  const result = ship.takeDamage(amount);
  bus.emit('shipHit', { ship, source, kind, ...result });
  if (result.killed) {
    bus.emit('shipDestroyed', { ship, killer: source });
  }
}
