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

// ---------- Эпоха 1 «Первичный океан» (Alto's Odyssey underwater) ----------

/** Слой 1 (самый дальний): асимметричная подводная скальная арка, тонкие шпили и каньон в дымке. */
export const oceanFarRidge = (): string =>
  `<svg class="o-svg o-l1" viewBox="0 0 420 280" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
    <path fill-rule="evenodd" d="
      M0,280 L0,168 L14,158 L28,162 L44,126 L52,82 L58,52 L65,86 L74,132 L86,154
      Q114,148 142,162 Q178,176 212,168 Q236,160 256,128
      Q276,84 304,68 Q334,54 358,92 L374,126 L388,108 L398,74 L406,112 L420,124 L420,280 Z
      M278,148 Q296,94 328,96 Q352,98 358,148 Q334,140 308,144 Z
    "/>
  </svg>`;

/** Слой 2 (дальний): базальтовые шпили, обрушенный пролёт и высокие ленты дальней ламинарии. */
export const oceanMidSpire = (): string =>
  `<svg class="o-svg o-l2" viewBox="0 0 420 260" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
    <path fill-rule="evenodd" d="
      M0,260 L0,136 L12,118 L24,62 L30,28 L38,68 L48,118 L66,134
      Q84,124 98,102 L106,72 L114,104 L132,142 Q168,160 208,164
      Q248,166 280,146 L296,112 L310,126 L326,140 Q350,132 368,108
      L378,56 L386,34 L394,70 L404,116 L420,122 L420,260 Z
    "/>
    <!-- Высокие плавные ленты дальней ламинарии -->
    <path d="
      M76,144 C70,114 82,88 74,56 C84,86 76,116 82,144 Z
      M88,148 C94,122 86,98 92,72 C95,98 98,124 93,148 Z
      M196,164 C190,138 202,118 195,94 C205,118 196,140 202,164 Z
      M342,142 C336,110 348,80 340,46 C352,80 342,112 348,142 Z
      M354,144 C362,118 352,92 360,64 C364,92 366,120 359,144 Z
    "/>
  </svg>`;

/** Слой 3 (средний): древние коралловые гребни, столовые террасы, веера горгонарий и лес ламинарии. */
export const oceanCoralRidge = (): string =>
  `<svg class="o-svg o-l3" viewBox="0 0 420 280" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
    <path d="
      M0,280 L0,108 L18,92 L32,114 L48,84 L62,120 L80,136
      Q112,130 140,152 Q176,170 214,172 Q252,172 288,154
      Q320,140 342,124 L360,94 L376,122 L392,82 L406,112 L420,100 L420,280 Z
    "/>
    <!-- Столовые кораллы, веера горгонарий и тонкие ленты ламинарии -->
    <path d="
      M54,122 L52,100 Q34,98 28,92 Q42,88 56,92 Q70,88 80,94 Q68,100 58,102 L58,124 Z
      M68,132 L67,114 Q58,112 54,108 Q64,105 72,108 Q82,106 88,110 Q78,114 72,116 L72,134 Z
      M112,144 C107,126 98,114 91,100 C99,108 106,118 111,128 C113,112 115,94 119,80 C121,98 118,116 116,128 C123,116 131,106 138,98 C131,112 122,126 118,146 Z
      M314,142 C309,124 300,112 293,98 C301,106 307,116 312,126 C315,110 317,92 321,78 C323,96 320,114 318,126 C325,114 333,104 340,98 C333,110 324,124 320,144 Z
      M368,120 L366,98 Q352,96 346,90 Q360,86 372,90 Q386,86 394,92 Q382,98 373,100 L373,122 Z
      M152,158 C146,134 160,112 150,86 C162,110 154,134 158,158 Z
      M164,162 C169,142 162,122 168,102 C170,122 172,142 169,162 Z
      M258,162 C252,138 266,116 256,90 C268,114 260,138 264,162 Z
      M270,158 C275,138 268,120 274,100 C276,120 278,138 275,158 Z
    "/>
  </svg>`;

