/**
 * Заглушка отклика аркады (T-207). Вид зовёт onArenaEvent на каждое событие журнала арены;
 * звук, тряску и вспышки сюда добавит juice-audio. Пока — пусто.
 */
import type { ArenaEvent } from '../sim/metrics';

export function onArenaEvent(_e: ArenaEvent): void {
  // наполнит juice-audio
}
