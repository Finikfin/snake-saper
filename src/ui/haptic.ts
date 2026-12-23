// Вибрация на взаимодействиях. В Telegram — встроенный HapticFeedback (работает и на iPhone),
// в браузере — navigator.vibrate (Android). Выключается вместе со звуком в настройках (haptic.enabled).

type Impact = 'light' | 'medium' | 'heavy' | 'rigid' | 'soft';
type Note = 'error' | 'success' | 'warning';

interface TgHaptic {
  impactOccurred(s: Impact): void;
  notificationOccurred(t: Note): void;
  selectionChanged(): void;
}

function tg(): TgHaptic | null {
  const w = window as unknown as { Telegram?: { WebApp?: { HapticFeedback?: TgHaptic; initData?: string } } };
  const app = w.Telegram?.WebApp;
  return app?.initData && app.HapticFeedback ? app.HapticFeedback : null;
}

const VIBRO: Record<string, number | number[]> = {
  tap: 8,
  dig: 10,
  emptyDefuse: [10, 24, 14],
  bite: [18, 28, 26],
  rollback: [24, 32, 16],
  nearMiss: [8, 20, 8],
  dodge: 12,
  knock: [10, 40, 10],
  waypoint: [10, 30, 16],
  melt: [14, 24, 10],
  hungry: [12, 36, 18],
  bubblePop: [14, 22, 10],
  pop: [10, 18, 12],
  bubble: [10, 20, 16],
  fruit: [12, 24, 18],
  eclipse: [28, 40, 18],
  reverse: [12, 24, 12, 24, 24],
  zap: [8, 14, 8, 14, 8, 14, 22],
  slurp: [34, 30, 20],
  swish: [10, 22, 16],
  slow: [30, 50, 18, 90, 10],
  shield: [10, 18, 22],
  shieldBreak: [26, 20, 12, 20, 8],
  meteorWarn: [14, 70, 14, 70, 14],
  pickup: [10, 30, 16],
  rare: [14, 26, 14, 26, 30],
  quake: [40, 30, 24, 30, 16, 30, 10],
  faceBuff: [12, 24, 22],
  faceDebuff: [26, 36, 18],
  faceNeutral: 10,
  loss: [60, 40, 90],
  light: 12,
  medium: 22,
  heavy: 40,
  success: [18, 60, 28],
  warning: [30, 50, 30],
  error: [50, 40, 70],
};

/**
 * Итог забега. Победа — бодрая восходящая «дробь»; поражение — один тяжёлый удар и после паузы
 * два мягких тика («попробуй ещё»), которые подталкивают к «Ещё раз». Нечётная длина, до 600 мс.
 */
export const RUN_END_PATTERN = {
  won: [16, 40, 16, 40, 56],
  lost: [80, 330, 12, 60, 12],
} as const;

let last = 0;

