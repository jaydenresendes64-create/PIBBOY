"""
Makes the Vault Boy's drawn walk for an outfit, images/vaultboy/walk-lvlXX.png
(16 drawings side by side: Gemini's 8 and one of mine after each, in the
parts' amber, facing right as drawn there: he walks toward the hand on his
hip; each as high as the parts' 308x420 frame and as wide as his fists need:
`left` and `width` in tools/vaultboy-walk.json), from a sheet of walk poses made by an
image generator (images/vaultboy/walk-lvlXX-source.webp: 2 rows of 4 on white,
from the brief and pose guide the owner sent to Gemini). It also measures how
far he goes from one drawing to the next, so that the boot on the ground
stays put (tools/vaultboy-walk.json, read by tools/vaultboy-moves.py).

The 8 drawings make one walk cycle, two steps: contact (the front heel down,
the back boot on its toes), down (the front boot flat, the body low), passing
(one boot under him, the other swinging past), up (pushing on the back toes,
the swinging leg reaching forward); then the same with the other leg. The
near leg is the lighter blue, the far one darker.

Gemini kept the near leg in front in all 8 poses, so the walk is made from the
4 of its bottom row (the top row's hips sit higher): for the other leg's 4,
the same drawings with the two legs' blues exchanged (CYCLES: a minus sign).
Some drawings also had a greyer jacket: made the same blue as the others
(above the belt). Then: the white background made transparent, the outfits' amber (tools/vaultboy-parts.py amber()), scaled to the
outfit's height (the head to the boots as in lvl05.png) and placed with the
boots on the same ground (411 of 420) and the belt over the outfit's belt.

How far he goes: between two drawings, the boot that stays on the ground in
both moves back under him by some pixels; the body would go forward by as
many for that boot to stay put. Which boot that is follows from the cycle:
the near one from contact to the other leg's contact, then the far one; it's
found among the boots on the ground (dark shapes at most 13px above the
lowest: the far boot stands a little higher), the front one, the one under
him or the back one, its toe (his front: the right end) the point that stays.
Gemini's drawings don't space those evenly (its "down" has the boots where
"contact" has them, its "up" where the next contact has them), so a boot
held exactly would make the body lurch: where he is at each drawing is taken
PLANT of the way from an even pace to the boot held exactly (the boot slips
a little, the body goes on a little unevenly). He moves when the drawing
changes, as in a flip book.

The in-betweens (the owner: make them yourself): with 8 drawings a cycle he
moved in jumps. Between each two of Gemini's, a drawing of mine, halfway
(inbetween()): the body and hips as in the first (they hold still from one
drawing to the next); each leg, split from the drawing (legs_of(): the near
leg lighter, the far one darker, each with its outline and boot), bent from
its pose to halfway to its pose in the next drawing, from the joints
measured by hand (TWEEN_JOINTS: hip, knee, ankle, toe), smoothly, each pixel
moved by its bones and a pelvis that holds still (bent()); taken from the
drawing that shows more of that leg; the far leg's thigh, where the near leg
hides it, filled in its own blue. It stands halfway between the two
drawings' places.

The arms (the owner: "fais les bras toi-même"): Gemini drew them still, the
front fist forward and the back one behind, the chest seen almost from the
front, an arm each side. So each swings on its own side, in turn with the
steps: the front arm comes down along the body while the back one is out
behind, then the back one comes down while the front one reaches forward
(with_arms()). Each arm is cut from the chest along the shoulder and the
armpit (ARMS: where it may be, that cut, the shoulder it turns on), turned
there smoothly like the legs (the cut holds still, so no gap opens at the
shoulder), the back arm under the body, the front one over it. The steps are
measured before the arms move.

The turn (images/vaultboy/turn-lvl05-source.webp: 7 of the owner's drawings
from Gemini in a row, picked from two 4x3 sheets: three-quarters, then with
a hand on his hip, front twice, the other hand raised, its fist, the
thumbs-up; left out: the winks, the side views (he walks in three-quarters:
turning through the side view, his head went there and back) and a thumb
whose other hand hung instead of staying on the hip): after the walk's
drawings, the same strip holds these 7 (`turn` in the JSON), placed by his
head (skull()): its middle and top go evenly from the walk's last drawing to
the outfit's own picture, the boots on the ground, so the last one stands
where the parts' thumbs-up does. tools/vaultboy-moves.py shows them in turn
as he stops (and the other way before he sets off).

The cut-out (the owner: "mal découpé, tout autour de lui"): every frame is
matted (matted(): the light soft edge round his outline, which the amber lit
into a pale dotted rim, becomes the outline's dark, see-through as it was
white), an arm's or leg's soft edge is kept off the body where they meet (no
dark seam), the legs' blues are exchanged leg by leg (legs_of(): no light
line along their outline), and the strip keeps its edges in its 256 colours
(paletted()). tests/vaultboy.test.js reads the PNG back and checks his rim.

Level 10 (the owner doesn't want to animate him, from level 1 to 10): the same drawings
as level 5, his sunglasses from lvl10.png put on every head by this tool
(DRESSED, dressed(): from the front as drawn, placed by the eyes; turned
three-quarters, each part where it would be, the far lens narrower behind
his nose, the near temple back to his ear; the eyes and nose of each head
measured by hand in HEADS), written to walk-lvl10.png; everything else (the
places, the steps, the cut-out) as level 5's, so the JSON only says
{"of": "05"}. The turn's last drawing has its sunglasses just where the
parts' are, so nothing moves when the parts take over.

After a change: python tools/vaultboy-walk.py (Python 3 with Pillow and numpy),
then python tools/vaultboy-moves.py, then node --test.
"""
import importlib.util
import json
import math
import os
import sys
from collections import deque
import numpy as np
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
DIR = os.path.join(ROOT, 'images', 'vaultboy')
sys.dont_write_bytecode = True                                      # no tools/__pycache__
spec = importlib.util.spec_from_file_location('vaultboy_parts', os.path.join(ROOT, 'tools', 'vaultboy-parts.py'))
parts = importlib.util.module_from_spec(spec)
spec.loader.exec_module(parts)                                      # its amber; it cuts nothing when imported

FW, FH = 308, 420                    # a frame, as the parts sheets
GROUND = 411                         # where his boots stand in it (the front sole in tools/vaultboy-moves.py RIGS)
# Each outfit with a drawn walk: the source sheet's 8 cells (row by row), in
# the cycle's order; a minus sign: that drawing with the legs' blues exchanged.
CYCLES = {'05': [5, 6, -7, -8, -5, -6, 7, 8]}
# For each step from a drawing to the next, the boot that stays on the ground:
# where it is in the first drawing and in the second (front, under him, back).
PLANTED = [('front', 'front'), ('front', 'under'), ('under', 'back'), ('back', 'back')] * 2
PLANT = 0.5                          # 0: an even pace (the boots slip), 1: the boot held exactly (the body lurches)
# Each outfit with a drawn turn: its sheet, its cells in a row (side view to
# the thumbs-up), each on white.
TURNS = {'05': dict(sheet='turn-lvl05-source.webp', cells=7)}
FACE = 0.4                           # in a turn's drawing, his eyes and teeth are in the top 40% of him: white inside his outline lower down is background

