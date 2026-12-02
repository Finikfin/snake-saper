// Титульная заставка режима «Эволюция» перед самым первым вступительным мультиком.
// Контракт: playSplash(host) рисует полноэкранный слой поверх host, ждёт тап/клик/Enter/Space,
// плавно затухает, убирает DOM и rAF и резолвит промис. Никаких персонажей и внешних файлов.

const FADE_MS = 380;
const FADE_REDUCED_MS = 140;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function hexToRgb(h: string): [number, number, number] {
  const v = parseInt(h.replace('#', ''), 16) || 0;
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

function rgba(h: string, a: number): string {
  const [r, g, b] = hexToRgb(h);
  return `rgba(${r},${g},${b},${a})`;
}

function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Плавный силуэт горной гряды в стиле Alto's Odyssey по точкам [x, y]. */
function fillSmoothRidge(ctx: CanvasRenderingContext2D, pts: [number, number][], bottomY: number, col: string): void {
  if (pts.length < 2) return;
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], bottomY);
  ctx.lineTo(pts[0][0], pts[0][1]);
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    ctx.quadraticCurveTo(x0, y0, (x0 + x1) * 0.5, (y0 + y1) * 0.5);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last[0], last[1]);
  ctx.lineTo(last[0], bottomY);
  ctx.closePath();
  ctx.fill();
}

interface Star {
  x: number;
  y: number;
  r: number;
  phase: number;
  speed: number;
  hue: string;
}

interface DustMote {
  x: number;
  y: number;
  r: number;
  vy: number;
  vx: number;
  phase: number;
  depth: number;
  hue: string;
  alpha: number;
}

const EARTH_RIFTS: [number, number][][] = [
  [[-0.58, 0.14], [-0.36, 0.24], [-0.14, 0.18], [0.06, 0.28], [0.28, 0.18], [0.52, 0.25]],
  [[-0.24, -0.26], [-0.12, -0.06], [-0.18, 0.10], [-0.04, 0.24]],
  [[0.16, -0.18], [0.28, -0.02], [0.22, 0.14], [0.34, 0.26]],
];

/** Ненавязчивый решётчатый мотив из клеточных плиток за заголовком (без персонажей). */
function titleGridSvg(): string {
  const cols = 7;
  const rows = 3;
  const cell = 34;
  const gap = 4;
  const w = cols * cell;
  const h = rows * cell;
  const cells: string[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const dx = Math.abs(c - (cols - 1) / 2) / ((cols - 1) / 2);
      const dy = Math.abs(r - (rows - 1) / 2) / ((rows - 1) / 2);
      const dist = Math.hypot(dx * 0.86, dy);
      const edgeFade = Math.max(0, 1 - dist * 0.80);
      if (edgeFade <= 0.10) continue;
      const x = c * cell + gap * 0.5;
      const y = r * cell + gap * 0.5;
      const sz = cell - gap;
      const isLit = (r === 1 && (c === 1 || c === 5)) || (r === 0 && c === 3);
      const isWarm = r === 2 && c === 4;
      const fill = isWarm
        ? `rgba(244,186,130,${(0.14 * edgeFade).toFixed(3)})`
        : isLit
          ? `rgba(150,220,245,${(0.15 * edgeFade).toFixed(3)})`
          : `rgba(164,206,244,${(0.055 * edgeFade).toFixed(3)})`;
      const stroke = `rgba(186,228,252,${(0.32 * edgeFade).toFixed(3)})`;
      cells.push(`<rect x="${x}" y="${y}" width="${sz}" height="${sz}" rx="5" fill="${fill}" stroke="${stroke}" stroke-width="1"/>`);
    }
  }
  return `<svg class="evo-splash-grid" viewBox="0 0 ${w} ${h}" aria-hidden="true">${cells.join('')}</svg>`;
}

