"""T-218 judge fixes: faceless hunter from approved mob-a, consistent size/margins for the rest."""
import os
from PIL import Image
P = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
S = os.path.join(P, 'public', 'sprites'); A = os.path.join(S, 'arcade')
O = os.path.join(P, 'design', 'gen', 'arcade', '_orig_arcade')

def fit(im, box, cx=128, cy=128):
    bb = im.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox()
    im = im.crop(bb); s = min(box / im.width, box / im.height)
    im = im.resize((max(1, round(im.width * s)), max(1, round(im.height * s))), Image.LANCZOS)
    out = Image.new('RGBA', (256, 256), (0, 0, 0, 0))
    out.alpha_composite(im, (cx - im.width // 2, cy - im.height // 2)); return out

def mob(i): return Image.open(os.path.join(S, 'e0', f'mob-a-{i}.png'))
# hunter-0 crawl: approved mob A, faceless
fit(mob(1), 208).save(os.path.join(A, 'hunter-0.png'))
# hunter-1 lunge: tense mob (mob-a-2), slight stretch along motion, one faint ghost behind; same scale as hunter-0
core = fit(mob(2), 184, 128).crop((0, 0, 256, 256))
bb = core.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox()
body = core.crop(bb); body = body.resize((round(body.width * 1.12), round(body.height * 0.94)), Image.LANCZOS)
lunge = Image.new('RGBA', (256, 256), (0, 0, 0, 0))
ghost = body.copy(); ghost.putalpha(ghost.getchannel('A').point(lambda v: int(v * .28)))
bx = 256 - 14 - body.width; by = 128 - body.height // 2
lunge.alpha_composite(ghost, (bx - 26, by)); lunge.alpha_composite(body, (bx, by))
lunge.save(os.path.join(A, 'hunter-1.png'))
# burst, nest, valve, contagion, bush: same art, fitted with margin; nest pair & others share one size
fit(Image.open(os.path.join(O, 'hunter-2.png')), 236).save(os.path.join(A, 'hunter-2.png'))
for n in ('nest-0', 'nest-1'): fit(Image.open(os.path.join(O, n + '.png')), 224).save(os.path.join(A, n + '.png'))
for n in ('valve-0', 'valve-1'): fit(Image.open(os.path.join(O, n + '.png')), 232).save(os.path.join(A, n + '.png'))
# bush pair: identical transform so berries don't shift the plant
b0 = Image.open(os.path.join(O, 'bush-0.png')); b1 = Image.open(os.path.join(O, 'bush-1.png'))
for n, im in (('bush-0', b0), ('bush-1', b1)):
    c = im.crop((0, 0, 256, 256)); s = 0.92
    c = c.resize((236, 236), Image.LANCZOS); o = Image.new('RGBA', (256, 256), (0, 0, 0, 0)); o.alpha_composite(c, (10, 10))
    o.save(os.path.join(A, n + '.png'))