/** Слой 4 (средне-ближний уступ над полем): зубчатый рифовый гребень и плечи по краям (как стена в референсе). */
export const oceanReefShelf = (): string =>
  `<svg class="o-svg o-l4" viewBox="0 0 420 260" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
    <path d="
      M0,260 L0,76 L18,68 L32,92 L50,84 L66,114 L86,124
      L104,136 L126,134 L138,144 L164,142 L176,134 L194,142 L216,140
      L236,134 L254,144 L280,142 L294,132 L320,136 L340,122
      L358,94 L376,104 L392,74 L408,86 L420,76 L420,260 Z
    "/>
    <!-- Плавная ламинария на уступах -->
    <path d="
      M26,90 C18,60 34,34 24,8 C36,34 28,62 32,90 Z
      M40,94 C48,68 38,44 46,20 C52,44 52,70 46,94 Z
      M374,102 C366,70 382,44 372,14 C384,42 376,72 380,102 Z
      M390,94 C398,68 388,46 396,24 C402,46 402,70 396,94 Z
    "/>
  </svg>`;

/** Слой 5а/5б (передний план — левая и правая скальные стены рифа, обрамляющие поле как башни в референсе). */
export const oceanSideReef = (side: 'left' | 'right'): string => {
  const pts: [number, number][] = [
    [0, 0], [10, 8], [26, 22], [44, 42], [32, 74], [20, 108], [15, 148], [22, 192], [13, 238],
    [19, 286], [12, 336], [21, 386], [14, 436], [24, 484], [18, 524], [38, 560], [72, 594], [96, 624], [96, 640], [0, 640],
  ];
  const mapX = (x: number) => (side === 'right' ? 96 - x : x);
  const d = pts.map(([x, y], k) => `${k === 0 ? 'M' : 'L'}${mapX(x)},${y}`).join(' ') + ' Z';
  const k1 = side === 'left'
    ? 'M16,490 C36,430 20,366 30,306 C38,366 26,430 24,492 Z M12,190 C30,142 18,96 26,54 C34,96 22,144 18,192 Z'
    : 'M80,490 C60,430 76,366 66,306 C58,366 70,430 72,492 Z M84,190 C66,142 78,96 70,54 C62,96 74,144 78,192 Z';
  return `<svg class="o-side o-side-${side}" viewBox="0 0 96 640" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
    <path d="${d}"/><path class="o-side-kelp" d="${k1}"/>
  </svg>`;
};

/** Слой 5в (передний план — тёмный придонный риф снизу, обрамляющий поле снизу). */
export const oceanBottomReef = (): string =>
  `<svg class="o-svg o-l5" viewBox="0 0 420 220" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
    <path d="
      M0,220 L0,46 L26,38 L46,68 L74,62 L98,98 L136,118 L174,128
      L214,132 L256,126 L296,112 L332,90 L358,56 L384,68 L404,36 L420,46 L420,220 Z
    "/>
    <!-- Органические кораллы и ламинария по углам переднего плана -->
    <path d="
      M32,68 C26,44 18,32 12,20 C20,26 26,36 32,48 C34,30 36,14 40,4 C42,18 40,34 38,48 C46,36 52,26 58,20 C52,32 42,46 38,70 Z
      M64,70 C58,46 68,26 62,6 C72,26 64,48 70,70 Z
      M364,64 C358,42 368,22 362,4 C372,22 364,44 370,64 Z
      M386,68 C380,44 372,32 366,22 C374,28 380,36 385,48 C388,30 390,14 394,6 C396,20 394,36 392,48 C400,38 406,28 412,22 C406,34 396,46 392,70 Z
    "/>
  </svg>`;

/** Далёкий силуэт огромной древней рыбы (латимерии): лопастные плавники и трёхлопастный хвост. */
export const oceanCoelacanth = (): string =>
  `<svg viewBox="0 0 280 112" xmlns="http://www.w3.org/2000/svg">
    <path d="
      M16,56 Q34,34 76,26 Q124,18 176,34 Q206,43 226,49
      Q242,40 258,28 Q254,42 248,49 Q260,52 272,54 Q260,57 248,60 Q254,68 258,80 Q242,68 226,61
      Q202,68 172,76 Q120,86 72,78 Q34,72 16,56 Z
    "/>
    <!-- Первый и второй спинные плавники -->
    <path d="M96,26 Q108,8 128,12 Q122,22 120,27 Z"/>
    <path d="M150,29 Q166,12 184,22 Q174,30 168,35 Z"/>
    <!-- Лопастные грудной, брюшной и анальный плавники -->
    <path d="M70,68 Q56,82 54,94 Q68,90 82,73 Z"/>
    <path d="M116,78 Q108,92 110,100 Q124,95 130,78 Z"/>
    <path d="M168,74 Q174,88 182,95 Q188,84 180,70 Z"/>
  </svg>`;

