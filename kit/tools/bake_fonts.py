#!/usr/bin/env python3
"""Bake font atlases for kit/runtime/canvas.js (the head unit has no font
rasteriser available to apps, so glyphs are pre-rendered here at build time).

Output: kit/runtime/fonts/<family>.json  =  {"sizes": [{size, ascent, descent,
atlasW, atlasH, alpha: base64(zlib(8-bit alpha)), glyphs: {code: [x,y,w,h,ox,oy,adv]}}]}
ox/oy = glyph bitmap offset from (pen x, baseline y).

Needs Pillow (custom-apps/.venv). Free fonts only: the Ubuntu font family, and Barlow SemiBold (SIL OFL
1.1, https://github.com/google/fonts/tree/main/ofl/barlow) for the gear on Redline's M layouts.

  python3 bake_fonts.py              every family
  python3 bake_fonts.py gear_barlow  only the families named
  FONTDIR=/path/to/ttfs python3 ...  where the .ttf files are (default: the Ubuntu fonts' folder)
  (Ubuntu[wdth,wght].ttf: Google Fonts' ufl/ubuntusans/UbuntuSans[wdth,wght].ttf under that name gives the same
  glyphs at 24 px bold; its other sizes differ by a pixel in a few glyphs, so bold's 24-64 were kept as they were
  baked and only 13 / 16 / 19 added from it, 2026-11-30)
"""
import base64, json, os, sys, zlib
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'runtime', 'fonts')
FONTDIR = os.environ.get('FONTDIR', '/usr/share/fonts/truetype/ubuntu')

TEXT = ''.join(chr(c) for c in range(32, 127)) + '°μ│·–—…×±²³€↑↓→←✓✕'
DIGITS = '0123456789.,:-+%°/ ' + 'kmhKMHrpmbarpsiVNCFgsxµRPDSWLOT'
GEAR = '0123456789NRPDSM-'
LATIN1 = ''.join(chr(c) for c in range(0xC0, 0x100))

FAMILIES = {
    # family: (file, variation(wdth,wght) or None, [(size, charset)])
    'label': ('Ubuntu[wdth,wght].ttf', (85, 400), [(18, TEXT), (24, TEXT), (32, TEXT), (44, TEXT)]),
    # 13 / 16 / 19: the HUD's readout labels (normal, clearer) and Ramp's list values; 15 / 18: the HUD directions'
    # street name (two lines, one); all drawn 1:1 (shrunk from a bigger size they came out soft on the glass)
    'bold':  ('Ubuntu[wdth,wght].ttf', (85, 700), [(13, TEXT), (15, TEXT), (16, TEXT), (18, TEXT), (19, TEXT), (24, TEXT), (32, TEXT), (44, TEXT), (64, TEXT)]),
    # 15 / 18 / 20: the HUD directions' street name and distance unit, heavier than bold so they read as well as the
    # big distance on the glass (2026-11-30); Latin-1 too, for street names in any Latin-script language
    'heavy': ('Ubuntu[wdth,wght].ttf', (85, 800), [(15, TEXT + LATIN1), (18, TEXT + LATIN1), (20, TEXT + LATIN1)]),
    'num':   ('Ubuntu[wdth,wght].ttf', (75, 500), [(40, TEXT), (64, DIGITS), (96, DIGITS), (150, DIGITS)]),
    'light': ('Ubuntu[wdth,wght].ttf', (85, 300), [(32, TEXT), (64, TEXT), (110, DIGITS)]),
    'gear':  ('Ubuntu[wdth,wght].ttf', (75, 700), [(200, GEAR), (300, GEAR)]),
    'gear_barlow': ('Barlow-SemiBold.ttf', None, [(200, GEAR), (300, GEAR)]),
}


def load(fname, var, size):
    f = ImageFont.truetype(os.path.join(FONTDIR, fname), size)
    if var:
        try:
            f.set_variation_by_axes(list(var))
        except Exception as e:  # static font
            print('  (no variations:', e, ')')
    return f


def bake(fname, var, size, charset):
    font = load(fname, var, size)
    ascent, descent = font.getmetrics()
    glyphs, imgs = {}, []
    for ch in dict.fromkeys(charset):
        try:
            bbox = font.getbbox(ch, anchor='ls')       # relative to baseline
        except Exception:
            continue
        adv = font.getlength(ch)
        w, h = max(0, bbox[2] - bbox[0]), max(0, bbox[3] - bbox[1])
        if w and h:
            im = Image.new('L', (w, h), 0)
            ImageDraw.Draw(im).text((-bbox[0], -bbox[1]), ch, font=font, fill=255, anchor='ls')
        else:
            im = None
        imgs.append((ch, im, bbox, adv))
    # shelf-pack
    W = 1024
    x = y = rowh = 0
    place = {}
    for ch, im, bbox, adv in imgs:
        if im is None:
            place[ch] = (0, 0, 0, 0)
            continue
        if x + im.width > W:
            x, y, rowh = 0, y + rowh + 1, 0
        place[ch] = (x, y, im.width, im.height)
        x += im.width + 1
        rowh = max(rowh, im.height)
    H = y + rowh + 1
    atlas = Image.new('L', (W, H), 0)
    for ch, im, bbox, adv in imgs:
        px, py, pw, ph = place[ch]
        if im is not None:
            atlas.paste(im, (px, py))
        glyphs[ord(ch)] = [px, py, pw, ph, bbox[0], bbox[1], round(adv, 2)]
    return {'size': size, 'ascent': ascent, 'descent': descent, 'atlasW': W, 'atlasH': H,
            'alpha': base64.b64encode(zlib.compress(atlas.tobytes(), 9)).decode(), 'glyphs': glyphs}


def content_key(sizes):
    import hashlib
    return hashlib.sha256(json.dumps(sizes, separators=(',', ':')).encode()).hexdigest()[:16]


def main():
    os.makedirs(OUT, exist_ok=True)
    only = sys.argv[1:]
    for fam, (fname, var, sizes) in FAMILIES.items():
        if only and fam not in only:
            continue
        data = {'family': fam, 'source': fname, 'sizes': [bake(fname, var, s, cs) for s, cs in sizes]}
        p = os.path.join(OUT, fam + '.json')
        # a content key: the GPU renderer (shared by all apps, kept running) reuses an atlas by family + size +
        # this key, so without one another app's different atlas of the same size was drawn from (2026-11-30)
        data['cacheKey'] = content_key(data['sizes'])
        json.dump(data, open(p, 'w', encoding='utf-8', newline='\n'), separators=(',', ':'))
        print(f'{fam}: {[s for s, _ in sizes]} -> {os.path.getsize(p) // 1024} KiB')


if __name__ == '__main__':
    main()