def belt_rows(a):
    """The belt: the widest band of yellow (the collar and the stripe are narrower)."""
    yellow = (a[..., 0] > 200) & (a[..., 1] > 180) & (a[..., 2] < 170)
    width = yellow.sum(axis=1)
    rows = [y for y in range(a.shape[0]) if width[y] > 0.6 * width.max()]
    return rows[0], rows[-1], yellow

def blues(a, where):
    sat = a[..., 2] - a[..., 0]
    blueish = where & (sat > 12) & (a.max(axis=2) > 60) & (a.min(axis=2) < 200)
    return blueish & (sat > 60), blueish & (sat <= 60)          # the near leg's blue, the far leg's (and a grey jacket)

def drawing(cell, swap):
    a = cell.astype(float)
    h, w = a.shape[:2]
    ys = np.mgrid[0:h, 0:w][0]
    b0, b1, yellow = belt_rows(a)
    bx = np.nonzero(yellow[b0:b1 + 1].any(axis=0))[0]
    blue = a[blues(a, ys >= 0)[0]].mean(axis=0)                    # the near leg's and sleeves' blue
    jacket_grey = blues(a, ys < b0)[1]
    if jacket_grey.sum() > 2000:
        a[jacket_grey] += blue - a[jacket_grey].mean(axis=0)
    if swap:                                                       # each leg as a whole (legs_of()), its soft edge with it
        legs = legs_of(a)[0]
        mn, mf = a[blues(a, legs['near'])[0]].mean(axis=0), a[blues(a, legs['far'])[1]].mean(axis=0)
        bluish = a[..., 2] - a[..., 0] > 8                         # the trousers and their edge, not the boots
        for leg, shift, fill in (('near', mf - mn, mn), ('far', mn - mf, mf)):
            cover = np.clip((a.max(axis=2) - INK) / (0.6 * (fill.max() - INK)), 0, 1)   # the outline's black stays
            where = legs[leg] & bluish
            a[where] += shift * cover[where][:, None]
    return np.clip(a, 0, 255), (bx[0] + bx[-1]) / 2.0

def transparent(rgb):
    """The white around him (reached from the edges) made transparent."""
    h, w = rgb.shape[:2]
    white = rgb.min(axis=2) > 215
    bg = np.zeros((h, w), bool)
    todo = deque((y, x) for y in range(h) for x in (0, w - 1) if white[y, x])
    todo.extend((y, x) for x in range(w) for y in (0, h - 1) if white[y, x])
    for y, x in todo: bg[y, x] = True
    while todo:
        y, x = todo.popleft()
        for yy, xx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
            if 0 <= yy < h and 0 <= xx < w and white[yy, xx] and not bg[yy, xx]:
                bg[yy, xx] = True; todo.append((yy, xx))
    return np.dstack([rgb, np.where(bg, 0, 255)])

INK, PAPER = 20.0, 250.0             # the outline's black and the page's white, as drawn (mean of r, g, b)
SOFT = 4                             # px: at most this wide, the soft edge between them round his outline

def matted(rgba):
    """A frame's cut-out cleaned (the owner: "mal découpé, tout autour de
    lui"): the soft edge round his outline, a mix of its black and the white
    page, is light grey, and the amber lit it up into a pale dotted rim.
    Those pixels (light, at most SOFT px in from the see-through ground, the
    outline's dark stopping the way in) become the outline's black, as
    see-through as they were white."""
    a = np.asarray(rgba, float).copy()
    light = a[..., :3].mean(axis=2)
    clear = a[..., 3] < 8
    soft = (light > 100) & ~clear
    edge = np.zeros_like(clear)
    for _ in range(SOFT):
        new = grown(clear | edge) & soft & ~edge
        if not new.any(): break
        edge |= new
    a[edge, 3] *= 1 - np.clip((light[edge] - INK) / (PAPER - INK), 0, 1)
    a[edge, :3] = INK
    return a

def crooks_cleared(rgba):
    """A turn's drawing (transparent()) with the white left inside its outline
    cleared too below his face (FACE): an arm's crook against his side."""
    ys = np.nonzero(rgba[..., 3] > 128)[0]
    white = (rgba[..., :3].min(axis=2) > 215) & (rgba[..., 3] > 0)
    white[:int(ys.min() + FACE * np.ptp(ys))] = False
    out = rgba.copy()
    out[white, 3] = 0
    return out

def components(mask):
    """Each 4-connected piece of the mask: (labels, how many)."""
    lab, n = np.zeros(mask.shape, int), 0
    for y0, x0 in zip(*np.nonzero(mask)):
        if lab[y0, x0]: continue
        n += 1; lab[y0, x0] = n
        todo = deque([(y0, x0)])
        while todo:
            y, x = todo.popleft()
            for yy, xx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= yy < mask.shape[0] and 0 <= xx < mask.shape[1] and mask[yy, xx] and not lab[yy, xx]:
                    lab[yy, xx] = n; todo.append((yy, xx))
    return lab, n

def boots(rgba):
    """The boots on the ground, left to right: (left end, right end) of each
    dark shape near the bottom at most 13px above the lowest one."""
    dark = (rgba[..., 3] > 128) & (rgba[..., :3].max(axis=2) < 70)
    bottom = np.nonzero(rgba[..., 3] > 128)[0].max()
    dark[:bottom - 75] = False
    lab, n = components(dark)
    found = []
    for k in range(1, n + 1):
        ys, xs = np.nonzero(lab == k)
        if len(ys) > 400 and bottom - ys.max() <= 13:
            found.append((int(xs.min()), int(xs.max())))
    return sorted(found)

def toe(found, where, middle):
    if where == 'front': b = found[-1]
    elif where == 'back': b = found[0]
    else: b = min(found, key=lambda g: abs((g[0] + g[1]) / 2.0 - middle))
    return b[1]