// ---------- Карта кампании: сцены эпохи 1 и тизера эпохи 2 (Alto's Odyssey) ----------

/** Карта, верхняя толща воды (эпоха 0): мягкий дальний риф без резких границ. */
export const oceanMapSurfaceBackdrop = (): string =>
  `<svg class="om-backdrop" viewBox="0 0 420 290" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
    <path fill="#1E5A77" opacity="0.40" d="
      M0,290 L0,188 Q36,174 72,188 Q112,204 156,196 Q198,188 236,162
      Q274,136 312,150 Q356,166 392,148 L420,138 L420,290 Z
    "/>
    <path fill="#164762" opacity="0.52" d="
      M0,290 L0,224 Q52,208 108,226 Q168,244 228,236 Q288,228 344,202 L420,188 L420,290 Z
    "/>
  </svg>`;

/**
 * Карта, эпоха 1 «Первичный океан»: цельная многослойная сцена Alto's Odyssey
 * (4 слоя скал, кораллов и ламинарии в дымке + обрамляющие стены, без горизонтальных швов).
 */
export const oceanMapBackdrop = (): string =>
  `<svg class="om-backdrop" viewBox="0 0 420 820" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="omHaze1" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#4AA6C6" stop-opacity="0"/>
        <stop offset="50%" stop-color="#4AA6C6" stop-opacity="0.22"/>
        <stop offset="100%" stop-color="#194B66" stop-opacity="0"/>
      </linearGradient>
      <linearGradient id="omHaze2" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#368AAC" stop-opacity="0"/>
        <stop offset="52%" stop-color="#368AAC" stop-opacity="0.20"/>
        <stop offset="100%" stop-color="#123950" stop-opacity="0"/>
      </linearGradient>
    </defs>

    <!-- Слой 1 (самый дальний): подводная арка и шпили, уходящие до низа -->
    <path fill="#246482" opacity="0.46" fill-rule="evenodd" d="
      M0,820 L0,222 L18,210 L36,214 L52,174 L60,132 L68,178 L82,210
      Q118,204 154,218 Q192,232 228,222 Q256,212 278,178
      Q298,138 326,124 Q354,112 376,148 L392,184 L406,162 L420,178 L420,820 Z
      M298,198 Q316,146 346,148 Q368,150 374,198 Q350,190 326,194 Z
    "/>

    <!-- Дымка после 1-го слоя -->
    <rect x="0" y="210" width="420" height="105" fill="url(#omHaze1)"/>

    <!-- Слой 2 (дальний): базальтовые шпили и высокие ленты дальней ламинарии -->
    <path fill="#194B66" opacity="0.78" d="
      M0,820 L0,308 L16,288 L28,236 L34,202 L42,240 L54,288 L74,306
      Q94,296 108,274 L116,246 L124,276 L144,312 Q180,328 218,332
      Q256,334 286,314 L302,282 L316,296 L332,310 Q354,300 372,276
      L382,226 L390,206 L398,242 L408,286 L420,294 L420,820 Z
    "/>
    <path fill="#194B66" opacity="0.72" d="
      M84,314 C78,284 90,256 82,224 C92,256 84,286 90,314 Z
      M96,318 C102,292 94,268 100,240 C104,268 106,294 101,318 Z
      M204,332 C198,306 210,284 203,258 C213,284 204,308 210,332 Z
      M348,308 C342,276 354,244 346,212 C358,244 348,278 354,308 Z
      M360,310 C368,284 358,258 366,230 C370,258 372,286 365,310 Z
    "/>

    <!-- Дымка после 2-го слоя -->
    <rect x="0" y="340" width="420" height="105" fill="url(#omHaze2)"/>

    <!-- Слой 3 (средний): древние коралловые гребни, столовые террасы, веера горгонарий и ламинария -->
    <path fill="#123950" opacity="0.90" d="
      M0,820 L0,418 L20,400 L36,422 L54,394 L70,428 L92,444
      Q126,440 158,462 Q194,480 232,482 Q270,482 304,462
      Q334,446 354,428 L372,402 L386,426 L402,390 L420,412 L420,820 Z
    "/>
    <path fill="#123950" opacity="0.90" d="
      M60,428 L58,406 Q40,404 34,398 Q48,394 62,398 Q76,394 86,400 Q74,406 64,408 L64,430 Z
      M118,452 C113,434 104,422 97,408 C105,416 112,426 117,436 C119,420 121,402 125,388 C127,406 124,424 122,436 C129,424 137,414 144,406 C137,420 128,434 124,454 Z
      M322,448 C317,430 308,418 301,404 C309,412 315,422 320,432 C323,416 325,398 329,384 C331,402 328,420 326,432 C333,420 341,410 348,404 C341,416 332,430 328,450 Z
      M374,424 L372,402 Q358,400 352,394 Q366,390 378,394 Q392,390 400,396 Q388,402 379,404 L379,426 Z
      M168,468 C162,444 176,422 166,396 C178,420 170,444 174,468 Z
      M264,474 C258,450 272,428 262,402 C274,426 266,450 270,474 Z
    "/>

    <!-- Слой 3б (средне-глубокий асимметричный склон справа, не мешающий узлам 4–5 слева) -->
    <path fill="#0E2F45" opacity="0.94" d="
      M0,820 L0,562 Q32,550 62,568 Q96,588 134,598 Q178,610 226,604
      Q274,596 310,564 Q340,538 364,506 L386,486 L404,508 L420,492 L420,820 Z
    "/>
    <path fill="#0E2F45" opacity="0.94" d="
      M324,558 C316,522 332,486 320,446 C334,484 326,522 331,558 Z
      M344,542 C352,512 342,484 350,454 C356,484 356,514 350,542 Z
      M372,522 C366,492 378,464 370,434 C382,464 374,494 378,522 Z
      M280,584 C275,564 266,552 260,538 C268,546 274,556 279,568 C282,550 284,532 288,518 C290,536 287,554 285,568 C292,556 300,546 306,538 C300,550 290,564 286,586 Z
    "/>

    <!-- Слой 4 (ближний риф и боковые стены каньона, плавно сужающиеся кверху без швов) -->
    <path fill="#092133" d="
      M0,820 L0,250 Q8,290 14,335 Q20,382 12,430 Q22,478 16,530
      Q26,578 36,618 Q62,648 96,672 Q146,700 212,704
      Q278,700 326,670 Q360,644 384,612 Q396,572 404,524
      Q398,474 408,426 Q400,378 408,330 Q414,286 420,246 L420,820 Z
    "/>
    <!-- Ламинария и кораллы ближнего плана -->
    <path fill="#10354C" d="
      M14,534 C32,478 16,420 26,364 C34,422 22,480 20,536 Z
      M12,358 C24,318 14,280 20,244 C26,282 18,320 16,360 Z
      M406,528 C388,472 404,414 394,358 C386,416 398,474 400,530 Z
      M408,354 C396,314 406,276 400,240 C394,278 402,316 404,356 Z
      M48,634 C42,604 54,578 46,548 C58,578 50,606 54,636 Z
      M368,628 C362,598 374,572 366,542 C378,572 370,600 374,630 Z
    "/>

    <!-- Самый тёмный придонный риф (переход в глубину к эпохе 2) -->
    <path fill="#061724" d="
      M0,820 L0,656 L24,648 L48,674 L78,668 L108,704 L154,728
      Q210,742 268,728 L314,704 L346,668 L376,676 L398,648 L420,658 L420,820 Z
    "/>
  </svg>`;

