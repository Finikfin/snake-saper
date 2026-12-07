# Нарезка сгенерированных листов (design/gen/*.png на #FF00FF) в спрайты игры public/sprites/e0/.
# Кадры ищутся по пустым столбцам между ними; фон вырезается мягким хромакеем.
# Запуск: python -I design/gen/cut_sprites.py
import os

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.abspath(__file__))
PROJ = os.path.dirname(os.path.dirname(ROOT))
OUT = os.path.join(PROJ, 'public', 'sprites', 'e0')
os.makedirs(OUT, exist_ok=True)


def key(img: Image.Image) -> Image.Image:
    a = np.asarray(img.convert('RGB')).astype(np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    mag = np.clip((np.minimum(r, b) - g) / 255.0, 0, 1)
    alpha = np.clip(1.0 - (mag - 0.35) / 0.4, 0, 1)
    spill = np.clip(np.minimum(r, b) - g, 0, None) * (1 - alpha)
    out = np.dstack([np.clip(r - spill * 0.8, 0, 255), g, np.clip(b - spill * 0.8, 0, 255), alpha * 255]).astype(np.uint8)
    return Image.fromarray(out, 'RGBA')


def split(img: Image.Image, n: int) -> list[Image.Image]:
    """n кадров: границы — в самых пустых столбцах около равных долей ширины."""
    a = np.asarray(img)[..., 3] > 140
    col = a.sum(axis=0).astype(np.float32)
    col = np.convolve(col, np.ones(9) / 9, mode='same')
    W = len(col)
    used = np.where(col > 0.5)[0]
    left, right = (used[0], used[-1] + 1) if len(used) else (0, W)
    span = right - left
    cuts = [left]
    for i in range(1, n):
        c = left + span * i / n
        w = span / n * 0.35
        lo, hi = int(c - w), int(c + w)
        cuts.append(lo + int(np.argmin(col[lo:hi])))
    cuts.append(right)
    out = []
    for x0, x1 in zip(cuts[:-1], cuts[1:]):
        f = img.crop((x0, 0, x1, img.height))
        sub = np.asarray(f)[..., 3] > 140
        ys = np.where(sub.sum(axis=1) > 2)[0]
        xs = np.where(sub.sum(axis=0) > 2)[0]
        if len(ys) and len(xs):
            f = f.crop((max(0, xs[0] - 4), max(0, ys[0] - 4), min(f.width, xs[-1] + 5), min(f.height, ys[-1] + 5)))
        out.append(f)
    return out


def square(f: Image.Image, size: int = 256) -> Image.Image:
    s = max(f.width, f.height)
    c = Image.new('RGBA', (s, s), (0, 0, 0, 0))
    c.paste(f, ((s - f.width) // 2, (s - f.height) // 2))
    return c.resize((size, size), Image.LANCZOS)


def roundify(f: Image.Image) -> Image.Image:
    """Тело моба (без шипов: морфологическое открытие альфы) делаем ровно круглым — растягиваем по узкой оси."""
    from PIL import ImageFilter
    al = f.getchannel('A').point(lambda v: 255 if v > 128 else 0)
    k = max(3, (min(f.size) // 6) | 1)
    bb = al.filter(ImageFilter.MinFilter(k)).filter(ImageFilter.MaxFilter(k)).getbbox()
    if not bb:
        return f
    bw, bh = bb[2] - bb[0], bb[3] - bb[1]
    sx, sy = (bh / bw, 1.0) if bw < bh else (1.0, bw / bh)
    if abs(sx - sy) < 0.01:
        return f
    g = f.resize((round(f.width * sx), round(f.height * sy)), Image.LANCZOS)
    out = Image.new('RGBA', f.size, (0, 0, 0, 0))
    s = min(1.0, f.width / g.width, f.height / g.height)
    if s < 1:
        g = g.resize((round(g.width * s), round(g.height * s)), Image.LANCZOS)
    out.paste(g, ((f.width - g.width) // 2, (f.height - g.height) // 2))
    return out


def cut_mine2() -> None:
    # mine2: каждый кадр на весь квадрат (как mob-a). boom: общий масштаб, чтобы взрыв рос и опадал.
    for name in ('mine2', 'boom'):
        frames = split(key(Image.open(os.path.join(ROOT, f'{name}.png'))), 4)
        side = max(max(f.size) for f in frames)
        for i, f in enumerate(frames):
            if name == 'boom':
                c = Image.new('RGBA', (side, side), (0, 0, 0, 0))
                c.paste(f, ((side - f.width) // 2, (side - f.height) // 2))
                f = c
            square(f).save(os.path.join(OUT, f'{name}-{i}.png'))
        print(name, [f.size for f in frames])


def main() -> None:
    for name, n in [('mob-a', 4), ('mob-b', 4), ('mob-c', 4), ('death-mine', 4), ('bite', 4)]:
        frames = split(key(Image.open(os.path.join(ROOT, f'{name}.png'))), n)
        for i, f in enumerate(frames):
            # Смерть и укус — широкие кадры (змейка целиком): сохраняем пропорции.
            # Мобы: квадратный кадр; тело в кадрах «вылез» и «раздулся» — строго круглое (в исходнике оно овальное).
            if name.startswith('mob'):
                f = square(f)
                if i in (1, 2):
                    f = roundify(f)
            f.save(os.path.join(OUT, f'{name}-{i}.png'))
        print(name, [f.size for f in frames])
    names = ['cache', 'shell', 'spore', 'vinegar', 'whirl', 'current', 'slime', 'magnet', 'key', 'egg']
    icons = split(key(Image.open(os.path.join(ROOT, 'items.png'))), 10)
    for nm, f in zip(names, icons):
        square(f, 128).save(os.path.join(OUT, f'item-{nm}.png'))
    print('items', [f.size for f in icons])
    cut_mine2()


main()