export const haptic = {
  enabled: true,
  /** reduceMotion: итоговая вибрация молчит (звук остаётся). */
  reducedMotion: false,

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
  },

  /** Удар: light — шаг/открытие, medium — обезвреживание/упор, heavy — взрыв/смерть. */
  impact(s: 'light' | 'medium' | 'heavy'): void {
    if (!this.enabled) return;
    // Не чаще 20 раз в секунду — иначе на каскадах телефон гудит без перерыва.
    const now = performance.now();
    if (s === 'light' && now - last < 50) return;
    last = now;
    try {
      const h = tg();
      if (h) h.impactOccurred(s);
      else navigator.vibrate?.(VIBRO[s]);
    } catch {
      /* нет вибрации */
    }
  },

  notify(t: Note): void {
    if (!this.enabled) return;
    try {
      const h = tg();
      if (h) h.notificationOccurred(t);
      else navigator.vibrate?.(VIBRO[t]);
    } catch {
      /* нет вибрации */
    }
  },

  /** Подбор рассыпанной длины: короткий бодрый «тик-тик». */
  pickup(): void {
    if (!this.enabled) return;
    try {
      const h = tg();
      if (h) h.impactOccurred('rigid');
      else navigator.vibrate?.(VIBRO.pickup);
    } catch {
      /* нет вибрации */
    }
  },

  /** Потеря длины: тяжёлый двойной удар. */
  loss(): void {
    if (!this.enabled) return;
    try {
      const h = tg();
      if (h) h.notificationOccurred('error');
      else navigator.vibrate?.(VIBRO.loss);
    } catch {
      /* нет вибрации */
    }
  },

  /** Экран итога: разные отклики на победу и поражение, без тяжёлых эффектов. */
  runEnd(won: boolean): void {
    if (!this.enabled || this.reducedMotion) return;
    try {
      const h = tg();
      if (h) {
        h.notificationOccurred(won ? 'success' : 'error');
        if (!won) setTimeout(() => this.enabled && h.impactOccurred('soft'), 420);
      } else navigator.vibrate?.([...(won ? RUN_END_PATTERN.won : RUN_END_PATTERN.lost)]);
    } catch {
      /* нет вибрации */
    }
  },

  /** Рост множителя комбо: короткий тик, с множителем чуть длиннее (до 20 мс), не гудит на серии. */
  combo(mult: number): void {
    if (!this.enabled) return;
    const now = performance.now();
    if (now - last < 50) return;
    last = now;
    const ms = Math.min(20, 8 + 2 * Math.max(0, Math.floor(mult)));
    try {
      const h = tg();
      if (h) h.impactOccurred(mult >= 4 ? 'medium' : 'light');
      else navigator.vibrate?.(ms);
    } catch {
      /* нет вибрации */
    }
  },

  /** Бонус разрушил стены: один плотный «хруст» и короткий хвост; число клеток чуть удлиняет первый удар. */
  bonusBreak(count = 1): void {
    if (!this.enabled || this.reducedMotion) return;
    try {
      const h = tg();
      if (h) h.impactOccurred(count >= 3 ? 'heavy' : 'medium');
      else navigator.vibrate?.([Math.min(40, 20 + 4 * Math.max(1, Math.floor(count))), 30, 14]);
    } catch {
      /* нет вибрации */
    }
  },

  /** Взрыв мины под головой: один тяжёлый удар в первый кадр хитстопа и короткий затухающий хвост. */
  blast(): void {
    if (!this.enabled || this.reducedMotion) return;
    try {
      const h = tg();
      if (h) h.impactOccurred('heavy');
      else navigator.vibrate?.([45, 24, 16, 24, 8]);
    } catch {
      /* нет вибрации */
    }
  },

  /** «Уровень выше»: восходящая «лесенка» тиков; чем выше tier (1–3), тем длиннее. Уважает reduceMotion. */
  levelUp(tier = 1): void {
    if (!this.enabled || this.reducedMotion) return;
    const t = Math.max(1, Math.min(3, Math.floor(Number.isFinite(tier) ? tier : 1)));
    try {
      const h = tg();
      if (h) h.notificationOccurred('success');
      else navigator.vibrate?.([10, 30, 14, 30, 18, ...(t >= 2 ? [30, 22] : []), ...(t >= 3 ? [30, 28] : [])]);
    } catch {
      /* нет вибрации */
    }
  },

  /** Раскопка закрытой клетки: мягкий короткий толчок, с троттлингом и уважением reduceMotion. */
  dig(): void {
    if (!this.enabled || this.reducedMotion) return;
    const now = performance.now();
    if (now - last < 50) return;
    last = now;
    try {
      const h = tg();
      if (h) h.impactOccurred('soft');
      else navigator.vibrate?.(VIBRO.dig);
    } catch {
      /* нет вибрации */
    }
  },

  /** Укус жука / откусывание сегмента: резкий двойной щипок, с троттлингом и уважением reduceMotion. */
  bite(): void {
    if (!this.enabled || this.reducedMotion) return;
    const now = performance.now();
    if (now - last < 80) return;
    last = now;
    try {
      const h = tg();
      if (h) h.impactOccurred('medium');
      else navigator.vibrate?.(VIBRO.bite);
    } catch {
      /* нет вибрации */
    }
  },

  /** Откат после упирания в стену или хвост (bump): упругий двойной толчок, с троттлингом и уважением reduceMotion. */
  rollback(): void {
    if (!this.enabled || this.reducedMotion) return;
    const now = performance.now();
    if (now - last < 80) return;
    last = now;
    try {
      const h = tg();
      if (h) h.impactOccurred('medium');
      else navigator.vibrate?.(VIBRO.rollback);
    } catch {
      /* нет вибрации */
    }
  },

  /** Замыкание пустой области без мин (emptyDefuse): лёгкий двойной тик с троттлингом и уважением reduceMotion. */
  emptyDefuse(): void {
    if (!this.enabled || this.reducedMotion) return;
    const now = performance.now();
    if (now - last < 70) return;
    last = now;
    try {
      const h = tg();
      if (h) h.impactOccurred('light');
      else navigator.vibrate?.(VIBRO.emptyDefuse);
    } catch {
      /* нет вибрации */
    }
  },

  /** «На волосок» (near_miss): сухой двойной тик, троттлинг и уважение reduceMotion. */
  nearMiss(): void {
    if (!this.enabled || this.reducedMotion) return;
    const now = performance.now();
    if (now - last < 70) return;
    last = now;
    try {
      const h = tg();
      if (h) h.impactOccurred('rigid');
      else navigator.vibrate?.(VIBRO.nearMiss);
    } catch {
      /* нет вибрации */
    }
  },

  /** Угроза прошла мимо (dodge): едва заметный мягкий толчок. */
  dodge(): void {
    if (!this.enabled || this.reducedMotion) return;
    const now = performance.now();
    if (now - last < 70) return;
    last = now;
    try {
      const h = tg();
      if (h) h.impactOccurred('soft');
      else navigator.vibrate?.(VIBRO.dodge);
    } catch {
      /* нет вибрации */
    }
  },

  /** Потеря сегмента от голода/таяния (melt): короткий спадающий двойной толчок, троттлинг и уважение reduceMotion. */
  melt(): void {
    if (!this.enabled || this.reducedMotion) return;
    const now = performance.now();
    if (now - last < 80) return;
    last = now;
    try {
      const h = tg();
      if (h) h.impactOccurred('light');
      else navigator.vibrate?.(VIBRO.melt);
    } catch {
      /* нет вибрации */
    }
  },

  /** Предупреждение о голоде (hungry): мягкий двойной пульс, троттлинг и уважение reduceMotion. */
  hungry(): void {
    if (!this.enabled || this.reducedMotion) return;
    const now = performance.now();
    if (now - last < 90) return;
    last = now;
    try {
      const h = tg();
      if (h) h.impactOccurred('soft');
      else navigator.vibrate?.(VIBRO.hungry);
    } catch {
      /* нет вибрации */
    }
  },

  /** Лопнул защитный пузырь (bubblePop): упругий короткий двойной щелчок, троттлинг и уважение reduceMotion. */
  bubblePop(): void {
    if (!this.enabled || this.reducedMotion) return;
    const now = performance.now();
    if (now - last < 70) return;
    last = now;
    try {
      const h = tg();
      if (h) h.impactOccurred('medium');
      else navigator.vibrate?.(VIBRO.bubblePop);
    } catch {
      /* нет вибрации */
    }
  },

  /** Появление ягоды / деление / схлопывание (berrySpawn, splitPop, shrink): лёгкий двойной щелчок с троттлингом и reduceMotion. */
  pop(): void {
    this.tick('light', VIBRO.pop);
  },

  /** Защитный пузырь получен (bubbleGained): мягкий двойной импульс формирования и «запечатывания», троттлинг и reduceMotion. */
  bubble(): void {
    this.tick('soft', VIBRO.bubble);
  },

  /** Золотой плод / фрукт (goldenEat, fruitSpawn): яркий двойной импульс, троттлинг и уважение reduceMotion. */
  fruit(): void {
    if (!this.enabled || this.reducedMotion) return;
    const now = performance.now();
    if (now - last < 70) return;
    last = now;
    try {
      const h = tg();
      if (h) h.impactOccurred('medium');
      else navigator.vibrate?.(VIBRO.fruit);
    } catch {
      /* нет вибрации */
    }
  },

  /** Редкий бросок кубика (rare): восходящая «дробь» из трёх толчков под четыре ноты; троттлинг и reduceMotion. */
  rare(): void {
    this.tick('rigid', VIBRO.rare);
  },

  /** Затмение (eclipse): плотный угасающий двойной импульс, троттлинг и уважение reduceMotion. */
  eclipse(): void {
    if (!this.enabled || this.reducedMotion) return;
    const now = performance.now();
    if (now - last < 90) return;
    last = now;
    try {
      const h = tg();
      if (h) h.notificationOccurred('warning');
      else navigator.vibrate?.(VIBRO.eclipse);
    } catch {
      /* нет вибрации */
    }
  },

  /** Разворот управления (reversed): нарастающая «пружина» из трёх толчков; троттлинг и уважение reduceMotion. */
  reverse(): void {
    if (!this.enabled || this.reducedMotion) return;
    const now = performance.now();
    if (now - last < 90) return;
    last = now;
    try {
      const h = tg();
      if (h) h.notificationOccurred('warning');
      else navigator.vibrate?.(VIBRO.reverse);
    } catch {
      /* нет вибрации */
    }
  },

  /** Удар угря (eelStrike): частая «электрическая» дробь; троттлинг и уважение reduceMotion. */
  zap(): void {
    if (!this.enabled || this.reducedMotion) return;
    const now = performance.now();
    if (now - last < 90) return;
    last = now;
    try {
      const h = tg();
      if (h) h.impactOccurred('rigid');
      else navigator.vibrate?.(VIBRO.zap);
    } catch {
      /* нет вибрации */
    }
  },

  /** Щупальце схватило (tentacleStrike): тяжёлый «присос» и затухающий хвост; троттлинг и уважение reduceMotion. */
  slurp(): void {
    if (!this.enabled || this.reducedMotion) return;
    const now = performance.now();
    if (now - last < 90) return;
    last = now;
    try {
      const h = tg();
      if (h) h.impactOccurred('heavy');
      else navigator.vibrate?.(VIBRO.slurp);
    } catch {
      /* нет вибрации */
    }
  },

  /** Съеден фрукт-замедление (fruitEaten): тяжёлый удар и затухающий «вязкий» хвост; троттлинг и reduceMotion. */
  slow(): void {
    this.tick('medium', VIBRO.slow);
  },

  /** Щит получен (shieldGained): короткий твёрдый «щелчок-щелчок»; троттлинг и reduceMotion. */
  shield(): void {
    this.tick('rigid', VIBRO.shield);
  },

  /** Щит лопнул, приняв удар (shieldBreak): резкий «треск» и затухающая дробь; троттлинг и reduceMotion. */
  shieldBreak(): void {
    this.tick('rigid', VIBRO.shieldBreak);
  },

  /** Свист метеорита (meteorTargets): три ровных предупреждающих тика за ~1,8 с до удара; троттлинг и reduceMotion. */
  meteorWarn(): void {
    this.tick('light', VIBRO.meteorWarn);
  },

  /** Землетрясение (face quake): резкий толчок и затухающая дрожь, до 200 мс; троттлинг и reduceMotion. */
  quake(): void {
    this.tick('heavy', VIBRO.quake);
  },

  /** Выпавшая грань кубика (diceFace): бодрый двойной импульс на бафф, плотный спад на дебафф, мягкий тик на нейтраль. */
  face(good: boolean | null): void {
    if (!this.enabled || this.reducedMotion) return;
    const now = performance.now();
    if (now - last < 80) return;
    last = now;
    try {
      const h = tg();
      if (h) {
        if (good === null) h.impactOccurred('light');
        else h.notificationOccurred(good ? 'success' : 'warning');
      } else {
        navigator.vibrate?.(good === null ? VIBRO.faceNeutral : good ? VIBRO.faceBuff : VIBRO.faceDebuff);
      }
    } catch {
      /* нет вибрации */
    }
  },

  /** Рядом с головой мина (sense / knock): тихий «тук-тук»; троттлинг и уважение reduceMotion. */
  knock(): void {
    this.tick('soft', VIBRO.knock);
  },

  /** Путевая точка достигнута (waypoint): короткий бодрый «тик-тик»; троттлинг и уважение reduceMotion. */
  waypoint(): void {
    this.tick('rigid', VIBRO.waypoint);
  },

  /** Рывок/пролёт мальков и лоцмана (fryOut, pilotPath): лёгкий двойной «взмах»; троттлинг и уважение reduceMotion. */
  swish(): void {
    this.tick('light', VIBRO.swish);
  },

  tick(impact: Impact, pattern: number | number[]): void {
    if (!this.enabled || this.reducedMotion) return;
    const now = performance.now();
    if (now - last < 90) return;
    last = now;
    try {
      const h = tg();
      if (h) h.impactOccurred(impact);
      else navigator.vibrate?.(pattern);
    } catch {
      /* нет вибрации */
    }
  },

  /** Нажатие кнопки / выбор. */
  tap(): void {
    if (!this.enabled) return;
    try {
      const h = tg();
      if (h) h.selectionChanged();
      else navigator.vibrate?.(VIBRO.tap);
    } catch {
      /* нет вибрации */
    }
  },
};
