# Лист сравнения мин из сгенерированных картинок (design/gen/mine-v*.png): вырезает пурпурный фон,
# режет на 3 кадра и показывает каждый вариант в масштабе игры (клетка 36 px среди стен) и крупно.
# Запуск: python -I design/gen/make_sheet.py
import glob
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.abspath(__file__))
PROJ = os.path.dirname(os.path.dirname(ROOT))
WALL = Image.open(os.path.join(PROJ, 'public', 'sprites', 'e0', 'wall-a.png')).convert('RGBA')
OUT_DIR = os.path.join(ROOT, 'cut')
os.makedirs(OUT_DIR, exist_ok=True)


def key_magenta(img: Image.Image) -> Image.Image:
    """Мягкий хромакей по #FF00FF с удалением розовой каймы."""
    a = np.asarray(img.convert('RGB')).astype(np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    # Насколько пиксель «пурпурный»: высокие R и B, низкий G.
    mag = np.clip((np.minimum(r, b) - g) / 255.0, 0, 1)
    alpha = np.clip(1.0 - (mag - 0.35) / 0.4, 0, 1)
    # Убрать розовый оттенок с полупрозрачных краёв.
    spill = np.clip(np.minimum(r, b) - g, 0, None) * (1 - alpha)
    r2 = np.clip(r - spill * 0.8, 0, 255)
    b2 = np.clip(b - spill * 0.8, 0, 255)
    out = np.dstack([r2, g, b2, alpha * 255]).astype(np.uint8)
    return Image.fromarray(out, 'RGBA')


def frames(img: Image.Image) -> list[Image.Image]:
    w, h = img.size
    fw = w // 3
    out = []
    for i in range(3):
        f = img.crop((i * fw, 0, (i + 1) * fw, h))
        bb = f.getbbox()
        if bb:
            # Квадрат вокруг содержимого.
            cx, cy = (bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2
            s = max(bb[2] - bb[0], bb[3] - bb[1]) * 1.04
            f = f.crop((int(cx - s / 2), int(cy - s / 2), int(cx + s / 2), int(cy + s / 2)))
        out.append(f)
    return out


def font(size: int) -> ImageFont.ImageFont:
    for p in ['C:/Windows/Fonts/segoeuib.ttf', 'C:/Windows/Fonts/arialbd.ttf']:
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def main() -> None:
    files = sorted(glob.glob(os.path.join(ROOT, 'mine-v*.png')) + glob.glob(os.path.join(ROOT, 'virus-g*.png')))
    if len(sys.argv) > 1:
        files = [f for f in files if any(os.path.basename(f).startswith(n + '.') for n in sys.argv[1:])]
    C = 36
    Z = 150
    W = 40 + max(9 * C, 3 * (Z + 20)) + 40
    blocks = []
    for path in files:
        name = os.path.splitext(os.path.basename(path))[0]
        fr = frames(key_magenta(Image.open(path)))
        for i, f in enumerate(fr):
            f.save(os.path.join(OUT_DIR, f'{name}-{i + 1}.png'))
        blocks.append((name, fr))
    H = 30 + len(blocks) * (60 + 3 * C + 20 + Z + 40)
    sheet = Image.new('RGBA', (W, H), (24, 20, 40, 255))
    d = ImageDraw.Draw(sheet)
    y = 20
    for name, fr in blocks:
        d.text((40, y), name, fill=(235, 225, 255), font=font(22))
        y += 36
        d.text((40, y), 'масштаб игры (клетка 36 px): прячется · показалась · взрыв', fill=(170, 160, 200), font=font(13))
        y += 22
        wall = WALL.resize((C, C), Image.LANCZOS)
        for row in range(3):
            for col in range(9):
                x0, y0 = 40 + col * C, y + row * C
                sheet.alpha_composite(wall, (x0, y0))
                if row == 1 and col in (1, 4, 7):
                    f = fr[(1, 4, 7).index(col)].resize((C, C), Image.LANCZOS)
                    sheet.alpha_composite(f, (x0, y0))
        y += 3 * C + 20
        for i, f in enumerate(fr):
            sheet.alpha_composite(f.resize((Z, Z), Image.LANCZOS), (40 + i * (Z + 20), y))
        y += Z + 40
    out = os.path.join(PROJ, 'design', 'shots', os.environ.get('SHEET', 'mine-gen-sheet') + '.png')
    sheet.convert('RGB').save(out)
    print(out)


main()
