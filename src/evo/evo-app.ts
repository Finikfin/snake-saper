// Экран режима «Эволюция»: цикл, ввод, HUD, сцены эпох, модальные окна, сохранение, настройки генерации.
import './evo.css';
import {
  oceanBottomReef,
  oceanCoelacanth,
  oceanCoralRidge,
  oceanFarRidge,
  oceanMidSpire,
  oceanReefShelf,
  oceanSideReef,
} from '../ui/art';
import { BIOME_DEFAULTS, GLADE_TYPES, loadConfig, presetConfig, saveConfig, type EvoConfig } from './config';
import { EPOCHS, GLADE_INFO } from './epochs';
import { clearRun, loadRecords, loadRunData, MUTATIONS, Run, saveRun, type Dir, type FxEvent } from './run';
import { sound } from '../audio/audio';
import { haptic } from '../ui/haptic';
import { playEvolve } from './evolve-anim';
import { introSeen, markIntroSeen, playIntro } from './intro';
import { playSplash } from './splash';
import { skinById, SKINS, skinsFor, unlockBiome, type Skin } from './skins';
import { EvoTeach } from './teach';
import { drawCreature } from '../render/creatures';
import { drawAmoeba, drawLizard, EvoView } from './view';

const $ = (id: string) => document.getElementById(id)!;
export const DICE_NAME = {
  bubble: 'Пузырь-щит',
  fry: 'Мальки',
  eel: 'Угорь! Уйди с линии',
  puff: 'Фуги раздуваются!',
  split: 'Деление',
  virus: 'Вирус прыгает!',
  pilot: 'Лоцман: тропа впереди',
  tentacle: 'Щупальца! Уйди',
};
export const BAD = new Set(['eel', 'puff', 'virus', 'tentacle']);

export function molecularSceneHtml(): string {
  const rnd = (a: number, b: number) => a + Math.random() * (b - a);
  let html = '<div class="m-surface"></div>';
  html += '<div class="m-rays"><i></i><i></i><i></i><i></i><i></i></div>';
  // Слой 1 (дальний): плавные купола мембран и пузырьков в дымке.
  html += `<svg class="o-svg m-l1" viewBox="0 0 420 280" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M0,280 L0,164 Q26,144 54,158 Q88,176 122,150 Q146,130 176,146 Q214,166 254,142 Q284,122 316,138 Q352,154 384,126 Q404,112 420,122 L420,280 Z"/>
    <circle cx="72" cy="112" r="18"/><circle cx="338" cy="96" r="22"/><circle cx="218" cy="126" r="12"/>
  </svg>`;
  html += '<div class="o-haze m-haze-far"></div>';
  // Далёкая плавающая органелла (аналог древней рыбы в океане).
  html += `<div class="m-ancient"><svg viewBox="0 0 240 100" xmlns="http://www.w3.org/2000/svg">
    <path d="M22,52 Q26,20 90,18 Q166,16 206,38 Q228,50 212,68 Q174,88 94,84 Q24,80 22,52 Z"/>
    <ellipse cx="78" cy="50" rx="22" ry="15" fill="rgba(18,12,42,0.42)"/>
    <path fill="rgba(18,12,42,0.38)" d="M114,48 Q130,36 146,48 Q162,58 178,46 Q188,40 194,48 Q186,60 172,56 Q156,66 140,56 Q126,64 114,56 Z"/>
  </svg></div>`;
  // Слой 2: вытянутые липидные выросты и жгутики.
  html += `<svg class="o-svg m-l2" viewBox="0 0 420 260" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M0,260 L0,142 Q32,124 62,144 Q98,166 138,148 Q178,132 214,156 Q256,178 298,150 Q338,124 378,140 L420,130 L420,260 Z"/>
    <path d="M46,138 C40,104 54,74 44,44 C56,74 48,106 53,138 Z M162,146 C156,118 168,94 160,68 C170,94 164,120 168,146 Z M352,136 C346,102 358,72 348,40 C360,72 354,104 358,136 Z"/>
  </svg>`;
  html += '<div class="o-haze m-haze-mid"></div>';
  // Слой 3 (средний): округлые клеточные купола.
  html += `<svg class="o-svg m-l3" viewBox="0 0 420 280" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M0,280 L0,118 Q28,96 58,118 Q88,140 124,142 Q166,144 206,164 Q248,180 292,158 Q334,136 368,112 Q396,94 420,112 L420,280 Z"/>
    <circle cx="44" cy="96" r="14"/><circle cx="378" cy="92" r="16"/>
  </svg>`;
  // Слой 4 (ближний уступ над полем).
  html += `<svg class="o-svg m-l4" viewBox="0 0 420 260" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M0,260 L0,88 Q24,72 48,94 Q78,120 118,132 Q162,142 210,140 Q258,142 302,130 Q342,118 372,92 Q396,70 420,86 L420,260 Z"/>
  </svg>`;
  html += '<div class="m-field-calm"></div>';
  // Боковые и нижняя мембранные рамки переднего плана.
  html += `<svg class="o-side o-side-left m-side" viewBox="0 0 96 640" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M0,0 L16,12 Q42,38 30,78 Q16,122 22,174 Q26,226 14,278 Q24,332 16,390 Q28,448 20,502 Q34,554 78,600 L96,640 L0,640 Z"/>
  </svg>`;
  html += `<svg class="o-side o-side-right m-side" viewBox="0 0 96 640" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M96,0 L80,12 Q54,38 66,78 Q80,122 74,174 Q70,226 82,278 Q72,332 80,390 Q68,448 76,502 Q62,554 18,600 L0,640 L96,640 Z"/>
  </svg>`;
  html += `<svg class="o-svg m-l5" viewBox="0 0 420 220" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M0,220 L0,56 Q34,36 68,66 Q108,104 162,122 Q210,136 258,122 Q312,104 352,66 Q386,36 420,56 L420,220 Z"/>
  </svg>`;
  for (let k = 0; k < 18; k++) {
    const sz = rnd(1.8, 3.6);
    html += `<b class="m-snow" style="left:${rnd(2, 98).toFixed(1)}%;top:${rnd(4, 92).toFixed(1)}%;width:${sz.toFixed(1)}px;height:${sz.toFixed(1)}px;--dx:${rnd(-14, 14).toFixed(1)}px;--dy:${rnd(14, 34).toFixed(1)}px;opacity:${rnd(0.20, 0.48).toFixed(2)};animation-duration:${rnd(10, 18).toFixed(1)}s;animation-delay:-${rnd(0, 16).toFixed(1)}s"></b>`;
  }
  return html;
}

export function oceanSceneHtml(): string {
  const rnd = (a: number, b: number) => a + Math.random() * (b - a);
  let html = '<div class="o-surface"></div>';
  html += '<div class="o-rays"><i></i><i></i><i></i><i></i><i></i></div>';
  html += oceanFarRidge();
  html += '<div class="o-haze o-haze-far"></div>';
  html += `<div class="o-ancient">${oceanCoelacanth()}</div>`;
  html += oceanMidSpire();
  html += '<div class="o-haze o-haze-mid"></div>';
  html += oceanCoralRidge();
  html += oceanReefShelf();
  html += '<div class="o-field-calm"></div>';
  html += oceanSideReef('left') + oceanSideReef('right') + oceanBottomReef();
  for (let k = 0; k < 20; k++) {
    const sz = rnd(1.4, 2.6);
    html += `<b class="o-snow" style="left:${rnd(2, 98).toFixed(1)}%;top:${rnd(4, 92).toFixed(1)}%;width:${sz.toFixed(1)}px;height:${sz.toFixed(1)}px;--dx:${rnd(-14, 14).toFixed(1)}px;--dy:${rnd(18, 42).toFixed(1)}px;opacity:${rnd(0.24, 0.52).toFixed(2)};animation-duration:${rnd(10, 18).toFixed(1)}s;animation-delay:-${rnd(0, 16).toFixed(1)}s"></b>`;
  }
  return html;
}

