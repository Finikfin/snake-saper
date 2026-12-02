import '../../src/ui/style.css';
import '../../src/ui/v2.css';
import { defaultConfig } from '../../src/evo/config';
import { EPOCHS } from '../../src/evo/epochs';
import { EvoApp } from '../../src/evo/evo-app';
import { Run } from '../../src/evo/run';
import { SKINS } from '../../src/evo/skins';
import { drawLizard, EvoView } from '../../src/evo/view';
import { key } from '../../src/evo/world';

const q = new URLSearchParams(location.search);
const shot = q.get('shot') ?? 'canopy';

function findBiomeCoord(run: Run, biomeId: string): { x: number; y: number } {
  if (biomeId === run.world.ep.biomes[0].id) return { x: 0, y: 0 };
  for (let r = 24; r < 340; r += 3) {
    for (let a = 0; a < 40; a++) {
      const ang = (a / 40) * Math.PI * 2;
      const x = Math.round(Math.cos(ang) * r);
      const y = Math.round(Math.sin(ang) * r);
      if (
        run.world.biomeAt(x, y).id === biomeId &&
        run.world.biomeAt(x + 5, y).id === biomeId &&
        run.world.biomeAt(x - 5, y).id === biomeId &&
        run.world.biomeAt(x, y + 5).id === biomeId &&
        run.world.biomeAt(x, y - 5).id === biomeId &&
        !run.world.isWall(x, y)
      ) {
        return { x, y };
      }
    }
  }
  return { x: 0, y: 0 };
}

