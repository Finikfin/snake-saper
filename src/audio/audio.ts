/** Короткие синтезированные звуки на Web Audio, без внешних файлов. */
import { buildArcadeSfxRecipe, type ArcadeSfxEvent } from './arcade-sfx';
import { haptic } from '../ui/haptic';

export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  enabled = true;
  volume = 0.6;
  /** Скорость звуков: в замедлении ниже и длиннее. */
  rate = 1;

  /** Создать контекст по первому жесту пользователя. */
  unlock(): void {
    if (!this.ctx) {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    this.applyVolume();
  }

  applyVolume(): void {
    if (this.master) this.master.gain.value = this.enabled ? this.volume * 0.5 : 0;
  }

  private ready(): AudioContext | null {
    if (!this.enabled || !this.ctx || !this.master) return null;
    return this.ctx;
  }

  private tone(freq: number, dur: number, opts: { type?: OscillatorType; gain?: number; to?: number; delay?: number } = {}): void {
    const ctx = this.ready();
    if (!ctx) return;
    const r = this.rate;
    freq *= r;
    dur /= r;
    const t0 = ctx.currentTime + (opts.delay ?? 0) / r;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = opts.type ?? 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (opts.to) osc.frequency.exponentialRampToValueAtTime(opts.to * r, t0 + dur);
    const peak = opts.gain ?? 0.3;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master!);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  private noise(dur: number, opts: { gain?: number; freq?: number; q?: number; delay?: number; type?: BiquadFilterType } = {}): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t0 = ctx.currentTime + (opts.delay ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf(ctx);
    // общий буфер: без аллокации и заполнения на каждый звук; длину задаёт stop()
    const f = ctx.createBiquadFilter();
    f.type = opts.type ?? 'lowpass';
    f.frequency.value = opts.freq ?? 1000;
    f.Q.value = opts.q ?? 1;
    const g = ctx.createGain();
    const peak = opts.gain ?? 0.4;
    g.gain.setValueAtTime(peak, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(this.master!);
    src.loop = dur > 1;
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  private noiseBufCache: AudioBuffer | null = null;
  /** Один секундный буфер шума на весь контекст (шум дольше секунды зацикливаем). */
  private noiseBuf(ctx: AudioContext): AudioBuffer {
    if (!this.noiseBufCache || this.noiseBufCache.sampleRate !== ctx.sampleRate) {
      const len = Math.floor(ctx.sampleRate);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBufCache = buf;
    }
    return this.noiseBufCache;
  }

  /**
   * Звук события аркады (палитра arcade-sfx) через общий контекст. Выключенный звук — тишина.
   * Рецепт строится при rate=1, а tone()/noise() сами применяют this.rate. Старт сразу (без задержки).
   */
  arcade(event: ArcadeSfxEvent, combo = 0): void {
    // вибрация идёт и при выключенном звуке; для bonusBreak combo = число разрушенных клеток
    if (event === 'bonusBreak') haptic.bonusBreak(combo);
    if (!this.ready()) return;
    const recipe = buildArcadeSfxRecipe(event, { combo });
    for (const l of recipe.layers) {
      if (l.kind === 'tone') this.tone(l.freq, l.dur, { type: l.type, gain: l.gain, to: l.to, delay: l.delay });
      else this.noise(l.dur, { gain: l.gain, freq: l.freq, q: l.q, type: l.filterType, delay: l.delay });
    }
  }

  open(): void {
    this.tone(660, 0.05, { type: 'triangle', gain: 0.12 });
  }
  cascade(size: number): void {
    const steps = Math.min(5, 2 + Math.floor(size / 8));
    for (let k = 0; k < steps; k++) this.tone(440 * Math.pow(1.19, k), 0.08, { type: 'triangle', gain: 0.1, delay: k * 0.04 });
  }
  defuse(): void {
    this.noise(0.25, { gain: 0.5, freq: 700 });
    this.tone(220, 0.25, { type: 'square', gain: 0.12, to: 110 });
    this.tone(880, 0.3, { type: 'sine', gain: 0.15, delay: 0.08 });
  }
  /** Замыкание пустой области без мин (emptyDefuse): лёгкий свист + две чистые ноты (< 100 мс) и вибро. */
  emptyDefuse(): void {
    this.noise(0.06, { gain: 0.14, freq: 1800, type: 'bandpass', q: 2.2 });
    this.tone(520, 0.08, { type: 'triangle', gain: 0.14, to: 659 });
    this.tone(784, 0.11, { type: 'sine', gain: 0.12, delay: 0.045 });
    haptic.emptyDefuse();
  }
  dice(): void {
    for (let k = 0; k < 6; k++) this.noise(0.04, { gain: 0.25, freq: 2500, type: 'bandpass', q: 3, delay: k * 0.15 + Math.random() * 0.04 });
  }
  /** Выпавшая грань кубика (diceFace): яркий восходящий перелив на бафф, чёткий удар-спад на дебафф, короткий тик на нейтраль (< 100 мс) и вибро. */
  face(good: boolean | null): void {
    if (good === null) {
      this.tone(392, 0.09, { type: 'triangle', gain: 0.13, to: 330 });
    } else if (good) {
      this.tone(523, 0.1, { type: 'triangle', gain: 0.16 });
      this.tone(784, 0.14, { type: 'triangle', gain: 0.15, delay: 0.055 });
      this.tone(1046, 0.16, { type: 'sine', gain: 0.1, delay: 0.1 });
    } else {
      this.noise(0.06, { gain: 0.18, freq: 1100, type: 'bandpass', q: 2 });
      this.tone(310, 0.14, { type: 'triangle', gain: 0.16, to: 165 });
      this.tone(196, 0.24, { type: 'sawtooth', gain: 0.1, to: 130, delay: 0.03 });
    }
    haptic.face(good);
  }
  meteorWhistle(): void {
    this.tone(1800, 1.8, { type: 'sine', gain: 0.06, to: 300 });
    haptic.meteorWarn();
  }
  meteorBoom(): void {
    this.noise(0.5, { gain: 0.7, freq: 400 });
    this.tone(90, 0.4, { type: 'sine', gain: 0.4, to: 40 });
  }
  /** Землетрясение: мгновенный «удар» (слышен и на динамике телефона, < 100 мс) + долгий низкий гул и дрожь-вибро. */
  quake(): void {
    this.noise(0.1, { gain: 0.3, freq: 700, type: 'bandpass', q: 1.2 });
    this.tone(220, 0.12, { type: 'triangle', gain: 0.16, to: 80 });
    this.noise(2.2, { gain: 0.35, freq: 120, delay: 0.03 });
    this.tone(45, 2, { type: 'sawtooth', gain: 0.08, to: 35, delay: 0.03 });
    haptic.quake();
  }
  shield(): void {
    this.tone(1046, 0.5, { type: 'sine', gain: 0.15 });
    this.tone(1568, 0.5, { type: 'sine', gain: 0.1, delay: 0.05 });
    haptic.shield();
  }
  /** Щит принял удар и лопнул: хруст + падающий звон, атака сразу, и вибро-«треск». */
  shieldBreak(): void {
    this.noise(0.3, { gain: 0.4, freq: 3000, type: 'highpass' });
    this.tone(1046, 0.3, { type: 'sine', gain: 0.15, to: 300 });
    haptic.shieldBreak();
  }
  /**
   * Взрыв мины под головой (момент хитстопа): резкий широкополосный хлопок + глубокий «бум» и звон осколков.
   * Атака ≤ 8 мс, вся фраза ~0,45 с; дальше идёт общий звук поражения. Вибро — один тяжёлый удар.
   */
  blast(): void {
    this.noise(0.22, { gain: 0.6, freq: 2400, type: 'lowpass', q: 0.8 });
    this.tone(120, 0.3, { type: 'sine', gain: 0.38, to: 38 });
    this.tone(260, 0.1, { type: 'sawtooth', gain: 0.14, to: 90 });
    this.noise(0.12, { gain: 0.16, freq: 4200, type: 'highpass', delay: 0.05 });
    haptic.blast();
  }
  /** Поражение: низкое падение, затем тихий восходящий «зов» ре→соль — подталкивает нажать «Ещё раз». */
  death(): void {
    this.tone(160, 0.9, { type: 'sawtooth', gain: 0.18, to: 50 });
    this.noise(0.6, { gain: 0.3, freq: 300 });
    this.tone(294, 0.14, { type: 'sine', gain: 0.1, delay: 0.95 });
    this.tone(392, 0.22, { type: 'sine', gain: 0.12, delay: 1.1 });
  }
  /** Победа: светлое арпеджио вверх и звонкая верхняя нота с «искрой». */
  win(): void {
    [523, 659, 784, 1046].forEach((f, k) => this.tone(f, 0.25, { type: 'triangle', gain: 0.15, delay: k * 0.1 }));
    this.tone(1568, 0.4, { type: 'sine', gain: 0.1, delay: 0.4 });
  }
  /** Итог забега для экрана результата. */
  runEnd(won: boolean): void {
    if (won) this.win();
    else this.death();
  }
  grow(): void {
    this.tone(300, 0.06, { type: 'square', gain: 0.05, to: 380 });
  }
  click(): void {
    this.tone(900, 0.03, { type: 'square', gain: 0.05 });
  }

  /** Милосердие: короткий двойной сигнал. */
  mercy(): void {
    this.tone(880, 0.06, { type: 'square', gain: 0.12 });
    this.tone(660, 0.08, { type: 'square', gain: 0.12, delay: 0.08 });
  }

  /**
   * Рост множителя комбо: нота по пентатонике (до 8 ступеней, потолок — без какофонии) плюс квинта сверху;
   * чем выше множитель, тем выше и бодрее. Вибро — короткий тик, растущий вместе с множителем.
   */
  combo(mult: number): void {
    const steps = [0, 2, 4, 7, 9, 12, 14, 16];
    const k = Math.max(0, Math.min(7, Math.floor(mult) - 1));
    const r = Math.pow(2, steps[k] / 12);
    this.tone(523 * r, 0.07, { type: 'triangle', gain: 0.14 });
    this.tone(784 * r, 0.09, { type: 'sine', gain: 0.1, delay: 0.045 });
    haptic.combo(mult);
  }

  /**
   * Подбор рассыпанной длины: светлый «возврат» — две быстрые ноты вверх, каждая следующая подряд выше
   * (по мажорной гамме, потолок 7 ступеней — без какофонии). Отличается от ягоды и еды.
   */
  pickup(n = 0): void {
    const steps = [0, 2, 4, 5, 7, 9, 11, 12];
    const r = Math.pow(2, steps[Math.max(0, Math.min(7, Math.floor(n)))] / 12);
    this.tone(659 * r, 0.07, { type: 'sine', gain: 0.17 });
    this.tone(988 * r, 0.11, { type: 'triangle', gain: 0.15, delay: 0.05 });
  }

  /**
   * «Уровень выше» (бонус за полную полоску ягод): восходящее мажорное арпеджио C-E-G(-C-E), чем сильнее tier (1–3),
   * тем больше нот; последняя тянется как «звон». Старт сразу, вся фраза < 450 мс. Вибро — по tier.
   */
  levelUp(tier = 1): void {
    const t = Math.max(1, Math.min(3, Math.floor(Number.isFinite(tier) ? tier : 1)));
    const notes = [523, 659, 784, 1047, 1319].slice(0, 2 + t);
    notes.forEach((f, k) => {
      const last = k === notes.length - 1;
      this.tone(f, last ? 0.2 : 0.08, { type: last ? 'sine' : 'triangle', gain: last ? 0.15 : 0.13, delay: k * 0.055 });
    });
    haptic.levelUp(t);
  }
  /** Предупреждение о голоде (hungry): низкое двойное «урчание» (< 100 мс атака) и вибро. */
  hungry(): void {
    this.tone(195, 0.09, { type: 'triangle', gain: 0.16, to: 140 });
    this.tone(155, 0.13, { type: 'sine', gain: 0.15, to: 110, delay: 0.065 });
    haptic.hungry();
  }

  /** Потеря сегмента от таяния (melt): шипение + нисходящий спад (< 100 мс атака) и вибро. */
  melt(): void {
    this.noise(0.08, { gain: 0.22, freq: 1600, type: 'bandpass', q: 2.4 });
    this.tone(580, 0.11, { type: 'triangle', gain: 0.15, to: 220 });
    this.tone(240, 0.09, { type: 'sine', gain: 0.13, to: 110, delay: 0.045 });
    haptic.melt();
  }

  reverse(): void {
    this.noise(0.35, { gain: 0.25, freq: 1800, type: 'bandpass', q: 2 });
    this.tone(300, 0.3, { type: 'sawtooth', gain: 0.08, to: 900 });
    haptic.reverse();
  }

  /** Золотой плод / фрукт (goldenEat, fruitSpawn): яркий сочный перелив (< 100 мс атака) и вибро. */
  fruit(): void {
    this.tone(520, 0.11, { type: 'triangle', gain: 0.2, to: 900 });
    this.tone(1046, 0.09, { type: 'sine', gain: 0.15, to: 1319, delay: 0.035 });
    this.tone(1568, 0.12, { type: 'sine', gain: 0.11, delay: 0.075 });
    haptic.fruit();
  }

  slow(): void {
    this.tone(700, 0.6, { type: 'sine', gain: 0.18, to: 250 });
    haptic.slow();
  }

  star(): void {
    [988, 1319, 1568, 1976].forEach((f, k) => this.tone(f, 0.25, { type: 'triangle', gain: 0.16, delay: k * 0.07 }));
  }

  rare(): void {
    [523, 659, 784, 1047].forEach((f, k) => this.tone(f, 0.3, { type: 'triangle', gain: 0.18, delay: k * 0.09 }));
    haptic.rare();
  }

  /** Затмение (eclipse): мгновенная «тень» (шум + нисходящий треугольник для динамика телефона) + низкий гул и вибро. */
  eclipse(): void {
    this.noise(0.14, { gain: 0.22, freq: 1100, type: 'bandpass', q: 1.8 });
    this.tone(440, 0.28, { type: 'triangle', gain: 0.16, to: 185 });
    this.tone(150, 0.65, { type: 'sine', gain: 0.22, to: 70, delay: 0.03 });
    haptic.eclipse();
  }

  /** Укус жука (bugBite): хруст + резкий нисходящий щелчок челюстей (< 100 мс атака) и вибро. */
  bite(): void {
    this.noise(0.09, { gain: 0.36, freq: 1400, type: 'bandpass', q: 2.5 });
    this.tone(340, 0.085, { type: 'sawtooth', gain: 0.16, to: 110 });
    this.tone(190, 0.07, { type: 'triangle', gain: 0.12, to: 85, delay: 0.045 });
    haptic.bite();
  }

  kill(): void {
    this.tone(700, 0.08, { type: 'square', gain: 0.15 });
    this.tone(1050, 0.12, { type: 'square', gain: 0.15, delay: 0.07 });
  }

  /** Вычисленная мина вылезла и ворчит. */
  grumble(): void {
    for (let k = 0; k < 3; k++) this.tone(120 + k * 18, 0.13, { type: 'sawtooth', gain: 0.09, to: 85, delay: k * 0.14 });
  }

  /** Путевая точка (waypoint): яркий восходящий «динь» из двух нот (старт сразу, < 100 мс) и короткое вибро. */
  waypoint(): void {
    this.tone(1200, 0.1, { type: 'triangle', gain: 0.18 });
    this.tone(1800, 0.14, { type: 'sine', gain: 0.12, delay: 0.06 });
    haptic.waypoint();
  }

  // ---------- океан и обучение (16.8) ----------
  splash(): void {
    this.noise(0.45, { gain: 0.55, freq: 1400, type: 'lowpass' });
    this.tone(180, 0.3, { type: 'sine', gain: 0.2, to: 70 });
  }
  eggCrack(): void {
    for (let k = 0; k < 3; k++) this.noise(0.03, { gain: 0.35, freq: 3500, type: 'highpass', delay: k * 0.07 });
  }
  hatch(): void {
    this.tone(520, 0.12, { type: 'triangle', gain: 0.18, to: 900 });
  }
  /** Еда: три ноты по возрастанию; каждый следующий планктон звучит выше. */
  eat(n: number): void {
    const base = 523 * Math.pow(1.12, n);
    [1, 1.26, 1.5].forEach((m, k) => this.tone(base * m, 0.09, { type: 'triangle', gain: 0.16, delay: k * 0.06 }));
  }
  /** Раскопка закрытой клетки: короткий хруст грунта + мягкий низкий тук (< 70 мс) и лёгкое вибро. */
  dig(): void {
    this.noise(0.065, { gain: 0.24, freq: 950, type: 'bandpass', q: 2 });
    this.tone(170, 0.055, { type: 'triangle', gain: 0.14, to: 95 });
    haptic.dig();
  }
  /** Аркада, «на волосок» (near_miss): быстрый свист мимо уха + резкий высокий «пинг». Старт сразу. */
  nearMiss(): void {
    this.noise(0.14, { gain: 0.26, freq: 2600, type: 'bandpass', q: 4 });
    this.tone(1320, 0.1, { type: 'triangle', gain: 0.14, to: 1760, delay: 0.05 });
    haptic.nearMiss();
  }
  /** Аркада, угроза не попала (dodge): мягкий нисходящий «уф» из двух нот, без резкости. */
  dodge(): void {
    this.tone(784, 0.09, { type: 'sine', gain: 0.13 });
    this.tone(587, 0.14, { type: 'sine', gain: 0.12, delay: 0.07 });
    haptic.dodge();
  }
  /**
   * Аркада, бонус разрушил закрытые клетки (bonus_break): низкий хруст, сразу же — восходящий «звон».
   * Чем больше клеток (count), тем ниже хруст и длиннее звон, но всё короче 300 мс.
   */
  bonusBreak(count = 1): void {
    const k = Math.max(1, Math.min(6, Math.floor(Number.isFinite(count) ? count : 1)));
    this.noise(0.09 + k * 0.01, { gain: 0.28, freq: 900 - k * 60, type: 'lowpass', q: 1.5 });
    this.tone(392, 0.08, { type: 'triangle', gain: 0.15, to: 587, delay: 0.02 });
    this.tone(784, 0.1 + k * 0.01, { type: 'triangle', gain: 0.13, to: 1175, delay: 0.07 });
  }
  /** Прототип B: тихий стук — рядом с головой мина. */
  knock(): void {
    this.tone(180, 0.07, { type: 'sine', gain: 0.1, to: 120 });
    haptic.knock();
  }
  /** Прототип A: голова упёрлась в песок. */
  press(): void {
    this.noise(0.09, { gain: 0.12, freq: 380, type: 'lowpass' });
  }
  fuguBump(): void {
    this.tone(160, 0.25, { type: 'sawtooth', gain: 0.18, to: 90 });
    this.noise(0.2, { gain: 0.4, freq: 600 });
  }
  /** Откат после упирания в стену или хвост (bump): упругий нисходящий толчок (< 100 мс атака) и вибро. */
  rollback(): void {
    this.tone(680, 0.16, { type: 'triangle', gain: 0.16, to: 220 });
    this.tone(150, 0.08, { type: 'sine', gain: 0.18, to: 85 });
    haptic.rollback();
  }
  /** Обвивание: до-ми-соль-до. */
  wrapNote(k: number): void {
    const notes = [523, 659, 784, 1046];
    this.tone(notes[Math.min(3, k)], 0.16, { type: 'triangle', gain: 0.18 });
  }
  /** Появление ягоды / деление / схлопывание (berrySpawn, splitPop, shrink): мягкий упругий «чпок» по пентатонике (потолок 7 ступеней, < 100 мс) и вибро. */
  pop(k = 0): void {
    const steps = [0, 2, 4, 7, 9, 12, 14, 16];
    const idx = Math.max(0, Math.min(7, Math.floor(Number.isFinite(k) ? k : 0)));
    const base = 520 * Math.pow(2, steps[idx] / 12);
    this.noise(0.03, { gain: 0.14, freq: 2200, type: 'bandpass', q: 2.8 });
    this.tone(base, 0.06, { type: 'sine', gain: 0.16, to: base * 1.65 });
    this.tone(base * 1.5, 0.055, { type: 'triangle', gain: 0.09, delay: 0.02 });
    haptic.pop();
  }
  fanfare(): void {
    [523, 659, 784, 1046, 1318].forEach((f, k) => this.tone(f, 0.18, { type: 'triangle', gain: 0.16, delay: k * 0.09 }));
  }
  /** Защитный пузырь получен (bubbleGained): мягкий воздушный вдох + упругий подъём и звон «запечатывания» (< 100 мс) и вибро. */
  bubble(): void {
    this.noise(0.055, { gain: 0.14, freq: 1400, type: 'bandpass', q: 2.2 });
    this.tone(400, 0.13, { type: 'sine', gain: 0.18, to: 900 });
    this.tone(1046, 0.1, { type: 'triangle', gain: 0.12, to: 1319, delay: 0.045 });
    haptic.bubble();
  }
  /** Лопнул защитный пузырь (bubblePop): упругий тональный «чпок» вверх + хлёсткий воздушный щелчок (< 100 мс) и вибро. */
  bubblePop(): void {
    this.tone(420, 0.065, { type: 'sine', gain: 0.22, to: 1180 });
    this.noise(0.07, { gain: 0.3, freq: 2600, type: 'bandpass', q: 4, delay: 0.015 });
    this.tone(920, 0.08, { type: 'triangle', gain: 0.12, to: 620, delay: 0.03 });
    haptic.bubblePop();
  }
  zap(): void {
    for (let k = 0; k < 4; k++) this.noise(0.05, { gain: 0.3, freq: 4000, type: 'highpass', delay: k * 0.05 });
    this.tone(120, 0.3, { type: 'square', gain: 0.1 });
    haptic.zap();
  }
  slurp(): void {
    this.tone(200, 0.35, { type: 'sawtooth', gain: 0.12, to: 80 });
    this.noise(0.3, { gain: 0.3, freq: 400 });
    haptic.slurp();
  }
  /** Рывок мальков / проводка лоцмана (fryOut, pilotPath): быстрый водяной свист + мягкий восходящий перелив (< 100 мс атака) и вибро. */
  swish(): void {
    this.noise(0.16, { gain: 0.22, freq: 1900, type: 'bandpass', q: 1.8 });
    this.tone(480, 0.09, { type: 'sine', gain: 0.12, to: 960 });
    this.tone(720, 0.08, { type: 'triangle', gain: 0.09, to: 1280, delay: 0.035 });
    haptic.swish();
  }
}

export const sound = new Sound();