export function playSplash(host: HTMLElement): Promise<void> {
  return new Promise((resolve) => {
    const reduceMotion =
      document.body.classList.contains('reduce-motion') ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const params = new URLSearchParams(location.search);
    const rawAt = params.has('debug') ? params.get('splashAt') : null;
    const debugAt = rawAt !== null && Number.isFinite(+rawAt) ? Math.max(0, +rawAt) : null;

    const el = document.createElement('div');
    el.className = 'evo-splash';
    el.setAttribute('role', 'button');
    el.setAttribute('tabindex', '0');
    el.setAttribute('aria-label', 'Змейка-сапёр: Эволюция — Нажми, чтобы начать');
    el.innerHTML = `
      <canvas class="evo-splash-canvas" aria-hidden="true"></canvas>
      <div class="evo-splash-ui">
        <div class="evo-splash-brand">
          ${titleGridSvg()}
          <h1 class="evo-splash-title">
            <span class="evo-splash-title-glow">Змейка-сапёр</span>
            <span class="evo-splash-title-face" aria-hidden="true">Змейка-сапёр</span>
          </h1>
          <div class="evo-splash-sub"><span>Эволюция</span></div>
        </div>
        <div class="evo-splash-cta">Нажми, чтобы начать</div>
      </div>`;
    host.appendChild(el);

    const canvas = el.querySelector<HTMLCanvasElement>('.evo-splash-canvas')!;
    const ctx = canvas.getContext('2d')!;

    const rng = makeRng(20261127);
    const stars: Star[] = Array.from({ length: 78 }, (_, i) => ({
      x: rng(),
      y: Math.pow(rng(), 1.15) * 0.56,
      r: 0.55 + rng() * 1.35,
      phase: rng() * Math.PI * 2,
      speed: 0.9 + rng() * 1.9,
      hue: i % 8 === 0 ? '#FFE2B4' : i % 5 === 0 ? '#B7DCFF' : '#EAF3FC',
    }));

    const motes: DustMote[] = Array.from({ length: 28 }, (_, i) => ({
      x: rng(),
      y: 0.14 + rng() * 0.80,
      r: 1.0 + rng() * 2.1,
      vy: 0.008 + rng() * 0.016,
      vx: (rng() - 0.5) * 0.008,
      phase: rng() * Math.PI * 2,
      depth: 0.45 + rng() * 0.9,
      hue: i % 3 === 0 ? '#F7C896' : i % 2 === 0 ? '#9AE6EE' : '#D4C8FA',
      alpha: 0.24 + rng() * 0.42,
    }));

    // Лёгкий параллакс от указателя поверх плавного дыхания сцены.
    let targetPx = 0;
    let targetPy = 0;
    let curPx = 0;
    let curPy = 0;
    const onPointerMove = (e: PointerEvent) => {
      if (reduceMotion) return;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return;
      targetPx = ((e.clientX - r.left) / r.width - 0.5) * 2;
      targetPy = ((e.clientY - r.top) / r.height - 0.5) * 2;
    };
    el.addEventListener('pointermove', onPointerMove, { passive: true });

    let W = 360;
    let H = 640;
    let dpr = 1;

    const renderAt = (t: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      const U = Math.min(W, H);
      const horizonY = H * 0.62;

      if (!reduceMotion) {
        curPx += (targetPx - curPx) * 0.05;
        curPy += (targetPy - curPy) * 0.05;
      }
      const driftX = reduceMotion ? 0 : Math.sin(t * 0.24) * U * 0.020 + curPx * U * 0.022;
      const driftY = reduceMotion ? 0 : Math.cos(t * 0.18) * U * 0.009 + curPy * U * 0.012;

      // 1. Глубокий космос -> сумеречный горизонт молодой Земли.
      const sky = ctx.createLinearGradient(0, 0, 0, horizonY + 10);
      sky.addColorStop(0, '#02050D');
      sky.addColorStop(0.30, '#071026');
      sky.addColorStop(0.58, '#16193A');
      sky.addColorStop(0.80, '#322042');
      sky.addColorStop(0.93, '#743B47');
      sky.addColorStop(1, '#BE684E');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, horizonY + 12);

      // Мягкие космические туманности в верхней трети.
      const neb1 = ctx.createRadialGradient(
        W * 0.22 + driftX * 0.12,
        H * 0.20 + driftY * 0.12,
        U * 0.04,
        W * 0.28 + driftX * 0.12,
        H * 0.25 + driftY * 0.12,
        U * 0.72,
      );
      neb1.addColorStop(0, 'rgba(98, 72, 168, 0.22)');
      neb1.addColorStop(0.55, 'rgba(42, 74, 128, 0.10)');
      neb1.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = neb1;
      ctx.fillRect(0, 0, W, horizonY + 10);

      const neb2 = ctx.createRadialGradient(
        W * 0.78 + driftX * 0.16,
        H * 0.30 + driftY * 0.14,
        U * 0.03,
        W * 0.72 + driftX * 0.16,
        H * 0.32 + driftY * 0.14,
        U * 0.56,
      );
      neb2.addColorStop(0, 'rgba(66, 152, 174, 0.16)');
      neb2.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = neb2;
      ctx.fillRect(0, 0, W, horizonY + 10);

      // 2. Звёзды в верхнем небе (плавно тают у светящегося горизонта).
      for (const st of stars) {
        const horizFade = clamp01((0.56 - st.y) / 0.22);
        const tw = reduceMotion ? 0.72 : 0.44 + 0.56 * Math.sin(t * st.speed + st.phase);
        const a = horizFade * (0.28 + 0.66 * tw);
        if (a <= 0.02) continue;
        ctx.fillStyle = rgba(st.hue, a);
        ctx.beginPath();
        ctx.arc(st.x * W + driftX * 0.08, st.y * H + driftY * 0.08, st.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // 3. Светящаяся молодая Земля за грядами гор (атмосферный силуэт без бликующего глянца).
      const ex = W * 0.50 + driftX * 0.20;
      const ey = horizonY - U * 0.065 + driftY * 0.18;
      const R = U * 0.275;
      const pulse = reduceMotion ? 1 : 0.90 + 0.10 * Math.sin(t * 1.15);

      // Атмосферное зарево вокруг молодой планеты.
      const corona = ctx.createRadialGradient(ex, ey, R * 0.58, ex, ey, R * 2.65);
      corona.addColorStop(0, `rgba(255, 206, 146, ${0.42 * pulse})`);
      corona.addColorStop(0.28, `rgba(226, 118, 86, ${0.26 * pulse})`);
      corona.addColorStop(0.55, `rgba(92, 198, 216, ${0.15 * pulse})`);
      corona.addColorStop(1, 'rgba(10, 16, 36, 0)');
      ctx.fillStyle = corona;
      ctx.beginPath();
      ctx.arc(ex, ey, R * 2.65, 0, Math.PI * 2);
      ctx.fill();

      // Объёмные лучи света, расходящиеся от горизонта.
      ctx.save();
      for (const [ang, spread, alphaMul] of [
        [-0.46, 0.17, 0.07],
        [-0.18, 0.14, 0.09],
        [0.14, 0.16, 0.085],
        [0.44, 0.15, 0.065],
      ] as const) {
        const sway = reduceMotion ? 0 : Math.sin(t * 0.35 + ang * 4) * 0.025;
        ctx.save();
        ctx.translate(ex, ey);
        ctx.rotate(ang + sway);
        const rayH = H * 0.56;
        const rayW = U * spread;
        const rg = ctx.createLinearGradient(0, 0, 0, -rayH);
        rg.addColorStop(0, `rgba(255, 206, 148, ${alphaMul * pulse})`);
        rg.addColorStop(0.45, `rgba(142, 216, 232, ${alphaMul * 0.45})`);
        rg.addColorStop(1, 'rgba(142, 216, 232, 0)');
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.moveTo(-rayW * 0.25, 0);
        ctx.lineTo(rayW * 0.25, 0);
        ctx.lineTo(rayW, -rayH);
        ctx.lineTo(-rayW, -rayH);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();

      // Диск молодой Земли: прохладная верхняя атмосфера -> тёмная кора с мягкими разломами -> тепло горизонта.
      ctx.save();
      ctx.beginPath();
      ctx.arc(ex, ey, R, 0, Math.PI * 2);
      ctx.clip();

      const planetGrad = ctx.createLinearGradient(ex, ey - R, ex, ey + R * 0.6);
      planetGrad.addColorStop(0, '#7DD0DC');
      planetGrad.addColorStop(0.18, '#3B668A');
      planetGrad.addColorStop(0.50, '#271E3E');
      planetGrad.addColorStop(0.82, '#5E2B3E');
      planetGrad.addColorStop(1, '#CE7556');
      ctx.fillStyle = planetGrad;
      ctx.fillRect(ex - R, ey - R, R * 2, R * 2);

      // Мягкие первичные вулканические разломы (отсылка к началу мультика).
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const path of EARTH_RIFTS) {
        ctx.beginPath();
        path.forEach(([px, py], idx) => {
          const x = ex + px * R;
          const y = ey + py * R;
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.strokeStyle = `rgba(255, 134, 92, ${0.24 * pulse})`;
        ctx.lineWidth = Math.max(2.6, R * 0.042);
        ctx.stroke();
        ctx.strokeStyle = `rgba(255, 216, 156, ${0.38 * pulse})`;
        ctx.lineWidth = Math.max(1, R * 0.014);
        ctx.stroke();
      }

      // Нежные полосы облачной дымки.
      ctx.strokeStyle = 'rgba(208, 244, 255, 0.16)';
      ctx.lineWidth = Math.max(2, R * 0.065);
      ctx.beginPath();
      ctx.ellipse(ex - R * 0.10, ey - R * 0.36, R * 0.68, R * 0.11, -0.14, 0.15, Math.PI - 0.25);
      ctx.stroke();

      // Лёгкое тёплое свечение снизу диска у гряды гор.
      const horizonRim = ctx.createRadialGradient(ex, ey + R * 0.36, R * 0.05, ex, ey + R * 0.32, R * 0.85);
      horizonRim.addColorStop(0, `rgba(255, 206, 146, ${0.38 * pulse})`);
      horizonRim.addColorStop(0.55, `rgba(232, 120, 86, ${0.16 * pulse})`);
      horizonRim.addColorStop(1, 'rgba(30, 20, 44, 0)');
      ctx.fillStyle = horizonRim;
      ctx.fillRect(ex - R, ey - R, R * 2, R * 2);

      // Мягкая верхняя кромка атмосферы (без тёмной окантовки).
      const limb = ctx.createRadialGradient(ex, ey, R * 0.84, ex, ey, R);
      limb.addColorStop(0, 'rgba(176, 240, 252, 0)');
      limb.addColorStop(0.80, 'rgba(176, 240, 252, 0.14)');
      limb.addColorStop(1, 'rgba(208, 248, 255, 0.42)');
      ctx.fillStyle = limb;
      ctx.fillRect(ex - R, ey - R, R * 2, R * 2);
      ctx.restore();

      // 4. Многослойные силуэты Alto's Odyssey с атмосферной дымкой между планами.
      const ox1 = driftX * 0.34;
      const oy1 = driftY * 0.24;
      fillSmoothRidge(
        ctx,
        [
          [-30 + ox1, horizonY - H * 0.11 + oy1],
          [W * 0.14 + ox1, horizonY - H * 0.205 + oy1],
          [W * 0.30 + ox1, horizonY - H * 0.115 + oy1],
          [W * 0.48 + ox1, horizonY - H * 0.055 + oy1],
          [W * 0.68 + ox1, horizonY - H * 0.100 + oy1],
          [W * 0.86 + ox1, horizonY - H * 0.190 + oy1],
          [W + 30 + ox1, horizonY - H * 0.105 + oy1],
        ],
        horizonY + 2,
        '#342246',
      );

      // Дымка между дальним и средним планом (плавно растворяется к горизонту без резкого края).
      const hazeFar = ctx.createLinearGradient(0, horizonY - H * 0.16, 0, horizonY);
      hazeFar.addColorStop(0, 'rgba(182, 108, 120, 0)');
      hazeFar.addColorStop(0.52, 'rgba(214, 128, 112, 0.24)');
      hazeFar.addColorStop(0.82, 'rgba(232, 152, 118, 0.16)');
      hazeFar.addColorStop(1, 'rgba(232, 152, 118, 0)');
      ctx.fillStyle = hazeFar;
      ctx.fillRect(0, horizonY - H * 0.16, W, H * 0.16);

      const ox2 = driftX * 0.56;
      const oy2 = driftY * 0.38;
      fillSmoothRidge(
        ctx,
        [
          [-30 + ox2, horizonY - H * 0.068 + oy2],
          [W * 0.09 + ox2, horizonY - H * 0.125 + oy2],
          [W * 0.25 + ox2, horizonY - H * 0.048 + oy2],
          [W * 0.44 + ox2, horizonY - H * 0.022 + oy2],
          [W * 0.64 + ox2, horizonY - H * 0.028 + oy2],
          [W * 0.81 + ox2, horizonY - H * 0.068 + oy2],
          [W * 0.94 + ox2, horizonY - H * 0.118 + oy2],
          [W + 30 + ox2, horizonY - H * 0.064 + oy2],
        ],
        horizonY + 2,
        '#1D1734',
      );

      // 5. Первичный океан ниже горизонта (horizonY .. H).
      const sea = ctx.createLinearGradient(0, horizonY, 0, H);
      sea.addColorStop(0, '#13324A');
      sea.addColorStop(0.24, '#0C2135');
      sea.addColorStop(0.58, '#071424');
      sea.addColorStop(1, '#040812');
      ctx.fillStyle = sea;
      ctx.fillRect(0, horizonY, W, H - horizonY + 4);

      // Отражение светящегося горизонта и планеты на воде.
      const seaGlow = ctx.createRadialGradient(ex, horizonY + 4, 4, ex, horizonY + H * 0.06, U * 0.72);
      seaGlow.addColorStop(0, `rgba(255, 204, 146, ${0.42 * pulse})`);
      seaGlow.addColorStop(0.36, `rgba(128, 198, 224, ${0.20 * pulse})`);
      seaGlow.addColorStop(0.70, 'rgba(32, 92, 134, 0.08)');
      seaGlow.addColorStop(1, 'rgba(4, 8, 18, 0)');
      ctx.fillStyle = seaGlow;
      ctx.fillRect(0, horizonY, W, H - horizonY);

      // Бликовая дорожка по спокойным волнам.
      for (let i = 0; i < 9; i++) {
        const f = i / 8;
        const wy = horizonY + H * (0.022 + f * 0.21);
        const ww = U * lerp(0.30, 0.08, f) * (0.85 + 0.15 * Math.sin(t * 1.4 + i));
        const wx = ex + (reduceMotion ? 0 : Math.sin(t * 1.8 + i * 1.6) * U * 0.024);
        const alpha = (1 - f * 0.75) * 0.28 * pulse;
        ctx.fillStyle = i % 3 === 0 ? `rgba(164, 232, 246, ${alpha * 0.85})` : `rgba(255, 210, 156, ${alpha})`;
        ctx.beginPath();
        ctx.ellipse(wx, wy, ww, 1.15 + f * 0.6, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Прибрежные мысы слева и справа у линии горизонта (центр открыт к океану).
      const ox3 = driftX * 0.78;
      fillSmoothRidge(
        ctx,
        [
          [-30 + ox3, horizonY - H * 0.022],
          [W * 0.10 + ox3, horizonY - H * 0.004],
          [W * 0.24 + ox3, horizonY + H * 0.004],
          [W * 0.36 + ox3, horizonY + 1],
        ],
        horizonY + 2,
        '#0E1629',
      );
      fillSmoothRidge(
        ctx,
        [
          [W * 0.64 + ox3, horizonY + 1],
          [W * 0.78 + ox3, horizonY + H * 0.004],
          [W * 0.90 + ox3, horizonY - H * 0.006],
          [W + 30 + ox3, horizonY - H * 0.020],
        ],
        horizonY + 2,
        '#0E1629',
      );

      // Тонкая дымка по самому горизонту.
      const mist = ctx.createLinearGradient(0, horizonY - 14, 0, horizonY + 22);
      mist.addColorStop(0, 'rgba(255, 198, 148, 0)');
      mist.addColorStop(0.42, 'rgba(220, 196, 192, 0.14)');
      mist.addColorStop(1, 'rgba(18, 42, 64, 0)');
      ctx.fillStyle = mist;
      ctx.fillRect(0, horizonY - 14, W, 36);

      // 6. Ближний план: тёмные силуэты скал внизу экрана (обрамляют подсказку снизу).
      const ox4 = driftX * 1.15;
      const oy4 = driftY * 0.65;
      fillSmoothRidge(
        ctx,
        [
          [-30 + ox4, H * 0.835 + oy4],
          [W * 0.10 + ox4, H * 0.815 + oy4],
          [W * 0.25 + ox4, H * 0.865 + oy4],
          [W * 0.44 + ox4, H * 0.892 + oy4],
          [W * 0.64 + ox4, H * 0.884 + oy4],
          [W * 0.84 + ox4, H * 0.845 + oy4],
          [W + 30 + ox4, H * 0.818 + oy4],
        ],
        H + 20,
        '#070E1C',
      );

      fillSmoothRidge(
        ctx,
        [
          [-30 + ox4 * 1.2, H * 0.905 + oy4],
          [W * 0.18 + ox4 * 1.2, H * 0.888 + oy4],
          [W * 0.38 + ox4 * 1.2, H * 0.925 + oy4],
          [W * 0.60 + ox4 * 1.2, H * 0.928 + oy4],
          [W * 0.84 + ox4 * 1.2, H * 0.894 + oy4],
          [W + 30 + ox4 * 1.2, H * 0.902 + oy4],
        ],
        H + 20,
        '#030710',
      );

      // 7. Медленно дрейфующие светящиеся частицы (искры атмосферы / морская пыль).
      for (const m of motes) {
        const dt = reduceMotion ? 0 : t;
        const yNorm = (((m.y - dt * m.vy) % 0.84) + 0.84) % 0.84 + 0.10;
        const xNorm = (((m.x + dt * m.vx + Math.sin(dt * 0.45 + m.phase) * 0.018) % 1) + 1) % 1;
        const mx = xNorm * W + driftX * m.depth;
        const my = yNorm * H + driftY * m.depth * 0.6;
        const tw = reduceMotion ? 0.8 : 0.55 + 0.45 * Math.sin(t * 1.5 + m.phase);
        const a = m.alpha * tw;

        const g = ctx.createRadialGradient(mx, my, 0, mx, my, m.r * 3.4);
        g.addColorStop(0, rgba(m.hue, a));
        g.addColorStop(0.45, rgba(m.hue, a * 0.32));
        g.addColorStop(1, rgba(m.hue, 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(mx, my, m.r * 3.4, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const resize = () => {
      const r = el.getBoundingClientRect();
      W = Math.max(240, r.width || window.innerWidth || 360);
      H = Math.max(320, r.height || window.innerHeight || 640);
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      if (debugAt !== null) renderAt(debugAt);
    };
    resize();
    window.addEventListener('resize', resize);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(el);

    let rafId = 0;
    let done = false;
    let closing = false;
    let closeTimer = 0;
    const startMs = performance.now();

    const cleanup = () => {
      if (done) return;
      done = true;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(closeTimer);
      window.removeEventListener('resize', resize);
      window.removeEventListener('keydown', onKeyDown, true);
      el.removeEventListener('click', triggerClose);
      el.removeEventListener('pointermove', onPointerMove);
      ro?.disconnect();
      el.remove();
      resolve();
    };

    const triggerClose = () => {
      if (closing || done) return;
      closing = true;
      el.classList.add('fading');
      closeTimer = window.setTimeout(cleanup, reduceMotion ? FADE_REDUCED_MS : FADE_MS);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        triggerClose();
      }
    };

    el.addEventListener('click', triggerClose);
    window.addEventListener('keydown', onKeyDown, { capture: true });

    if (debugAt !== null) {
      renderAt(debugAt);
      return;
    }

    const frame = (now: number) => {
      if (done) return;
      renderAt((now - startMs) / 1000);
      rafId = window.requestAnimationFrame(frame);
    };
    rafId = window.requestAnimationFrame(frame);
  });
}