export function epochSceneHtml(pal: (typeof EPOCHS)[number]['pal']): string {
  const rnd = (a: number, b: number) => a + Math.random() * (b - a);
  let html = `<div class="e-surface" style="background:radial-gradient(56% 78% at 50% 0%, ${pal.head}42, ${pal.body}1e 52%, transparent 84%)"></div>`;
  html += `<div class="e-rays" style="--ray-c:${pal.head}"><i></i><i></i><i></i><i></i><i></i></div>`;
  html += `<svg class="o-svg e-l1" viewBox="0 0 420 420" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg" fill="${pal.open}">
    <path d="M0,420 L0,96 Q36,64 84,88 Q136,114 192,78 Q248,44 304,80 Q356,110 420,74 L420,420 Z"/>
  </svg>`;
  html += `<div class="o-haze e-haze" style="background:linear-gradient(180deg,transparent 0%,${pal.head}24 50%,transparent 100%)"></div>`;
  html += `<svg class="o-svg e-l2" viewBox="0 0 420 420" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg" fill="${pal.bg}">
    <path d="M0,420 L0,78 Q52,44 112,74 Q174,106 236,66 Q298,32 358,68 Q392,88 420,70 L420,420 Z"/>
  </svg>`;
  html += `<svg class="o-svg e-l3" viewBox="0 0 420 200" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg" fill="#060910">
    <path d="M0,200 L0,88 Q64,58 134,94 Q206,132 282,92 Q352,58 420,90 L420,200 Z"/>
  </svg>`;
  for (let k = 0; k < 16; k++) {
    const sz = rnd(1.6, 3.2);
    html += `<b class="e-snow" style="left:${rnd(2, 98).toFixed(1)}%;top:${rnd(4, 90).toFixed(1)}%;width:${sz.toFixed(1)}px;height:${sz.toFixed(1)}px;background:${pal.head};--dx:${rnd(-14, 14).toFixed(1)}px;--dy:${rnd(16, 36).toFixed(1)}px;opacity:${rnd(0.22, 0.50).toFixed(2)};animation-duration:${rnd(10, 18).toFixed(1)}s;animation-delay:-${rnd(0, 16).toFixed(1)}s"></b>`;
  }
  return html;
}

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

function fernBushPaths(cx: number, cy: number, scale = 1, spread = 1): string {
  const specs: [number, number, number][] = [
    [-136, 36 * scale, -0.28],
    [-112, 46 * scale, -0.20],
    [-88, 48 * scale, 0.14],
    [-64, 42 * scale, 0.22],
    [-42, 32 * scale, 0.28],
  ];
  return specs.map(([a, l, b]) => fernFrondPath(cx, cy, l, -90 + (a + 90) * spread, b, 6)).join(' ');
}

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

function sauropodSvg(fill: string, opacity: number, scale = 1): string {
  const w = Math.round(92 * scale);
  const h = Math.round(52 * scale);
  return `<svg width="${w}" height="${h}" viewBox="0 0 92 52" xmlns="http://www.w3.org/2000/svg" opacity="${opacity}">
    <path fill="${fill}" d="M4,42 Q18,34 31,28 Q42,22 54,24 Q62,15 69,5 Q73,1 78,2 Q82,3 80,6 Q75,7 72,14 Q67,25 60,34 L59,49 L53,49 L53,36 Q46,36 40,36 L40,49 L34,49 L34,35 Q20,38 4,42 Z"/>
  </svg>`;
}

function pterosaurSvg(fill: string, opacity: number, w = 48): string {
  const h = Math.round(w * 0.44);
  return `<svg width="${w}" height="${h}" viewBox="0 0 60 26" xmlns="http://www.w3.org/2000/svg" opacity="${opacity}">
    <path fill="${fill}" d="M2,13 Q14,4 27,10 L32,6 L37,5 L33,10 Q45,3 58,9 Q44,12 34,15 L39,19 L30,16 L24,20 L25,15 Q13,13 2,13 Z"/>
  </svg>`;
}

/** Сцена эпохи 2 «Тёмный папоротник»: 5 слоёв глубины, дымка, лучи, завропод, птерозавры, светлячки. */
export function landSceneHtml(): string {
  const motes = [
    { x: 14, y: 26, s: 2.6, c: '#A6F0C8', o: 0.62, dx: 10, dy: -14, dur: 9 },
    { x: 24, y: 48, s: 2.0, c: '#D4FFB8', o: 0.54, dx: -8, dy: -12, dur: 11 },
    { x: 36, y: 18, s: 2.4, c: '#9AE8BE', o: 0.50, dx: 12, dy: -10, dur: 12 },
    { x: 48, y: 38, s: 3.0, c: '#DCFFC2', o: 0.66, dx: 8, dy: -16, dur: 8.5 },
    { x: 58, y: 22, s: 2.0, c: '#A6F0C8', o: 0.48, dx: -10, dy: -13, dur: 13 },
    { x: 68, y: 44, s: 2.6, c: '#B8F6CE', o: 0.58, dx: 11, dy: -15, dur: 10 },
    { x: 78, y: 16, s: 2.2, c: '#D4FFB8', o: 0.52, dx: -9, dy: -11, dur: 11.5 },
    { x: 86, y: 36, s: 2.8, c: '#A6F0C8', o: 0.60, dx: 9, dy: -14, dur: 9.5 },
    { x: 18, y: 66, s: 2.2, c: '#C6FABD', o: 0.46, dx: 7, dy: -10, dur: 12 },
    { x: 42, y: 62, s: 2.0, c: '#A6F0C8', o: 0.45, dx: 10, dy: -12, dur: 13.5 },
    { x: 64, y: 68, s: 2.4, c: '#DCFFC2', o: 0.50, dx: -8, dy: -14, dur: 10.5 },
    { x: 92, y: 54, s: 2.0, c: '#9AE8BE', o: 0.44, dx: -7, dy: -12, dur: 12.5 },
  ]
    .map(
      (m, i) =>
        `<b class="l-mote" style="left:${m.x}%;top:${m.y}%;width:${m.s}px;height:${m.s}px;background:${m.c};opacity:${m.o};--dx:${m.dx}px;--dy:${m.dy}px;animation-duration:${m.dur}s;animation-delay:-${(i * 1.3).toFixed(1)}s;box-shadow:0 0 ${Math.round(m.s * 2.2)}px ${m.c}"></b>`,
    )
    .join('');

  return `
    <div class="l-surface"></div>
    <div class="l-rays"><i></i><i></i><i></i><i></i><i></i></div>
    <div class="l-stage">
      <svg class="o-svg l-1" viewBox="0 0 360 260" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
        <path fill="#2F735D" opacity="0.60" d="M0,260 L0,144 L16,134 Q36,144 54,136 L76,108 L86,86 L95,114 L112,138 Q134,148 156,126 L172,102 L188,128 Q214,146 242,130 L264,114 L286,138 Q308,144 324,110 L338,132 L360,126 L360,260 Z"/>
      </svg>
      <div class="o-haze l-haze-far"></div>
      <div class="l-fauna">
        <div class="l-sauro">${sauropodSvg('#255B4A', 0.64, 0.80)}</div>
        <div class="l-ptero l-ptero-a">${pterosaurSvg('#2D6E59', 0.66, 40)}</div>
        <div class="l-ptero l-ptero-b">${pterosaurSvg('#27624F', 0.50, 26)}</div>
      </div>
      <svg class="o-svg l-2" viewBox="0 0 360 260" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
        <path fill="#1E4D3E" opacity="0.86" d="M0,260 L0,162 Q38,146 76,162 Q124,178 176,164 Q226,152 272,140 L314,158 L360,150 L360,260 Z"/>
        ${toPaths([...araucariaPaths(52, 156, 54, -2), ...cycadPaths(98, 168, 38, 4), ...cycadPaths(268, 148, 42, -4), ...araucariaPaths(328, 154, 50, 2)], '#1E4D3E', 0.86)}
      </svg>
      <div class="o-haze l-haze-mid"></div>
      <svg class="o-svg l-3" viewBox="0 0 360 260" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
        <path fill="#13352A" opacity="0.96" fill-rule="evenodd" d="
          M0,260 L0,178 L34,162 Q70,148 106,174 Q152,198 202,188 Q254,176 302,162 L360,172 L360,260 Z
          M42,188 Q54,162 76,164 Q90,166 94,188 Q74,184 54,186 Z
        "/>
        ${toPaths([fernBushPaths(136, 188, 0.78), fernBushPaths(228, 184, 0.76), ...cycadPaths(308, 166, 38, -5)], '#13352A', 0.96)}
      </svg>
      <svg class="o-svg l-4" viewBox="0 0 360 260" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
        <path fill="#0C231B" d="M0,260 L0,192 Q46,184 96,204 Q146,222 192,218 Q242,214 288,196 Q326,182 360,190 L360,260 Z"/>
        <g fill="#0C231B" class="frond-sway">
          <path d="${fernBushPaths(42, 198, 1.12)} ${fernFrondPath(14, 194, 44, -56, 0.24, 6)}"/>
        </g>
        <g fill="#0C231B" class="frond-sway alt">
          <path d="${fernBushPaths(320, 192, 1.08)} ${fernFrondPath(346, 190, 42, -124, -0.22, 6)}"/>
        </g>
      </svg>
      ${motes}
    </div>
    <div class="l-field-calm"></div>
    <svg class="o-side o-side-left l-side" viewBox="0 0 44 444" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
      <path fill="#071510" d="M0,0 L10,12 Q18,38 12,76 Q6,118 11,164 Q14,212 7,260 Q12,308 8,354 Q16,396 36,428 L44,444 L0,444 Z"/>
      <path fill="#0F2A20" d="${fernFrondPath(4, 96, 36, -42, 0.24, 5)} ${fernFrondPath(5, 290, 38, -36, 0.22, 5)}"/>
    </svg>
    <svg class="o-side o-side-right l-side" viewBox="0 0 44 444" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
      <path fill="#071510" d="M44,0 L34,12 Q26,38 32,76 Q38,118 33,164 Q30,212 37,260 Q32,308 36,354 Q28,396 8,428 L0,444 L44,444 Z"/>
      <path fill="#0F2A20" d="${fernFrondPath(40, 108, 36, -138, -0.24, 5)} ${fernFrondPath(39, 302, 38, -144, -0.22, 5)}"/>
    </svg>
    <svg class="o-svg l-5" viewBox="0 0 360 150" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
      <path fill="#071510" d="M0,150 L0,44 L22,36 L44,64 L78,86 L124,104 L180,110 L236,104 L282,86 L316,64 L338,36 L360,44 L360,150 Z"/>
      <path fill="#0F2A20" d="${fernBushPaths(26, 62, 0.72)} ${fernBushPaths(334, 62, 0.72)}"/>
    </svg>
  `;
}

