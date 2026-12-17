import { describe, expect, it } from 'vitest';
import { confirmKeyOk, CONFIRM_GUARD_MS } from '../src/arcade/ui/hud';

describe('аркада: Пробел/Enter на итоге', () => {
  it('без плашки не срабатывает', () => expect(confirmKeyOk(false, 5000)).toBe(false));
  it('сразу после появления плашки — защита от случайного нажатия', () => expect(confirmKeyOk(true, CONFIRM_GUARD_MS - 1)).toBe(false));
  it('через паузу срабатывает', () => expect(confirmKeyOk(true, CONFIRM_GUARD_MS + 1)).toBe(true));
});