# ---------- in-betweens: a drawing of mine between each two of Gemini's ----------
# Each source drawing's legs, measured by hand (pixels of its 500x558 cell):
# the near leg (drawn lighter) and the far one, hip, knee, ankle and the tip
# of the boot. The body holds still from one drawing to the next (same
# height, same place in the cell); only the legs move.
TWEEN_JOINTS = {'05': {
    5: {'near': dict(hip=(252, 352), knee=(287, 425), ankle=(322, 497), toe=(383, 486)),
        'far': dict(hip=(246, 354), knee=(212, 415), ankle=(178, 476), toe=(217, 512))},
    6: {'near': dict(hip=(252, 352), knee=(300, 411), ankle=(330, 496), toe=(392, 510)),
        'far': dict(hip=(246, 354), knee=(203, 410), ankle=(160, 466), toe=(183, 512))},
    7: {'near': dict(hip=(252, 352), knee=(288, 410), ankle=(230, 463), toe=(233, 520)),
        'far': dict(hip=(246, 354), knee=(253, 425), ankle=(260, 497), toe=(298, 517))},
    8: {'near': dict(hip=(252, 352), knee=(280, 426), ankle=(307, 501), toe=(362, 515)),
        'far': dict(hip=(246, 354), knee=(211, 415), ankle=(177, 477), toe=(218, 512))},
}}
BONES = (('hip', 'knee'), ('knee', 'ankle'), ('ankle', 'toe'))
PELVIS = 372                         # cell rows above: the hips as drawn, under the turning legs

def grown(mask, n=1):
    for _ in range(n):
        mask = mask | np.roll(mask, 1, 0) | np.roll(mask, -1, 0) | np.roll(mask, 1, 1) | np.roll(mask, -1, 1)
    return mask

def shrunk(mask, n=1):
    for _ in range(n):
        mask = mask & np.roll(mask, 1, 0) & np.roll(mask, -1, 0) & np.roll(mask, 1, 1) & np.roll(mask, -1, 1)
    return mask

def legs_of(rgb):
    """A drawing's legs below the belt (the fists aside), each with its outline
    and boot: {'near', 'far'}, and its upper body (with the fists). The near
    leg is the lighter blue; its trousers and the far one's (their thick
    parts: not the soft edges of the outlines) and each boot's grey inside
    (the black outline parts two boots that touch; each goes to the leg whose
    trousers are nearest its top), then the outlines, to the leg they join."""
    a = rgb.astype(float)
    h, w = a.shape[:2]
    ys = np.mgrid[0:h, 0:w][0]
    ink = a.min(axis=2) < 215
    b0, b1, yellow = belt_rows(a)
    sat = a[..., 2] - a[..., 0]
    blue = ink & (sat > 12) & (a.max(axis=2) > 60) & (a.min(axis=2) < 200)
    skin = ink & (a[..., 0] > 150) & (a[..., 0] > a[..., 2] + 30) & ~yellow
    below = ys > b1
    fist = grown(skin, 5) & ink
    zone = below & ink & ~fist
    def thick(mask, least):
        lab, n = components(shrunk(mask, 2))
        keep = np.isin(lab, [k for k in range(1, n + 1) if (lab == k).sum() >= least])
        for _ in range(2):
            keep = keep | (grown(keep) & mask)
        return keep
    lab = np.zeros((h, w), int)
    lab[thick(zone & blue & (sat > 60), 800)] = 1
    lab[thick(zone & blue & (sat <= 60), 400)] = 2
    trousers = {1: np.argwhere(lab == 1), 2: np.argwhere(lab == 2)}
    fill = zone & ~blue & (a.max(axis=2) >= 35) & (a.max(axis=2) < 90) & (ys > b1 + 60)
    pieces, n = components(fill)
    for k in range(1, n + 1):
        m = pieces == k
        if m.sum() < 300: continue
        pts = np.argwhere(m)
        top = pts[pts[:, 0] <= pts[:, 0].min() + 10][::7]
        near = {leg: min(np.min(np.sum((tp - q) ** 2, axis=1)) for q in top) for leg, tp in trousers.items()}
        lab[m] = 1 if near[1] < near[2] else 2
    for _ in range(200):                                            # the outlines: grown from the trousers and boots
        todo = zone & (lab == 0)
        if not todo.any(): break
        nb = np.zeros_like(lab)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            sh = np.roll(np.roll(lab, dy, 0), dx, 1)
            nb = np.where((nb == 0) & (sh > 0), sh, nb)
        lab = np.where(todo & (nb > 0), nb, lab)
    return {'near': lab == 1, 'far': lab == 2}, ink & ~(below & ~fist)

def to_segment(xs, ys, a, b):
    ab = b - a
    u = np.clip(((xs - a[0]) * ab[0] + (ys - a[1]) * ab[1]) / (ab @ ab), 0, 1)
    return np.hypot(xs - (a[0] + u * ab[0]), ys - (a[1] + u * ab[1]))

def angle(a, b):
    return math.atan2(b[1] - a[1], b[0] - a[0])

def layers(tier, sheet, n):
    """Cycle entry n's picture (the legs' blues exchanged for a minus) and,
    for each leg as seen (light, dark): its pixels, joints and whether it is
    in front; with a hidden far leg's thigh filled in its own blue (a tube
    round its bones, under the near leg), for when the near leg moves off it."""
    H, W = sheet.shape[:2]
    ch, cw = H // 2, W // 4
    r, c = divmod(abs(n) - 1, 4)
    cell = sheet[r * ch:(r + 1) * ch, c * cw:(c + 1) * cw]
    legs, upper = legs_of(drawing(cell, False)[0])
    rgb = drawing(cell, n < 0)[0]
    h, w = rgb.shape[:2]
    ys, xs = np.mgrid[0:h, 0:w].astype(float)
    seen = {'light': 'near', 'dark': 'far'} if n > 0 else {'light': 'far', 'dark': 'near'}
    out = dict(rgb=rgb, upper=upper, legs=legs['near'] | legs['far'])
    for look, leg in seen.items():
        joints = {k: np.array(v, float) for k, v in TWEEN_JOINTS[tier][abs(n)][leg].items()}
        mask, img = legs[leg], rgb.copy()
        if leg == 'far':
            tube = (np.min([to_segment(xs, ys, joints[a], joints[b]) for a, b in BONES[:2]], axis=0) < 24) & legs['near']
            img[tube] = np.median(rgb[mask & (rgb.min(axis=2) > 60)], axis=0)
            mask = mask | tube
        out[look] = dict(rgb=img, mask=mask, joints=joints, front=(leg == 'near'))
    return out

def halfway(ja, jb):
    """The skeleton halfway: each bone's direction halfway, from the hip down."""
    out = {'hip': (ja['hip'] + jb['hip']) / 2}
    for a, b in BONES:
        aa = angle(ja[a], ja[b])
        th = aa + ((angle(jb[a], jb[b]) - aa + math.pi) % (2 * math.pi) - math.pi) / 2
        L = (np.linalg.norm(ja[b] - ja[a]) + np.linalg.norm(jb[b] - jb[a])) / 2
        out[b] = out[a] + L * np.array([math.cos(th), math.sin(th)])
    return out

