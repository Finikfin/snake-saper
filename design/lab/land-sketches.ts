/**
 * Lab: переработанные концепт-эскизы эпохи 2 «Динозавры» (первая эпоха суши).
 * 3 альтернативных направления рядом в масштабе телефона 360×640:
 * (a) игровое поле ~9×9; (b) ящер на tubeUnion + мультяшные лапки (шагают) + глаза;
 * (c) мина «яйцо-ловушка» — ТОЛЬКО вскрытая (никаких намёков на закрытых плитах по STYLE.md);
 * (d) 3 наземных биома с русскими названиями и палитрами;
 * (e) богатая многослойная сцена в духе Alto's Odyssey (5–7 слоёв, дымка, лучи, динозавры, частицы).
 */

type DirId = 'dir1' | 'dir2' | 'dir3';
type Emotion = 'normal' | 'happy' | 'scared';

interface TilePal {
  bg: string;
  open: string;
  closed: string;
  closed2: string;
  line: string;
  wall: string;
  wallAccent: string;
}

interface BiomeProposal {
  id: string;
  name: string;
  note: string;
  pal: TilePal;
}

interface DirectionSpec {
  id: DirId;
  num: number;
  title: string;
  subtitle: string;
  heroName: string;
  heroNote: string;
  eggNote: string;
  bodyCol: string;
  bellyCol: string;
  patternCol: string;
  headCol: string;
  shadowCol: string;
  skyGrad: string;
  bottomBg: string;
  bottomBorder: string;
  fieldBorder: string;
  biomes: BiomeProposal[];
}

const NUM_COLORS = ['', '#7FB8FF', '#6FD49A', '#FF9F6B', '#C59BFF'];
const DANGER_CORAL = '#FF6B5E';

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function hexToRgb(h: string): [number, number, number] {
  const v = parseInt(h.replace('#', ''), 16) || 0;
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

function mix(a: string, b: string, t: number): string {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  const u = clamp01(t);
  const hex = (i: number) =>
    Math.max(0, Math.min(255, Math.round(A[i] + (B[i] - A[i]) * u)))
      .toString(16)
      .padStart(2, '0');
  return `#${hex(0)}${hex(1)}${hex(2)}`;
}

function rgba(h: string, a: number): string {
  const [r, g, b] = hexToRgb(h);
  return `rgba(${r},${g},${b},${a})`;
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const q = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + q, y);
  ctx.arcTo(x + w, y, x + w, y + h, q);
  ctx.arcTo(x + w, y + h, x, y + h, q);
  ctx.arcTo(x, y + h, x, y, q);
  ctx.arcTo(x, y, x + w, y, q);
  ctx.closePath();
}

interface SpinePt {
  x: number;
  y: number;
  s: number;
  r: number;
  nx: number;
  ny: number;
}

/** Сглаживание ломаной квадратичными кривыми Безье (как в src/evo/view.ts). */
function smoothPolyline(raw: { x: number; y: number }[]): { x: number; y: number }[] {
  if (raw.length < 3) return raw;
  const out: { x: number; y: number }[] = [raw[0]];
  for (let k = 1; k < raw.length - 1; k++) {
    const prv = raw[k - 1];
    const cur = raw[k];
    const nxt = raw[k + 1];
    const d1 = Math.hypot(cur.x - prv.x, cur.y - prv.y);
    const d2 = Math.hypot(nxt.x - cur.x, nxt.y - cur.y);
    const cross = Math.abs((cur.x - prv.x) * (nxt.y - cur.y) - (cur.y - prv.y) * (nxt.x - cur.x));
    if (cross < 1e-2 || d1 < 2 || d2 < 2) {
      out.push(cur);
      continue;
    }
    const rPrev = k === 1 ? 0.40 : 0.48;
    const rNext = 0.48;
    const ax = cur.x + (prv.x - cur.x) * rPrev;
    const ay = cur.y + (prv.y - cur.y) * rPrev;
    const bx = cur.x + (nxt.x - cur.x) * rNext;
    const by = cur.y + (nxt.y - cur.y) * rNext;
    for (const f of [0, 0.2, 0.4, 0.6, 0.8, 1]) {
      const u = 1 - f;
      out.push({
        x: u * u * ax + 2 * u * f * cur.x + f * f * bx,
        y: u * u * ay + 2 * u * f * cur.y + f * f * by,
      });
    }
  }
  out.push(raw[raw.length - 1]);
  return out;
}

function buildSpine(
  raw: { x: number; y: number }[],
  c: number,
  radiusAt: (u: number, s: number, totalLen: number) => number,
  waveAt: (u: number, s: number) => number,
): { sp: SpinePt[]; totalLen: number } {
  const poly = smoothPolyline(raw);
  let totalLen = 0;
  for (let k = 1; k < poly.length; k++) totalLen += Math.hypot(poly[k].x - poly[k - 1].x, poly[k].y - poly[k - 1].y);
  totalLen = Math.max(c * 1.1, totalLen);

  const step = Math.max(1.2, c * 0.06);
  const sp: SpinePt[] = [];
  let acc = 0;
  for (let k = 1; k < poly.length; k++) {
    const a = poly[k - 1];
    const b = poly[k];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L < 0.01) continue;
    const dx = (b.x - a.x) / L;
    const dy = (b.y - a.y) / L;
    const sub = Math.max(1, Math.ceil(L / step));
    for (let q = sp.length === 0 ? 0 : 1; q <= sub; q++) {
      const f = q / sub;
      const s = acc + L * f;
      const u = clamp01(s / totalLen);
      const w = waveAt(u, s);
      sp.push({
        x: a.x + (b.x - a.x) * f - dy * w,
        y: a.y + (b.y - a.y) * f + dx * w,
        s,
        r: radiusAt(u, s, totalLen),
        nx: -dy,
        ny: dx,
      });
    }
    acc += L;
  }
  for (let k = 0; k < sp.length; k++) {
    const a = sp[Math.max(0, k - 2)];
    const b = sp[Math.min(sp.length - 1, k + 2)];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    sp[k].nx = -dy / len;
    sp[k].ny = dx / len;
  }
  return { sp, totalLen };
}