/** Фон эпохи за полем: сцена эпохи (молекулы, океан, суша или атмосфера палитры). */
export function applyEpochBg(root: HTMLElement, bg: HTMLElement, epoch: number): void {
  bg.innerHTML = '';
  bg.className = 'bg-fx';
  root.classList.remove('epoch-0', 'epoch-1', 'epoch-2');
  if (epoch === 1) {
    root.classList.add('epoch-1');
    bg.classList.add('ocean');
    bg.style.background =
      'radial-gradient(96% 36% at 50% 0%, rgba(136, 214, 236, 0.38), rgba(46, 128, 162, 0.20) 48%, transparent 80%), radial-gradient(88% 28% at 50% 22%, rgba(52, 132, 166, 0.16), transparent 74%), linear-gradient(180deg, #1E5E7C 0%, #144662 18%, #0D334B 38%, #0A253A 60%, #082033 82%, #051624 100%)';
    bg.innerHTML = oceanSceneHtml();
    return;
  }
  if (epoch === 2) {
    root.classList.add('epoch-2');
    bg.classList.add('land');
    bg.style.background =
      'radial-gradient(96% 36% at 50% 0%, rgba(132, 208, 166, 0.28), rgba(44, 110, 84, 0.16) 48%, transparent 80%), linear-gradient(180deg, #183A31 0%, #132C26 18%, #0E201C 38%, #0B1713 68%, #08110D 100%)';
    bg.innerHTML = landSceneHtml();
    return;
  }
  if (epoch === 0) {
    root.classList.add('epoch-0');
    bg.classList.add('molecular');
    bg.style.background =
      'radial-gradient(96% 36% at 50% 0%, rgba(186, 152, 245, 0.34), rgba(102, 74, 168, 0.18) 48%, transparent 80%), radial-gradient(88% 28% at 50% 22%, rgba(114, 196, 180, 0.12), transparent 74%), linear-gradient(180deg, #3D2F6B 0%, #2E2255 18%, #221844 38%, #191134 60%, #140D2B 82%, #0D081E 100%)';
    bg.innerHTML = molecularSceneHtml();
    return;
  }
  const pal = EPOCHS[Math.min(epoch, EPOCHS.length - 1)].pal;
  bg.classList.add('epoch-atmos');
  bg.style.background = `radial-gradient(94% 38% at 50% 0%, ${pal.head}38, ${pal.open} 48%, transparent 80%), linear-gradient(180deg, ${pal.open} 0%, ${pal.bg} 56%, #05080e 100%)`;
  bg.innerHTML = epochSceneHtml(pal);
}

export class EvoApp {
  private run: Run | null = null;
  private view: EvoView;
  private teach: EvoTeach;
  private cfg: EvoConfig = loadConfig();
  private active = false;
  private raf = 0;
  private lastT = 0;
  private lastSave = 0;
  private hudAt = 0;
  private bgEpoch = -1;
  private modal: 'none' | 'start' | 'choice' | 'death' | 'pause' | 'settings' | 'evolve' | 'evoReady' | 'skin' = 'none';
  private lastBiome = '';
  private afterSkin: (() => void) | null = null;