def bent(rgb, mask, js, jd):
    """The leg (rgb where mask) bent from skeleton js to jd, smoothly (each
    pixel moved by its bones, the nearer ones weighing more: a cartoon
    knee, no cut); the pelvis just above the hips holds still, so the
    thigh's top stays under the belt. Premultiplied rgb and alpha; the
    outline's soft edge round the leg as opaque as it is dark."""
    h, w = mask.shape
    ys, xs = np.mgrid[0:h, 0:w].astype(float)
    weights, src = [], []
    for a, b in BONES:
        weights.append(1.0 / (to_segment(xs, ys, jd[a], jd[b]) + 4.0) ** 4)
        th = angle(js[a], js[b]) - angle(jd[a], jd[b])
        c, s = math.cos(th), math.sin(th)
        dx, dy = xs - jd[a][0], ys - jd[a][1]
        src.append((js[a][0] + c * dx - s * dy, js[a][1] + s * dx + c * dy))
    weights.append(1.0 / (to_segment(xs, ys, js['hip'] + (-45.0, -10.0), js['hip'] + (45.0, -10.0)) + 4.0) ** 4)
    src.append((xs, ys))
    total = np.sum(weights, axis=0)
    sx = sum(k * p[0] for k, p in zip(weights, src)) / total
    sy = sum(k * p[1] for k, p in zip(weights, src)) / total
    ring = grown(mask, 2) & ~mask & (rgb.min(axis=2) >= 215)      # its soft edge on the page, not by the hips (a dark seam there)
    alpha = np.where(mask, 1.0, np.where(ring, 1 - rgb.min(axis=2) / 255.0, 0.0))
    layer = np.dstack([rgb * mask[..., None], alpha])
    x0, y0 = np.floor(sx).astype(int), np.floor(sy).astype(int)
    fx, fy = (sx - x0)[..., None], (sy - y0)[..., None]
    at = lambda y, x: layer[np.clip(y, 0, h - 1), np.clip(x, 0, w - 1)]
    return (at(y0, x0) * (1 - fx) * (1 - fy) + at(y0, x0 + 1) * fx * (1 - fy)
            + at(y0 + 1, x0) * (1 - fx) * fy + at(y0 + 1, x0 + 1) * fx * fy)

def inbetween(tier, sheet, na, nb):
    """The drawing halfway between cycle entries na and nb: A's body and hips
    as drawn, each leg bent halfway to its pose in B, taken from the
    drawing that shows more of it; the leg in front as in both, or where
    they cross, as in B (the swinging leg comes in front)."""
    la, lb = layers(tier, sheet, na), layers(tier, sheet, nb)
    h, w = la['rgb'].shape[:2]
    ys = np.mgrid[0:h, 0:w][0]
    out = np.full((h, w, 3), 255.0)
    pelvis = la['legs'] & (ys <= PELVIS)
    out[pelvis] = la['rgb'][pelvis]
    front = 'light' if (lb if la['light']['front'] != lb['light']['front'] else la)['light']['front'] else 'dark'
    for look in [v for v in ('light', 'dark') if v != front] + [front]:
        other = 'dark' if look == 'light' else 'light'
        shown = lambda l: (l[look]['mask'] & ~(l[other]['mask'] if not l[look]['front'] else False)).sum()
        src = la if shown(la) >= shown(lb) else lb
        leg = bent(src[look]['rgb'], src[look]['mask'], src[look]['joints'], halfway(la[look]['joints'], lb[look]['joints']))
        out = leg[..., :3] + out * (1 - leg[..., 3:4])
    out[la['upper']] = la['rgb'][la['upper']]
    return out

# ---------- the arms swing (with_arms) ----------
# For each outfit with a drawn walk, each arm in the source cell's pixels:
# `zone`, where the arm may be (cut from the chest along `cut`, the shoulder
# down to the armpit, which holds still); `shoulder`, the point it turns on;
# `down`, the direction from the shoulder to the wrist when it hangs along
# the body (degrees on the screen: 0 to the right, 90 straight down);
# ARM_SWING, how much of the way from as drawn to hanging it goes.
ARMS = {'05': {
    'back': dict(zone=[(40, 150), (205, 186), (222, 198), (233, 248), (212, 262), (196, 300), (200, 380), (40, 380)],
                 cut=((222, 198), (233, 248)), shoulder=(224, 224), down=108),
    'front': dict(zone=[(300, 196), (318, 212), (321, 300), (326, 318), (330, 380), (480, 380), (480, 160), (330, 170)],
                  cut=((318, 212), (321, 300)), shoulder=(321, 240), down=80),
}}
ARM_SWING = 1.0
ARM_BONES = (('shoulder', 'wrist'), ('wrist', 'fist'))

def polygon(points, h, w):
    from PIL import ImageDraw
    im = Image.new('L', (w, h), 0)
    ImageDraw.Draw(im).polygon(points, fill=1)
    return np.asarray(im).astype(bool)

def arms_of(tier, rgb):
    """Each arm's pixels (the biggest piece of ink in its zone), and its
    joints: the shoulder as measured, the fist's middle (its skin), the
    wrist (the sleeve's end round the fist)."""
    a = rgb.astype(float)
    h, w = a.shape[:2]
    ink = a.min(axis=2) < 215
    out = {}
    for name, arm in ARMS[tier].items():
        lab, n = components(ink & polygon(arm['zone'], h, w))
        mask = lab == 1 + int(np.argmax([(lab == k).sum() for k in range(1, n + 1)]))
        skin = mask & (a[..., 0] > 150) & (a[..., 0] > a[..., 2] + 30) & (a[..., 0] > a[..., 1] + 25)   # not the collar's yellow
        cuff = grown(skin, 14) & ~grown(skin, 6) & mask & ~skin
        out[name] = dict(mask=mask, joints={'shoulder': np.array(arm['shoulder'], float),
            'fist': np.argwhere(skin).mean(axis=0)[::-1], 'wrist': np.argwhere(cuff).mean(axis=0)[::-1]})
    return out

def turned(js, deg):
    """The arm's joints turned round its shoulder."""
    th = math.radians(deg)
    c, s, p = math.cos(th), math.sin(th), js['shoulder']
    return {k: p + np.array([c * (v - p)[0] - s * (v - p)[1], s * (v - p)[0] + c * (v - p)[1]]) for k, v in js.items()}

