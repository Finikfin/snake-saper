import '../../src/ui/style.css';
import '../../src/ui/v2.css';
import { Game } from '../../src/core/game';
import { LEVELS } from '../../src/levels/campaign';
import { Renderer } from '../../src/render/renderer';
import { EPOCH_SKINS, OCEAN_PALETTE } from '../../src/render/theme';
import {
  oceanBottomReef,
  oceanCoelacanth,
  oceanCoralRidge,
  oceanFarRidge,
  oceanMidSpire,
  oceanReefShelf,
  oceanSideReef,
} from '../../src/ui/art';

const box = document.getElementById('bg-fx')!;
box.style.background =
  'radial-gradient(90% 34% at 50% 2%, rgba(186, 224, 248, 0.45), rgba(82, 146, 190, 0.22) 45%, transparent 78%), radial-gradient(85% 24% at 50% 24%, rgba(72, 134, 178, 0.26), transparent 72%), linear-gradient(180deg, #275E88 0%, #19456B 16%, #0D2944 34%, #061727 56%, #081C2E 82%, #04101B 100%)';

const seed = (k: number, a: number, b: number) => a + (((Math.sin(k * 9301 + 49297) + 1) / 2) * (b - a));

let html = '<div class="o-surface"></div>';
html += '<div class="o-rays"><i></i><i></i><i></i><i></i><i></i></div>';
html += oceanFarRidge();
html += '<div class="o-haze o-haze-far"></div>';
html += `<div class="o-ancient" style="left: 12%; animation: none;">${oceanCoelacanth()}</div>`;
html += oceanMidSpire();
html += '<div class="o-haze o-haze-mid"></div>';
html += oceanCoralRidge();
html += oceanReefShelf();
html += '<div class="o-field-calm"></div>';
html += oceanSideReef('left') + oceanSideReef('right') + oceanBottomReef();
for (let k = 0; k < 20; k++) {
  const sz = seed(k + 41, 1.4, 2.5);
  const x = (k * 19.3 + seed(k + 51, 2, 14)) % 96 + 2;
  const y = (k * 13.7 + seed(k + 61, 3, 12)) % 88 + 4;
  html += `<b class="o-snow" style="left:${x.toFixed(1)}%;top:${y.toFixed(1)}%;width:${sz.toFixed(1)}px;height:${sz.toFixed(1)}px;opacity:${seed(k + 71, 0.20, 0.48).toFixed(2)}"></b>`;
}
box.innerHTML = html;

if (new URLSearchParams(location.search).has('field')) {
  const stage = document.getElementById('stage')!;
  stage.className = 'screen active game-screen ocean';
  stage.style.width = '420px';
  stage.style.height = '900px';
  stage.style.right = 'auto';
  stage.style.bottom = 'auto';
  const hud = document.createElement('header');
  hud.className = 'hud';
  hud.innerHTML = `
    <div class="hud-item"><small>Мир 1</small><b>1-1</b></div>
    <div class="hud-item"><small>Очки</small><b>1 240</b></div>
    <div class="hud-item"><small>Мин</small><b>4</b></div>
    <div class="hud-item"><small>Длина</small><b>5</b></div>`;
  const play = document.createElement('div');
  play.className = 'play';
  const wrap = document.createElement('div');
  wrap.className = 'field-wrap';
  const fbox = document.createElement('div');
  fbox.className = 'field-box';
  const cv = document.createElement('canvas');
  cv.id = 'field';
  fbox.appendChild(cv);
  wrap.appendChild(fbox);
  play.appendChild(wrap);
  const dz = document.createElement('aside');
  dz.className = 'dice-zone';
  dz.innerHTML = `<div class="die-big odie mark"><i class="odie-ic">◯</i></div><div class="dice-info"><div class="dice-title">Первичный океан</div><div class="dice-sub">Фуги в песке</div></div>`;
  play.appendChild(dz);
  stage.append(hud, play);

  const def = LEVELS.find((l) => l.id === 'e1-1')!;
  const game = new Game({ mode: 'campaign', seed: def.seed, level: def });
  game.input('right');
  game.tick();
  game.tick();
  const r = new Renderer(cv);
  r.setTheme(OCEAN_PALETTE, EPOCH_SKINS[0]);
  const size = Math.min(wrap.clientWidth - 16, wrap.clientHeight - 16, 396);
  r.resize(size, game.board.size);
  r.reset(game.board.size, 0, game, false);
  r.draw(game, 2000, { showGrid: true, reduceMotion: true });
}
