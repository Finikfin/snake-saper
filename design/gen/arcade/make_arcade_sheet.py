"""Build contact sheet design/shots/arcade/arcade-sheet.png showing 30px game scale & 160px zoom for all arcade sprites."""
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.abspath(__file__))
PROJ = os.path.dirname(os.path.dirname(os.path.dirname(ROOT)))
ARC_DIR = os.path.join(PROJ, 'public', 'sprites', 'arcade')
E0_DIR = os.path.join(PROJ, 'public', 'sprites', 'e0')
OUT_PATH = os.path.join(PROJ, 'design', 'shots', 'arcade', 'arcade-sheet.png')
os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)


def load_font(size: int) -> ImageFont.ImageFont:
    for p in ['C:/Windows/Fonts/segoeuib.ttf', 'C:/Windows/Fonts/arialbd.ttf']:
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def main() -> None:
    wall = Image.open(os.path.join(E0_DIR, 'wall-a.png')).convert('RGBA')
    mob_ref = Image.open(os.path.join(E0_DIR, 'mob-a-1.png')).convert('RGBA')

    rows = [
        ('hunter (base: mob-a)', ['hunter-0', 'hunter-1', 'hunter-2'], 'crawling · lunging · burst (vs mob-a-1 ref)', True),
        ('valve', ['valve-0', 'valve-1'], 'closed · open', False),
        ('nest', ['nest-0', 'nest-1'], 'idle · pulsing', False),
        ('bush', ['bush-0', 'bush-1'], 'plain · berries', False),
        ('contagion', ['contagion-0', 'contagion-1'], 'light · heavy (over tile & number "2" at 30 px)', False),
    ]

    C = 30
    Z = 150
    PAD = 32
    W = 720
    row_h = 36 + 22 + C + 16 + Z + 30
    H = 70 + len(rows) * row_h

    sheet = Image.new('RGBA', (W, H), (24, 20, 40, 255))
    d = ImageDraw.Draw(sheet)
    d.text((PAD, 18), 'Arcade Sprites (T-217) — 30 px game scale & 150 px zoom', fill=(245, 240, 255), font=load_font(20))

    y = 64
    wall_30 = wall.resize((C, C), Image.LANCZOS)
    f_num = load_font(18)
    f_title = load_font(18)
    f_sub = load_font(13)

    for title, names, sub, show_ref in rows:
        d.text((PAD, y), title, fill=(235, 225, 255), font=f_title)
        y += 26
        d.text((PAD, y), sub, fill=(170, 160, 200), font=f_sub)
        y += 22

        # 30 px preview strip
        x = PAD
        if show_ref:
            # Show mob-a-1 ref at 30px on open floor
            d.rectangle([x, y, x + C - 1, y + C - 1], fill=(42, 36, 62, 255))
            sheet.alpha_composite(mob_ref.resize((C, C), Image.LANCZOS), (x, y))
            x += C + 14

        for n in names:
            im = Image.open(os.path.join(ARC_DIR, f'{n}.png')).convert('RGBA')
            if title == 'contagion':
                # Show over wall tile AND over open tile with number "2"
                sheet.alpha_composite(wall_30, (x, y))
                sheet.alpha_composite(im.resize((C, C), Image.LANCZOS), (x, y))
                x += C + 8
                d.rectangle([x, y, x + C - 1, y + C - 1], fill=(42, 36, 62, 255))
                d.text((x + 10, y + 5), '2', fill=(143, 201, 255), font=f_num)
                sheet.alpha_composite(im.resize((C, C), Image.LANCZOS), (x, y))
                x += C + 12
            else:
                d.rectangle([x, y, x + C - 1, y + C - 1], fill=(42, 36, 62, 255))
                sheet.alpha_composite(im.resize((C, C), Image.LANCZOS), (x, y))
                x += C + 10

        y += C + 16

        # 150 px zoom strip
        x = PAD
        if show_ref:
            sheet.alpha_composite(mob_ref.resize((Z, Z), Image.LANCZOS), (x, y))
            x += Z + 16
        for n in names:
            im = Image.open(os.path.join(ARC_DIR, f'{n}.png')).convert('RGBA')
            if title == 'contagion':
                d.rounded_rectangle([x, y, x + Z - 1, y + Z - 1], radius=16, fill=(42, 36, 62, 255))
                d.text((x + Z // 2 - 18, y + Z // 2 - 34), '2', fill=(143, 201, 255), font=load_font(60))
            sheet.alpha_composite(im.resize((Z, Z), Image.LANCZOS), (x, y))
            x += Z + 16

        y += Z + 30

    sheet.convert('RGB').save(OUT_PATH)
    print(f'Saved {OUT_PATH} ({W}x{H})')


if __name__ == '__main__':
    main()