def swung(rgb, mask, js, jd, cut):
    """An arm (rgb where mask) turned from joints js to jd, smoothly, as
    bent() bends a leg; the cut at the shoulder holds still."""
    h, w = mask.shape
    ys, xs = np.mgrid[0:h, 0:w].astype(float)
    weights, src = [], []
    for a, b in ARM_BONES:
        weights.append(1.0 / (to_segment(xs, ys, jd[a], jd[b]) + 4.0) ** 4)
        th = angle(js[a], js[b]) - angle(jd[a], jd[b])
        c, s = math.cos(th), math.sin(th)
        dx, dy = xs - jd[a][0], ys - jd[a][1]
        src.append((js[a][0] + c * dx - s * dy, js[a][1] + s * dx + c * dy))
    weights.append(2.0 / (to_segment(xs, ys, np.array(cut[0], float), np.array(cut[1], float)) + 4.0) ** 4)
    src.append((xs, ys))
    total = np.sum(weights, axis=0)
    sx = sum(k * p[0] for k, p in zip(weights, src)) / total
    sy = sum(k * p[1] for k, p in zip(weights, src)) / total
    ring = grown(mask, 2) & ~mask & (rgb.min(axis=2) >= 215)      # its soft edge on the page, not along the cut (a dark seam there)
    alpha = np.where(mask, 1.0, np.where(ring, 1 - rgb.min(axis=2) / 255.0, 0.0))
    layer = np.dstack([rgb * mask[..., None], alpha])
    x0, y0 = np.floor(sx).astype(int), np.floor(sy).astype(int)
    fx, fy = (sx - x0)[..., None], (sy - y0)[..., None]
    at = lambda y, x: layer[np.clip(y, 0, h - 1), np.clip(x, 0, w - 1)]
    return (at(y0, x0) * (1 - fx) * (1 - fy) + at(y0, x0 + 1) * fx * (1 - fy)
            + at(y0 + 1, x0) * (1 - fx) * fy + at(y0 + 1, x0 + 1) * fx * fy)

def with_arms(tier, rgba, source, phase):
    """A frame (transparent ground) with its arms (as in `source`, the drawing
    its upper body comes from, on white) swung for `phase` of the cycle (0 to
    1; 0: the first drawing, the near leg ahead): the front arm down along
    the body and the back one out behind, half a cycle later the other way
    round. Made transparent before the arms move, so the gap an arm closes
    against the body stays see-through."""
    f = math.cos(2 * math.pi * phase)
    turn = {'front': (1 + f) / 2, 'back': (1 - f) / 2}
    arms = arms_of(tier, source)
    a = rgba[..., :3].astype(float)
    ink = a.min(axis=2) < 215
    body_a = rgba[..., 3:4].astype(float) / 255.0
    for arm in arms.values():
        gone = arm['mask'] | (grown(arm['mask'], 2) & ~ink)       # the arm and its soft edge, not the chest next to it
        body_a[gone] = 0.0
    layer = {}
    for name, arm in arms.items():
        js = arm['joints']
        reach = ARMS[tier][name]['down'] - math.degrees(angle(js['shoulder'], js['wrist']))
        layer[name] = swung(source.astype(float), arm['mask'], js, turned(js, reach * ARM_SWING * turn[name]), ARMS[tier][name]['cut'])
    out = layer['back']                                             # premultiplied, back to front
    out = np.dstack([a * body_a, body_a]) + out * (1 - body_a)
    out = layer['front'] + out * (1 - layer['front'][..., 3:4])
    alpha = out[..., 3:4]
    rgb = np.where(alpha > 0, out[..., :3] / np.maximum(alpha, 1e-6), 255.0)
    return np.dstack([np.clip(rgb, 0, 255), np.clip(alpha * 255, 0, 255)])

def skull(rgba):
    """His head in a drawing (px of it): the middle of his skull, from the
    widest run of him in rows just under the top of him (his forehead: a
    raised fist is narrower), and the top of his hair above it."""
    him = np.asarray(rgba)[..., 3] > 128
    ys = np.nonzero(him)[0]
    top, height = ys.min(), np.ptp(ys)
    mids = []
    for y in range(int(top + 0.06 * height), int(top + 0.13 * height)):
        xs = np.nonzero(him[y])[0]
        runs = np.split(xs, np.nonzero(np.diff(xs) > 1)[0] + 1)
        run = max(runs, key=len)
        mids.append((run[0] + run[-1]) / 2.0)
    cx = float(np.median(mids))
    return cx, float(np.nonzero(him[:, int(cx) - 15:int(cx) + 16].any(axis=1))[0].min())

# ---------- level 10: level 5's drawings with his sunglasses on (DRESSED) ----------
# images/vaultboy/lvl10.png is lvl05.png with sunglasses on, so level 10 walks
# and turns in level 5's drawings with the same sunglasses put on every head
# (dressed()), before anything else is done to them (the cut-out, the amber
# and the rest are the same). The sunglasses are cut from lvl10.png where it
# differs from lvl05.png (shades()). On a head seen from the front, as in
# lvl05.png (the turn's last four), they go on as drawn, placed by the eyes:
# lvl05.png's irises onto the head's. On a head turned three-quarters to our
# right (the walk, the turn's first three), each part goes where it would be:
# the near lens (on our left) a little wider (NEAR), the bridge on his nose,
# the far lens narrower, from the bridge to the edge of his face, its inner
# corner behind the nose line; the far temple hidden behind his head, the
# near one (lvl10.png's, turned round) from the near lens back to his ear.
DRESSED = {'10': '05'}               # an outfit: the outfit whose drawings it walks in
SHADES = dict(
    around=[(128, 66), (168, 66), (172, 68), (206, 68), (214, 70), (228.5, 82), (228.5, 93), (226, 93), (212, 85), (209, 97),
            (200, 102), (176, 102), (172, 80), (166, 80), (162, 97), (136, 97), (134, 86), (128, 82)],   # lvl10.png px: round them (not the nose under the bridge, the ear past the temple)
    eyes=((152.2, 77.3), (190.0, 81.1)),    # lvl05.png's irises (the middle of their dark), left then right
    knots=(128, 166, 172, 207),            # lvl10.png x: the left lens's outer end, the bridge (166-172), the right lens to its hinge
    hinge=(207, 77), tip=(228, 89),        # the temple drawn on our right: where it leaves the lens, where it meets the ear
    temple=74)                             # y where the near temple leaves the left lens (as high under its top as on the right)
