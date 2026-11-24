/**
 * Тематические объекты миров — плоские SVG-иллюстрации без внешних файлов.
 * Каждый объект рисуется в квадрате 100×100; анимации — CSS-классы из v2.css (art-*).
 */

const svg = (body: string, cls = '') => `<svg class="art ${cls}" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;

// ---------- Цифровой ----------

export const monitor = () =>
  svg(`<rect x="10" y="14" width="80" height="54" rx="6" fill="#0b1830" stroke="#3bf5c9" stroke-width="3"/>
  <g class="art-code" fill="#3bf5c9"><rect x="18" y="24" width="30" height="4" rx="2"/><rect x="18" y="33" width="46" height="4" rx="2" opacity=".7"/>
  <rect x="24" y="42" width="34" height="4" rx="2" opacity=".85"/><rect x="18" y="51" width="22" height="4" rx="2" fill="#ff5ea8"/></g>
  <rect x="44" y="68" width="12" height="12" fill="#1e3a5c"/><rect x="30" y="80" width="40" height="6" rx="3" fill="#2b5a8a"/>`);

export const robot = () =>
  svg(`<line x1="50" y1="8" x2="50" y2="22" stroke="#9ad7ff" stroke-width="3"/><circle cx="50" cy="8" r="5" fill="#ff5ea8" class="art-blink"/>
  <rect x="24" y="22" width="52" height="40" rx="10" fill="#2a6fd6"/><rect x="30" y="30" width="40" height="22" rx="6" fill="#0b1830"/>
  <circle cx="42" cy="41" r="5" fill="#3bf5c9" class="art-blink"/><circle cx="58" cy="41" r="5" fill="#3bf5c9" class="art-blink"/>
  <rect x="32" y="64" width="36" height="26" rx="6" fill="#3d86f0"/><rect x="40" y="70" width="20" height="6" rx="3" fill="#ffd166"/>`, 'art-bob');

export const cube = (hue = '#3bf5c9') =>
  svg(`<polygon points="50,12 86,32 50,52 14,32" fill="${hue}" opacity=".9"/><polygon points="14,32 50,52 50,90 14,70" fill="${hue}" opacity=".55"/>
  <polygon points="86,32 50,52 50,90 86,70" fill="${hue}" opacity=".35"/>`, 'art-spin art-glow');

export const chip = () =>
  svg(`<g stroke="#3bf5c9" stroke-width="4">${[25, 40, 55, 70].map((v) => `<line x1="${v}" y1="8" x2="${v}" y2="20"/><line x1="${v}" y1="80" x2="${v}" y2="92"/><line x1="8" y1="${v}" x2="20" y2="${v}"/><line x1="80" y1="${v}" x2="92" y2="${v}"/>`).join('')}</g>
  <rect x="20" y="20" width="60" height="60" rx="8" fill="#13233f" stroke="#3bf5c9" stroke-width="3"/><rect x="36" y="36" width="28" height="28" rx="4" fill="#3bf5c9" class="art-pulse"/>`);

// ---------- Средневековье ----------

export const castle = () =>
  svg(`<rect x="14" y="40" width="72" height="52" fill="#8a6a4a"/><rect x="8" y="26" width="20" height="66" fill="#a07a52"/><rect x="72" y="26" width="20" height="66" fill="#a07a52"/>
  ${[8, 16, 24, 72, 80, 88].map((x) => `<rect x="${x - 3}" y="20" width="6" height="7" fill="#a07a52"/>`).join('')}
  ${[18, 30, 42, 54, 66, 78].map((x) => `<rect x="${x - 3}" y="35" width="6" height="6" fill="#8a6a4a"/>`).join('')}
  <path d="M40 92 V70 a10 10 0 0 1 20 0 V92 Z" fill="#3a2516"/><rect x="15" y="46" width="6" height="10" rx="3" fill="#ffcf6b"/><rect x="79" y="46" width="6" height="10" rx="3" fill="#ffcf6b"/>
  <line x1="18" y1="4" x2="18" y2="26" stroke="#5a4030" stroke-width="2"/><path class="art-flag" d="M18 5 L34 9 L18 14 Z" fill="#e5484d"/>`);

export const knight = () =>
  svg(`<path class="art-plume" d="M50 6 C62 4 66 14 58 20" fill="none" stroke="#e5484d" stroke-width="6" stroke-linecap="round"/>
  <path d="M34 18 h32 v18 a16 14 0 0 1 -32 0 Z" fill="#c9d1db"/><rect x="38" y="26" width="24" height="4" fill="#1a1f29"/>
  <rect x="32" y="44" width="36" height="32" rx="6" fill="#8f9bab"/><rect x="36" y="76" width="10" height="16" fill="#6c7787"/><rect x="54" y="76" width="10" height="16" fill="#6c7787"/>
  <path d="M10 46 h22 v20 c0 10 -11 16 -11 16 s-11 -6 -11 -16 Z" fill="#2a5fc9" stroke="#ffd166" stroke-width="2"/><path d="M21 50 v26 M13 60 h16" stroke="#ffd166" stroke-width="3"/>
  <line x1="78" y1="20" x2="78" y2="70" stroke="#dfe6ee" stroke-width="4"/><rect x="71" y="66" width="14" height="4" fill="#ffd166"/><rect x="76" y="70" width="4" height="10" fill="#7a4a2a"/>`, 'art-bob');

export const bow = () =>
  svg(`<path d="M30 10 C78 30 78 70 30 90" fill="none" stroke="#a0662f" stroke-width="6" stroke-linecap="round"/><line x1="30" y1="10" x2="30" y2="90" stroke="#e8dcc4" stroke-width="1.5"/>
  <line x1="18" y1="50" x2="90" y2="50" stroke="#c99a5e" stroke-width="3"/><polygon points="90,50 80,44 80,56" fill="#c9d1db"/><path d="M18 50 l-8 -6 M18 50 l-8 6" stroke="#e5484d" stroke-width="3"/>`, 'art-tilt');

export const drakkar = () =>
  svg(`<path d="M6 66 Q50 92 94 66 L86 60 H14 Z" fill="#8a5a2e"/><path d="M6 66 Q4 50 14 46" stroke="#8a5a2e" stroke-width="5" fill="none"/><circle cx="14" cy="45" r="4" fill="#e5a33d"/>
  ${[24, 36, 48, 60, 72].map((x) => `<circle cx="${x}" cy="64" r="5" fill="${x % 24 === 0 ? '#e5484d' : '#ffd166'}" stroke="#5a3a1e" stroke-width="1.5"/>`).join('')}
  <line x1="50" y1="14" x2="50" y2="60" stroke="#5a3a1e" stroke-width="3"/>
  <g class="art-sail"><path d="M28 18 H72 L68 52 H32 Z" fill="#f0e6d2"/><path d="M29 26 H71 L70.3 30 H29.7 Z M30.3 34 H69.7 L69 38 H31 Z M31.6 42 H68.4 L67.7 46 H32.3 Z" fill="#e5484d"/></g><path d="M0 74 Q25 68 50 74 T100 74" stroke="#5cc8f0" stroke-width="3" fill="none" class="art-wave"/>`, 'art-rock');

export const vikingHelmet = () =>
  svg(`<path d="M26 40 C10 34 8 16 14 8 C18 22 24 28 32 32 Z" fill="#f0e6d2"/><path d="M74 40 C90 34 92 16 86 8 C82 22 76 28 68 32 Z" fill="#f0e6d2"/>
  <path d="M24 58 a26 26 0 0 1 52 0 Z" fill="#9aa4b2"/><rect x="22" y="56" width="56" height="8" rx="3" fill="#c99a5e"/><rect x="46" y="58" width="8" height="24" rx="3" fill="#9aa4b2"/>`, 'art-bob');

// ---------- Лес ----------

export const tent = () =>
  svg(`<polygon points="50,14 92,86 8,86" fill="#e5484d"/><polygon points="50,14 64,86 36,86" fill="#b8333a"/><polygon class="art-flap" points="50,40 60,86 50,86" fill="#ffd166"/>
  <line x1="50" y1="6" x2="50" y2="16" stroke="#6b4a2a" stroke-width="3"/><path d="M50 6 l10 3 -10 3" fill="#3bf5c9"/>`);

export const campfire = () =>
  svg(`<ellipse cx="50" cy="84" rx="34" ry="8" fill="rgba(255,150,60,.35)" class="art-pulse"/>
  <rect x="22" y="74" width="56" height="9" rx="4" fill="#6b4a2a" transform="rotate(-12 50 78)"/><rect x="22" y="74" width="56" height="9" rx="4" fill="#7d5733" transform="rotate(12 50 78)"/>
  <path class="art-flame" d="M50 22 C64 40 70 52 62 66 C58 74 42 74 38 66 C30 52 40 44 46 34 C46 46 52 48 54 40 C56 34 52 28 50 22 Z" fill="#ff7a2a"/>
  <path class="art-flame art-flame2" d="M50 44 C58 54 60 62 55 68 C52 72 47 72 45 68 C41 60 46 54 50 44 Z" fill="#ffd166"/>
  <circle class="art-spark" cx="44" cy="20" r="2" fill="#ffd166"/><circle class="art-spark art-spark2" cx="58" cy="16" r="1.6" fill="#ffb347"/>`, 'art-glow-warm');

export const pine = (c = '#1f7a45') =>
  svg(`<rect x="46" y="76" width="8" height="18" fill="#5a3a1e"/><polygon points="50,6 78,40 22,40" fill="${c}"/><polygon points="50,24 84,62 16,62" fill="${c}"/><polygon points="50,44 90,82 10,82" fill="${c}"/>`, 'art-sway');

export const mushroom = () =>
  svg(`<rect x="40" y="52" width="20" height="34" rx="8" fill="#f0e6d2"/><path d="M14 56 a36 30 0 0 1 72 0 Z" fill="#e5484d"/>
  <circle cx="34" cy="42" r="5" fill="#fff"/><circle cx="56" cy="34" r="6" fill="#fff"/><circle cx="70" cy="48" r="4" fill="#fff"/><circle cx="44" cy="52" r="3" fill="#fff"/>`);

export const owl = () =>
  svg(`<rect x="4" y="80" width="92" height="8" rx="4" fill="#5a3a1e"/><ellipse cx="50" cy="56" rx="24" ry="28" fill="#8a6a4a"/><ellipse cx="50" cy="64" rx="15" ry="18" fill="#c9a87a"/>
  <polygon points="30,30 38,22 40,34" fill="#8a6a4a"/><polygon points="70,30 62,22 60,34" fill="#8a6a4a"/>
  <circle cx="40" cy="44" r="9" fill="#ffd166"/><circle cx="60" cy="44" r="9" fill="#ffd166"/>
  <g class="art-eyes"><circle cx="40" cy="44" r="4" fill="#1a1208"/><circle cx="60" cy="44" r="4" fill="#1a1208"/></g><polygon points="50,50 46,56 54,56" fill="#e5a33d"/>`);

// ---------- Подводный ----------

export const fish = (body = '#ff8a3d', fin = '#ffd166') =>
  svg(`<polygon class="art-tail" points="18,50 4,36 4,64" fill="${fin}"/><ellipse cx="46" cy="50" rx="32" ry="20" fill="${body}"/>
  <path d="M34 32 q8 -10 18 0" fill="${fin}"/><path d="M30 34 v32 M42 31 v38" stroke="#fff" stroke-width="4" opacity=".55"/>
  <circle cx="64" cy="45" r="6" fill="#fff"/><circle cx="66" cy="45" r="3" fill="#10202a"/><path d="M76 54 q-4 3 -8 1" stroke="#10202a" stroke-width="2" fill="none"/>`);

export const coral = (c = '#ff5ea8') =>
  svg(`<g stroke="${c}" stroke-width="7" stroke-linecap="round" fill="none"><path d="M50 96 V56 M50 70 L30 46 V30 M50 64 L70 44 V24 M30 46 L18 38 M70 44 L84 40 M50 56 V36"/></g>
  <g fill="${c}"><circle cx="30" cy="28" r="5"/><circle cx="70" cy="22" r="5"/><circle cx="18" cy="36" r="4"/><circle cx="84" cy="38" r="4"/><circle cx="50" cy="34" r="5"/></g>`, 'art-sway');

export const starfish = () =>
  svg(`<path d="M50 8 L61 38 L94 39 L68 58 L78 90 L50 71 L22 90 L32 58 L6 39 L39 38 Z" fill="#ff8a3d" stroke="#ffb070" stroke-width="3" stroke-linejoin="round"/>
  ${[[50, 30], [70, 45], [62, 70], [38, 70], [30, 45]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3" fill="#ffd9b0"/>`).join('')}`, 'art-spin-slow');

export const shell = () =>
  svg(`<path d="M50 88 L14 46 a38 38 0 0 1 72 0 Z" fill="#ffc0d4"/>${[22, 34, 50, 66, 78].map((x) => `<line x1="50" y1="88" x2="${x}" y2="${x === 50 ? 12 : 26}" stroke="#e58aa6" stroke-width="3"/>`).join('')}`);

export const turtle = () =>
  svg(`<ellipse class="art-paddle" cx="66" cy="32" rx="13" ry="5" fill="#7ed6a0" transform="rotate(-25 66 32)"/><ellipse class="art-paddle art-paddle2" cx="66" cy="76" rx="13" ry="5" fill="#7ed6a0" transform="rotate(25 66 76)"/>
  <ellipse cx="28" cy="40" rx="8" ry="4" fill="#7ed6a0"/><ellipse cx="28" cy="68" rx="8" ry="4" fill="#7ed6a0"/><polygon points="14,54 22,50 22,58" fill="#7ed6a0"/>
  <ellipse cx="50" cy="54" rx="30" ry="22" fill="#2f9e6a"/>
  <path d="M50 34 L62 44 L58 60 L42 60 L38 44 Z" fill="#3fb57c" stroke="#1d6b47" stroke-width="2"/><path d="M38 44 L24 50 M62 44 L76 50 M42 60 L32 70 M58 60 L68 70 M50 34 V32" stroke="#1d6b47" stroke-width="2"/>
  <ellipse cx="86" cy="54" rx="10" ry="8" fill="#7ed6a0"/><circle cx="90" cy="51" r="2" fill="#10202a"/>`);

// ---------- Космос ----------

export const rocket = () =>
  svg(`<path class="art-flame" d="M42 76 Q50 98 58 76 Z" fill="#ffb347"/><path class="art-flame art-flame2" d="M46 76 Q50 90 54 76 Z" fill="#fff3c4"/>
  <path d="M50 6 C68 20 66 52 62 76 H38 C34 52 32 20 50 6 Z" fill="#e8ecf5"/><circle cx="50" cy="36" r="8" fill="#5cc8f0" stroke="#7a8cbc" stroke-width="3"/>
  <path d="M38 58 L24 76 H38 Z" fill="#e5484d"/><path d="M62 58 L76 76 H62 Z" fill="#e5484d"/><path d="M44 12 Q50 6 56 12" fill="#e5484d"/>`, 'art-bob');

export const astronaut = () =>
  svg(`<rect x="34" y="44" width="32" height="34" rx="10" fill="#e8ecf5"/><circle cx="50" cy="32" r="18" fill="#e8ecf5"/><ellipse cx="50" cy="32" rx="12" ry="10" fill="#28357a"/>
  <ellipse cx="45" cy="29" rx="4" ry="3" fill="#8c9bf0" opacity=".8"/><rect x="40" y="52" width="20" height="10" rx="3" fill="#c08bff"/>
  <rect x="22" y="47" width="16" height="10" rx="5" fill="#e8ecf5" transform="rotate(-30 36 52)"/><rect x="62" y="47" width="16" height="10" rx="5" fill="#e8ecf5" transform="rotate(30 64 52)"/>
  <rect x="36" y="76" width="10" height="14" rx="4" fill="#e8ecf5"/><rect x="54" y="76" width="10" height="14" rx="4" fill="#e8ecf5"/>`, 'art-float');

export const ufo = () =>
  svg(`<defs><linearGradient id="ufob" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b8ffd8" stop-opacity=".7"/><stop offset="1" stop-color="#b8ffd8" stop-opacity="0"/></linearGradient></defs><polygon class="art-beam" points="38,52 62,52 82,96 18,96" fill="url(#ufob)"/><ellipse cx="50" cy="44" rx="40" ry="12" fill="#9aa4b2"/>
  <path d="M30 40 a20 18 0 0 1 40 0 Z" fill="#7ee0ff" opacity=".85"/>${[22, 36, 50, 64, 78].map((x, k) => `<circle cx="${x}" cy="47" r="3" fill="${k % 2 ? '#ffd166' : '#ff5ea8'}" class="art-blink"/>`).join('')}`, 'art-float');

let planetN = 0;
/** Планета с кольцом: задняя часть кольца, планета (полосы обрезаны по кругу), передняя дуга кольца. */
export const ringPlanet = (c1 = '#ffb070', c2 = '#c05a2a') => {
  const id = 'pc' + planetN++;
  return svg(`<defs><clipPath id="${id}"><circle cx="50" cy="50" r="26"/></clipPath></defs>
  <g transform="rotate(-18 50 50)"><path d="M4 50 A46 13 0 0 1 96 50" fill="none" stroke="#f0d9b0" stroke-width="4" opacity=".55"/></g>
  <circle cx="50" cy="50" r="26" fill="${c1}"/>
  <g clip-path="url(#${id})"><path d="M20 40 H80 M20 52 H80 M20 62 H80" stroke="${c2}" stroke-width="5" opacity=".55"/><circle cx="40" cy="40" r="10" fill="#fff" opacity=".18"/></g>
  <g transform="rotate(-18 50 50)"><path d="M4 50 A46 13 0 0 0 96 50" fill="none" stroke="#f0d9b0" stroke-width="4.5"/></g>`, 'art-float');
};

export const comet = () =>
  svg(`<path d="M86 14 L20 70" stroke="url(#cg)" stroke-width="10" stroke-linecap="round"/><defs><linearGradient id="cg" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#9ad7ff"/></linearGradient></defs>
  <circle cx="20" cy="72" r="9" fill="#e8f6ff"/>`, 'art-comet');

// ---------- Лава ----------

export const volcano = () =>
  svg(`<polygon points="8,94 40,30 60,30 92,94" fill="#3a1a12"/><polygon points="40,30 60,30 56,40 44,40" fill="#ff6a3d"/>
  <path d="M46 40 C44 56 50 62 46 78 M56 40 C60 54 54 64 60 86" stroke="#ff6a3d" stroke-width="4" fill="none" class="art-pulse"/>
  <circle class="art-lava1" cx="50" cy="26" r="5" fill="#ffb347"/><circle class="art-lava2" cx="44" cy="22" r="4" fill="#ff6a3d"/><circle class="art-lava3" cx="56" cy="20" r="3.5" fill="#ffd166"/>`, 'art-glow-hot');

export const dragon = () =>
  svg(`<path class="art-wing" d="M44 46 L18 14 L22 34 L8 30 Z" fill="#6a1a1a"/><path class="art-wing art-wing2" d="M56 46 L82 14 L78 34 L92 30 Z" fill="#6a1a1a"/>
  <ellipse cx="50" cy="52" rx="16" ry="10" fill="#a52a2a"/><path d="M64 50 Q80 44 84 54 Q76 52 70 58 Z" fill="#a52a2a"/><circle cx="78" cy="51" r="1.8" fill="#ffd166"/>
  <path d="M34 54 Q18 62 10 76 Q24 70 36 60" fill="#a52a2a"/>`, 'art-float');

export const crystals = () =>
  svg(`<polygon points="30,94 22,50 34,30 44,52 40,94" fill="#2a1030"/><polygon points="52,94 46,40 58,14 70,42 64,94" fill="#3a1640"/><polygon points="72,94 68,60 78,46 86,62 82,94" fill="#2a1030"/>
  <path d="M34 30 L40 94 M58 14 L58 94 M78 46 L76 94" stroke="#ff6a3d" stroke-width="1.5" opacity=".6" class="art-pulse"/>`);

export const lavaPool = () =>
  svg(`<ellipse cx="50" cy="66" rx="44" ry="18" fill="#ff6a3d" class="art-pulse"/><ellipse cx="50" cy="64" rx="34" ry="11" fill="#ffb347"/>
  <circle class="art-lava1" cx="40" cy="60" r="4" fill="#ffd166"/><circle class="art-lava2" cx="62" cy="62" r="3" fill="#ffd166"/>`, 'art-glow-hot');

/** Набор объектов мира: [svg, размер px, сторона: 'l' | 'r' | 'any', плывёт ли через экран]. */
export type ArtItem = { html: string; size: number; side: 'l' | 'r' | 'any'; swim?: boolean };

export function worldArt(w: number): ArtItem[] {
  switch (w) {
    case 1:
      return [
        { html: monitor(), size: 84, side: 'l' }, { html: robot(), size: 74, side: 'r' },
        { html: cube('#3bf5c9'), size: 46, side: 'any' }, { html: cube('#ff5ea8'), size: 38, side: 'any' }, { html: chip(), size: 54, side: 'any' },
      ];
    case 2:
      return [
        { html: castle(), size: 110, side: 'l' }, { html: knight(), size: 84, side: 'r' }, { html: drakkar(), size: 100, side: 'any' },
        { html: bow(), size: 60, side: 'any' }, { html: vikingHelmet(), size: 62, side: 'any' },
      ];
    case 3:
      return [
        { html: tent(), size: 86, side: 'r' }, { html: campfire(), size: 74, side: 'l' }, { html: owl(), size: 64, side: 'any' },
        { html: pine('#1f7a45'), size: 90, side: 'l' }, { html: pine('#2a9a55'), size: 72, side: 'r' }, { html: mushroom(), size: 44, side: 'any' },
      ];
    case 4:
      return [
        { html: fish('#ff8a3d', '#ffd166'), size: 56, side: 'any', swim: true }, { html: fish('#5cc8f0', '#a6f2f6'), size: 46, side: 'any', swim: true },
        { html: fish('#ff5ea8', '#ffc0d4'), size: 40, side: 'any', swim: true }, { html: turtle(), size: 76, side: 'any', swim: true },
        { html: coral('#ff5ea8'), size: 80, side: 'l' }, { html: coral('#ff8a3d'), size: 66, side: 'r' }, { html: starfish(), size: 44, side: 'any' }, { html: shell(), size: 42, side: 'any' },
      ];
    case 5:
      return [
        { html: rocket(), size: 70, side: 'r' }, { html: astronaut(), size: 66, side: 'l' }, { html: ufo(), size: 84, side: 'any' },
        { html: ringPlanet(), size: 92, side: 'any' }, { html: ringPlanet('#8c9bf0', '#3a4aa8'), size: 56, side: 'any' }, { html: comet(), size: 70, side: 'any' },
      ];
    case 6:
      return [
        { html: volcano(), size: 110, side: 'l' }, { html: dragon(), size: 86, side: 'r' }, { html: crystals(), size: 76, side: 'any' },
        { html: lavaPool(), size: 70, side: 'any' }, { html: volcano(), size: 70, side: 'r' },
      ];
    default:
      return [{ html: robot(), size: 64, side: 'r' }, { html: chip(), size: 50, side: 'l' }];
  }
}

/** Насыщенный фон мира (карта и экран игры). */
export const WORLD_BG: Record<number, string> = {
  0: 'radial-gradient(80% 60% at 30% 30%, rgba(59,245,201,.18), transparent 70%), linear-gradient(180deg, #071a2a, #0b2a3a)',
  1: 'radial-gradient(70% 50% at 70% 30%, rgba(59,245,201,.25), transparent 70%), radial-gradient(60% 50% at 20% 80%, rgba(255,94,168,.18), transparent 70%), linear-gradient(180deg, #06122b, #0a2240 60%, #071733)',
  2: 'radial-gradient(70% 45% at 30% 40%, rgba(255,181,71,.28), transparent 70%), linear-gradient(180deg, #2a1a10, #4a2e18 55%, #2a1a10)',
  3: 'radial-gradient(70% 50% at 60% 40%, rgba(214,245,98,.20), transparent 70%), linear-gradient(180deg, #08200f, #12391c 55%, #0a2412)',
  4: 'radial-gradient(60% 40% at 50% 0%, rgba(160,240,255,.30), transparent 70%), linear-gradient(180deg, #0b4a6e, #0a3656 50%, #062238)',
  5: 'radial-gradient(60% 45% at 25% 35%, rgba(192,139,255,.30), transparent 70%), radial-gradient(50% 40% at 80% 70%, rgba(92,120,255,.25), transparent 70%), linear-gradient(180deg, #120a2e, #1d1046 55%, #0c0722)',
  6: 'radial-gradient(70% 45% at 50% 85%, rgba(255,106,61,.40), transparent 70%), linear-gradient(180deg, #2a0c06, #4a1608 55%, #2a0a04)',
};
