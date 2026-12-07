// «Ягоды до бонуса» без интерфейса: показываются самой змейкой (ручка «Механики → Ягоды до бонуса»).
// level — сколько ягод набрано (плавное, 0…need).

function mix(a: string, b: string, t: number): string {
  const p = (h: string) => parseInt(h.slice(1), 16);
  const x = p(a);
  const y = p(b);
  const ch = (s: number) => Math.round(((x >> s) & 255) + (((y >> s) & 255) - ((x >> s) & 255)) * t).toString(16).padStart(2, '0');
  return `#${ch(16)}${ch(8)}${ch(0)}`;
}

/** Вариант «оттенок»: цвет стадии с медленным переливом. */
export function chargeColor(base: string, level: number, need: number, now: number): string {
  const stages = [base, '#58C98B', '#C46BE0', '#FF9AD5'];
  const u = Math.max(0, Math.min(1, level / need)) * (stages.length - 1);
  const i = Math.min(stages.length - 2, Math.floor(u));
  const col = mix(stages[i], stages[i + 1], u - i);
  return level > 0.05 ? mix(col, '#FFFFFF', 0.1 + 0.1 * Math.sin(now / 450)) : col;
}

/**
 * Вариант «зёрна»: в теле за головой need гнёзд; каждая ягода зажигает золотое зерно.
 * Пустые гнёзда показывают, сколько осталось. pts — центры сегментов на холсте.
 */
export function drawPearls(ctx: CanvasRenderingContext2D, pts: { x: number; y: number }[], c: number, level: number, need: number, now: number): void {
  if (pts.length < 2) return;
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    cum.push(cum[i - 1] + (d < c * 1.6 ? d : 0));
  }
  const total = cum[cum.length - 1];
  const from = c * 0.62;
  const step = Math.min(c * 0.5, Math.max(c * 0.26, (total - from) / Math.max(1, need - 0.5)));
  const full = level >= need - 0.05;
  for (let k = 0; k < need; k++) {
    const s = Math.min(total, from + k * step);
    let i = 1;
    while (i < pts.length - 1 && cum[i] < s) i++;
    const f = Math.max(0, Math.min(1, (s - cum[i - 1]) / Math.max(1e-3, cum[i] - cum[i - 1])));
    const x = pts[i - 1].x + (pts[i].x - pts[i - 1].x) * f;
    const y = pts[i - 1].y + (pts[i].y - pts[i - 1].y) * f;
    const on = Math.max(0, Math.min(1, level - k));
    // Пустое гнездо — тёмная лунка с золотым ободком (не путать с органеллами амёбы).
    ctx.fillStyle = 'rgba(14,8,36,0.45)';
    ctx.strokeStyle = 'rgba(255,214,150,0.9)';
    ctx.lineWidth = Math.max(1, c * 0.035);
    ctx.beginPath();
    ctx.arc(x, y, c * 0.13, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (on <= 0.02) continue;
    const beat = full ? 0.25 * Math.sin(now / 90) : 0.07 * Math.sin(now / 320 - k);
    const r = c * 0.15 * on * (1 + beat + 0.5 * Math.sin(on * Math.PI));
    ctx.fillStyle = 'rgba(255,201,120,0.35)';
    ctx.beginPath();
    ctx.arc(x, y, r * 1.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFC978';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFF6DE';
    ctx.beginPath();
    ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.34, 0, Math.PI * 2);
    ctx.fill();
  }
}