  constructor(private root: HTMLElement, private onExit: () => void) {
    root.innerHTML = `
      <div class="bg-fx" id="evo-bg" aria-hidden="true"></div>
      <header class="hud evo-hud">
        <div class="hud-top">
          <div class="hud-level evo-level">
            <span id="evo-epoch-num">0</span>
            <span class="hud-dot">·</span>
            <b id="evo-epoch"></b>
          </div>
          <div class="hud-actions">
            <button class="hud-btn" id="evo-pause" aria-label="Пауза">
              <svg viewBox="0 0 24 24" width="17" height="17"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>
            </button>
            <button class="hud-btn" id="evo-exit" aria-label="В меню">
              <svg viewBox="0 0 24 24" width="17" height="17"><path d="M10 19l-7-7 7-7v4.5h10v5H10V19Z"/></svg>
            </button>
          </div>
        </div>
        <div class="hud-hero evo-hero">
          <div class="hud-score evo-score" id="evo-score">0</div>
          <div class="evo-xp"><i id="evo-xpbar"></i></div>
          <div class="hud-meta evo-meta">
            <span class="evo-xptext" id="evo-xptext">0 / 150</span>
            <span class="evo-chip keys hidden" id="evo-keys"></span>
            <span class="evo-chip pearls" id="evo-pearls">◉ 0</span>
          </div>
        </div>
      </header>
      <div class="play evo-play">
        <div class="field-wrap evo-field-wrap" id="evo-wrap">
          <div class="field-box evo-field-box" id="evo-box">
            <canvas class="evo-canvas" id="evo-canvas"></canvas>
            <div class="evo-toasts" id="evo-toasts"></div>
          </div>
        </div>
        <aside class="dice-zone evo-bottom" id="evo-bottom">
          <button class="evo-zoom-btn ready" id="evo-zoom" aria-label="Зоркость">
            <span class="evo-zoom-ico">
              <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M2 12s3.8-6 10-6 10 6 10 6-3.8 6-10 6-10-6-10-6Z"/>
                <circle cx="12" cy="12" r="3"/>
              </svg>
              <i id="evo-zoomcd"></i>
            </span>
            <span class="evo-zoom-txt">
              <b>Зоркость</b>
              <small id="evo-zoom-sub">готово</small>
            </span>
          </button>
          <div class="evo-biome-wrap">
            <small>биом</small>
            <div class="evo-biome" id="evo-biome"></div>
          </div>
          <button class="evo-evolve hidden" id="evo-evolve">Эволюционировать</button>
        </aside>
      </div>
      <div class="evo-modal" id="evo-modal"></div>`;
    this.view = new EvoView($('evo-canvas') as HTMLCanvasElement);
    this.teach = new EvoTeach((t, c) => this.toast(t, c));
    this.teach.bind($('evo-zoom'), $('evo-evolve'));
    this.view.overlay = (v) => this.teach.draw(v);
    $('evo-exit').addEventListener('click', () => this.exit());
    $('evo-pause').addEventListener('click', () => this.pause());
    $('evo-zoom').addEventListener('click', () => this.doZoom());
    $('evo-evolve').addEventListener('click', () => this.evolve());
    this.bindInput();
    window.addEventListener('resize', () => this.active && this.layout());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.active) this.pause();
    });
  }

  // ---------- компоновка и сцены ----------

  /** Во сколько раз уменьшить верх: ?top=1.5|2 или сохранённая настройка (по умолчанию 1,5). */
  private topScale(): number {
    const q = /[?&]top=([\d.]+)/.exec(location.search);
    if (q) return Math.max(1, +q[1]);
    try {
      return Math.max(1, +(localStorage.getItem('snake-sweeper:evoTop') ?? '1.5'));
    } catch {
      return 1.5;
    }
  }

  private cycleTop(): void {
    const order = [1, 1.5, 2];
    const next = order[(order.indexOf(this.topScale()) + 1) % order.length];
    try {
      localStorage.setItem('snake-sweeper:evoTop', String(next));
    } catch {
      /* ignore */
    }
    this.layout();
    this.pauseFromSettings();
  }

  private layout(): void {
    const wrap = $('evo-wrap');
    const box = $('evo-box');
    const padX = window.innerWidth <= 600 ? 16 : 24;
    const padY = window.innerWidth <= 600 ? 14 : 20;
    const availW = Math.max(200, wrap.clientWidth - padX);
    const availH = Math.max(200, wrap.clientHeight - padY);
    const boxW = Math.min(availW, 460);
    // Верхняя плашка со сценой: ×1 как в кампании, ×1,5 / ×2 меньше — поле выше (настройка «Верх»).
    const square = Math.max(200, Math.min(availH, Math.round(boxW * 1.02)));
    const k = this.topScale();
    const boxH = Math.round(Math.min(availH, square + (availH - square) * (1 - 1 / k)));
    box.style.width = `${boxW}px`;
    box.style.height = `${boxH}px`;
    this.view.resize();
    const scrRect = this.root.getBoundingClientRect();
    const boxRect = box.getBoundingClientRect();
    if (scrRect.height > 0 && boxRect.height > 0) {
      this.root.style.setProperty('--field-top', `${Math.max(80, Math.round(boxRect.top - scrRect.top))}px`);
    }
  }

  private setEpochBg(epoch: number): void {
    if (this.bgEpoch === epoch) return;
    this.bgEpoch = epoch;
    applyEpochBg(this.root, $('evo-bg'), epoch);
  }

  // ---------- вход/выход ----------

  open(): void {
    this.active = true;
    this.bgEpoch = -1;
    this.setEpochBg(this.run?.epoch ?? 0);
    this.layout();
    requestAnimationFrame(() => this.active && this.layout());
    this.lastT = performance.now();
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame((t) => this.frame(t));
    const saved = loadRunData();
    // Отладка/скриншоты: ?debug&evo=new — сразу новый забег.
    // Отладка: ?debug&evo=evolve&from=0 — анимация эволюции из эпохи from.
    if (/[?&]evo=evolve/.test(location.search) && !this.run) {
      const from = Number(/[?&]from=(\d)/.exec(location.search)?.[1] ?? 0);
      void playEvolve(this.root, from, from + 1).then(() => this.newRun());
      return;
    }
    if (/[?&]evo=splash/.test(location.search) && !this.run) {
      void playSplash(this.root)
        .then(() => playIntro(this.root))
        .then(() => this.newRun());
      return;
    }
    if (/[?&]evo=intro/.test(location.search) && !this.run) {
      void playIntro(this.root).then(() => this.newRun());
      return;
    }
    if (/[?&]evo=new/.test(location.search) && !this.run) return this.newRun();
    if (this.run && this.run.state !== 'dead') this.showStart(true);
    else this.showStart(!!saved);
  }

  private exit(): void {
    if (this.run && this.run.state !== 'dead') saveRun(this.run);
    this.active = false;
    cancelAnimationFrame(this.raf);
    this.onExit();
  }

  /** Новый забег; at — сразу с этой эпохи (после смерти можно продолжить с достигнутой). */
  private newRun(at = 0): void {
    clearRun();
    this.run = new Run(this.cfg);
    if (at > 0) this.run.jumpToEpoch(at);
    this.lastBiome = '';
    this.setEpochBg(this.run.epoch);
    this.view.snapCamera(this.run);
    this.hud(this.run);
    this.closeModal();
    const r = this.run;
    this.chooseSkin(r, () => {
      this.teach.start(r);
      if (!this.teach.active) this.toast(`${EPOCHS[r.epoch].name}: свайпни, чтобы ползти`);
    });
  }

  /** Выбор облика героя текущей эпохи (если есть из чего выбирать). */
  private chooseSkin(r: Run, then: () => void): void {
    const list = skinsFor(r.epoch);
    if (list.length < 2) {
      then();
      return;
    }
    this.afterSkin = then;
    this.showModal('skin', `
      <h2>Выбери облик</h2>
      <p class="evo-sub">${EPOCHS[r.epoch].name} · ${EPOCHS[r.epoch].hero}. Новые облики открываются в биомах.</p>
      <div class="evo-skins">${list
        .map((sk) => `<button class="evo-skin${sk.id === r.skin ? ' on' : ''}" data-a="skin" data-id="${sk.id}"><canvas width="132" height="72" data-skin="${sk.id}"></canvas><b>${sk.name}</b>${sk.biome ? '<small>из биома</small>' : ''}</button>`)
        .join('')}</div>`);
    document.querySelectorAll<HTMLCanvasElement>('#evo-modal canvas[data-skin]').forEach((cv) => drawSkinPreview(cv, skinById(cv.dataset.skin!)!, r.epoch));
  }

  private continueRun(): void {
    if (!this.run) {
      const d = loadRunData();
      if (!d) return this.newRun();
      try {
        this.run = Run.fromJSON(this.cfg, d);
      } catch {
        return this.newRun();
      }
    }
    // Смерть возвращает в начало эпохи, а не всего забега.
    if (this.run.state === 'dead') {
      this.run.restartEpoch();
      saveRun(this.run);
    }
    if (this.run.state === 'paused') this.run.state = 'ready';
    this.teach.start(this.run);
    this.setEpochBg(this.run.epoch);
    this.view.snapCamera(this.run);
    this.hud(this.run);
    this.closeModal();
    if (this.run.state === 'choice') this.showChoice();
  }

  private pause(): void {
    const r = this.run;
    if (!r || r.state === 'dead' || this.modal !== 'none') return;
    if (r.state === 'playing' || r.state === 'ready') r.state = 'paused';
    saveRun(r);
    this.showModal('pause', `
      <h2>Пауза</h2>
      <p class="evo-sub">${r.epochName} · опыт ${Math.floor(r.xp)}${Number.isFinite(r.xpNeed) ? ' / ' + r.xpNeed : ''}</p>
      ${r.mutations.length ? `<p class="evo-muts">${r.mutations.map((m) => MUTATIONS.find((x) => x.id === m)!.name).join(' · ')}</p>` : ''}
      <div class="evo-btns">
        <button class="btn btn-primary" data-a="resume">Продолжить</button>
        <button class="btn ghost" data-a="top">Верхняя плашка: ${this.topScale() === 1 ? 'обычная' : `меньше в ${String(this.topScale()).replace('.', ',')} раза`}</button>
        <button class="btn ghost" data-a="settings">Генерация мира</button>
        <button class="btn ghost" data-a="exit">В меню</button>
      </div>`);
  }

  // ---------- ввод ----------

  private bindInput(): void {
    let sx = 0;
    let sy = 0;
    let tracking = false;
    const area = this.root;
    area.addEventListener('touchstart', (e) => {
      if (this.modal !== 'none' || (e.target as HTMLElement).closest('button')) return;
      tracking = true;
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
    }, { passive: true });
    area.addEventListener('touchmove', (e) => {
      if (!tracking) return;
      const dx = e.touches[0].clientX - sx;
      const dy = e.touches[0].clientY - sy;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 22) return;
      this.dirInput(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up');
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
    }, { passive: true });
    area.addEventListener('touchend', () => (tracking = false));
    window.addEventListener('keydown', (e) => {
      if (!this.active) return;
      const map: Record<string, Dir> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right' };
      if (map[e.code] && this.modal === 'none') {
        e.preventDefault();
        this.dirInput(map[e.code]);
      } else if (e.code === 'Space' && this.modal === 'none') {
        e.preventDefault();
        this.doZoom();
      } else if (/[?&]debug/.test(location.search) && /^Digit[123]$/.test(e.code) && this.run) {
        // Отладка: 1 — «Деление», 2 — «Заражение», 3 — сразу эффект заражения.
        if (e.code === 'Digit3') this.run.infectUntil = this.run.clock + 5000;
        else this.run.fireDice(e.code === 'Digit1' ? 'split' : 'virus');
      } else if (/[?&]debug/.test(location.search) && e.code === 'Digit9' && this.run) {
        // Отладка: 9 — прыжок в эпоху 2 («Динозавры») с обновлением фона, камеры и HUD.
        this.teach.onEvolve(this.run);
        this.run.jumpToEpoch(2);
        this.lastBiome = '';
        this.closeModal();
        this.setEpochBg(this.run.epoch);
        this.view.snapCamera(this.run);
        this.hud(this.run);
      } else if (e.code === 'Escape') {
        if (this.modal === 'pause') this.continueRun();
        else this.pause();
      }
    });
  }

  private doZoom(): void {
    if (this.run?.zoom()) this.teach.onZoom();
  }

  private dirInput(d: Dir): void {
    const r = this.run;
    if (!r || this.modal !== 'none') return;
    r.input(d);
  }

  // ---------- цикл ----------

  private frame(t: number): void {
    if (!this.active) return;
    const dt = Math.min(100, t - this.lastT);
    this.lastT = t;
    const r = this.run;
    if (r) {
      const ts = this.teach.timeScale(t);
      if (ts > 0) r.update(dt * ts);
      this.teach.frame(r, t);
      this.handleFx(r, t);
      this.view.draw(r, t, dt);
      if (t - this.hudAt > 120) {
        this.hudAt = t;
        this.hud(r);
      }
      if (t - this.lastSave > 15000 && r.state === 'playing') {
        this.lastSave = t;
        saveRun(r);
      }
    }
    this.raf = requestAnimationFrame((tt) => this.frame(tt));
  }

  private handleFx(r: Run, now: number): void {
    const list = r.fx.splice(0);
    this.teach.onFx(r, list, now);
    for (const e of list) {
      feel(e);
      switch (e.t) {
        case 'glade':
          this.toast(e.text, GLADE_INFO[e.glade.type as keyof typeof GLADE_INFO]?.color);
          break;
        case 'defuse':
          if (e.mines.length) this.toast(`Обезврежено ×${e.mines.length}  +${e.xp} опыта`, '#FFC978');
          break;
        case 'dice':
          if (!this.teach.introEvent(r, e.kind, now)) this.toast(DICE_NAME[e.kind], BAD.has(e.kind) ? '#FF6B5E' : '#7FE0E0');
          break;
        case 'infect':
          this.toast('Заражение! Ничего не видно', '#9BE870');
          break;
        case 'virusMiss':
          this.toast('Промах — вирус зарылся', '#EAF2F8');
          break;
        case 'splitPop':
          this.view.addSplitPop(e.x, e.y, now);
          break;
        case 'bump':
          this.view.flash = 0.6;
          break;
        case 'mercy':
          this.teach.onSafeHit(r, e.at, now);
          break;
        case 'bubblePop':
          this.toast('Пузырь лопнул', '#8FC9FF');
          break;
        case 'death':
          this.view.flash = 1;
          window.setTimeout(() => this.showDeath(), 900);
          break;
        case 'save':
          saveRun(r);
          this.lastSave = now;
          break;
        default:
          break;
      }
    }
    if (r.state === 'choice' && this.modal === 'none') this.showChoice();
    if (r.state === 'playing' && r.canEvolve && this.modal === 'none') this.showEvoReady();
  }

  private hud(r: Run): void {
    this.setEpochBg(r.epoch);
    $('evo-epoch-num').textContent = `Эпоха ${r.epoch}`;
    $('evo-epoch').textContent = r.epochName;
    const need = r.xpNeed;
    const pct = Number.isFinite(need) ? Math.min(100, (r.xp / need) * 100) : 100;
    $('evo-score').textContent = String(Math.floor(r.xp));
    ($('evo-xpbar') as HTMLElement).style.width = pct + '%';
    $('evo-xptext').textContent = Number.isFinite(need) ? `${Math.floor(r.xp)} / ${need} · счёт ${r.score}` : `счёт ${r.score}`;
    const kn = r.keysNeed;
    $('evo-keys').textContent = kn ? `⚷ ${r.keys}/${kn}` : r.keys ? `⚷ ${r.keys}` : '';
    $('evo-keys').classList.toggle('hidden', !kn && !r.keys);
    $('evo-pearls').textContent = `◉ ${r.pearls}`;
    const cd = Math.max(0, r.zoomReadyAt - r.clock);
    const activeZoom = r.clock < r.zoomUntil;
    ($('evo-zoomcd') as HTMLElement).style.height = `${(cd / r.zoomCooldown) * 100}%`;
    $('evo-zoom').classList.toggle('ready', cd <= 0);
    $('evo-zoom-sub').textContent = activeZoom ? 'активна' : cd > 0 ? `${Math.ceil(cd / 1000)} с` : 'готово';
    const canEvo = r.canEvolve && r.state === 'playing';
    $('evo-evolve').classList.toggle('hidden', !canEvo);
    $('evo-bottom').classList.toggle('can-evolve', canEvo);
    const b = r.world.biomeAt(r.head.x, r.head.y);
    $('evo-biome').textContent = b.name;
    // Первый заход в биом открывает его облики (навсегда).
    if (b.id !== this.lastBiome) {
      this.lastBiome = b.id;
      for (const sk of unlockBiome(b.id)) this.toast(`Новый облик: ${sk.name}`, '#FFD27A');
    }
  }

  private toast(text: string, color = '#EAF2F8'): void {
    const el = document.createElement('div');
    el.className = 'evo-toast';
    el.style.color = color;
    el.textContent = text;
    const box = $('evo-toasts');
    box.appendChild(el);
    while (box.children.length > 3) box.firstElementChild!.remove();
    window.setTimeout(() => el.remove(), 2200);
  }

  // ---------- модальные окна ----------

  private showModal(kind: typeof this.modal, html: string): void {
    this.modal = kind;
    const m = $('evo-modal');
    m.innerHTML = `<div class="panel evo-panel${kind === 'settings' ? ' evo-panel-wide' : ''}">${html}</div>`;
    m.classList.add('show');
    m.querySelectorAll<HTMLElement>('[data-a]').forEach((b) => b.addEventListener('click', () => this.action(b.dataset.a!, b)));
  }

  private closeModal(): void {
    this.modal = 'none';
    $('evo-modal').classList.remove('show');
    $('evo-modal').innerHTML = '';
  }

  private action(a: string, el: HTMLElement): void {
    switch (a) {
      case 'new':
        {
          // Новый забег — всегда с мультика (его можно пропустить). Заставка с названием — только в самый первый раз.
          // «Продолжить» и «Ещё раз» после смерти идут без мультика.
          this.closeModal();
          const first = !introSeen();
          markIntroSeen();
          void (first ? playSplash(this.root) : Promise.resolve())
            .then(() => playIntro(this.root))
            .then(() => this.newRun());
        }
        break;
      case 'continue':
      case 'resume':
        this.continueRun();
        break;
      case 'settings':
        this.showSettings();
        break;
      case 'top':
        this.cycleTop();
        break;
      case 'exit':
        this.closeModal();
        this.exit();
        break;
      case 'evolve':
        this.evolve();
        break;
      case 'skin': {
        if (this.run) this.run.skin = el.dataset.id!;
        this.closeModal();
        const f = this.afterSkin;
        this.afterSkin = null;
        f?.();
        break;
      }
      case 'newAt':
        this.newRun(Number(el.dataset.epoch));
        break;
      case 'choose':
        this.run?.choose(el.dataset.id as (typeof MUTATIONS)[number]['id']);
        this.closeModal();
        break;
      default:
        break;
    }
  }

  private showStart(canContinue: boolean): void {
    const rec = loadRecords();
    const saved = loadRunData() as { epoch?: number; skin?: string } | null;
    const active = this.run && this.run.state !== 'dead' ? this.run : null;
    const maxEp = EPOCHS.length - 1;
    const clampEp = (e: number) => Math.max(0, Math.min(maxEp, Math.floor(e) || 0));
    const savedEpoch = active ? active.epoch : typeof saved?.epoch === 'number' ? clampEp(saved.epoch) : null;
    const currentEpoch = clampEp(savedEpoch ?? rec.bestEpoch);
    const reachedMax = clampEp(Math.max(rec.bestEpoch, savedEpoch ?? 0));
    const activeSkin = active ? active.skin : saved?.skin;
    const [skinsOpen, skinsTotal] = countUnlockedSkins();

    this.setEpochBg(currentEpoch);
    const curEp = EPOCHS[currentEpoch];
    const curPal = curEp.pal;
    const heroLabel = curEp.hero.charAt(0).toUpperCase() + curEp.hero.slice(1);
    const pipsHtml = EPOCHS.map((ep, i) => {
      const reached = i <= reachedMax;
      const isCur = i === currentEpoch;
      return `<i class="evo-hub-pip${reached ? ' reached' : ''}${isCur ? ' current' : ''}" style="--pip-c:${ep.pal.head}"></i>`;
    }).join('');

    this.modal = 'start';
    const m = $('evo-modal');
    m.innerHTML = `
      <div class="evo-hub" style="--hub-accent:${curPal.head};--hub-body:${curPal.body}">
        <header class="evo-hub-head">
          <h1 class="evo-hub-title">Эволюция</h1>
        </header>
        <main class="evo-hub-stage">
          <div class="evo-hub-hero-wrap">
            <div class="evo-hub-halo" aria-hidden="true"></div>
            <canvas class="evo-hub-hero" id="evo-hub-hero" width="560" height="360"></canvas>
          </div>
          <div class="evo-hub-caption">
            <div class="evo-hub-ep">Эпоха ${currentEpoch} · ${curEp.name}</div>
            <div class="evo-hub-heroname">${heroLabel}</div>
          </div>
          <div class="evo-hub-pips" aria-label="Прогресс эпох: ${currentEpoch} из ${maxEp}">
            ${pipsHtml}
          </div>
        </main>
        <footer class="evo-hub-dock">
          <dl class="evo-hub-stats">
            <div><dt>Эпоха</dt><dd>${rec.bestEpoch}<small>/${maxEp}</small></dd></div>
            <div><dt>Рекорд</dt><dd>${rec.bestScore}</dd></div>
            <div><dt>Поляны</dt><dd>${rec.totalGlades}</dd></div>
            <div><dt>Облики</dt><dd>${skinsOpen}<small>/${skinsTotal}</small></dd></div>
          </dl>
          <div class="evo-hub-actions">
            ${canContinue ? `<button class="btn btn-primary evo-hub-cta" data-a="continue">Продолжить · эпоха ${savedEpoch ?? currentEpoch}</button>` : ''}
            <button class="btn ${canContinue ? 'ghost evo-hub-new' : 'btn-primary evo-hub-cta'}" data-a="new">Новый забег</button>
            <div class="evo-hub-sec">
              <button class="btn ghost evo-hub-mini" data-a="settings">Генерация мира</button>
              <button class="btn ghost evo-hub-mini" data-a="exit">В меню</button>
            </div>
          </div>
        </footer>
      </div>`;
    m.classList.add('show');
    m.querySelectorAll<HTMLElement>('[data-a]').forEach((b) => b.addEventListener('click', () => this.action(b.dataset.a!, b)));
    const heroCv = document.getElementById('evo-hub-hero') as HTMLCanvasElement | null;
    if (heroCv) drawHubHero(heroCv, currentEpoch, activeSkin);
  }

  private showChoice(): void {
    const r = this.run!;
    this.showModal('choice', `
      <h2>Алтарь мутаций</h2>
      <p class="evo-sub">Выбери одну — на весь забег</p>
      <div class="evo-cards">${r.choices
        .map((id) => {
          const m = MUTATIONS.find((x) => x.id === id)!;
          return `<button class="evo-card" data-a="choose" data-id="${id}"><b>${m.name}</b><span>${m.desc}</span></button>`;
        })
        .join('')}</div>`);
  }

  private showDeath(): void {
    const r = this.run!;
    const rec = loadRecords();
    this.showModal('death', `
      <h2>Эпоха заново</h2>
      <p class="cause evo-cause">Причина: ${r.deathCause}</p>
      <dl class="stats evo-stats">
        <dt>Эпоха</dt><dd>${r.epoch}. ${r.epochName}</dd>
        <dt>Опыт</dt><dd>${Math.floor(r.xp)}</dd>
        <dt>Счёт</dt><dd>${r.score}</dd>
        <dt>Полян открыто</dt><dd>${r.gladesOpened}</dd>
        <dt>Рекорд</dt><dd>эпоха ${rec.bestEpoch} · ${rec.bestScore}</dd>
      </dl>
      <div class="evo-btns">
        <button class="btn btn-primary" data-a="continue">Ещё раз · эпоха ${r.epoch} «${r.epochName}»</button>
        <button class="btn ghost" data-a="exit">В меню</button>
      </div>`);
  }

  private evolve(): void {
    const r = this.run;
    if (!r || !r.canEvolve) return;
    sound.fanfare();
    haptic.notify('success');
    const from = r.epoch;
    this.closeModal();
    this.teach.onEvolve(r);
    r.evolve();
    r.state = 'evolving';
    this.modal = 'evolve';
    void playEvolve(this.root, from, r.epoch).then(() => {
      this.modal = 'none';
      this.setEpochBg(r.epoch);
      this.view.snapCamera(r);
      this.hud(r);
      r.state = 'ready';
      this.chooseSkin(r, () => this.toast('Свайпни, чтобы ползти'));
    });
  }

  /** Опыт набран: игра встаёт, крупная кнопка «Эволюционировать». */
  private showEvoReady(): void {
    sound.star();
    haptic.notify('success');
    const r = this.run!;
    const next = EPOCHS[r.epoch + 1];
    r.state = 'paused';
    this.showModal('evoReady', `
      <h2>Опыт набран!</h2>
      <p class="evo-sub">Пора меняться: ${EPOCHS[r.epoch].hero} → ${next.hero}</p>
      <div class="evo-btns">
        <button class="btn btn-primary evo-big" data-a="evolve">Эволюционировать</button>
      </div>`);
  }

  // ---------- настройки генерации ----------

  private showSettings(): void {
    const c = this.cfg;
    const num = (id: string, label: string, v: number, step = 1) => `<label>${label}<input type="number" step="${step}" data-k="${id}" value="${v}"></label>`;
    const arr = (id: string, label: string, v: number[]) => `<label class="wide">${label}<input type="text" data-arr="${id}" value="${v.join(', ')}"></label>`;
    const biomeRows = Object.keys(BIOME_DEFAULTS)
      .map((id) => {
        const b = c.biomes[id];
        const name = EPOCHS.flatMap((e) => e.biomes).find((x) => x.id === id)?.name ?? id;
        return `<div class="evo-brow"><label class="chk"><input type="checkbox" data-bon="${id}" ${b.on ? 'checked' : ''}>${name}</label>
          <label>плотн.<input type="number" step="0.1" data-bden="${id}" value="${b.density}"></label>
          <label>опыт<input type="number" step="0.1" data-bxp="${id}" value="${b.xp}"></label></div>`;
      })
      .join('');
    this.showModal('settings', `
      <h2>Генерация мира</h2>
      <div class="evo-presets">
        <button class="btn ghost" data-p="easy">Лёгкий</button><button class="btn ghost" data-p="normal">Обычный</button><button class="btn ghost" data-p="dense">Плотный</button>
      </div>
      <div class="evo-form">
        <label>Сид<select data-k="seedMode"><option value="random" ${c.seedMode === 'random' ? 'selected' : ''}>случайный</option><option value="fixed" ${c.seedMode === 'fixed' ? 'selected' : ''}>фиксированный</option></select></label>
        ${num('seed', 'Значение сида', c.seed)}
        ${num('chunk', 'Размер чанка', c.chunk)}
        ${num('gladeStep', 'Шаг полян', c.gladeStep)}
        ${num('gladeChance', 'Шанс поляны', c.gladeChance, 0.05)}
        ${num('gladeMinDist', 'Мин. расстояние полян', c.gladeMinDist)}
        ${num('firstGladeMin', 'До 1-й поляны, от', c.firstGladeMin)}
        ${num('firstGladeMax', 'До 1-й поляны, до', c.firstGladeMax)}
        ${num('gladeRMin', 'Радиус полян, мин', c.gladeRMin)}
        ${num('gladeRMax', 'Радиус полян, макс', c.gladeRMax)}
        ${GLADE_TYPES.map((t) => `<label>Вес: ${GLADE_INFO[t].name}<input type="range" min="0" max="6" step="0.5" data-w="${t}" value="${c.weights[t]}"></label>`).join('')}
        ${arr('density', 'Плотность мин по эпохам 0–8', c.density)}
        ${num('densityGrowth', 'Рост плотности на 100 клеток', c.densityGrowth, 0.05)}
        <label class="chk"><input type="checkbox" data-k="noGuess" ${c.noGuess ? 'checked' : ''}>Без угадываний</label>
        ${num('glowRadius', 'Радиус свечения полян', c.glowRadius)}
        ${num('beaconRadius', 'Радиус маячков', c.beaconRadius)}
        ${arr('tickMs', 'Тик змейки по эпохам, мс', c.tickMs)}
        ${arr('diceSec', 'Интервал кубика по эпохам, с (0 — нет)', c.diceSec)}
        ${arr('xp', 'Пороги опыта эпох 0–7', c.xp)}
        ${num('keysFrom', 'Ключи нужны с эпохи', c.keysFrom)}
        ${num('keysBase', 'Ключей на первой такой эпохе', c.keysBase)}
        ${num('zoomMs', 'Зоркость: длительность, мс', c.zoomMs)}
        ${num('zoomCooldownMs', 'Зоркость: перезарядка, мс', c.zoomCooldownMs)}
        ${num('biomeSize', 'Размер биомов (40–80)', c.biomeSize)}
        <h3>Биомы</h3>${biomeRows}
      </div>
      <div class="evo-btns">
        <button class="btn btn-primary" data-s="regen">Перегенерировать мир</button>
        <button class="btn ghost" data-s="save">Сохранить</button>
        <button class="btn ghost" data-s="back">Назад</button>
      </div>`);
    const m = $('evo-modal');
    m.querySelectorAll<HTMLElement>('[data-p]').forEach((b) =>
      b.addEventListener('click', () => {
        this.cfg = presetConfig(b.dataset.p as 'easy' | 'normal' | 'dense');
        saveConfig(this.cfg);
        this.showSettings();
      }),
    );
    m.querySelectorAll<HTMLElement>('[data-s]').forEach((b) =>
      b.addEventListener('click', () => {
        const s = b.dataset.s;
        if (s !== 'back') {
          this.cfg = this.readForm();
          saveConfig(this.cfg);
        }
        if (s === 'regen') {
          if (this.run && this.run.state !== 'dead') this.run.regenerate(this.cfg);
          else this.run = new Run(this.cfg);
          this.setEpochBg(this.run.epoch);
          this.view.snapCamera(this.run);
          this.hud(this.run);
          saveRun(this.run);
          this.closeModal();
          this.toast('Мир перегенерирован');
          return;
        }
        if (this.run && this.run.state !== 'dead') this.pauseFromSettings();
        else this.showStart(!!loadRunData());
      }),
    );
  }

  private pauseFromSettings(): void {
    this.modal = 'none';
    this.pause();
  }

  private readForm(): EvoConfig {
    const m = $('evo-modal');
    const c: EvoConfig = JSON.parse(JSON.stringify(this.cfg));
    const rec = c as unknown as Record<string, unknown>;
    m.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-k]').forEach((el) => {
      const k = el.dataset.k!;
      if (el instanceof HTMLInputElement && el.type === 'checkbox') rec[k] = el.checked;
      else if (k === 'seedMode') rec[k] = el.value;
      else if (el.value !== '' && Number.isFinite(+el.value)) rec[k] = +el.value;
    });
    m.querySelectorAll<HTMLInputElement>('[data-arr]').forEach((el) => {
      const v = el.value.split(/[,;\s]+/).filter(Boolean).map(Number).filter(Number.isFinite);
      if (v.length) rec[el.dataset.arr!] = v;
    });
    m.querySelectorAll<HTMLInputElement>('[data-w]').forEach((el) => (c.weights[el.dataset.w as keyof typeof c.weights] = +el.value));
    m.querySelectorAll<HTMLInputElement>('[data-bon]').forEach((el) => (c.biomes[el.dataset.bon!].on = el.checked));
    m.querySelectorAll<HTMLInputElement>('[data-bden]').forEach((el) => (c.biomes[el.dataset.bden!].density = +el.value || 1));
    m.querySelectorAll<HTMLInputElement>('[data-bxp]').forEach((el) => (c.biomes[el.dataset.bxp!].xp = +el.value || 1));
    c.chunk = Math.max(8, Math.min(64, Math.round(c.chunk)));
    c.gladeRMin = Math.max(2, c.gladeRMin);
    c.gladeRMax = Math.max(c.gladeRMin, c.gladeRMax);
    c.biomeSize = Math.max(40, Math.min(80, c.biomeSize));
    return c;
  }
}

