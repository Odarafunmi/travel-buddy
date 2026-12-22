"""
Adds the glyphs Lagos needs to Urbanist: the naira sign and the Yoruba dotted letters.

Urbanist ships without them, so fares such as N700 would fall back to another typeface.
Each new glyph is assembled from Urbanist's own shapes, so it follows the weight axis.

  pip install fonttools brotli
  python scripts/build-font.py <urbanist-latin-wght-normal.woff2> src/fonts/urbanist-ng.woff2

Source: @fontsource-variable/urbanist (SIL Open Font License 1.1, see src/fonts/OFL.txt).
"""
import sys
from fontTools.ttLib import TTFont
from fontTools.ttLib.tables._g_l_y_f import Glyph, GlyphComponent
from fontTools.ttLib.tables.TupleVariation import TupleVariation

src, out = sys.argv[1:3]
font = TTFont(src)
cmap = font.getBestCmap()
glyf, hmtx, gvar = font["glyf"], font["hmtx"], font["gvar"]


def part(name, dx=0, dy=0, sx=1.0):
    c = GlyphComponent()
    c.glyphName, c.x, c.y, c.flags = name, round(dx), round(dy), 0x4 | 0x2  # round to grid, args are xy
    if sx != 1.0:
        c.transform = [[sx, 0], [0, 1.0]]
    return c


def box(name):
    g = glyf[name]
    g.recalcBounds(glyf)
    return g.xMin, g.yMin, g.xMax, g.yMax


def add(codepoint, base, parts):
    """A composite glyph that takes its width, and how the width varies with weight, from `base`."""
    name = f"uni{codepoint:04X}"
    g = Glyph()
    g.numberOfContours = -1
    g.components = [part(base)] + parts
    glyf[name] = g
    hmtx[name] = hmtx[base]
    g.recalcBounds(glyf)
    phantom = []
    for v in gvar.variations.get(base, []):
        tail = v.coordinates[-4:]
        phantom.append(TupleVariation(dict(v.axes), [(0, 0)] * len(g.components) + [t or (0, 0) for t in tail]))
    gvar.variations[name] = phantom
    for table in font["cmap"].tables:
        if table.isUnicode():
            table.cmap[codepoint] = name


# Naira: N crossed by two bars, drawn with the font's own minus sign.
n, bar = cmap[ord("N")], cmap[0x2212]
nx0, _, nx1, ny1 = box(n)
bx0, by0, bx1, by1 = box(bar)
over = 58  # how far the bars reach past the stems
scale = (nx1 - nx0 + over * 2) / (bx1 - bx0)
mid = (by0 + by1) / 2
add(0x20A6, n, [part(bar, nx0 - over - bx0 * scale, ny1 * f - mid, scale) for f in (0.405, 0.605)])

# Yoruba letters: base letter with the font's own full stop as the dot below.
dot = cmap[ord(".")]
dx0, dy0, dx1, dy1 = box(dot)
for codepoint, letter in {0x1ECD: "o", 0x1ECC: "O", 0x1EB9: "e", 0x1EB8: "E", 0x1E63: "s", 0x1E62: "S"}.items():
    base = cmap[ord(letter)]
    x0, _, x1, _ = box(base)
    add(codepoint, base, [part(dot, (x0 + x1) / 2 - (dx0 + dx1) / 2, -92 - dy1)])

font.setGlyphOrder(list(dict.fromkeys(font.getGlyphOrder() + [f"uni{c:04X}" for c in (0x20A6, 0x1ECD, 0x1ECC, 0x1EB9, 0x1EB8, 0x1E63, 0x1E62)])))
if "HVAR" in font:
    del font["HVAR"]  # widths now come from gvar, which covers the new glyphs too
font["maxp"].numGlyphs = len(font.getGlyphOrder())
font["OS/2"].recalcUnicodeRanges(font)
font.flavor = "woff2"
font.save(out)
print("glyphs", len(font.getGlyphOrder()))
