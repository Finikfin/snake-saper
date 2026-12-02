// vite-node scripts/show-proto.ts — печать микроуровней прототипов: стены, змейка, мины, цифры.
import { checkLevel } from '../src/proto/check';
import { PROTO_LEVELS } from '../src/proto/levels';

for (const l of PROTO_LEVELS) {
  const r = checkLevel(l);
  const g = r.game;
  const b = g.board;
  console.log(`#${l.n} ${l.name} ok=${r.ok} rounds=${r.rounds} max=${r.maxNumber} mines=${g.minesOnField} startOpen=${r.startOpen}`);
  for (let y = 0; y < b.size; y++) {
    let row = '';
    for (let x = 0; x < b.size; x++) {
      const i = y * b.size + x;
      const c = b.cells[i];
      const seg = g.snake.segs.findIndex((p) => p.x === x && p.y === y);
      row += c.terrain === 'wall' ? '#' : seg === 0 ? 'H' : seg > 0 ? 's' : i === g.exit ? 'E' : c.mine ? '*' : String(c.number || '.');
    }
    console.log('  ' + row);
  }
}