/** Превью облика: живой герой на фоне своего биома. */
export function drawSkinPreview(cv: HTMLCanvasElement, sk: Skin, epoch: number): void {
  const W = 132;
  const H = 72;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (cv.width !== W * dpr || cv.height !== H * dpr) {
    cv.width = W * dpr;
    cv.height = H * dpr;
  }
  const ctx = cv.getContext('2d')!;
  const biome = sk.biome ? EPOCHS[epoch]?.biomes.find((b) => b.id === sk.biome) : undefined;
  const envPal = biome?.pal ? { ...EPOCHS[epoch].pal, ...biome.pal } : EPOCHS[epoch].pal;
  const pal = sk.pal ? { ...envPal, ...sk.pal } : envPal;

  const c = 24;
  const pts = [
    { x: W - 30, y: H * 0.49 },
    { x: W - 50, y: H * 0.50 },
    { x: W - 70, y: H * 0.43 },
    { x: W - 90, y: H * 0.56 },
    { x: W - 110, y: H * 0.47 },
  ];
  const headAng = Math.atan2(pts[0].y - pts[1].y, pts[0].x - pts[1].x);
  const dense: { x: number; y: number }[] = [];
  if (sk.variant) {
    for (let i = 0; i < pts.length - 1; i++) {
      for (let k = 0; k < 4; k++) {
        dense.push({
          x: pts[i].x + ((pts[i + 1].x - pts[i].x) * k) / 4,
          y: pts[i].y + ((pts[i + 1].y - pts[i].y) * k) / 4,
        });
      }
    }
    dense.push(pts[pts.length - 1]);
  }

  const reduceMotion =
    document.body.classList.contains('reduce-motion') ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const render = (now: number) => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = pal.open;
    ctx.fillRect(0, 0, W, H);

    // Мягкий фоновый градиент биома для глубины карточки.
    const bgGrad = ctx.createRadialGradient(W * 0.58, H * 0.45, 6, W * 0.5, H * 0.5, W * 0.68);
    bgGrad.addColorStop(0, 'rgba(255, 255, 255, 0.07)');
    bgGrad.addColorStop(1, 'rgba(4, 6, 14, 0.34)');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    if (sk.variant) {
      drawCreature({
        ctx,
        variant: sk.variant,
        chunks: [dense],
        hx: pts[0].x,
        hy: pts[0].y,
        headAng,
        c,
        emotion: 'normal',
        now,
        reduceMotion,
        blink: false,
        staticWave: reduceMotion,
      });
      return;
    }

    if (sk.lizardLook) {
      drawLizard({
        ctx,
        pts,
        headAng,
        c,
        now,
        pal,
        emotion: 'normal',
        look: sk.lizardLook,
        stepPhase: reduceMotion ? 0.65 : 0.65 + (now / 1000) * 4.2,
        reduceMotion,
      });
      return;
    }

    drawAmoeba({
      ctx,
      pts,
      headAng,
      c,
      now,
      pal,
      emotion: 'normal',
      look: sk.look,
      reduceMotion,
    });
  };

  render(reduceMotion ? 700 : performance.now());
  if (reduceMotion) return;
  const tick = (t: number) => {
    if (!cv.isConnected) return;
    render(t);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function countUnlockedSkins(): [number, number] {
  let open = new Set<string>();
  try {
    open = new Set(JSON.parse(localStorage.getItem('snake-sweeper:evoSkins') || '[]') as string[]);
  } catch {
    /* приватный режим */
  }
  const unlocked = SKINS.filter((s) => !s.biome || open.has(s.id)).length;
  return [unlocked, SKINS.length];
}

export function drawHubHero(cv: HTMLCanvasElement, epoch: number, skinId: string | undefined): void {
  const W = 280;
  const H = 180;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (cv.width !== W * dpr || cv.height !== H * dpr) {
    cv.width = W * dpr;
    cv.height = H * dpr;
  }
  const ctx = cv.getContext('2d')!;
  const sk = skinId ? skinById(skinId) : undefined;
  const basePal = EPOCHS[Math.min(epoch, EPOCHS.length - 1)].pal;
  const pal = sk?.pal ? { ...basePal, ...sk.pal } : basePal;
  const c = 58;
  const N = 16;
  const bodyLen = c * 2.95;
  const reduceMotion =
    document.body.classList.contains('reduce-motion') ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const buildPose = (now: number) => {
    const t = reduceMotion ? 700 : now;
    const cx = W * 0.54 + (reduceMotion ? 0 : Math.cos(t / 1150) * 3.5);
    const cy = H * 0.51 + (reduceMotion ? 0 : Math.sin(t / 720) * 5.5);
    const facingAng = -0.14 + (reduceMotion ? 0 : Math.sin(t / 980) * 0.055);
    const cosF = Math.cos(facingAng);
    const sinF = Math.sin(facingAng);
    const perpX = -sinF;
    const perpY = cosF;
    const swim = t / 240;
    const pts: { x: number; y: number }[] = [];
    for (let i = 0; i < N; i++) {
      const u = i / (N - 1);
      const along = (0.36 - u) * bodyLen;
      const wave = Math.sin(swim - u * 3.8) * c * 0.19 * (0.28 + 0.72 * u);
      pts.push({
        x: cx + cosF * along + perpX * wave,
        y: cy + sinF * along + perpY * wave,
      });
    }
    const headAng = Math.atan2(pts[0].y - pts[1].y, pts[0].x - pts[1].x);
    return { pts, headAng };
  };

  const render = (now: number) => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const { pts, headAng } = buildPose(now);
    if (epoch === 0) {
      drawAmoeba({ ctx, pts, headAng, c, now, pal, emotion: 'normal', look: sk?.look, reduceMotion });
    } else if (epoch === 1) {
      drawCreature({
        ctx,
        variant: sk?.variant ?? 'catboss',
        chunks: [pts],
        hx: pts[0].x,
        hy: pts[0].y,
        headAng,
        c,
        emotion: 'normal',
        now,
        reduceMotion,
        blink: false,
        staticWave: reduceMotion,
      });
    } else if (epoch === 2) {
      drawLizard({
        ctx,
        pts,
        headAng,
        c,
        now,
        pal,
        emotion: 'normal',
        look: sk?.lizardLook,
        stepPhase: reduceMotion ? 0.65 : 0.65 + (now / 1000) * 4.2,
        reduceMotion,
      });
    } else {
      drawGenericHubHero(ctx, epoch, pts, headAng, c, now, pal, reduceMotion);
    }
  };

  render(reduceMotion ? 700 : performance.now());
  if (reduceMotion) return;
  const tick = (t: number) => {
    if (!cv.isConnected) return;
    render(t);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function traceSmoothTube(
  ctx: CanvasRenderingContext2D,
  sp: { x: number; y: number; r: number; nx: number; ny: number }[],
  mul: number,
  oy = 0,
): void {
  const n = sp.length;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const p = sp[i];
    const x = p.x + p.nx * p.r * mul;
    const y = p.y + p.ny * p.r * mul + oy;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  const tail = sp[n - 1];
  const prev = sp[n - 2];
  const tAng = Math.atan2(tail.y - prev.y, tail.x - prev.x);
  ctx.arc(tail.x, tail.y + oy, tail.r * mul, tAng - Math.PI / 2, tAng + Math.PI / 2);
  for (let i = n - 1; i >= 0; i--) {
    const p = sp[i];
    ctx.lineTo(p.x - p.nx * p.r * mul, p.y - p.ny * p.r * mul + oy);
  }
  const head = sp[0];
  const next = sp[1];
  const hAng = Math.atan2(head.y - next.y, head.x - next.x);
  ctx.arc(head.x, head.y + oy, head.r * mul, hAng + Math.PI / 2, hAng - Math.PI / 2);
  ctx.closePath();
}

function drawGenericHubHero(
  ctx: CanvasRenderingContext2D,
  epochIdx: number,
  pts: { x: number; y: number }[],
  headAng: number,
  c: number,
  now: number,
  pal: (typeof EPOCHS)[number]['pal'],
  reduceMotion: boolean,
): void {
  const t = reduceMotion ? 700 : now;
  const sub = 48;
  const samples: { x: number; y: number; r: number; nx: number; ny: number }[] = [];
  for (let k = 0; k <= sub; k++) {
    const u = k / sub;
    const f = u * (pts.length - 1);
    const i0 = Math.min(pts.length - 2, Math.floor(f));
    const q = f - i0;
    const p0 = pts[i0];
    const p1 = pts[i0 + 1];
    const bx = p0.x + (p1.x - p0.x) * q;
    const by = p0.y + (p1.y - p0.y) * q;
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const wob = Math.pow(u, 1.35) * Math.sin(t / 220 - u * 4.2) * c * 0.055;
    const r = c * (0.40 - 0.27 * Math.pow(u, 0.85));
    samples.push({ x: bx + nx * wob, y: by + ny * wob, r, nx, ny });
  }

  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  traceSmoothTube(ctx, samples, 1.04, c * 0.06);
  ctx.fill();
  ctx.fillStyle = '#090d16';
  traceSmoothTube(ctx, samples, 1.02);
  ctx.fill();
  ctx.fillStyle = pal.body;
  traceSmoothTube(ctx, samples, 0.90);
  ctx.fill();
  ctx.fillStyle = pal.head;
  ctx.globalAlpha = 0.34;
  traceSmoothTube(ctx, samples, 0.46, -c * 0.02);
  ctx.fill();
  ctx.globalAlpha = 1;

  if (epochIdx >= 6) {
    for (const frac of [0.26, 0.46, 0.66, 0.84]) {
      const p = samples[Math.min(samples.length - 1, Math.floor(samples.length * frac))];
      ctx.fillStyle = pal.head;
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(2, p.r * 0.34), 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    for (const [frac, side] of [[0.28, -0.32], [0.48, 0.30], [0.68, -0.24]] as const) {
      const p = samples[Math.min(samples.length - 1, Math.floor(samples.length * frac))];
      ctx.fillStyle = 'rgba(8, 12, 20, 0.28)';
      ctx.beginPath();
      ctx.arc(p.x + p.nx * p.r * side, p.y + p.ny * p.r * side, Math.max(2, p.r * 0.28), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const h = samples[0];
  ctx.save();
  ctx.translate(h.x, h.y);
  ctx.rotate(headAng);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(c * 0.04, c * 0.05, c * 0.46, c * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#090d16';
  ctx.beginPath();
  ctx.ellipse(c * 0.03, 0, c * 0.45, c * 0.41, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = pal.head;
  ctx.beginPath();
  ctx.ellipse(c * 0.02, -c * 0.015, c * 0.39, c * 0.35, 0, 0, Math.PI * 2);
  ctx.fill();

  // Усмешка и прищуренные глаза с характером (в стиле slither/catfish).
  ctx.strokeStyle = '#111622';
  ctx.lineWidth = Math.max(1.8, c * 0.042);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(c * 0.23, c * 0.02, c * 0.14, -0.35, 0.65);
  ctx.stroke();

  const blink = !reduceMotion && t % 3600 < 120;
  for (const s of [-1, 1] as const) {
    const ex = c * 0.14;
    const ey = s * c * 0.185;
    const er = c * 0.125;
    if (blink) {
      ctx.strokeStyle = '#0c1018';
      ctx.lineWidth = Math.max(1.8, c * 0.044);
      ctx.beginPath();
      ctx.moveTo(ex, ey - er * 0.72);
      ctx.lineTo(ex, ey + er * 0.72);
      ctx.stroke();
      continue;
    }
    ctx.fillStyle = '#F4F7FC';
    ctx.beginPath();
    ctx.arc(ex, ey, er, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0c1018';
    ctx.beginPath();
    ctx.arc(ex + er * 0.28, ey, er * 0.50, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(ex + er * 0.10, ey - er * 0.24, Math.max(1.0, er * 0.22), 0, Math.PI * 2);
    ctx.fill();
    // Прищуренное веко сверху-сзади для хитрого/уверенного вида.
    ctx.fillStyle = pal.body;
    ctx.beginPath();
    ctx.arc(ex, ey, er + 0.6, Math.PI * 0.78, Math.PI * 1.48);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/** Звук и вибрация на каждое событие забега. */
export function feel(e: FxEvent): void {
  switch (e.t) {
    case 'open':
      if (e.head) {
        if (e.keys.length >= 4) sound.cascade(e.keys.length);
        else sound.open();
        haptic.impact('light');
      }
      break;
    case 'defuse':
      if (e.mines.length) {
        sound.defuse();
        haptic.notify('success');
      } else sound.emptyDefuse();
      break;
    case 'glade':
      sound.waypoint();
      haptic.notify('success');
      break;
    case 'bump':
      sound.mercy();
      haptic.impact('medium');
      break;
    case 'mercy':
      sound.fuguBump();
      haptic.impact('heavy');
      break;
    case 'death':
      sound.death();
      haptic.notify('error');
      break;
    case 'reverse':
      sound.reverse();
      haptic.impact('medium');
      break;
    case 'dice':
      if (e.kind === 'split') sound.splash();
      else if (e.kind === 'bubble') sound.bubble();
      else if (e.kind === 'fry') sound.swish();
      else sound.dice();
      haptic.impact(e.kind === 'virus' || e.kind === 'eel' || e.kind === 'puff' ? 'medium' : 'light');
      break;
    case 'berrySpawn':
      sound.pop(0);
      break;
    case 'berry':
      sound.eat(e.xp);
      haptic.impact('light');
      break;
    case 'xpFull':
      sound.star();
      haptic.notify('success');
      break;
    case 'shrink':
      e.cells.forEach((_, k) => sound.pop(k));
      break;
    case 'found':
      sound.grumble();
      haptic.impact('medium');
      break;
    case 'splitPop':
      sound.pop(1);
      break;
    case 'infect':
      sound.slurp();
      haptic.notify('warning');
      break;
    case 'virusMiss':
      sound.dig();
      haptic.impact('light');
      break;
    case 'bubblePop':
      sound.bubblePop();
      haptic.impact('medium');
      break;
    case 'eelStrike':
      sound.zap();
      haptic.impact('heavy');
      break;
    default:
      break;
  }
}
