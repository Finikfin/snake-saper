import '../../src/ui/style.css';
import '../../src/ui/v2.css';
import { oceanCoelacanth, oceanMapBackdrop } from '../../src/ui/art';

const bg = document.getElementById('map-bg')!;
bg.style.background =
  'radial-gradient(96% 24% at 50% 0%, rgba(136, 214, 236, 0.30), rgba(46, 128, 162, 0.15) 48%, transparent 80%), radial-gradient(88% 22% at 50% 24%, rgba(52, 132, 166, 0.14), transparent 74%), linear-gradient(180deg, #17506D 0%, #113D58 20%, #0C2F47 42%, #092438 66%, #071C2E 85%, #051624 100%)';

const seed = (k: number, a: number, b: number) => a + ((Math.sin(k * 9301 + 49297) + 1) / 2) * (b - a);
let html = '<div class="o-surface"></div>';
html += '<div class="o-rays"><i></i><i></i><i></i><i></i><i></i></div>';
html += `<div class="om-ancient" style="animation:none">${oceanCoelacanth()}</div>`;
html += oceanMapBackdrop();
html += '<div class="om-calm"></div>';
for (let k = 0; k < 22; k++) {
  const sz = seed(k + 41, 1.4, 2.6);
  const left = ((k * 17.3 + seed(k + 51, 2, 13)) % 95) + 2.5;
  const top = ((k * 13.9 + seed(k + 61, 3, 11)) % 90) + 4;
  const op = seed(k + 91, 0.24, 0.54);
  html += `<b class="o-snow" style="left:${left.toFixed(1)}%;top:${top.toFixed(1)}%;width:${sz.toFixed(1)}px;height:${sz.toFixed(1)}px;opacity:${op.toFixed(2)};animation:none"></b>`;
}
bg.innerHTML = `<div class="isl-deco">${html}</div>`;
