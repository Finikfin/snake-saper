"""Cut generated arcade sprite sheets (design/gen/arcade/*.png on #FF00FF) into 256x256 transparent PNGs in public/sprites/arcade/."""
import os
import sys
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.abspath(__file__))
PROJ = os.path.dirname(os.path.dirname(os.path.dirname(ROOT)))
OUT = os.path.join(PROJ, 'public', 'sprites', 'arcade')
os.makedirs(OUT, exist_ok=True)


def key_magenta(img: Image.Image) -> Image.Image:
    """Soft chroma-key on #FF00FF with magenta spill removal."""
    a = np.asarray(img.convert('RGB')).astype(np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    mag = np.clip((np.minimum(r, b) - g) / 255.0, 0.0, 1.0)
    alpha = np.clip(1.0 - (mag - 0.30) / 0.38, 0.0, 1.0)
    spill = np.clip(np.minimum(r, b) - g, 0.0, None) * (1.0 - alpha)
    r2 = np.clip(r - spill * 0.9, 0, 255)
    b2 = np.clip(b - spill * 0.9, 0, 255)
    out = np.dstack([r2, g, b2, alpha * 255.0]).astype(np.uint8)
    return Image.fromarray(out, 'RGBA')


def split_frames(img: Image.Image, n: int) -> list[Image.Image]:
    """Split horizontal sheet into n frames using emptiest vertical columns."""
    a = np.asarray(img)[..., 3] > 128
    col = a.sum(axis=0).astype(np.float32)
    col = np.convolve(col, np.ones(9) / 9, mode='same')
    w = len(col)
    used = np.where(col > 0.5)[0]
    left, right = (int(used[0]), int(used[-1]) + 1) if len(used) else (0, w)
    span = right - left
    cuts = [left]
    for i in range(1, n):
        c = left + span * i / n
        win = span / n * 0.35
        lo, hi = max(0, int(c - win)), min(w, int(c + win))
        cuts.append(lo + int(np.argmin(col[lo:hi])))
    cuts.append(right)
    out = []
    for x0, x1 in zip(cuts[:-1], cuts[1:]):
        f = img.crop((x0, 0, x1, img.height))
        sub = np.asarray(f)[..., 3] > 128
        ys = np.where(sub.sum(axis=1) > 2)[0]
        xs = np.where(sub.sum(axis=0) > 2)[0]
        if len(ys) and len(xs):
            f = f.crop((
                max(0, int(xs[0]) - 6),
                max(0, int(ys[0]) - 6),
                min(f.width, int(xs[-1]) + 7),
                min(f.height, int(ys[-1]) + 7),
            ))
        out.append(f)
    return out


def to_square(f: Image.Image, size: int = 256) -> Image.Image:
    s = max(f.width, f.height)
    c = Image.new('RGBA', (s, s), (0, 0, 0, 0))
    c.paste(f, ((s - f.width) // 2, (s - f.height) // 2))
    return c.resize((size, size), Image.LANCZOS)


def process_sheet(sheet_name: str, out_names: list[str], uniform_scale: bool = False) -> None:
    path = os.path.join(ROOT, f'{sheet_name}.png')
    if not os.path.exists(path):
        print(f'SKIP missing {path}')
        return
    raw = Image.open(path)
    frames = split_frames(key_magenta(raw), len(out_names))
    if uniform_scale:
        side = max(max(f.size) for f in frames)
        padded = []
        for f in frames:
            c = Image.new('RGBA', (side, side), (0, 0, 0, 0))
            c.paste(f, ((side - f.width) // 2, (side - f.height) // 2))
            padded.append(c)
        frames = padded
    for f, name in zip(frames, out_names):
        sq = to_square(f, 256)
        dest = os.path.join(OUT, f'{name}.png')
        sq.save(dest)
        print(f'Saved {dest} ({sq.size})')


if __name__ == '__main__':
    specs = {
        'bush': (['bush-0', 'bush-1'], True),
        'nest': (['nest-0', 'nest-1'], True),
        'hunter': (['hunter-0', 'hunter-1', 'hunter-2'], True),
        'valve': (['valve-0', 'valve-1'], True),
        'contagion': (['contagion-0', 'contagion-1'], True),
    }
    targets = sys.argv[1:] if len(sys.argv) > 1 else list(specs.keys())
    for t in targets:
        names, uni = specs[t]
        process_sheet(t, names, uni)
