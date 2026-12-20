import { DX, DY, OPPOSITE, type Dir, type Pt } from './types';

export class Snake {
  /** Сегменты от головы к хвосту. */
  segs: Pt[];
  dir: Dir;
  queue: Dir[] = [];
  growCounter = 0;

  constructor(segs: Pt[], dir: Dir, private queueLimit = 2) {
    this.segs = segs.map((p) => ({ ...p }));
    this.dir = dir;
  }

  /** Змейка заданной длины, голова в head, тело уходит против направления. */
  static create(head: Pt, length: number, dir: Dir, queueLimit = 2): Snake {
    const segs: Pt[] = [];
    for (let k = 0; k < length; k++) segs.push({ x: head.x - DX[dir] * k, y: head.y - DY[dir] * k });
    return new Snake(segs, dir, queueLimit);
  }

  get head(): Pt {
    return this.segs[0];
  }

  get length(): number {
    return this.segs.length;
  }

  /** Буфер ввода: до queueLimit нажатий, повтор и разворот относительно последнего игнорируются. */
  enqueue(d: Dir): boolean {
    if (this.queue.length >= this.queueLimit) return false;
    const last = this.queue.length ? this.queue[this.queue.length - 1] : this.dir;
    if (d === last || d === OPPOSITE[last]) return false;
    this.queue.push(d);
    return true;
  }

  /** Взять следующее направление из очереди; разворот на 180° отбрасывается. */
  takeDir(): Dir {
    while (this.queue.length) {
      const d = this.queue.shift()!;
      if (d !== OPPOSITE[this.dir]) {
        this.dir = d;
        break;
      }
    }
    return this.dir;
  }

  /** Индекс сегмента в клетке или -1. */
  indexAt(x: number, y: number): number {
    for (let k = 0; k < this.segs.length; k++) if (this.segs[k].x === x && this.segs[k].y === y) return k;
    return -1;
  }

  /** Сдвиг: новая голова; при росте хвост остаётся на месте. */
  move(to: Pt, grow: boolean): void {
    this.segs.unshift({ ...to });
    if (!grow) this.segs.pop();
  }

  /** Укоротить с хвоста на n, но не короче min (если змейка уже короче — не трогать). */
  shrink(n: number, min: number): number {
    const len = this.segs.length;
    const target = len <= min ? len : Math.max(min, len - n);
    const lost = len - target;
    this.segs.length = target;
    return lost;
  }

  /** Отрезать сегмент k и всё до хвоста. */
  cutAt(k: number): number {
    const lost = this.segs.length - k;
    this.segs.length = k;
    return lost;
  }

  /**
   * Разворот (грань 3): хвост становится головой. Новое направление — от бывшего
   * предпоследнего сегмента к бывшему хвосту (с учётом сквозных краёв), при длине 1 — обратное.
   */
  reverse(size: number): void {
    if (this.segs.length < 2) {
      this.dir = OPPOSITE[this.dir];
    } else {
      this.segs.reverse();
      const h = this.segs[0];
      const n = this.segs[1];
      const wd = (d: number) => {
        d = ((d % size) + size) % size;
        return d > size / 2 ? d - size : d;
      };
      const dx = wd(h.x - n.x);
      const dy = wd(h.y - n.y);
      this.dir = dx === 1 ? 'right' : dx === -1 ? 'left' : dy === 1 ? 'down' : 'up';
    }
    this.queue.length = 0;
  }
}