NEAR = 1.1                           # three-quarters: the near lens this much wider than drawn (it faces us more)
# Each head the sunglasses go on, measured in its cell (px of the source
# sheet's cell): its irises (the middle of their dark; on our left first);
# for a head turned three-quarters, also the nose line (where it is level
# with the eyes, and lower, by the lenses' bottom), the edge of his face
# beyond the far eye (the outline's outer side, level with the eyes) and the
# top of his ear, where the near temple goes. Cells 5 and 6 (and 7 and 8)
# have the same head; 7 and 8 sit 1-2 px to the left.
HEADS = {'05': {
    'walk': {5: dict(eyes=((251.0, 114.8), (297.4, 111.2)), nose=((280, 113), (289, 131)), edge=318, ear=(203, 131)),
             6: dict(eyes=((251.0, 114.8), (297.3, 111.2)), nose=((280, 113), (289, 131)), edge=318, ear=(203, 131)),
             7: dict(eyes=((249.2, 115.1), (295.8, 111.2)), nose=((278.5, 113), (287, 131)), edge=317, ear=(202, 131)),
             8: dict(eyes=((249.6, 115.1), (295.8, 111.2)), nose=((278.5, 113), (287, 131)), edge=316.5, ear=(201, 131))},
    'turn': {0: dict(eyes=((137.7, 91.7), (170.5, 87.9)), nose=((160, 90), (164, 102)), edge=183.5, ear=(105, 103)),
             1: dict(eyes=((129.8, 90.8), (162.6, 86.3)), nose=((151, 88), (156, 100)), edge=176, ear=(100, 104)),
             2: dict(eyes=((122.6, 87.8), (156.8, 84.5)), nose=((144.5, 86), (150, 98)), edge=172.5, ear=(95, 101)),
             3: dict(eyes=((104.6, 84.2), (138.6, 87.1))),
             4: dict(eyes=((112.6, 84.2), (146.6, 87.0))),
             5: dict(eyes=((111.6, 77.4), (144.5, 82.0))),
             6: dict(eyes=((130.7, 77.9), (163.4, 80.5)))},
}}
Yof = lambda a: 0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]

def shades():
    """The sunglasses (lvl10.png's px, premultiplied rgb and alpha): the
    grey and black inside SHADES['around'] where lvl10.png isn't lvl05.png,
    holes filled (the lenses' shine), small gaps along the rim closed; the
    rim dark (no light speck from the page or the face's outline); round it,
    the soft edge (as see-through as lvl10.png is lighter than its black)."""
    a = np.asarray(Image.open(os.path.join(DIR, 'lvl05.png')).convert('RGBA')).astype(float)
    b = np.asarray(Image.open(os.path.join(DIR, 'lvl10.png')).convert('RGBA')).astype(float)
    h, w = a.shape[:2]
    zone = polygon(SHADES['around'], h, w)
    grey = b[..., :3].max(axis=2) - b[..., :3].min(axis=2) < 45     # not the face
    lab, n = components((np.abs(a[..., :3] - b[..., :3]).max(axis=2) > 30) & zone & grey)
    found = np.isin(lab, [k for k in range(1, n + 1) if (lab == k).sum() > 30])
    outside = ~found & ~shrunk(zone, 1)                             # reached from round the zone without crossing them
    while True:
        more = outside | (grown(outside) & ~found & zone)
        if (more == outside).all(): break
        outside = more
    solid = zone & ~outside & grey
    solid |= grown(solid) & (Yof(b) < 70) & zone & grey
    closed = shrunk(grown(solid)) & zone
    rgb = b[..., :3].copy()
    rgb[closed & ~solid] = INK
    rgb[closed & ~shrunk(closed, 2) & (Yof(b) > 100)] = INK
    ring = grown(closed) & ~closed
    alpha = closed.astype(float)
    alpha[ring] = np.clip((Yof(a)[ring] - Yof(b)[ring]) / np.maximum(Yof(a)[ring] - INK, 1), 0, 1)
    rgb[ring] = INK
    return np.dstack([rgb * alpha[..., None], alpha])

def sampled(img, sx, sy):
    """img (premultiplied) at the points (sx, sy), between pixels; clear outside it."""
    h, w = img.shape[:2]
    x0, y0 = np.floor(sx).astype(int), np.floor(sy).astype(int)
    fx, fy = (sx - x0)[..., None], (sy - y0)[..., None]
    def at(y, x):
        inside = ((y >= 0) & (y < h) & (x >= 0) & (x < w))[..., None]
        return np.where(inside, img[np.clip(y, 0, h - 1), np.clip(x, 0, w - 1)], 0.0)
    return (at(y0, x0) * (1 - fx) * (1 - fy) + at(y0, x0 + 1) * fx * (1 - fy)
            + at(y0 + 1, x0) * (1 - fx) * fy + at(y0 + 1, x0 + 1) * fx * fy)

def dressed(cell, head, glasses, size):
    """A drawing (a cell on white, rgb) with the sunglasses on its head
    (HEADS); size: how tall that head is against lvl05.png's (from the top
    of his hair to his eyes)."""
    h, w = cell.shape[:2]
    ys, xs = np.mgrid[0:h, 0:w].astype(float)
    L, R = (np.array(p, float) for p in SHADES['eyes'])
    N, F = (np.array(p, float) for p in head['eyes'])
    layers = []
    if 'nose' not in head:                                         # from the front: as drawn, by the eyes
        s = np.linalg.norm(F - N) / np.linalg.norm(R - L)
        turn = angle(N, F) - angle(L, R)
        c, si = math.cos(turn), math.sin(turn)
        dx, dy = xs - N[0], ys - N[1]
        layers.append(sampled(glasses, L[0] + (c * dx + si * dy) / s, L[1] + (-si * dx + c * dy) / s))
    else:                                                          # three-quarters, to our right
        s = (np.linalg.norm(F - N) / np.linalg.norm(R - L) + size) / 2
        d = (F - N) / np.linalg.norm(F - N)                        # along his eyes, and down across them
        down = np.array((-d[1], d[0]))
        P = np.dstack([xs - N[0], ys - N[1]])
        u, v = P @ d, P @ down
        along = lambda x, y: float((np.array((x, y), float) - N) @ d)
        k = SHADES['knots']
        nose = along(*head['nose'][0])
        n1, f0 = nose - s * (k[2] - k[1]) / 2, nose + s * (k[2] - k[1]) / 2
        n0 = n1 - s * (k[1] - k[0]) * NEAR
        f1 = along(head['edge'], N[1] + (head['edge'] - N[0]) * d[1] / d[0]) - 2
        sx = np.interp(u, [n0, n1, f0, f1], k, left=-1e3, right=1e3)
        lenses = sampled(glasses, sx, L[1] + v / s)
        (ax, ay), (bx, by) = head['nose']
        behind = (xs - ax) * (by - ay) - (ys - ay) * (bx - ax) < 0  # left of the nose line (> 0: right of it)
        lenses[(sx > k[2] - 1) & behind & (ys > ay + 2 * s)] = 0
        # the near temple: lvl10.png's, turned round (its far side on our
        # side), from the near lens's hinge back to the top of his ear
        hinge = N + n0 * d + s * (SHADES['temple'] - L[1]) * down + 1.5 * d
        A = np.array(SHADES['tip'], float) - SHADES['hinge']
        T = np.array(head['ear'], float) - hinge
        a, t = A / np.linalg.norm(A), T / np.linalg.norm(T)
        Q = np.dstack([xs - hinge[0], ys - hinge[1]])
        qa, qp = Q @ t, Q @ np.array((-t[1], t[0]))
        src = np.array(SHADES['hinge'], float) + (qa * np.linalg.norm(A) / np.linalg.norm(T))[..., None] * a \
            - (qp / s)[..., None] * np.array((-a[1], a[0]))
        temple = sampled(glasses, src[..., 0], src[..., 1])
        temple[(src[..., 0] < SHADES['hinge'][0] - 1) | (qa < -2)] = 0
        layers += [temple, lenses]
    out = cell.astype(float)
    for layer in layers:
        out = layer[..., :3] + out * (1 - layer[..., 3:4])
    return np.clip(np.round(out), 0, 255).astype(np.uint8)