/**
 * Карта, тизер эпохи 2 «Динозавры»: береговая линия, поднимающаяся из тёмной воды,
 * силуэты джунглей и далёкого вулкана в тёплой закатной дымке (почти скрытые).
 */
export const dinoTeaserScene = (): string =>
  `<svg class="dt-svg" viewBox="0 0 420 340" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <radialGradient id="dtSunset" cx="62%" cy="32%" r="58%">
        <stop offset="0%" stop-color="#E0783E" stop-opacity="0.42"/>
        <stop offset="44%" stop-color="#964224" stop-opacity="0.26"/>
        <stop offset="100%" stop-color="#1A0E0C" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="dtHorizonMist" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#051624" stop-opacity="0.96"/>
        <stop offset="16%" stop-color="#1D1720" stop-opacity="0.28"/>
        <stop offset="42%" stop-color="#A6522C" stop-opacity="0.22"/>
        <stop offset="72%" stop-color="#1B100D" stop-opacity="0.52"/>
        <stop offset="100%" stop-color="#0D0706" stop-opacity="0.94"/>
      </linearGradient>
      <linearGradient id="dtWater" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#051624" stop-opacity="0.9"/>
        <stop offset="55%" stop-color="#0C1B26" stop-opacity="0.72"/>
        <stop offset="100%" stop-color="#1C1414" stop-opacity="0.88"/>
      </linearGradient>
    </defs>

    <!-- Тёплое закатное марево вдали -->
    <rect x="0" y="0" width="420" height="340" fill="url(#dtSunset)"/>

    <!-- Лёгкий далёкий дымок из кратера -->
    <path d="M288,60 Q298,42 318,34 Q340,24 364,28 Q346,42 324,50 Q306,56 298,64 Z" fill="#D9743E" opacity="0.20"/>

    <!-- Слой 1 (дальний): силуэт вулкана и дальнего хребта в закатной дымке -->
    <path d="
      M0,162 L0,126 Q34,114 70,124 Q112,134 156,118 Q194,104 228,108
      L276,58 L288,61 L298,57 L346,108 Q384,120 420,108 L420,162 Z
    " fill="#2E1815" opacity="0.76"/>
    <!-- Едва заметный тёплый отблеск в кратере -->
    <ellipse cx="287" cy="59" rx="10" ry="2.6" fill="#EE7A3E" opacity="0.38"/>

    <!-- Слой 2 (средний): холмы и силуэты доисторических джунглей (пальмы, саговники, папоротники) -->
    <path d="
      M0,180 L0,142 Q46,126 96,140 Q148,154 202,136 Q256,118 316,134 Q368,148 420,130 L420,180 Z
    " fill="#1D110E" opacity="0.88"/>
    <g fill="#1D110E" opacity="0.90">
      <!-- Слева: пальмы и папоротники в закатной дымке -->
      <path d="M24,142 Q28,112 36,92 L40,93 Q33,114 30,142 Z"/>
      <path d="M37,93 Q20,86 10,96 Q22,94 37,95 Q50,82 64,90 Q50,90 37,95 Q22,104 16,114 Q28,104 37,95 Q50,102 58,112 Q46,104 37,95 Z"/>
      <path d="M72,140 Q74,120 70,104 L74,104 Q78,120 77,140 Z"/>
      <path d="M72,104 Q58,100 50,108 Q62,106 72,106 Q84,98 94,106 Q82,106 72,106 Q60,116 56,124 Q66,114 72,106 Z"/>
      <!-- Справа: высокие доисторические деревья и папоротники -->
      <path d="M358,138 Q354,108 346,86 L350,85 Q358,108 364,138 Z"/>
      <path d="M348,86 Q330,80 320,92 Q334,88 348,90 Q364,76 378,86 Q362,86 348,90 Q332,102 326,112 Q338,102 348,90 Q362,98 370,108 Q358,100 348,90 Z"/>
      <path d="M390,136 Q392,114 396,96 L400,97 Q396,116 395,136 Z"/>
      <path d="M398,97 Q384,92 376,100 Q388,98 398,99 Q408,92 418,100 Q408,99 398,99 Z"/>
    </g>

    <!-- Тёмная вода и береговая линия, поднимающаяся из воды -->
    <path d="M0,148 L420,148 L420,206 L0,206 Z" fill="url(#dtWater)" opacity="0.72"/>
    <!-- Тихие закатные блики на воде у берега -->
    <path d="M120,158 Q192,155 264,159 Q204,163 144,160 Z" fill="#D97338" opacity="0.22"/>
    <path d="M162,172 Q214,169 272,173 Q222,176 172,174 Z" fill="#E08042" opacity="0.16"/>

    <!-- Слой 3 (берег, выходящий из воды): мысы по краям и низкий берег -->
    <path d="
      M0,340 L0,152 Q32,150 64,164 Q104,182 148,192 Q186,200 218,200
      Q262,200 306,186 Q350,172 388,154 L420,148 L420,340 Z
    " fill="#110A08"/>
    <!-- Прибрежные скалы и заросли папоротников по краям берега -->
    <path d="
      M16,160 Q32,132 50,130 Q40,146 30,162 Z
      M42,166 Q56,144 74,146 Q60,156 52,168 Z
      M352,176 Q364,148 382,144 Q372,158 362,178 Z
      M382,162 Q396,132 414,128 Q402,146 394,164 Z
    " fill="#110A08"/>

    <!-- Сумрачная дымка, скрывающая детали в глубине -->
    <rect x="0" y="0" width="420" height="340" fill="url(#dtHorizonMist)"/>
  </svg>`;