/** Объединение круглых отрезков вдоль оси (как в src/evo/view.ts). */
function tubeUnion(
  ctx: CanvasRenderingContext2D,
  sp: SpinePt[],
  rMul: number,
  col: string,
  extra = 0,
  offX = 0,
  offY = 0,
): void {
  ctx.save();
  ctx.strokeStyle = col;
  ctx.fillStyle = col;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let k = 1; k < sp.length; k++) {
    const a = sp[k - 1];
    const b = sp[k];
    ctx.lineWidth = Math.max(1, ((a.r + b.r) / 2) * rMul + extra) * 2;
    ctx.beginPath();
    ctx.moveTo(a.x + offX, a.y + offY);
    ctx.lineTo(b.x + offX, b.y + offY);
    ctx.stroke();
  }
  if (sp.length === 1) {
    ctx.beginPath();
    ctx.arc(sp[0].x + offX, sp[0].y + offY, Math.max(1, sp[0].r * rMul + extra), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function spineAt(sp: SpinePt[], totalLen: number, u: number): SpinePt {
  const target = clamp01(u) * totalLen;
  for (let i = 1; i < sp.length; i++) {
    if (sp[i].s >= target) return sp[i];
  }
  return sp[sp.length - 1];
}

const DIRECTIONS: DirectionSpec[] = [
  {
    id: 'dir1',
    num: 1,
    title: '1 · Янтарные джунгли',
    subtitle: 'Тёплый закатный лес и торф',
    heroName: '«Варан-хмырь»',
    heroNote: 'Оливковый варан на tubeUnion с короткими лапками, хитрым прищуром и ухмылкой',
    eggNote: 'Вскрытая скорлупа-ловушка с острыми коралловыми клыками',
    bodyCol: '#6C8F3B',
    bellyCol: '#8FB253',
    patternCol: '#435C22',
    headCol: '#7CA344',
    shadowCol: '#140C07',
    skyGrad:
      'radial-gradient(95% 36% at 58% 18%, rgba(236, 146, 74, 0.42), rgba(140, 68, 36, 0.18) 54%, transparent 82%), linear-gradient(180deg, #3D211C 0%, #52291E 16%, #2F1A14 34%, #1A100B 66%, #110A07 100%)',
    bottomBg: 'rgba(22, 14, 9, 0.82)',
    bottomBorder: 'rgba(218, 152, 96, 0.24)',
    fieldBorder: 'rgba(218, 162, 108, 0.20)',
    biomes: [
      {
        id: 'fern',
        name: 'Папоротниковая чаща',
        note: 'Мягкий торф и глиняные плиты в тёплом сумраке',
        pal: {
          bg: '#19100B',
          open: '#2A1C13',
          closed: '#6C563B',
          closed2: '#765E41',
          line: '#3B281B',
          wall: '#4C5E39',
          wallAccent: '#364428',
        },
      },
      {
        id: 'basalt',
        name: 'Базальтовая пустошь',
        note: 'Остывший пепел, пемза и трещины вулкана',
        pal: {
          bg: '#161112',
          open: '#231B1C',
          closed: '#5A4A48',
          closed2: '#645250',
          line: '#332728',
          wall: '#7C473C',
          wallAccent: '#482824',
        },
      },
      {
        id: 'tar',
        name: 'Смоляные топи',
        note: 'Вязкая буро-болотная почва и коряги',
        pal: {
          bg: '#111813',
          open: '#1B261F',
          closed: '#4F5E3F',
          closed2: '#596948',
          line: '#27382D',
          wall: '#6E553C',
          wallAccent: '#4A3826',
        },
      },
    ],
  },
  {
    id: 'dir2',
    num: 2,
    title: '2 · Сумеречный каньон',
    subtitle: 'Терракота, сланец и дальние плато',
    heroName: '«Геккон-ворчун»',
    heroNote: 'Нефритовый ящер с лапками, тяжёлыми веками, поясками и округлым хвостом',
    eggNote: 'Расколотый поперёк капкан-яйцо (виден только при вскрытии)',
    bodyCol: '#4F936C',
    bellyCol: '#74B58E',
    patternCol: '#29573D',
    headCol: '#5FA67D',
    shadowCol: '#110C18',
    skyGrad:
      'radial-gradient(96% 36% at 50% 14%, rgba(224, 134, 108, 0.34), rgba(118, 72, 114, 0.20) 52%, transparent 82%), linear-gradient(180deg, #2B1F3D 0%, #4A2C40 16%, #312034 34%, #1A1422 66%, #110D16 100%)',
    bottomBg: 'rgba(20, 15, 28, 0.82)',
    bottomBorder: 'rgba(210, 148, 128, 0.24)',
    fieldBorder: 'rgba(206, 152, 134, 0.22)',
    biomes: [
      {
        id: 'canyon',
        name: 'Терракотовое плато',
        note: 'Сумеречный сланец и тёплый песчаник',
        pal: {
          bg: '#15101B',
          open: '#231C2C',
          closed: '#865D48',
          closed2: '#926750',
          line: '#342A40',
          wall: '#5E3D4B',
          wallAccent: '#422835',
        },
      },
      {
        id: 'caldera',
        name: 'Пепельные кальдеры',
        note: 'Сизый шлак и острые тёмные уступы',
        pal: {
          bg: '#13121A',
          open: '#1F1D28',
          closed: '#524B5C',
          closed2: '#5B5466',
          line: '#2D2A3A',
          wall: '#79464A',
          wallAccent: '#4C2B30',
        },
      },
      {
        id: 'sulfur',
        name: 'Серные болота',
        note: 'Глинистая топь и жёлто-мшистый ил',
        pal: {
          bg: '#121610',
          open: '#1D231A',
          closed: '#69663D',
          closed2: '#737044',
          line: '#2A3326',
          wall: '#524938',
          wallAccent: '#383125',
        },
      },
    ],
  },
  {
    id: 'dir3',
    num: 3,
    title: '3 · Тёмный папоротник',
    subtitle: 'Туманная чаща и косые лучи',
    heroName: '«Игуан-наглец»',
    heroNote: 'Охряный ящер с лапками (контраст к мху), мягким гребнем и бровью дугой',
    eggNote: 'Раскрытый стручок-капкан с коралловыми шипами (без намёка на закрытой плите)',
    bodyCol: '#B26C38',
    bellyCol: '#CE8B52',
    patternCol: '#6C3D1A',
    headCol: '#C27A42',
    shadowCol: '#09120D',
    skyGrad:
      'radial-gradient(96% 36% at 50% 0%, rgba(132, 208, 166, 0.28), rgba(44, 110, 84, 0.16) 48%, transparent 80%), linear-gradient(180deg, #183A31 0%, #132C26 18%, #0E201C 38%, #0B1713 68%, #08110D 100%)',
    bottomBg: 'rgba(10, 21, 16, 0.84)',
    bottomBorder: 'rgba(134, 198, 162, 0.22)',
    fieldBorder: 'rgba(136, 196, 160, 0.20)',
    biomes: [
      {
        id: 'canopy',
        name: 'Тропа гигантов',
        note: 'Густой лесной перегной и мшистые корни',
        pal: {
          bg: '#0C1611',
          open: '#15251D',
          closed: '#566442',
          closed2: '#606F4B',
          line: '#21382C',
          wall: '#3E5146',
          wallAccent: '#5E4B39',
        },
      },
      {
        id: 'ash',
        name: 'Вулканический пепел',
        note: 'Чёрная сажа и тёплая серая зола',
        pal: {
          bg: '#111013',
          open: '#1B191E',
          closed: '#4B4447',
          closed2: '#554D50',
          line: '#2B2830',
          wall: '#683E3A',
          wallAccent: '#422524',
        },
      },
      {
        id: 'rustfen',
        name: 'Ржавая топь',
        note: 'Рыжая торфяная глина и мох',
        pal: {
          bg: '#0F1616',
          open: '#172222',
          closed: '#6C5338',
          closed2: '#765B3F',
          line: '#233333',
          wall: '#4D593D',
          wallAccent: '#363F2B',
        },
      },
    ],
  },
];

/** Изогнутый папоротниковый лист (вайя) с мягкими перистыми долями (силуэт Alto's Odyssey). */
function fernFrondPath(bx: number, by: number, len: number, angDeg: number, bend = 0.24, leaflets = 6): string {
  const rad = (angDeg * Math.PI) / 180;
  const dx = Math.cos(rad);
  const dy = Math.sin(rad);
  const nx = -dy;
  const ny = dx;

  const pt = (t: number, off: number): [number, number] => {
    const curve = bend * Math.sin(t * Math.PI * 0.78) * len * t;
    return [bx + dx * len * t + nx * (curve + off), by + dy * len * t + ny * (curve + off)];
  };

  const left: string[] = [];
  const right: string[] = [];
  const stemW = Math.max(1.2, len * 0.036);
  const [sxL, syL] = pt(0, -stemW);
  const [sxR, syR] = pt(0, stemW);
  left.push(`M${sxL.toFixed(1)},${syL.toFixed(1)}`);

  for (let i = 1; i <= leaflets; i++) {
    const t0 = 0.14 + ((i - 1) / leaflets) * 0.78;
    const tPeak = Math.min(0.95, t0 + 0.09);
    const tBase = Math.min(0.97, t0 + 0.12);
    const env = Math.sin(Math.pow(tPeak, 0.72) * Math.PI * 0.94 + 0.20);
    const w = len * (0.24 * env + 0.03);
    const midW = len * 0.028 * (1 - t0 * 0.6);

    const [x0, y0] = pt(t0, -midW);
    const [xp, yp] = pt(tPeak, -w);
    const [xb, yb] = pt(tBase, -midW * 0.8);
    left.push(`L${x0.toFixed(1)},${y0.toFixed(1)} Q${xp.toFixed(1)},${yp.toFixed(1)} ${xb.toFixed(1)},${yb.toFixed(1)}`);

    const [rx0, ry0] = pt(t0, midW);
    const [rxp, ryp] = pt(tPeak, w);
    const [rxb, ryb] = pt(tBase, midW * 0.8);
    right.unshift(`L${rxb.toFixed(1)},${ryb.toFixed(1)} Q${rxp.toFixed(1)},${ryp.toFixed(1)} ${rx0.toFixed(1)},${ry0.toFixed(1)}`);
  }
  const [tx, ty] = pt(1, 0);
  return `${left.join(' ')} L${tx.toFixed(1)},${ty.toFixed(1)} ${right.join(' ')} L${sxR.toFixed(1)},${syR.toFixed(1)} Z`;
}

/** Веерный куст папоротника из нескольких дугообразных вай. */
function fernBushPaths(cx: number, cy: number, scale = 1, spread = 1): string {
  const specs: [number, number, number][] = [
    [-136, 36 * scale, -0.28],
    [-112, 46 * scale, -0.20],
    [-88, 48 * scale, 0.14],
    [-64, 42 * scale, 0.22],
    [-42, 32 * scale, 0.28],
  ];
  return specs
    .map(([a, l, b]) => fernFrondPath(cx, cy, l, -90 + (a + 90) * spread, b, 6))
    .join(' ');
}

/** Древний саговник: изогнутый ствол + раскидистая корона перистых листьев (отдельные paths без наложения контуров). */
function cycadPaths(cx: number, baseY: number, h: number, lean = 4): string[] {
  const topX = cx + lean;
  const topY = baseY - h;
  const trunkW = Math.max(2.6, h * 0.088);
  const trunk = `M${(cx - trunkW).toFixed(1)},${baseY} Q${(cx + lean * 0.3 - trunkW * 0.7).toFixed(1)},${(baseY - h * 0.5).toFixed(1)} ${(topX - trunkW * 0.55).toFixed(1)},${topY} L${(topX + trunkW * 0.55).toFixed(1)},${topY} Q${(cx + lean * 0.3 + trunkW * 0.8).toFixed(1)},${(baseY - h * 0.5).toFixed(1)} ${(cx + trunkW).toFixed(1)},${baseY} Z`;
  const fronds = [
    fernFrondPath(topX, topY + 2, h * 0.64, -158, -0.26, 6),
    fernFrondPath(topX, topY + 1, h * 0.70, -128, -0.22, 6),
    fernFrondPath(topX, topY, h * 0.62, -94, 0.16, 6),
    fernFrondPath(topX, topY + 1, h * 0.70, -52, 0.22, 6),
    fernFrondPath(topX, topY + 2, h * 0.62, -20, 0.26, 6),
  ].join(' ');
  return [trunk, fronds];
}

/** Араукария: высокий стройный ствол и ярусные зонтичные ветви (отдельные paths, без дыр пересечения!). */
function araucariaPaths(cx: number, baseY: number, h: number, lean = 0): string[] {
  const tx = cx + lean;
  const topY = baseY - h;
  const wBase = Math.max(2.2, h * 0.05);
  const trunk = `M${(cx - wBase).toFixed(1)},${baseY} L${(tx - 1.2).toFixed(1)},${topY + 3} L${(tx + 1.2).toFixed(1)},${topY + 3} L${(cx + wBase).toFixed(1)},${baseY} Z`;
  const tiers = [
    [0.05, 0.46, 0.085],
    [0.19, 0.38, 0.075],
    [0.33, 0.30, 0.065],
    [0.47, 0.21, 0.052],
  ];
  const branches: string[] = [];
  for (const [fY, rX, rY] of tiers) {
    const y = topY + h * fY;
    const x = cx + lean * (1 - fY);
    const rx = h * rX;
    const ry = h * rY;
    branches.push(
      `M${(x - rx).toFixed(1)},${(y - ry * 0.45).toFixed(1)} Q${x.toFixed(1)},${(y + ry * 0.85).toFixed(1)} ${(x + rx).toFixed(1)},${(y - ry * 0.45).toFixed(1)} Q${x.toFixed(1)},${(y - ry * 1.45).toFixed(1)} ${(x - rx).toFixed(1)},${(y - ry * 0.45).toFixed(1)} Z`,
    );
  }
  return [trunk, branches.join(' ')];
}

function toPaths(dList: string[], fill: string, opacity = 1): string {
  return dList.map((d) => `<path fill="${fill}" opacity="${opacity}" d="${d}"/>`).join('');
}

/** Силуэт далёкого завропода (длинная шея, покатая спина, столбообразные ноги, хвост). */
function sauropodSvg(fill: string, opacity: number, scale = 1): string {
  const w = Math.round(92 * scale);
  const h = Math.round(52 * scale);
  return `<svg width="${w}" height="${h}" viewBox="0 0 92 52" xmlns="http://www.w3.org/2000/svg" opacity="${opacity}">
    <path fill="${fill}" d="M4,42 Q18,34 31,28 Q42,22 54,24 Q62,15 69,5 Q73,1 78,2 Q82,3 80,6 Q75,7 72,14 Q67,25 60,34 L59,49 L53,49 L53,36 Q46,36 40,36 L40,49 L34,49 L34,35 Q20,38 4,42 Z"/>
  </svg>`;
}

/** Силуэт парящего птерозавра с гребнем и длинными изогнутыми крыльями. */
function pterosaurSvg(fill: string, opacity: number, w = 48): string {
  const h = Math.round(w * 0.44);
  return `<svg width="${w}" height="${h}" viewBox="0 0 60 26" xmlns="http://www.w3.org/2000/svg" opacity="${opacity}">
    <path fill="${fill}" d="M2,13 Q14,4 27,10 L32,6 L37,5 L33,10 Q45,3 58,9 Q44,12 34,15 L39,19 L30,16 L24,20 L25,15 Q13,13 2,13 Z"/>
  </svg>`;
}

function motesHtml(items: { x: number; y: number; s: number; c: string; o: number; dx: number; dy: number; dur: number }[]): string {
  return items
    .map(
      (m, i) =>
        `<b class="mote" style="left:${m.x}%;top:${m.y}%;width:${m.s}px;height:${m.s}px;background:${m.c};opacity:${m.o};--dx:${m.dx}px;--dy:${m.dy}px;animation-duration:${m.dur}s;animation-delay:-${(i * 1.3).toFixed(1)}s;box-shadow:0 0 ${Math.round(m.s * 2.2)}px ${m.c}"></b>`,
    )
    .join('');
}

/** Верхняя сцена эпохи (360×260) в духе Alto's Odyssey: 5–7 слоёв глубины, дымка, лучи, динозавры, частицы. */
function sceneTopHtml(dir: DirectionSpec): string {
  if (dir.id === 'dir1') {
    const motes = motesHtml([
      { x: 11, y: 24, s: 2.6, c: '#FFD282', o: 0.58, dx: 9, dy: -16, dur: 9 },
      { x: 22, y: 42, s: 2.0, c: '#FFAE5C', o: 0.48, dx: 12, dy: -14, dur: 11 },
      { x: 34, y: 18, s: 1.8, c: '#FFE4A8', o: 0.44, dx: -8, dy: -12, dur: 12 },
      { x: 46, y: 54, s: 2.4, c: '#FF9C4E', o: 0.52, dx: 10, dy: -18, dur: 10 },
      { x: 58, y: 31, s: 2.2, c: '#FFD58A', o: 0.50, dx: 14, dy: -15, dur: 13 },
      { x: 68, y: 46, s: 3.0, c: '#FF8D44', o: 0.55, dx: -10, dy: -20, dur: 9.5 },
      { x: 76, y: 20, s: 2.0, c: '#FFC978', o: 0.48, dx: 11, dy: -14, dur: 11.5 },
      { x: 84, y: 58, s: 2.5, c: '#FFAC5E', o: 0.52, dx: 8, dy: -16, dur: 10.5 },
      { x: 16, y: 68, s: 2.2, c: '#FFC978', o: 0.42, dx: 7, dy: -12, dur: 12.5 },
      { x: 91, y: 36, s: 1.9, c: '#FFE0A2', o: 0.46, dx: -9, dy: -13, dur: 11 },
      { x: 53, y: 74, s: 2.1, c: '#FF9B52', o: 0.40, dx: 9, dy: -15, dur: 14 },
      { x: 38, y: 66, s: 1.8, c: '#FFD993', o: 0.45, dx: 11, dy: -14, dur: 12 },
    ]);

    return `
      <div class="l-surface" style="background:radial-gradient(64% 82% at 62% 8%, rgba(255,176,94,0.50), rgba(208,102,48,0.22) 52%, transparent 82%), linear-gradient(180deg, rgba(244,154,78,0.24) 0%, rgba(128,54,28,0.08) 60%, transparent 100%);"></div>
      <div class="l-rays">
        <i style="left:8%;width:14%;transform:rotate(16deg);background:linear-gradient(180deg,rgba(255,204,132,0.32) 0%,rgba(232,124,62,0.11) 54%,transparent 92%)"></i>
        <i style="left:26%;width:10%;transform:rotate(12deg);animation-delay:-3s;background:linear-gradient(180deg,rgba(255,204,132,0.26) 0%,rgba(232,124,62,0.09) 52%,transparent 90%)"></i>
        <i style="left:45%;width:16%;transform:rotate(8deg);animation-delay:-6s;background:linear-gradient(180deg,rgba(255,204,132,0.28) 0%,rgba(232,124,62,0.10) 55%,transparent 92%)"></i>
        <i style="left:66%;width:11%;transform:rotate(2deg);animation-delay:-2s;background:linear-gradient(180deg,rgba(255,204,132,0.22) 0%,rgba(232,124,62,0.07) 50%,transparent 88%)"></i>
        <i style="left:82%;width:12%;transform:rotate(-5deg);animation-delay:-8s;background:linear-gradient(180deg,rgba(255,204,132,0.19) 0%,rgba(232,124,62,0.06) 48%,transparent 86%)"></i>
      </div>
      <!-- Слой 1: асимметричные дальние горные хребты, шпили и дымящийся вулкан -->
      <svg class="l-svg l-1" viewBox="0 0 360 260" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
        <g class="l-smoke" opacity="0.24">
          <path class="l-smoke-wisp" fill="#F29E62" d="M271,86 Q274,72 287,64 Q297,59 306,63 Q317,50 336,48 Q352,47 360,54 L360,64 Q342,67 325,67 Q309,75 292,79 Q281,82 276,89 Z"/>
          <path class="l-smoke-wisp" style="animation-delay:-4s" fill="#FFBE86" opacity="0.55" d="M274,85 Q282,70 298,66 Q312,62 328,56 Q316,70 298,74 Q285,78 277,87 Z"/>
        </g>
        <path fill="#663727" opacity="0.60" d="M0,260 L0,146 Q18,136 32,144 L52,126 L68,140 Q94,148 118,134 L142,114 L158,130 Q186,142 212,128 L234,128 L266,84 L276,88 L286,84 L318,128 L338,118 L360,130 L360,260 Z"/>
        <ellipse cx="276" cy="86" rx="9" ry="2.2" fill="#FFA45B" opacity="0.62"/>
      </svg>
      <div class="l-haze" style="top:92px;height:98px;background:linear-gradient(180deg,rgba(235,138,76,0) 0%,rgba(235,138,76,0.14) 28%,rgba(235,138,76,0.28) 54%,rgba(92,48,34,0) 100%)"></div>
      <!-- Далёкие динозавры (завропод над чащей + парящие птерозавры) -->
      <div class="l-fauna">
        <div class="l-sauro" style="left:66px;top:116px">${sauropodSvg('#522B1E', 0.64, 0.84)}</div>
        <div class="l-ptero" style="left:162px;top:92px">${pterosaurSvg('#5E3122', 0.62, 36)}</div>
        <div class="l-ptero" style="left:204px;top:106px;animation-delay:-11s">${pterosaurSvg('#522A1D', 0.50, 26)}</div>
      </div>
      <!-- Слой 2: вулканические предгорья и высокие араукарии -->
      <svg class="l-svg l-2" viewBox="0 0 360 260" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
        <path fill="#472318" opacity="0.84" d="M0,260 L0,164 Q26,150 56,162 L78,154 L96,166 Q132,174 168,156 Q204,140 238,158 L268,144 L296,158 Q328,150 360,158 L360,260 Z"/>
        ${toPaths([...araucariaPaths(42, 160, 56, -2), ...araucariaPaths(158, 162, 48, 2), ...araucariaPaths(232, 158, 42, -1), ...araucariaPaths(328, 156, 52, 2)], '#472318', 0.84)}
      </svg>
      <div class="l-haze" style="top:132px;height:84px;background:linear-gradient(180deg,rgba(208,114,58,0) 0%,rgba(208,114,58,0.12) 28%,rgba(208,114,58,0.24) 56%,rgba(45,22,15,0) 100%)"></div>
      <!-- Слой 3: средний хребет, каменная арка, саговники и заросли папоротников -->
      <svg class="l-svg l-3" viewBox="0 0 360 260" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
        <path fill="#311810" opacity="0.96" fill-rule="evenodd" d="
          M0,260 L0,178 Q34,164 72,178 Q118,194 166,184 Q208,176 244,162 Q278,148 312,164 L360,174 L360,260 Z
          M252,188 Q266,164 286,166 Q300,168 304,188 Q284,184 264,186 Z
        "/>
        ${toPaths([...cycadPaths(26, 174, 40, 4), ...cycadPaths(314, 168, 38, -5), fernBushPaths(108, 186, 0.72), fernBushPaths(196, 182, 0.68)], '#311810', 0.96)}
      </svg>
      <!-- Слой 4: ближний уступ с колышущимися вайями папоротника -->
      <svg class="l-svg l-4" viewBox="0 0 360 260" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
        <path fill="#21100A" d="M0,260 L0,192 Q42,182 88,202 Q136,220 180,218 Q228,216 276,198 Q318,182 360,190 L360,260 Z"/>
        <g fill="#21100A" class="frond-sway">
          <path d="${fernBushPaths(44, 198, 1.08)} ${fernFrondPath(14, 194, 42, -56, 0.24, 6)}"/>
        </g>
        <g fill="#21100A" class="frond-sway alt">
          <path d="${fernBushPaths(318, 194, 1.04)} ${fernFrondPath(344, 192, 40, -124, -0.22, 6)}"/>
        </g>
      </svg>
      <!-- Слой 5: передний тёмный край джунглей -->
      <svg class="l-svg l-5" viewBox="0 0 360 260" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
        <path fill="#140A06" d="M0,260 L0,214 Q26,208 58,224 Q102,240 154,242 L208,242 Q262,240 304,222 Q334,208 360,214 L360,260 Z"/>
        <path fill="#140A06" d="${fernBushPaths(24, 224, 0.92, 0.9)} ${fernBushPaths(336, 224, 0.92, 0.9)} ${fernFrondPath(86, 234, 26, -72, 0.2, 5)} ${fernFrondPath(276, 234, 26, -108, -0.2, 5)}"/>
      </svg>
      ${motes}
    `;
  }

  if (dir.id === 'dir2') {
    const motes = motesHtml([
      { x: 14, y: 28, s: 2.2, c: '#F8C4AD', o: 0.50, dx: 12, dy: -8, dur: 11 },
      { x: 28, y: 52, s: 2.6, c: '#FFAE88', o: 0.48, dx: 14, dy: -10, dur: 13 },
      { x: 42, y: 22, s: 1.8, c: '#FFE0CD', o: 0.42, dx: -10, dy: -8, dur: 12 },
      { x: 56, y: 38, s: 2.2, c: '#F6B89E', o: 0.52, dx: 10, dy: -12, dur: 10 },
      { x: 64, y: 60, s: 2.0, c: '#FFBE96', o: 0.44, dx: 12, dy: -10, dur: 14 },
      { x: 78, y: 26, s: 2.4, c: '#F8C4AD', o: 0.50, dx: -12, dy: -9, dur: 11.5 },
      { x: 88, y: 48, s: 2.0, c: '#E8A49A', o: 0.45, dx: 8, dy: -12, dur: 12.5 },
      { x: 20, y: 66, s: 1.8, c: '#FFD3B8', o: 0.40, dx: 9, dy: -9, dur: 13.5 },
      { x: 49, y: 72, s: 2.4, c: '#F8B898', o: 0.42, dx: -8, dy: -11, dur: 11 },
      { x: 72, y: 76, s: 1.8, c: '#FFE0CD', o: 0.38, dx: 10, dy: -8, dur: 12 },
    ]);

    return `
      <div class="l-surface" style="background:radial-gradient(68% 84% at 52% 18%, rgba(246,162,126,0.46), rgba(164,84,108,0.22) 52%, transparent 82%), linear-gradient(180deg, rgba(212,118,108,0.20) 0%, rgba(88,46,82,0.08) 60%, transparent 100%);"></div>
      <div class="l-rays">
        <i style="left:14%;width:12%;transform:rotate(14deg);background:linear-gradient(180deg,rgba(246,178,144,0.26) 0%,rgba(196,104,106,0.09) 54%,transparent 92%)"></i>
        <i style="left:36%;width:14%;transform:rotate(6deg);animation-delay:-4s;background:linear-gradient(180deg,rgba(255,192,154,0.30) 0%,rgba(204,114,108,0.10) 54%,transparent 92%)"></i>
        <i style="left:56%;width:11%;transform:rotate(-2deg);animation-delay:-7s;background:linear-gradient(180deg,rgba(246,178,144,0.25) 0%,rgba(196,104,106,0.08) 52%,transparent 90%)"></i>
        <i style="left:74%;width:13%;transform:rotate(-10deg);animation-delay:-2s;background:linear-gradient(180deg,rgba(246,178,144,0.22) 0%,rgba(196,104,106,0.07) 48%,transparent 88%)"></i>
      </div>
      <!-- Закатное солнце за каньоном -->
      <svg class="l-svg" viewBox="0 0 360 260" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="186" cy="128" r="34" fill="#F6B28E" opacity="0.24"/>
        <circle cx="186" cy="128" r="22" fill="#FFD1B0" opacity="0.22"/>
      </svg>
      <!-- Слой 1: дальние столовые горы и шпили каньона -->
      <svg class="l-svg l-1" viewBox="0 0 360 260" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
        <path fill="#52334D" opacity="0.60" d="M0,260 L0,148 L22,148 L36,118 L112,118 L128,150 L158,150 L166,126 L176,126 L184,148 L216,148 L230,124 L276,124 L292,152 L316,152 L330,114 L360,114 L360,260 Z"/>
      </svg>
      <div class="l-haze" style="top:96px;height:94px;background:linear-gradient(180deg,rgba(222,142,126,0) 0%,rgba(222,142,126,0.14) 28%,rgba(222,142,126,0.28) 54%,rgba(78,49,74,0) 100%)"></div>
      <!-- Далёкие динозавры: стадо завроподов на плато + птерозавр на фоне заката -->
      <div class="l-fauna">
        <div class="l-sauro" style="left:36px;top:82px">${sauropodSvg('#492D45', 0.66, 0.78)}</div>
        <div class="l-sauro" style="left:66px;top:96px;animation-delay:-12s">${sauropodSvg('#492D45', 0.54, 0.50)}</div>
        <div class="l-ptero" style="left:192px;top:96px">${pterosaurSvg('#5A3852', 0.62, 34)}</div>
      </div>
      <!-- Слой 2: ступенчатые утёсы, природная каменная арка и араукарии -->
      <svg class="l-svg l-2" viewBox="0 0 360 260" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
        <path fill="#382238" opacity="0.86" fill-rule="evenodd" d="
          M0,260 L0,164 L32,164 L48,142 Q82,122 118,142 L134,166 L176,170 L188,146 L204,146 L216,172
          L256,166 L278,136 L332,136 L348,158 L360,158 L360,260 Z
          M62,174 Q74,142 96,144 Q112,146 116,174 Q96,168 74,170 Z
        "/>
        ${toPaths([...araucariaPaths(296, 138, 48, 1), ...araucariaPaths(326, 138, 36, -1), ...araucariaPaths(26, 164, 38, -2)], '#382238', 0.86)}
      </svg>
      <div class="l-haze" style="top:134px;height:82px;background:linear-gradient(180deg,rgba(190,114,118,0) 0%,rgba(190,114,118,0.12) 28%,rgba(190,114,118,0.24) 54%,rgba(40,24,42,0) 100%)"></div>
      <!-- Слой 3: средний склон каньона, саговники и кусты папоротника -->
      <svg class="l-svg l-3" viewBox="0 0 360 260" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
        <path fill="#26172A" opacity="0.96" d="M0,260 L0,182 L44,174 L68,188 Q122,202 182,194 Q242,186 286,172 L322,168 L360,178 L360,260 Z"/>
        ${toPaths([...cycadPaths(46, 178, 34, 3), ...cycadPaths(304, 172, 36, -4), fernBushPaths(134, 194, 0.62), fernBushPaths(242, 184, 0.66)], '#26172A', 0.96)}
      </svg>
      <!-- Слой 4: ближний уступ каньона с колышущимися растениями -->
      <svg class="l-svg l-4" viewBox="0 0 360 260" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
        <path fill="#19101E" d="M0,260 L0,198 L36,192 Q86,214 148,220 L214,220 Q276,212 324,190 L360,196 L360,260 Z"/>
        <g fill="#19101E" class="frond-sway">
          <path d="${fernBushPaths(36, 198, 0.92)}"/>
        </g>
        <g fill="#19101E" class="frond-sway alt">
          <path d="${fernBushPaths(324, 194, 0.96)}"/>
        </g>
      </svg>
      <!-- Слой 5: передний край скал -->
      <svg class="l-svg l-5" viewBox="0 0 360 260" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
        <path fill="#100A14" d="M0,260 L0,218 L28,222 Q74,240 132,244 L228,244 Q288,240 332,220 L360,216 L360,260 Z"/>
        <path fill="#100A14" d="${fernBushPaths(22, 224, 0.82, 0.9)} ${fernBushPaths(338, 222, 0.82, 0.9)}"/>
      </svg>
      ${motes}
    `;
  }

  // dir3: Тёмный папоротник
  const motes = motesHtml([
    { x: 14, y: 34, s: 2.6, c: '#A6F0C8', o: 0.62, dx: 10, dy: -14, dur: 9 },
    { x: 24, y: 58, s: 2.0, c: '#D4FFB8', o: 0.54, dx: -8, dy: -12, dur: 11 },
    { x: 36, y: 24, s: 2.4, c: '#9AE8BE', o: 0.50, dx: 12, dy: -10, dur: 12 },
    { x: 48, y: 46, s: 3.0, c: '#DCFFC2', o: 0.66, dx: 8, dy: -16, dur: 8.5 },
    { x: 58, y: 29, s: 2.0, c: '#A6F0C8', o: 0.48, dx: -10, dy: -13, dur: 13 },
    { x: 68, y: 52, s: 2.6, c: '#B8F6CE', o: 0.58, dx: 11, dy: -15, dur: 10 },
    { x: 78, y: 22, s: 2.2, c: '#D4FFB8', o: 0.52, dx: -9, dy: -11, dur: 11.5 },
    { x: 86, y: 44, s: 2.8, c: '#A6F0C8', o: 0.60, dx: 9, dy: -14, dur: 9.5 },
    { x: 18, y: 74, s: 2.2, c: '#C6FABD', o: 0.46, dx: 7, dy: -10, dur: 12 },
    { x: 42, y: 68, s: 2.0, c: '#A6F0C8', o: 0.45, dx: 10, dy: -12, dur: 13.5 },
    { x: 64, y: 72, s: 2.4, c: '#DCFFC2', o: 0.50, dx: -8, dy: -14, dur: 10.5 },
    { x: 92, y: 62, s: 2.0, c: '#9AE8BE', o: 0.44, dx: -7, dy: -12, dur: 12.5 },
  ]);

  return `
    <div class="l-surface" style="background:radial-gradient(66% 84% at 48% 0%, rgba(142,226,180,0.36), rgba(50,134,102,0.18) 54%, transparent 82%), linear-gradient(180deg, rgba(130,214,170,0.22) 0%, rgba(30,86,66,0.08) 60%, transparent 100%);"></div>
    <div class="l-rays">
      <i style="left:6%;width:14%;transform:rotate(17deg);background:linear-gradient(180deg,rgba(176,242,204,0.32) 0%,rgba(92,188,146,0.11) 56%,transparent 94%)"></i>
      <i style="left:28%;width:10%;transform:rotate(13deg);animation-delay:-3.5s;background:linear-gradient(180deg,rgba(176,242,204,0.26) 0%,rgba(92,188,146,0.09) 54%,transparent 92%)"></i>
      <i style="left:46%;width:16%;transform:rotate(9deg);animation-delay:-6s;background:linear-gradient(180deg,rgba(176,242,204,0.28) 0%,rgba(92,188,146,0.10) 56%,transparent 94%)"></i>
      <i style="left:68%;width:11%;transform:rotate(4deg);animation-delay:-2s;background:linear-gradient(180deg,rgba(176,242,204,0.24) 0%,rgba(92,188,146,0.08) 52%,transparent 90%)"></i>
      <i style="left:84%;width:12%;transform:rotate(-2deg);animation-delay:-8s;background:linear-gradient(180deg,rgba(176,242,204,0.20) 0%,rgba(92,188,146,0.07) 48%,transparent 88%)"></i>
    </div>
    <!-- Слой 1: асимметричные туманные карстовые пики, шпили и дальний хребет -->
    <svg class="l-svg l-1" viewBox="0 0 360 260" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
      <path fill="#2F735D" opacity="0.60" d="M0,260 L0,144 L16,134 Q36,144 54,136 L76,108 L86,86 L95,114 L112,138 Q134,148 156,126 L172,102 L188,128 Q214,146 242,130 L264,114 L286,138 Q308,144 324,110 L338,132 L360,126 L360,260 Z"/>
    </svg>
    <div class="l-haze" style="top:92px;height:98px;background:linear-gradient(180deg,rgba(128,214,168,0) 0%,rgba(128,214,168,0.14) 28%,rgba(128,214,168,0.28) 52%,rgba(44,108,88,0) 100%)"></div>
    <!-- Далёкие динозавры: завропод в туманной долине + парящие птерозавры в лучах -->
    <div class="l-fauna">
      <div class="l-sauro" style="left:112px;top:114px">${sauropodSvg('#255B4A', 0.64, 0.80)}</div>
      <div class="l-ptero" style="left:212px;top:92px">${pterosaurSvg('#2D6E59', 0.66, 40)}</div>
      <div class="l-ptero" style="left:172px;top:108px;animation-delay:-9s">${pterosaurSvg('#27624F', 0.50, 26)}</div>
    </div>
    <!-- Слой 2: лесной ущельный гребень, древовидные папоротники и араукарии -->
    <svg class="l-svg l-2" viewBox="0 0 360 260" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
      <path fill="#1E4D3E" opacity="0.86" d="M0,260 L0,162 Q38,146 76,162 Q124,178 176,164 Q226,152 272,140 L314,158 L360,150 L360,260 Z"/>
      ${toPaths([...araucariaPaths(52, 156, 54, -2), ...cycadPaths(98, 168, 38, 4), ...cycadPaths(268, 148, 42, -4), ...araucariaPaths(328, 154, 50, 2)], '#1E4D3E', 0.86)}
    </svg>
    <div class="l-haze" style="top:134px;height:82px;background:linear-gradient(180deg,rgba(98,194,148,0) 0%,rgba(98,194,148,0.12) 28%,rgba(98,194,148,0.24) 54%,rgba(19,52,41,0) 100%)"></div>
    <!-- Слой 3: средний мшистый утёс с каменной аркой и папоротниковой чащей -->
    <svg class="l-svg l-3" viewBox="0 0 360 260" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
      <path fill="#13352A" opacity="0.96" fill-rule="evenodd" d="
        M0,260 L0,178 L34,162 Q70,148 106,174 Q152,198 202,188 Q254,176 302,162 L360,172 L360,260 Z
        M42,188 Q54,162 76,164 Q90,166 94,188 Q74,184 54,186 Z
      "/>
      ${toPaths([fernBushPaths(136, 188, 0.78), fernBushPaths(228, 184, 0.76), ...cycadPaths(308, 166, 38, -5)], '#13352A', 0.96)}
    </svg>
    <!-- Слой 4: ближний склон с колышущимися вайями -->
    <svg class="l-svg l-4" viewBox="0 0 360 260" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
      <path fill="#0C231B" d="M0,260 L0,192 Q46,184 96,204 Q146,222 192,218 Q242,214 288,196 Q326,182 360,190 L360,260 Z"/>
      <g fill="#0C231B" class="frond-sway">
        <path d="${fernBushPaths(42, 198, 1.12)} ${fernFrondPath(14, 194, 44, -56, 0.24, 6)}"/>
      </g>
      <g fill="#0C231B" class="frond-sway alt">
        <path d="${fernBushPaths(320, 192, 1.08)} ${fernFrondPath(346, 190, 42, -124, -0.22, 6)}"/>
      </g>
    </svg>
    <!-- Слой 5: тёмная лесная рама переднего плана -->
    <svg class="l-svg l-5" viewBox="0 0 360 260" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
      <path fill="#071510" d="M0,260 L0,214 Q28,208 62,226 Q106,242 156,244 L208,244 Q260,242 302,222 Q334,208 360,214 L360,260 Z"/>
      <path fill="#071510" d="${fernBushPaths(24, 224, 0.96, 0.9)} ${fernBushPaths(336, 224, 0.96, 0.9)} ${fernFrondPath(92, 236, 28, -74, 0.2, 5)} ${fernFrondPath(272, 236, 28, -106, -0.2, 5)}"/>
    </svg>
    ${motes}
  `;
}

/** Полная фоновая сцена для экрана 360×640 (верхняя плашка + боковое/нижнее обрамление вокруг поля). */
function sceneHtml(dir: DirectionSpec): string {
  const frameColors =
    dir.id === 'dir1'
      ? { side: '#140A06', kelp: '#23120B', calm: 'linear-gradient(180deg, rgba(20,10,6,0) 0%, rgba(16,9,6,0.44) 22%, rgba(12,7,4,0.50) 80%, rgba(10,6,4,0) 100%)' }
      : dir.id === 'dir2'
        ? { side: '#100A14', kelp: '#1D1224', calm: 'linear-gradient(180deg, rgba(16,10,20,0) 0%, rgba(15,10,20,0.42) 22%, rgba(12,8,16,0.50) 80%, rgba(10,7,14,0) 100%)' }
        : { side: '#071510', kelp: '#0F2A20', calm: 'linear-gradient(180deg, rgba(7,21,16,0) 0%, rgba(7,19,14,0.42) 22%, rgba(6,16,12,0.50) 80%, rgba(5,14,10,0) 100%)' };

  return `
    <div class="scene-layer">${sceneTopHtml(dir)}</div>
    <div class="l-field-calm" style="background:${frameColors.calm}"></div>
    <svg class="l-side l-side-left" viewBox="0 0 44 444" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
      <path fill="${frameColors.side}" d="M0,0 L10,12 Q18,38 12,76 Q6,118 11,164 Q14,212 7,260 Q12,308 8,354 Q16,396 36,428 L44,444 L0,444 Z"/>
      <path fill="${frameColors.kelp}" d="${fernFrondPath(4, 96, 36, -42, 0.24, 5)} ${fernFrondPath(5, 290, 38, -36, 0.22, 5)}"/>
    </svg>
    <svg class="l-side l-side-right" viewBox="0 0 44 444" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
      <path fill="${frameColors.side}" d="M44,0 L34,12 Q26,38 32,76 Q38,118 33,164 Q30,212 37,260 Q32,308 36,354 Q28,396 8,428 L0,444 L44,444 Z"/>
      <path fill="${frameColors.kelp}" d="${fernFrondPath(40, 108, 36, -138, -0.24, 5)} ${fernFrondPath(39, 302, 38, -144, -0.22, 5)}"/>
    </svg>
    <svg class="l-bottom-frame" viewBox="0 0 360 150" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
      <path fill="${frameColors.side}" d="M0,150 L0,44 L22,36 L44,64 L78,86 L124,104 L180,110 L236,104 L282,86 L316,64 L338,36 L360,44 L360,150 Z"/>
      <path fill="${frameColors.kelp}" d="${fernBushPaths(26, 62, 0.72)} ${fernBushPaths(334, 62, 0.72)}"/>
    </svg>
  `;
}

/** Отрисовка открытого/закрытого/стенного тайла суши. */
function drawLandTile(
  ctx: CanvasRenderingContext2D,
  kind: 'open' | 'closed' | 'wall',
  pal: TilePal,
  px: number,
  py: number,
  c: number,
  seed: number,
  wallMask = 0,
): void {
  if (kind === 'open') {
    ctx.fillStyle = pal.open;
    ctx.fillRect(px, py, c + 0.5, c + 0.5);
    ctx.strokeStyle = rgba(pal.line, 0.34);
    ctx.lineWidth = Math.max(1, c * 0.024);
    ctx.strokeRect(px + 0.5, py + 0.5, c - 1, c - 1);
    // Деликатный штрих почвы на части клеток — без визуального шума под цифрами.
    if (seed % 3 === 0) {
      ctx.fillStyle = rgba(pal.closed, 0.10);
      ctx.beginPath();
      ctx.arc(px + c * 0.28, py + c * 0.32, Math.max(1, c * 0.036), 0, Math.PI * 2);
      ctx.arc(px + c * 0.72, py + c * 0.70, Math.max(0.9, c * 0.026), 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }

  if (kind === 'closed') {
    const gap = Math.max(1.4, c * 0.048);
    const ox = px + gap;
    const oy = py + gap;
    const w = c - gap * 2;
    const r = w * 0.18;
    const base = seed % 2 === 0 ? pal.closed : pal.closed2;

    // Фаска плиты земли (как одобренный стиль плитки, только земная фактура).
    ctx.fillStyle = mix(base, '#0A0806', 0.36);
    roundRectPath(ctx, ox, oy, w, w, r);
    ctx.fill();

    ctx.fillStyle = base;
    roundRectPath(ctx, ox, oy, w, w * 0.91, r);
    ctx.fill();

    // Тёплый верхний край-скос.
    ctx.fillStyle = mix(base, '#FFFFFF', 0.11);
    roundRectPath(ctx, ox + w * 0.08, oy + w * 0.07, w * 0.84, w * 0.22, r * 0.6);
    ctx.fill();

    // Мелкие камешки / вкрапления породы.
    ctx.fillStyle = rgba(mix(base, '#000000', 0.45), 0.24);
    for (let k = 0; k < 3; k++) {
      const kx = ox + w * (0.24 + ((k * 31 + seed * 19) % 52) / 100);
      const ky = oy + w * (0.34 + ((k * 47 + seed * 23) % 44) / 100);
      ctx.beginPath();
      ctx.arc(kx, ky, Math.max(0.9, w * (k === 0 ? 0.036 : 0.024)), 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }

  // Препятствие / стена: связанные валуны / корни / каменные глыбы.
  ctx.fillStyle = mix(pal.bg, '#040404', 0.42);
  ctx.fillRect(px, py, c + 0.5, c + 0.5);
  const mX = px + c * 0.5;
  const mY = py + c * 0.5;
  const n = (wallMask & 1) !== 0;
  const e = (wallMask & 2) !== 0;
  const s = (wallMask & 4) !== 0;
  const w = (wallMask & 8) !== 0;

  const strokeBranches = (width: number, color: string) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(mX, mY);
    ctx.lineTo(mX + 0.01, mY);
    if (n) { ctx.moveTo(mX, mY); ctx.lineTo(mX, py); }
    if (e) { ctx.moveTo(mX, mY); ctx.lineTo(px + c, mY); }
    if (s) { ctx.moveTo(mX, mY); ctx.lineTo(mX, py + c); }
    if (w) { ctx.moveTo(mX, mY); ctx.lineTo(px, mY); }
    ctx.stroke();
  };

  strokeBranches(c * 0.80, mix(pal.wall, '#080808', 0.48));
  strokeBranches(c * 0.58, pal.wall);
  // Органические валуны/корни вдоль рёбер, чтобы преграда читалась как природный рельеф, а не пилюля.
  const lobe = (lx: number, ly: number, lr: number, col: string) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(px + c * lx, py + c * ly, c * lr, 0, Math.PI * 2);
    ctx.fill();
  };
  const darkRock = mix(pal.wall, '#080808', 0.36);
  const hiRock = mix(pal.wall, '#FFFFFF', 0.16);
  if (n) { lobe(0.28, 0.22, 0.14, darkRock); lobe(0.70, 0.18, 0.12, pal.wall); }
  if (e) { lobe(0.80, 0.28, 0.13, pal.wall); lobe(0.82, 0.72, 0.12, darkRock); }
  if (s) { lobe(0.32, 0.80, 0.13, pal.wall); lobe(0.68, 0.76, 0.14, darkRock); }
  if (w) { lobe(0.20, 0.32, 0.13, darkRock); lobe(0.24, 0.70, 0.12, pal.wall); }
  lobe(0.46, 0.54, 0.24, darkRock);
  lobe(0.50, 0.48, 0.23, pal.wall);
  lobe(0.42, 0.42, 0.12, hiRock);
  lobe(0.64, 0.56, 0.11, pal.wallAccent);
}

/**
 * Мина «Яйцо-ловушка» (ТОЛЬКО вскрытое состояние: по STYLE.md на закрытых клетках никогда не бывает намёков).
 * Овал яйца + острые коралловые формы (#FF6B5E).
 */
function drawTrapEgg(
  ctx: CanvasRenderingContext2D,
  dir: DirId,
  cx: number,
  cy: number,
  c: number,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const rx = c * 0.27;
  const ry = c * 0.36;
  ctx.fillStyle = 'rgba(0,0,0,0.36)';
  ctx.beginPath();
  ctx.ellipse(0, ry * 0.88, rx * 1.05, ry * 0.28, 0, 0, Math.PI * 2);
  ctx.fill();

  if (dir === 'dir1') {
    ctx.fillStyle = '#3B1E1B';
    ctx.strokeStyle = DANGER_CORAL;
    ctx.lineWidth = Math.max(1.8, c * 0.052);
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Глубокий разлом-пасть + крупные коралловые клыки.
    ctx.fillStyle = '#18080A';
    ctx.beginPath();
    ctx.ellipse(0, -c * 0.02, rx * 0.86, ry * 0.36, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = DANGER_CORAL;
    for (const tx of [-0.46, 0, 0.46]) {
      ctx.beginPath();
      ctx.moveTo(rx * (tx - 0.19), -c * 0.13);
      ctx.lineTo(rx * tx, c * 0.07);
      ctx.lineTo(rx * (tx + 0.19), -c * 0.13);
      ctx.closePath();
      ctx.fill();
    }
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(sx * rx * 0.38, c * 0.03, c * 0.052, c * 0.024, sx * -0.22, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (dir === 'dir2') {
    // Вытянутое яйцо, расколотое по диагонали как капкан.
    ctx.fillStyle = '#311A24';
    ctx.strokeStyle = DANGER_CORAL;
    ctx.lineWidth = Math.max(1.6, c * 0.048);
    ctx.beginPath();
    ctx.ellipse(0, c * 0.07, rx * 0.98, ry * 0.72, 0, 0, Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.save();
    ctx.translate(0, -c * 0.09);
    ctx.rotate(-0.16);
    ctx.beginPath();
    ctx.ellipse(0, 0, rx * 0.92, ry * 0.68, 0, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = DANGER_CORAL;
    for (const xOff of [-0.55, -0.18, 0.18, 0.55]) {
      ctx.beginPath();
      ctx.moveTo(rx * (xOff - 0.14), c * 0.07);
      ctx.lineTo(rx * xOff, -c * 0.12);
      ctx.lineTo(rx * (xOff + 0.14), c * 0.07);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    // Dir 3: вытянутое стручок-яйцо с откинутой верхушкой и острыми коралловыми шипами из трещины.
    ctx.fillStyle = DANGER_CORAL;
    for (const [ang, len] of [
      [-0.75, 0.40],
      [-0.28, 0.44],
      [0.28, 0.44],
      [0.75, 0.40],
    ] as const) {
      ctx.save();
      ctx.translate(0, -c * 0.08);
      ctx.rotate(ang);
      ctx.beginPath();
      ctx.moveTo(-c * 0.065, 0);
      ctx.lineTo(0, -c * len);
      ctx.lineTo(c * 0.065, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#2B191B';
    ctx.strokeStyle = DANGER_CORAL;
    ctx.lineWidth = Math.max(1.6, c * 0.048);
    ctx.beginPath();
    ctx.ellipse(0, c * 0.05, rx * 0.96, ry * 0.84, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = DANGER_CORAL;
    ctx.beginPath();
    ctx.ellipse(0, -c * 0.05, rx * 0.52, ry * 0.24, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

interface LegGeom {
  sx: number;
  sy: number;
  kx: number;
  ky: number;
  fx: number;
  fy: number;
  rLeg: number;
  rFoot: number;
  nx: number;
  ny: number;
  tx: number;
  ty: number;
}

function buildLizardLegs(sp: SpinePt[], totalLen: number, c: number, stepPhase: number): LegGeom[] {
  const legs: LegGeom[] = [];
  const pairs: [number, boolean][] = [
    [0.21, true],
    [0.67, false],
  ];
  for (const [u, isFront] of pairs) {
    const p = spineAt(sp, totalLen, u);
    // Вектор вперёд к голове: (-p.ny, p.nx).
    const tx = -p.ny;
    const ty = p.nx;
    for (const side of [-1, 1] as const) {
      // Диагональная походка ящера: передняя левая + задняя правая шагают вместе.
      const phase = stepPhase + (isFront ? 0 : Math.PI) + (side > 0 ? 0 : Math.PI);
      const stride = Math.sin(phase);
      const lift = Math.max(0, Math.cos(phase));
      const nx = p.nx * side;
      const ny = p.ny * side;

      const hipOff = p.r * 0.55;
      const sx = p.x + nx * hipOff;
      const sy = p.y + ny * hipOff;

      const reachOut = c * (isFront ? 0.34 : 0.36) + lift * c * 0.025;
      const baseFwd = isFront ? c * 0.06 : -c * 0.06;
      const fwd = baseFwd + stride * c * 0.13;

      const kx = sx + nx * reachOut * 0.56 + tx * (fwd * 0.45 + (isFront ? -c * 0.05 : c * 0.05));
      const ky = sy + ny * reachOut * 0.56 + ty * (fwd * 0.45 + (isFront ? -c * 0.05 : c * 0.05));
      const fx = sx + nx * reachOut + tx * fwd;
      const fy = sy + ny * reachOut + ty * fwd;

      legs.push({
        sx,
        sy,
        kx,
        ky,
        fx,
        fy,
        rLeg: Math.max(2.2, c * 0.088),
        rFoot: Math.max(2.6, c * 0.095),
        nx,
        ny,
        tx,
        ty,
      });
    }
  }
  return legs;
}

function drawLegPass(
  ctx: CanvasRenderingContext2D,
  leg: LegGeom,
  color: string,
  extra: number,
  offX = 0,
  offY = 0,
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = (leg.rLeg + extra) * 2;
  ctx.beginPath();
  ctx.moveTo(leg.sx + offX, leg.sy + offY);
  ctx.lineTo(leg.kx + offX, leg.ky + offY);
  ctx.lineTo(leg.fx + offX, leg.fy + offY);
  ctx.stroke();

  // Три округлых мультяшных пальца-подушечки на лапке (без острых когтей).
  const toeR = leg.rFoot * 0.48 + extra * 0.72;
  const dist = leg.rFoot * 0.62;
  const angBase = Math.atan2(leg.fy - leg.ky, leg.fx - leg.kx);
  for (const da of [-0.62, 0, 0.62]) {
    const a = angBase + da;
    ctx.beginPath();
    ctx.arc(leg.fx + offX + Math.cos(a) * dist, leg.fy + offY + Math.sin(a) * dist, toeR, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Герой «Ящер» (6–8 сегментов):
 * Сглаженное тело через buildSpine + tubeUnion (как амёба/рыба в src/evo/view.ts),
 * 4 коротких мультяшных лапки (передняя пара у головы, задняя у хвоста, шагают при движении),
 * единая бесшовная голова и мультяшные глаза с характером.
 */
function drawLizard(
  ctx: CanvasRenderingContext2D,
  dir: DirId,
  spec: DirectionSpec,
  pts: { x: number; y: number }[],
  headAng: number,
  c: number,
  emotion: Emotion = 'normal',
  stepPhase = 0.65,
): void {
  const { sp, totalLen } = buildSpine(
    pts,
    c,
    (u) => {
      if (dir === 'dir2') {
        const main = lerp(c * 0.40, c * 0.14, Math.pow(u, 0.85));
        const tailBulb = u > 0.78 ? Math.sin(((u - 0.78) / 0.22) * Math.PI) * c * 0.06 : 0;
        return main + tailBulb;
      }
      return lerp(c * 0.41, c * 0.12, Math.pow(u, 0.82));
    },
    (u, s) => Math.pow(u, 1.35) * Math.sin(0.8 - (s / c) * 1.15) * c * 0.045,
  );
  if (sp.length < 2) return;

  const outline = mix(spec.bodyCol, '#0B0B0B', 0.56);
  const outExtra = Math.max(1.2, c * 0.04);
  const hasLegs = pts.length > 2;
  const legs = hasLegs ? buildLizardLegs(sp, totalLen, c, stepPhase) : [];
  const legFill = mix(spec.bodyCol, spec.patternCol, 0.14);

  // 1. Тень тела и лапок -> единая тёмная обводка (тело + лапки) -> заливка лапок -> заливка тела + брюшко.
  tubeUnion(ctx, sp, 1.04, rgba(spec.shadowCol, 0.34), 0, 0, c * 0.055);
  for (const leg of legs) drawLegPass(ctx, leg, rgba(spec.shadowCol, 0.32), 0, 0, c * 0.055);

  tubeUnion(ctx, sp, 1.0, outline, outExtra);
  for (const leg of legs) drawLegPass(ctx, leg, outline, outExtra);

  for (const leg of legs) drawLegPass(ctx, leg, legFill, 0);
  tubeUnion(ctx, sp, 1.0, spec.bodyCol);
  tubeUnion(ctx, sp, 0.52, spec.bellyCol);

  // 2. Один простой узор вдоль туловища (по завету STYLE.md).
  if (dir === 'dir1') {
    ctx.fillStyle = spec.patternCol;
    for (let i = 0; i < 6; i++) {
      const p = spineAt(sp, totalLen, 0.20 + i * 0.125);
      const side = i % 2 === 0 ? 0.28 : -0.28;
      ctx.beginPath();
      ctx.arc(p.x + p.nx * p.r * side, p.y + p.ny * p.r * side, Math.max(1.4, p.r * 0.30), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (dir === 'dir2') {
    ctx.strokeStyle = spec.patternCol;
    ctx.lineCap = 'round';
    for (let i = 0; i < 5; i++) {
      const p = spineAt(sp, totalLen, 0.20 + i * 0.145);
      ctx.lineWidth = Math.max(1.6, p.r * 0.34);
      ctx.beginPath();
      ctx.moveTo(p.x - p.nx * p.r * 0.56, p.y - p.ny * p.r * 0.56);
      ctx.lineTo(p.x + p.nx * p.r * 0.56, p.y + p.ny * p.r * 0.56);
      ctx.stroke();
    }
  } else {
    // Dir 3: мягкие поперечные шевроны-пятна + плавный волнистый гребень-полоса по шее (без странных кружков).
    ctx.fillStyle = spec.patternCol;
    for (let i = 0; i < 5; i++) {
      const p = spineAt(sp, totalLen, 0.22 + i * 0.14);
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, Math.max(1.5, p.r * 0.32), Math.max(2.2, p.r * 0.62), Math.atan2(p.ny, p.nx), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = spec.patternCol;
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(2.4, c * 0.13);
    ctx.beginPath();
    for (let u = 0.08; u <= 0.38; u += 0.03) {
      const p = spineAt(sp, totalLen, u);
      const wob = Math.sin(u * 48) * c * 0.025;
      const gx = p.x + p.nx * wob;
      const gy = p.y + p.ny * wob;
      if (u === 0.08) ctx.moveTo(gx, gy);
      else ctx.lineTo(gx, gy);
    }
    ctx.stroke();
  }

  // 3. Бесшовная голова ящера: широкие округлые щёки + чуть вытянутая тупая морда (ящер, не червь и не копьё).
  const h = sp[0];
  ctx.save();
  ctx.translate(h.x, h.y);
  ctx.rotate(headAng);

  const snoutLen = dir === 'dir1' ? c * 0.54 : dir === 'dir3' ? c * 0.50 : c * 0.45;
  const cheekW = dir === 'dir2' ? c * 0.46 : c * 0.44;
  const lw = Math.max(1.2, c * 0.042);

  // Для dir1 — маленький раздвоенный язычок (мгновенный образ ящера!).
  if (dir === 'dir1' && emotion !== 'scared') {
    ctx.strokeStyle = '#C94D5C';
    ctx.lineWidth = Math.max(1.3, c * 0.036);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(c * 0.48, c * 0.04);
    ctx.quadraticCurveTo(c * 0.56, c * 0.07, c * 0.62, c * 0.05);
    ctx.moveTo(c * 0.62, c * 0.05);
    ctx.lineTo(c * 0.67, c * 0.01);
    ctx.moveTo(c * 0.62, c * 0.05);
    ctx.lineTo(c * 0.67, c * 0.10);
    ctx.stroke();
  }

  const drawHeadShape = (extra: number) => {
    ctx.beginPath();
    // Округлые щёки сзади плавно сужаются к тупому носу.
    ctx.moveTo(-c * 0.24 - extra, -cheekW * 0.78 - extra);
    ctx.quadraticCurveTo(c * 0.04, -cheekW - extra, c * 0.26, -cheekW * 0.70 - extra);
    ctx.quadraticCurveTo(snoutLen + extra, -cheekW * 0.42 - extra, snoutLen + extra, 0);
    ctx.quadraticCurveTo(snoutLen + extra, cheekW * 0.42 + extra, c * 0.26, cheekW * 0.70 + extra);
    ctx.quadraticCurveTo(c * 0.04, cheekW + extra, -c * 0.24 - extra, cheekW * 0.78 + extra);
    ctx.quadraticCurveTo(-c * 0.38 - extra, 0, -c * 0.24 - extra, -cheekW * 0.78 - extra);
    ctx.closePath();
  };

  ctx.fillStyle = outline;
  drawHeadShape(lw);
  ctx.fill();

  ctx.fillStyle = spec.headCol;
  drawHeadShape(0);
  ctx.fill();

  // Светлый щиток морды (плоский мультяшный тон).
  ctx.fillStyle = spec.bellyCol;
  ctx.beginPath();
  ctx.ellipse(c * 0.22, 0, snoutLen * 0.46, cheekW * 0.44, 0, 0, Math.PI * 2);
  ctx.fill();

  // Две ноздри на тупой морде.
  ctx.fillStyle = outline;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(snoutLen * 0.80, s * c * 0.11, Math.max(1.1, c * 0.028), 0, Math.PI * 2);
    ctx.fill();
  }

  // Выразительный рот (характер, без детской милой улыбки).
  ctx.strokeStyle = outline;
  ctx.lineWidth = Math.max(1.4, c * 0.042);
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (emotion === 'scared') {
    ctx.fillStyle = '#1E0D10';
    ctx.ellipse(snoutLen * 0.64, c * 0.02, c * 0.075, c * 0.105, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (emotion === 'happy') {
    ctx.moveTo(c * 0.26, -c * 0.12);
    ctx.quadraticCurveTo(snoutLen * 0.78, 0, c * 0.28, c * 0.14);
    ctx.stroke();
    // Забавный клык/зубик в ухмылке.
    ctx.fillStyle = '#F6F7F2';
    ctx.beginPath();
    ctx.moveTo(c * 0.34, c * 0.07);
    ctx.lineTo(c * 0.39, c * 0.14);
    ctx.lineTo(c * 0.29, c * 0.11);
    ctx.closePath();
    ctx.fill();
  } else if (dir === 'dir2') {
    ctx.moveTo(c * 0.28, -c * 0.13);
    ctx.quadraticCurveTo(c * 0.23, 0, c * 0.28, c * 0.13);
    ctx.stroke();
  } else {
    ctx.moveTo(c * 0.28, -c * 0.05);
    ctx.quadraticCurveTo(c * 0.34, c * 0.08, c * 0.26, c * 0.15);
    ctx.stroke();
  }

  // 4. Надглазные дуги + мультяшные глаза с характером.
  for (const s of [-1, 1] as const) {
    const ex = c * 0.12;
    const ey = s * c * 0.23;
    const er = c * (emotion === 'scared' ? 0.15 : 0.13);

    // Округлые надглазные бугры (как у лягушки-сома bramble).
    ctx.fillStyle = outline;
    ctx.beginPath();
    ctx.arc(ex, ey, er * 1.24, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#F6F7F2';
    ctx.beginPath();
    ctx.arc(ex, ey, er, 0, Math.PI * 2);
    ctx.fill();

    const pr = er * (emotion === 'scared' ? 0.34 : 0.50);
    ctx.fillStyle = '#111612';
    ctx.beginPath();
    ctx.arc(ex + er * 0.26, ey, pr, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(ex + er * 0.12, ey - er * 0.24, Math.max(0.9, er * 0.20), 0, Math.PI * 2);
    ctx.fill();

    if (emotion !== 'scared') {
      const lidBias = emotion === 'happy' ? 0.20 : dir === 'dir3' && s === -1 ? 0.18 : 0.44;
      const tilt = dir === 'dir1' ? s * -0.30 : dir === 'dir2' ? s * 0.12 : s * -0.22;
      ctx.save();
      ctx.beginPath();
      ctx.arc(ex, ey, er * 1.05, 0, Math.PI * 2);
      ctx.clip();
      ctx.translate(ex, ey);
      ctx.rotate(tilt);
      ctx.fillStyle = spec.headCol;
      ctx.fillRect(-er * 1.4, -er * 1.3, er * 2.8, er * 1.3 * lidBias + er * 0.45);
      ctx.strokeStyle = outline;
      ctx.lineWidth = Math.max(1.2, c * 0.038);
      ctx.beginPath();
      ctx.moveTo(-er * 1.2, -er * (0.85 - lidBias * 1.1));
      ctx.lineTo(er * 1.2, -er * (0.85 - lidBias * 1.1));
      ctx.stroke();
      ctx.restore();
    }
  }

  ctx.restore();
}

// Игровой макет поля 9×9 (Minesweeper-согласованный: цифры 1, 2, 3, 4 точные).
// '.' — открыто, '#' — закрыто, 'W' — стена, 'M' — тихая мина под закрытой клеткой (никаких намёков!),
// 'E' — вскрытое яйцо-ловушка.
const GRID: string[] = [
  '###WW####',
  '#M...MMM#',
  '#.......#',
  'W......E#',
  'WW......#',
  '#.....M##',
  '#......##',
  '#M...M.##',
  '###WW####',
];

const isMineCh = (ch: string) => ch === 'M' || ch === 'E';

function cellCh(x: number, y: number): string {
  if (y < 0 || y >= 9 || x < 0 || x >= 9) return '#';
  return GRID[y][x];
}

function mineCountAt(x: number, y: number): number {
  let n = 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      if (isMineCh(cellCh(x + dx, y + dy))) n++;
    }
  }
  return n;
}

// Ящер из 7 сегментов (голова в (4,2) смотрит вправо на цифры).
const LIZARD_CELLS = [
  { x: 4, y: 2 },
  { x: 3, y: 2 },
  { x: 3, y: 3 },
  { x: 3, y: 4 },
  { x: 2, y: 4 },
  { x: 2, y: 5 },
  { x: 1, y: 5 },
];

function drawPlayfield9x9(canvas: HTMLCanvasElement, dir: DirectionSpec, stepPhase = 0.65): void {
  const W = 342;
  const H = 368;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (canvas.width !== Math.round(W * dpr)) {
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
  }
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const pal = dir.biomes[0].pal;
  const c = W / 9; // 38px на клетку (~масштаб 360×640)
  const offY = (H - c * 9) / 2;

  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, W, H);

  const nums: { x: number; y: number; n: number }[] = [];
  const occ = new Set(LIZARD_CELLS.map((p) => `${p.x},${p.y}`));

  for (let y = 0; y < 9; y++) {
    for (let x = 0; x < 9; x++) {
      const ch = cellCh(x, y);
      const px = x * c;
      const py = offY + y * c;
      const seed = x * 13 + y * 29;

      if (ch === 'W') {
        let mask = 0;
        if (cellCh(x, y - 1) === 'W') mask |= 1;
        if (cellCh(x + 1, y) === 'W') mask |= 2;
        if (cellCh(x, y + 1) === 'W') mask |= 4;
        if (cellCh(x - 1, y) === 'W') mask |= 8;
        drawLandTile(ctx, 'wall', pal, px, py, c, seed, mask);
        continue;
      }

      if (ch === '#' || ch === 'M') {
        drawLandTile(ctx, 'closed', pal, px, py, c, seed);
        continue;
      }

      // Открытая земля (для '.' и для 'E' под вскрытой миной).
      drawLandTile(ctx, 'open', pal, px, py, c, seed);
      if (ch === 'E') {
        drawTrapEgg(ctx, dir.id, px + c * 0.5, py + c * 0.5, c);
        continue;
      }

      const n = mineCountAt(x, y);
      if (n > 0 && !occ.has(`${x},${y}`)) {
        nums.push({ x: px + c * 0.5, y: py + c * 0.5 + 1, n });
      }
    }
  }

  // Герой «Ящер» (7 сегментов + 4 шагающих лапки).
  const pts = LIZARD_CELLS.map((p) => ({ x: (p.x + 0.5) * c, y: offY + (p.y + 0.5) * c }));
  drawLizard(ctx, dir.id, dir, pts, 0, c, 'normal', stepPhase);

  // Цифры 1–4 шрифтом Unbounded.
  const fs = Math.round(c * 0.50);
  ctx.font = `700 ${fs}px "Unbounded", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const item of nums) {
    ctx.fillStyle = NUM_COLORS[item.n] ?? '#E8E8E8';
    ctx.fillText(String(item.n), item.x, item.y);
  }
}

function drawSpecimenStrip(canvas: HTMLCanvasElement, dir: DirectionSpec, stepPhase = 0.65): void {
  const W = 340;
  const H = 104;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (canvas.width !== Math.round(W * dpr)) {
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
  }
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const pal = dir.biomes[0].pal;
  ctx.fillStyle = pal.open;
  ctx.fillRect(0, 0, W, H);

  // Разделитель между ящером и вскрытым яйцом-ловушкой.
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(234, 8);
  ctx.lineTo(234, H - 8);
  ctx.stroke();

  // Мини-ящер (7 сегментов в S-изгибе + лапки).
  const c = 38;
  const pts = [
    { x: 192, y: 42 },
    { x: 162, y: 42 },
    { x: 134, y: 50 },
    { x: 108, y: 62 },
    { x: 80, y: 66 },
    { x: 52, y: 56 },
    { x: 28, y: 42 },
  ];
  drawLizard(ctx, dir.id, dir, pts, 0, c, 'happy', stepPhase);

  // Вскрытое яйцо-ловушка (без намёка на закрытой плите).
  const cellS = 54;
  drawLandTile(ctx, 'open', pal, 260, 16, cellS, 2);
  drawTrapEgg(ctx, dir.id, 260 + cellS / 2, 16 + cellS / 2, cellS);

  ctx.fillStyle = 'rgba(240,242,246,0.74)';
  ctx.font = '600 10px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Яйцо (вскрыто)', 287, 88);
}

function drawBiomePreview(canvas: HTMLCanvasElement, pal: TilePal): void {
  const W = 74;
  const H = 48;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const c = 24;
  const layout = [
    ['open', 'open', 'closed'],
    ['open', 'wall', 'closed'],
  ] as const;
  for (let y = 0; y < 2; y++) {
    for (let x = 0; x < 3; x++) {
      const k = layout[y][x];
      drawLandTile(ctx, k, pal, x * c, y * c, c, x * 7 + y * 13, 0);
    }
  }
  ctx.font = '700 12px "Unbounded", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = NUM_COLORS[2];
  ctx.fillText('2', c * 0.5, c * 0.5 + 1);
}

function drawHeroCloseupCard(canvas: HTMLCanvasElement, dir: DirectionSpec, stepPhase = 0.65): void {
  const W = 290;
  const H = 264;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (canvas.width !== Math.round(W * dpr)) {
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
  }
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const pal = dir.biomes[0].pal;
  ctx.fillStyle = pal.open;
  ctx.fillRect(0, 0, W, H);

  // Сетка фона на крупном плане для масштаба.
  ctx.strokeStyle = rgba(pal.line, 0.35);
  ctx.lineWidth = 1;
  for (let x = 0; x < W; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 134);
    ctx.stroke();
  }

  // Большое 7-сегментное тело с передней и задней парами лапок.
  const cBig = 52;
  const pts = [
    { x: 228, y: 62 },
    { x: 186, y: 62 },
    { x: 152, y: 74 },
    { x: 118, y: 86 },
    { x: 84, y: 80 },
    { x: 54, y: 64 },
    { x: 28, y: 54 },
  ];
  drawLizard(ctx, dir.id, dir, pts, 0, cBig, 'normal', stepPhase);

  // Полоса эмоций ниже: happy & scared + вскрытое яйцо-ловушка.
  ctx.fillStyle = rgba(pal.bg, 0.72);
  ctx.fillRect(0, 134, W, H - 134);

  const cFace = 44;
  const drawFace = (x: number, y: number, emo: Emotion, label: string) => {
    drawLizard(ctx, dir.id, dir, [{ x, y }, { x: x - cFace * 0.9, y }], 0, cFace, emo, stepPhase);
    ctx.fillStyle = 'rgba(235,238,244,0.75)';
    ctx.font = '600 10.5px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, x - 10, y + 38);
  };
  drawFace(72, 182, 'happy', 'Довольный');
  drawFace(156, 182, 'scared', 'Испуг');

  // Крупный план вскрытого яйца-ловушки.
  const eggS = 64;
  drawLandTile(ctx, 'open', pal, 198, 152, eggS, 1);
  drawTrapEgg(ctx, dir.id, 198 + eggS / 2, 152 + eggS / 2, eggS);

  ctx.fillStyle = 'rgba(235,238,244,0.75)';
  ctx.font = '600 10.5px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('мина (вскрыто)', 230, 232);
}

function renderAll(): void {
  const qShot = new URLSearchParams(location.search).get('shot');
  if (qShot === 'dir1' || qShot === 'dir2' || qShot === 'dir3') {
    document.body.classList.add('shot-single');
  } else if (qShot === 'hero') {
    document.body.classList.add('shot-hero');
  } else if (qShot === 'bg1' || qShot === 'bg2' || qShot === 'bg3') {
    document.body.classList.add('shot-bg');
    const bgId = qShot.replace('bg', 'dir') as DirId;
    const dir = DIRECTIONS.find((d) => d.id === bgId)!;
    const bgStage = document.getElementById('bg-only-stage')!;
    bgStage.style.background = dir.skyGrad;
    bgStage.innerHTML = `<div class="scene-layer">${sceneTopHtml(dir)}</div>`;
    return;
  }

  const grid = document.getElementById('dirs-grid')!;
  const closeupGrid = document.getElementById('closeup-grid')!;

  const animTargets: {
    dir: DirectionSpec;
    field?: HTMLCanvasElement;
    spec?: HTMLCanvasElement;
    closeup?: HTMLCanvasElement;
  }[] = [];

  for (const dir of DIRECTIONS) {
    if (qShot && qShot !== 'hero' && qShot !== dir.id) continue;

    const col = document.createElement('div');
    col.className = 'dir-col';
    col.innerHTML = `
      <div class="dir-label">
        <b>${dir.title}</b>
        <span>${dir.subtitle}</span>
      </div>
      <div class="phone" id="phone-${dir.id}">
        <div class="phone-bg" style="background:${dir.skyGrad}">${sceneHtml(dir)}</div>
        <header class="p-hud">
          <div class="p-hud-top">
            <div class="p-level"><span>Эпоха 2 ·</span> Динозавры</div>
            <div class="p-actions">
              <div class="p-btn"><svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg></div>
              <div class="p-btn"><svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M10 19l-7-7 7-7v4.5h10v5H10V19Z"/></svg></div>
            </div>
          </div>
          <div class="p-hero">
            <div class="p-score">1 240</div>
            <div class="p-xp"><i></i></div>
            <div class="p-meta">
              <span>280 / 600 · счёт 1 240</span>
              <span class="p-chip">◉ 4</span>
            </div>
          </div>
        </header>
        <div class="p-play">
          <div class="p-field-box" style="border-color:${dir.fieldBorder}">
            <canvas id="field-${dir.id}"></canvas>
          </div>
        </div>
        <aside class="p-bottom" style="background:${dir.bottomBg};border-top-color:${dir.bottomBorder}">
          <div class="p-zoom">
            <div class="p-zoom-ico">
              <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M2 12s3.8-6 10-6 10 6 10 6-3.8 6-10 6-10-6-10-6Z"/>
                <circle cx="12" cy="12" r="3"/>
              </svg>
            </div>
            <div class="p-zoom-txt">
              <b>Зоркость</b>
              <small>готово</small>
            </div>
          </div>
          <div class="p-biome">
            <small>биом</small>
            <b>${dir.biomes[0].name}</b>
          </div>
        </aside>
      </div>
      <div class="spec-card">
        <div class="spec-title">Герой ${dir.heroName} + мина «яйцо-ловушка»</div>
        <canvas class="spec-canvas" id="spec-${dir.id}"></canvas>
        <div style="font-size:11px;color:rgba(234,236,239,0.68);line-height:1.3">
          ${dir.heroNote}. Мина: ${dir.eggNote}.
        </div>
      </div>
      <div class="spec-card">
        <div class="spec-title">3 биома суши — палитры тайлов</div>
        <div class="biome-list" id="biomes-${dir.id}"></div>
      </div>
    `;
    grid.appendChild(col);

    const fieldCanvas = document.getElementById(`field-${dir.id}`) as HTMLCanvasElement;
    const specCanvas = document.getElementById(`spec-${dir.id}`) as HTMLCanvasElement;
    drawPlayfield9x9(fieldCanvas, dir, 0.65);
    drawSpecimenStrip(specCanvas, dir, 0.65);
    animTargets.push({ dir, field: fieldCanvas, spec: specCanvas });

    const bList = document.getElementById(`biomes-${dir.id}`)!;
    for (const b of dir.biomes) {
      const row = document.createElement('div');
      row.className = 'biome-row';
      row.innerHTML = `
        <canvas></canvas>
        <div class="biome-info">
          <b>${b.name}</b>
          <small>${b.note}</small>
          <div class="swatches">
            <span class="sw" title="bg" style="background:${b.pal.bg}"></span>
            <span class="sw" title="open" style="background:${b.pal.open}"></span>
            <span class="sw" title="closed" style="background:${b.pal.closed}"></span>
            <span class="sw" title="wall" style="background:${b.pal.wall}"></span>
          </div>
        </div>
      `;
      bList.appendChild(row);
      drawBiomePreview(row.querySelector('canvas')!, b.pal);
    }
  }

  for (const dir of DIRECTIONS) {
    const card = document.createElement('div');
    card.className = 'closeup-card';
    card.innerHTML = `
      <div class="closeup-card-head">${dir.title} · ${dir.heroName}</div>
      <canvas></canvas>
    `;
    closeupGrid.appendChild(card);
    const cCanvas = card.querySelector('canvas')!;
    drawHeroCloseupCard(cCanvas, dir, 0.65);
    const existing = animTargets.find((t) => t.dir.id === dir.id);
    if (existing) existing.closeup = cCanvas;
    else animTargets.push({ dir, closeup: cCanvas });
  }

  // Плавная походка лапок ящера при движении (отключается через ?static=1 для быстрых скриншотов).
  const isStatic = new URLSearchParams(location.search).has('static');
  if (!isStatic && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const tick = (now: number) => {
      const phase = 0.65 + now * 0.0042;
      for (const t of animTargets) {
        if (t.field) drawPlayfield9x9(t.field, t.dir, phase);
        if (t.spec) drawSpecimenStrip(t.spec, t.dir, phase);
        if (t.closeup) drawHeroCloseupCard(t.closeup, t.dir, phase);
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
}

void document.fonts.ready.then(renderAll);