def dress_sheet(sheet, cells, heads, rows, cols, glasses, ref_size):
    """A sheet of drawings (rows x cols cells, numbered row by row as CYCLES
    or TURNS count them) with the sunglasses on each head in `heads`."""
    out = sheet.copy()
    H, W = sheet.shape[0] // rows, sheet.shape[1] // cols
    for n, head in heads.items():
        r, c = divmod(cells(n), cols)
        cell = sheet[r * H:(r + 1) * H, c * W:(c + 1) * W]
        size = (np.mean([e[1] for e in head['eyes']]) - skull(transparent(cell))[1]) / ref_size
        out[r * H:(r + 1) * H, c * W:(c + 1) * W] = dressed(cell, head, glasses, size)
    return out

EDGE_LEVELS, EDGE_TONES = 16, 4     # the palette's see-through edge: levels of see-through, ambers of each
AMBERS = 64                          # the solid ambers, spread over his brightness (some coincide): more, and only the PNG grows

def paletted(strip):
    """The strip in at most 256 colours (a PNG a quarter the size), its
    edges kept clean: Pillow's own RGBA quantizer rounds the see-through edge
    and the opaque inside together, so his inside came out a little
    see-through and his rim speckled. Every colour here is an amber of the
    ramp (parts.amber()): the ground clear; the soft edge one of EDGE_TONES
    ambers (by brightness; its fainter half the outline's dark) at one of
    EDGE_LEVELS see-through levels; the rest the nearest of AMBERS."""
    a = np.asarray(strip).astype(float)
    alpha, y = a[..., 3], parts.Y(a)
    clear, solid = alpha < 255 / (2 * EDGE_LEVELS), alpha >= 255 * (1 - 1 / (2 * EDGE_LEVELS))
    edge = ~clear & ~solid
    tones = np.linspace(0, 255, 2 * EDGE_TONES + 1)[1::2]          # the middles of EDGE_TONES bands
    levels = np.unique(np.percentile(y[solid], np.linspace(0, 100, AMBERS)).round())
    ramp = lambda v: parts.PALETTE[int(np.clip(round(v), 0, 255))]   # the amber that bright
    pal = [(0, 0, 0, 0)]
    pal += [tuple(int(round(c)) for c in ramp(v)) + (255,) for v in levels]
    for t in tones:
        for k in range(1, EDGE_LEVELS + 1):
            pal.append(tuple(int(round(c)) for c in ramp(t)) + (round(255 * (k - 0.5) / EDGE_LEVELS),))
    idx = np.zeros(alpha.shape, np.uint8)
    idx[solid] = 1 + np.abs(y[solid][:, None] - levels[None, :]).argmin(axis=1)
    tone = np.where(alpha[edge] < 128, 0, np.abs(y[edge][:, None] - tones[None, :]).argmin(axis=1))   # his rim: the outline's dark
    level = np.clip((alpha[edge] / 255 * EDGE_LEVELS).astype(int), 0, EDGE_LEVELS - 1)
    idx[edge] = 1 + len(levels) + tone * EDGE_LEVELS + level
    im = Image.fromarray(idx, 'P')
    flat = [c for rgba in pal for c in rgba[:3]]
    im.putpalette(flat + [0] * (768 - len(flat)))
    im.info['transparency'] = bytes([rgba[3] for rgba in pal])
    return im