function setupPhoneScene(host: HTMLElement, biomeId: string): void {
  host.className = 'evo-screen active';
  const app = new EvoApp(host, () => {});
  const cfg = defaultConfig();
  cfg.seedMode = 'fixed';
  cfg.seed = 4242;
  const run = new Run(cfg, 4242);
  run.jumpToEpoch(2);

  const skinMap: Record<string, string> = {
    canopy: 'lizard-iguana',
    ash: 'lizard-ash',
    rustfen: 'lizard-rustfen',
  };
  run.skin = skinMap[biomeId] ?? 'lizard-iguana';

  const pos = findBiomeCoord(run, biomeId);
  run.snake = [
    { x: pos.x + 1, y: pos.y },
    { x: pos.x, y: pos.y },
    { x: pos.x - 1, y: pos.y },
    { x: pos.x - 1, y: pos.y + 1 },
    { x: pos.x - 2, y: pos.y + 1 },
    { x: pos.x - 2, y: pos.y + 2 },
    { x: pos.x - 3, y: pos.y + 2 },
  ];
  run.dir = 'right';
  run.xp = 240;
  run.score = 1240;

  // Открываем область вокруг змейки, оставляя закрытые плиты и вскрытое яйцо-ловушку.
  for (let dy = -3; dy <= 3; dy++) {
    for (let dx = -3; dx <= 3; dx++) {
      const tx = pos.x + dx;
      const ty = pos.y + dy;
      if (Math.hypot(dx, dy) <= 2.6 && !run.world.isWall(tx, ty) && !run.world.isMine(tx, ty)) {
        run.world.opened.add(key(tx, ty));
      }
    }
  }
  // Вскрываем ближайшие 1–2 мины для демонстрации яйца-ловушки (закрытые мины остаются скрытыми).
  let exposed = 0;
  for (let dy = -3; dy <= 3 && exposed < 2; dy++) {
    for (let dx = -3; dx <= 3 && exposed < 2; dx++) {
      const tx = pos.x + dx;
      const ty = pos.y + dy;
      if (!run.world.isOpen(tx, ty) && run.world.isMine(tx, ty)) {
        run.world.exposed.add(key(tx, ty));
        exposed++;
      }
    }
  }
  if (exposed === 0) {
    run.world.added.add(key(pos.x + 3, pos.y));
    run.world.exposed.add(key(pos.x + 3, pos.y));
  }

  // Вызываем внутренние методы EvoApp для точной вёрстки, фона и HUD.
  const anyApp = app as unknown as {
    run: Run;
    active: boolean;
    teach: { active: boolean };
    view: EvoView;
    layout: () => void;
    setEpochBg: (e: number) => void;
    hud: (r: Run) => void;
  };
  anyApp.teach.active = false;
  anyApp.active = true;
  anyApp.run = run;
  anyApp.setEpochBg(2);
  anyApp.layout();
  anyApp.view.snapCamera(run);
  anyApp.hud(run);
  anyApp.view.draw(run, 1400, 16);
  const tick = (now: number) => {
    anyApp.view.draw(run, now, 16);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function renderHeroSheet(): void {
  document.body.classList.add('mode-hero');
  const grid = document.getElementById('hero-grid')!;
  const skins = SKINS.filter((s) => s.epoch === 2);
  const ep = EPOCHS[2];

  for (const sk of skins) {
    const biome = sk.biome ? ep.biomes.find((b) => b.id === sk.biome) : ep.biomes[0];
    const envPal = biome?.pal ? { ...ep.pal, ...biome.pal } : ep.pal;
    const pal = sk.pal ? { ...envPal, ...sk.pal } : envPal;

    const card = document.createElement('div');
    card.className = 'hero-card';
    card.innerHTML = `<div class="hero-card-head">${sk.name}${sk.biome ? ` · биом «${biome?.name}»` : ' · базовый'}</div><canvas></canvas>`;
    grid.appendChild(card);

    const cv = card.querySelector('canvas')!;
    const W = 340;
    const H = 128;
    const dpr = 2;
    cv.width = W * dpr;
    cv.height = H * dpr;
    const ctx = cv.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = pal.open;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = pal.line;
    ctx.globalAlpha = 0.35;
    for (let x = 0; x < W; x += 44) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    const c = 44;
    const pts = [
      { x: 274, y: 56 },
      { x: 230, y: 56 },
      { x: 188, y: 66 },
      { x: 146, y: 78 },
      { x: 104, y: 72 },
      { x: 64, y: 58 },
      { x: 30, y: 48 },
    ];
    drawLizard({
      ctx,
      pts,
      headAng: 0,
      c,
      now: 1200,
      pal,
      emotion: 'normal',
      look: sk.lizardLook,
      stepPhase: 0.65,
      reduceMotion: true,
    });
  }

  const emoCv = document.getElementById('emo-canvas') as HTMLCanvasElement;
  const W = 670;
  const H = 132;
  const dpr = 2;
  emoCv.width = W * dpr;
  emoCv.height = H * dpr;
  const ctx = emoCv.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = ep.pal.open;
  ctx.fillRect(0, 0, W, H);

  const emos = [
    { emo: 'normal' as const, label: 'normal' },
    { emo: 'happy' as const, label: 'happy' },
    { emo: 'scared' as const, label: 'scared' },
    { emo: 'hurt' as const, label: 'hurt' },
  ];
  const cFace = 48;
  emos.forEach((item, i) => {
    const hx = 92 + i * 130;
    const hy = 58;
    drawLizard({
      ctx,
      pts: [
        { x: hx, y: hy },
        { x: hx - cFace * 0.9, y: hy },
      ],
      headAng: 0,
      c: cFace,
      now: 1200,
      pal: ep.pal,
      emotion: item.emo,
      look: 'base',
      reduceMotion: true,
    });
    ctx.fillStyle = 'rgba(235, 244, 238, 0.8)';
    ctx.font = '600 11px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(item.label, hx - 12, 114);
  });

  // Вскрытое яйцо-ловушка через настоящий EvoView.drawMine
  const dummy = document.createElement('canvas');
  dummy.width = 128;
  dummy.height = 128;
  const view = new EvoView(dummy);
  (view as unknown as { ctx: CanvasRenderingContext2D }).ctx = ctx;
  view.drawMine(2, 600, 56, 62, 1200, false);
  ctx.fillStyle = 'rgba(235, 244, 238, 0.8)';
  ctx.font = '600 11px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('яйцо-ловушка', 600, 114);
}

void document.fonts.ready.then(() => {
  if (shot === 'hero') {
    renderHeroSheet();
    return;
  }
  if (shot === 'top') {
    document.body.classList.add('mode-top');
    setupPhoneScene(document.getElementById('top-stage')!, 'canopy');
    return;
  }
  setupPhoneScene(document.getElementById('phone-host')!, shot);
});
