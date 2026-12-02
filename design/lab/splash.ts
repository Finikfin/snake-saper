import '../../src/evo/evo.css';
import { playSplash } from '../../src/evo/splash';

const params = new URLSearchParams(location.search);
const w = Number(params.get('w'));
const h = Number(params.get('h'));
if (w > 0 && h > 0) {
  document.body.classList.add('shot-mode');
  document.documentElement.style.setProperty('--shot-w', `${w}px`);
  document.documentElement.style.setProperty('--shot-h', `${h}px`);
}

const host = document.getElementById('host')!;
const loop = () => {
  void playSplash(host).then(() => loop());
};
loop();