def make(tier, dress=None):
    """tier's walk and turn (walk-lvlXX.png and its measures); with dress,
    the same drawings with that outfit's sunglasses on (DRESSED), written to
    its own strip: everything else as for tier."""
    sheet = np.asarray(Image.open(os.path.join(DIR, 'walk-lvl%s-source.webp' % tier)).convert('RGB'))
    H, W = sheet.shape[:2]
    ch, cw = H // 2, W // 4
    ref = np.asarray(Image.open(os.path.join(DIR, 'lvl%s.png' % tier)).convert('RGBA')).astype(int)
    if dress:
        glasses = shades()
        eyes = np.array(SHADES['eyes'], float)
        ref_size = eyes[:, 1].mean() - skull(ref)[1]               # lvl05.png: the top of his hair to his eyes
        sheet = dress_sheet(sheet, lambda n: n - 1, HEADS[tier]['walk'], 2, 4, glasses, ref_size)
    rys, rxs = np.nonzero(ref[..., 3] > 128)
    rb0, rb1, ryellow = belt_rows(ref[..., :3] * (ref[..., 3:] > 128))
    rbx = np.nonzero(ryellow[rb0:rb1 + 1].any(axis=0))[0]
    ref_belt = (rbx[0] + rbx[-1]) / 2.0
    frames, belts, tops, grounds, rgbs = [], [], [], [], []
    entries = CYCLES[tier]
    cell = lambda n: sheet[(abs(n) - 1) // 4 * ch:((abs(n) - 1) // 4 + 1) * ch, (abs(n) - 1) % 4 * cw:((abs(n) - 1) % 4 + 1) * cw]
    for i, n in enumerate(entries):
        rgb, belt = drawing(cell(n), n < 0)
        rgba = transparent(rgb)
        frames.append(rgba); belts.append(belt); rgbs.append(rgb)
        ys = np.nonzero(rgba[..., 3] > 128)[0]
        tops.append(ys.min()); grounds.append(ys.max())
    drawn = list(frames)                                            # the steps are measured on these
    if tier in TWEEN_JOINTS:                                        # and one of mine after each
        pairs = []
        for i, n in enumerate(entries):
            pairs += [(rgbs[i], n), (inbetween(tier, sheet, n, entries[(i + 1) % len(entries)]), n)]
    else:
        pairs = [(rgbs[i], n) for i, n in enumerate(entries)]
    if tier in ARMS:                                                # the arms swing, in turn with the steps
        frames = [with_arms(tier, transparent(rgb), drawing(cell(n), False)[0], k / float(len(pairs))) for k, (rgb, n) in enumerate(pairs)]
    else:
        frames = [transparent(rgb) for rgb, n in pairs]
    top, ground, belt = np.median(tops), np.median(grounds), np.median(belts)
    s = (GROUND - rys.min()) / float(ground - top)                    # as tall as the outfit
    ox, oy = ref_belt - belt * s, GROUND - ground * s
    def lit_scaled(rgba, k):
        lit = parts.amber(matted(rgba))
        im = Image.fromarray(lit.astype(np.uint8), 'RGBA').convert('RGBa')
        return im.resize((round(rgba.shape[1] * k), round(rgba.shape[0] * k)), Image.LANCZOS).convert('RGBA')
    scaled = [lit_scaled(rgba, s) for rgba in frames]
    places = [(ox, oy)] * len(frames)
    walk_frames = len(frames)
    if tier in TURNS:                                               # then the turn's drawings
        t = TURNS[tier]
        tsheet = np.asarray(Image.open(os.path.join(DIR, t['sheet'])).convert('RGB'))
        if dress:
            plain, tsheet = tsheet, dress_sheet(tsheet, lambda i: i, HEADS[tier]['turn'], 1, t['cells'], glasses, ref_size)
        tw = tsheet.shape[1] // t['cells']
        cells = [tsheet[:, c * tw:(c + 1) * tw] for c in range(t['cells'])]
        turn = [crooks_cleared(transparent(cell)) for cell in cells]
        # Placed by his head: its middle and its top go evenly from where the
        # walk left them to where the outfit's own picture has them (the
        # parts show it next), his boots on the ground; so the last one
        # stands just where the parts' thumbs-up does. (By the belt, as first,
        # his head jumped as his body turned, and the parts' thumbs-up was a
        # little bigger when it took over.)
        bottom = lambda im: np.nonzero(np.asarray(im)[..., 3] > 127)[0].max()
        cx0, top0 = (a + b for a, b in zip(places[0], skull(scaled[0])))
        cx1, top1 = skull(ref)
        n = len(turn)
        for i, rgba in enumerate(turn):
            u = (i + 1) / float(n)                                  # after the walk's last drawing, the last one onto the parts
            cx, top = skull(rgba)
            k = (GROUND - (top0 + (top1 - top0) * u)) / float(bottom(rgba) - top)
            im = lit_scaled(rgba, k)
            x, y = cx0 + (cx1 - cx0) * u - cx * k, GROUND - bottom(im)
            if dress and i == n - 1:
                # The last one's sunglasses just where the parts' are (its
                # eyes are up to 2.6 px of 420 higher than the picture's):
                # they don't move when the parts take over. Placed by
                # lvl05.png's eyes brought back into the drawing, as the
                # strip will lay it (whole pixels, the size it was scaled to).
                kx, ky = im.size[0] / float(rgba.shape[1]), im.size[1] / float(rgba.shape[0])
                at = lambda p: ((p[0] - round(x) + 0.5) / kx - 0.5, (p[1] - round(y) + 0.5) / ky - 0.5)
                rgba = crooks_cleared(transparent(dressed(plain[:, i * tw:(i + 1) * tw], dict(eyes=[at(p) for p in SHADES['eyes']]), glasses, None)))
                im = lit_scaled(rgba, k)
                assert GROUND - bottom(im) == y and skull(rgba) == (cx, top), 'the sunglasses don\'t change where he stands'
            scaled.append(im)
            places.append((x, y))
        print('  the turn: his head from (%.1f, %.1f) to (%.1f, %.1f), as the parts\' picture' % (cx0, top0, cx1, top1))
    # Walking (and turning), he's wider than the parts' frame (his fists):
    # his own frame, from `left` (px of the 308 frame) and `width` wide, as high.
    spans = [(x + c[0], x + c[-1]) for (x, y), im in zip(places, scaled) for c in [np.nonzero(np.asarray(im)[..., 3].max(axis=0) > 0)[0]]]
    left = min(0, int(np.floor(min(a for a, b in spans))) - 2)
    width = max(FW, int(np.ceil(max(b for a, b in spans))) + 3) - left
    strip = Image.new('RGBA', (width * len(scaled), FH), (0, 0, 0, 0))
    for i, (im, (x, y)) in enumerate(zip(scaled, places)):
        strip.alpha_composite(im, (i * width + int(round(x - left)), int(round(y))))
    out = os.path.join(DIR, 'walk-lvl%s.png' % (dress or tier))
    paletted(strip).save(out, optimize=True)
    # Where the belt's middle lands (px of the parts' frame), for a frame that
    # borrows these drawings (tools/vaultboy-moves.py BORROW): the widest band
    # of the bright amber between the chest and the hips.
    lit = np.asarray(strip).astype(int)
    middles = []
    for i in range(walk_frames):
        f = lit[:, i * width:(i + 1) * width]
        bright = (f[..., 3] > 200) & (f[..., 0] > 200) & (f[..., 1] > 120)
        row = max(range(200, 300), key=lambda y: bright[y].sum())
        xs = np.nonzero(bright[row])[0]
        middles.append(left + (xs.min() + xs.max()) / 2.0)
    belt_x = float(np.median(middles))
    # How far between drawings (measured in the drawings, then in px of the 420 frame).
    # Measured on Gemini's drawings (the boot that stays down); an
    # in-between is halfway.
    on_ground = [boots(rgba) for rgba in drawn]
    advance = [s * (toe(on_ground[i], here, belt) - toe(on_ground[(i + 1) % len(drawn)], there, belt))
               for i, (here, there) in enumerate(PLANTED)]
    cycle, n = sum(advance), len(advance)
    held = np.concatenate([[0], np.cumsum(advance)])
    even = np.arange(n + 1) * cycle / n
    at = even + PLANT * (held - even)
    slip = np.abs(at - held).max()
    position = np.interp(np.arange(len(frames) + 1) * n / len(frames), np.arange(n + 1), at)
    print('wrote %s (%d frames and %d of the turn, x%.3f, each %dx%d from x %d of the parts\' frame)'
          % (os.path.relpath(out, ROOT), len(frames), len(scaled) - walk_frames, s, width, FH, left))
    print('  the boot on the ground moves back (px of 420):', [round(float(a), 1) for a in advance], '= %.1f for two steps' % cycle)
    print('  where he is at each frame:', [round(float(p), 1) for p in position], '| the boot slips at most %.1f px of 420' % slip)
    assert cycle > 0 and all(b > a for a, b in zip(position, position[1:])), 'always forward'
    return dict(frames=len(frames), turn=len(scaled) - walk_frames, left=left, width=width, belt=round(belt_x, 1), advance=[round(float(a), 2) for a in np.diff(position)],
                position=[round(float(p), 2) for p in position])

if __name__ == '__main__':
    data = {tier: make(tier) for tier in sorted(CYCLES)}
    for tier, of in sorted(DRESSED.items()):                        # the same drawings, his sunglasses on
        assert make(of, dress=tier) == data[of], 'dressed, the drawings stand where they did'
        data[tier] = dict(of=of)
    with open(os.path.join(ROOT, 'tools', 'vaultboy-walk.json'), 'w') as f:
        json.dump(data, f, indent=1)
        f.write('\n')
    print('wrote tools/vaultboy-walk.json')
