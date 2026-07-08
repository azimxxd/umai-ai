"""Generate simple, low-saturation SVG object pictures for speech drills.

No API keys, no image models, no dependencies beyond the stdlib: every picture
is deterministic vector art built from a few primitives (circles, rects, lines,
short paths). The palette is intentionally MUTED (low saturation, soft greys and
dusty pastels) so a child's attention stays on the *sound* of the word, not on a
bright cartoon. Flat, no gradients, no animation, no text inside the SVG.

Usage (any Python 3.10+, from repo root):

    python scripts/generate_pictures.py            # writes all pictures
    python scripts/generate_pictures.py --list     # list slugs and exit

Output:
    frontend/public/pictures/<slug>.svg   (slug = latin transliteration of the
                                            Russian word, e.g. myach, dom)

The set of slugs here MUST stay in sync with the `file` fields of PICTURES in
frontend/src/data/speech/pictures.ts — that registry is the single source of
truth consumed by all four speech exercises.
"""
from __future__ import annotations

import argparse
import math
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
PICTURES_OUT = REPO_ROOT / "frontend" / "public" / "pictures"

# Muted, low-saturation palette. Dusty pastels + warm greys, nothing neon.
P = {
    "ink": "#4a4a52",        # soft charcoal for outlines
    "line": "#6b6b73",       # secondary line
    "white": "#f6f5f2",      # off-white
    "paper": "#eceae5",      # light neutral fill
    "shadow": "#d9d6cf",     # subtle shading
    "red": "#c08a86",        # dusty rose-red
    "orange": "#cba98a",     # muted clay/tan
    "yellow": "#d8c99a",     # soft wheat
    "green": "#9fb39a",      # sage
    "greenD": "#7f9a83",     # deeper sage
    "blue": "#9aabbd",       # dusty slate blue
    "blueD": "#7f93a8",      # deeper slate blue
    "brown": "#a68f78",      # taupe/brown
    "brownD": "#8c745e",     # deeper taupe
    "grey": "#b7b5ae",       # warm grey
    "greyD": "#93918a",      # deeper warm grey
    "purple": "#a89bb0",     # dusty lilac
    "skin": "#d6bfa8",       # muted skin tone (hand, nose, ear)
}

SIZE = 256
CX = CY = SIZE / 2


# ---------------------------------------------------------------------------
# SVG primitives
# ---------------------------------------------------------------------------

def svg(body: str, size: int = SIZE) -> str:
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {size} {size}" '
        f'width="{size}" height="{size}">{body}</svg>'
    )


def circle(cx, cy, r, fill, stroke=None, sw=4) -> str:
    s = f' stroke="{stroke}" stroke-width="{sw}"' if stroke else ""
    return f'<circle cx="{cx:.0f}" cy="{cy:.0f}" r="{r:.0f}" fill="{fill}"{s}/>'


def ellipse(cx, cy, rx, ry, fill, stroke=None, sw=4, rot=0) -> str:
    s = f' stroke="{stroke}" stroke-width="{sw}"' if stroke else ""
    t = f' transform="rotate({rot} {cx:.0f} {cy:.0f})"' if rot else ""
    return (
        f'<ellipse cx="{cx:.0f}" cy="{cy:.0f}" rx="{rx:.0f}" ry="{ry:.0f}" '
        f'fill="{fill}"{s}{t}/>'
    )


def rect(x, y, w, h, fill, stroke=None, sw=4, rx=0, rot=0) -> str:
    s = f' stroke="{stroke}" stroke-width="{sw}"' if stroke else ""
    r = f' rx="{rx}"' if rx else ""
    t = f' transform="rotate({rot} {x + w / 2:.0f} {y + h / 2:.0f})"' if rot else ""
    return (
        f'<rect x="{x:.0f}" y="{y:.0f}" width="{w:.0f}" height="{h:.0f}" '
        f'fill="{fill}"{r}{s}{t}/>'
    )


def line(x1, y1, x2, y2, stroke, sw=4, cap="round") -> str:
    return (
        f'<line x1="{x1:.0f}" y1="{y1:.0f}" x2="{x2:.0f}" y2="{y2:.0f}" '
        f'stroke="{stroke}" stroke-width="{sw}" stroke-linecap="{cap}"/>'
    )


def path(d, fill="none", stroke=None, sw=4, join="round") -> str:
    s = f' stroke="{stroke}" stroke-width="{sw}" stroke-linejoin="{join}" stroke-linecap="round"' if stroke else ""
    return f'<path d="{d}" fill="{fill}"{s}/>'


# ---------------------------------------------------------------------------
# Pictures — each returns a full svg string. Kept deliberately schematic.
# ---------------------------------------------------------------------------

def myach() -> str:  # мяч
    b = circle(CX, CY, 78, P["paper"], P["ink"], 5)
    b += path(f"M {CX} {CY - 78} A 78 78 0 0 1 {CX} {CY + 78}", stroke=P["line"], sw=4)
    b += path(f"M {CX - 74} {CY - 26} A 90 90 0 0 0 {CX + 74} {CY - 26}", stroke=P["line"], sw=4)
    b += path(f"M {CX - 74} {CY + 26} A 90 90 0 0 1 {CX + 74} {CY + 26}", stroke=P["line"], sw=4)
    return svg(b)


def dom() -> str:  # дом
    b = rect(72, 128, 112, 88, P["paper"], P["ink"], 5)
    b += path(f"M 60 130 L {CX} 68 L 196 130 Z", P["red"], P["ink"], 5)
    b += rect(116, 168, 26, 48, P["brown"], P["ink"], 4)   # door
    b += rect(88, 148, 24, 24, P["blue"], P["ink"], 4)     # window
    b += rect(148, 148, 24, 24, P["blue"], P["ink"], 4)    # window
    return svg(b)


def solntse() -> str:  # солнце
    b = ""
    for i in range(12):
        a = i * math.tau / 12
        x1, y1 = CX + 58 * math.cos(a), CY + 58 * math.sin(a)
        x2, y2 = CX + 92 * math.cos(a), CY + 92 * math.sin(a)
        b += line(x1, y1, x2, y2, P["yellow"], 8)
    b += circle(CX, CY, 52, P["yellow"], P["greyD"], 4)
    return svg(b)


def ryba() -> str:  # рыба
    b = ellipse(118, CY, 66, 40, P["blue"], P["ink"], 5)
    b += path(f"M 184 {CY} L 216 {CY - 30} L 216 {CY + 30} Z", P["blue"], P["ink"], 5)  # tail
    b += circle(78, CY - 8, 7, P["ink"])
    b += path(f"M 118 {CY - 40} L 130 {CY - 60} L 142 {CY - 40} Z", P["blueD"], P["ink"], 3)  # fin
    return svg(b)


def yabloko() -> str:  # яблоко
    b = ellipse(CX, CY + 8, 62, 66, P["red"], P["ink"], 5)
    b += path(f"M {CX} {CY - 54} q 2 -26 -8 -34", stroke=P["brown"], sw=6)  # stem
    b += ellipse(CX + 18, CY - 58, 16, 9, P["green"], P["ink"], 3, rot=-30)  # leaf
    return svg(b)


def list_() -> str:  # лист (leaf)
    b = path(
        f"M {CX} {CY - 74} C {CX + 60} {CY - 40} {CX + 58} {CY + 40} {CX} {CY + 74} "
        f"C {CX - 58} {CY + 40} {CX - 60} {CY - 40} {CX} {CY - 74} Z",
        P["green"], P["greenD"], 5,
    )
    b += line(CX, CY - 62, CX, CY + 62, P["greenD"], 4)
    for dy in (-30, 0, 30):
        b += line(CX, CY + dy, CX + 34, CY + dy - 18, P["greenD"], 3)
        b += line(CX, CY + dy, CX - 34, CY + dy - 18, P["greenD"], 3)
    return svg(b)


def kniga() -> str:  # книга
    b = rect(64, 84, 128, 92, P["red"], P["ink"], 5, rx=6)          # cover
    b += rect(74, 92, 108, 76, P["white"], P["line"], 3, rx=3)      # pages
    b += line(CX, 92, CX, 168, P["line"], 4)                        # spine
    for dy in (-22, -6, 10, 26):
        b += line(90, CY + dy, 118, CY + dy, P["shadow"], 3)
        b += line(138, CY + dy, 166, CY + dy, P["shadow"], 3)
    return svg(b)


def chashka() -> str:  # чашка
    b = rect(78, 108, 84, 76, P["white"], P["ink"], 5, rx=10)
    b += path(f"M 162 122 q 34 6 34 30 q 0 24 -34 26", stroke=P["ink"], sw=5)  # handle
    b += ellipse(120, 108, 42, 12, P["paper"], P["ink"], 4)          # rim
    b += path(f"M 108 84 q 6 -12 0 -22", stroke=P["grey"], sw=4)     # steam
    b += path(f"M 132 84 q 6 -12 0 -22", stroke=P["grey"], sw=4)
    return svg(b)


def kot() -> str:  # кот
    b = circle(CX, CY + 6, 62, P["grey"], P["ink"], 5)               # head
    b += path(f"M 88 {CY - 44} L 74 {CY - 84} L 112 {CY - 58} Z", P["grey"], P["ink"], 4)   # ear
    b += path(f"M 168 {CY - 44} L 182 {CY - 84} L 144 {CY - 58} Z", P["grey"], P["ink"], 4)  # ear
    b += circle(CX - 22, CY, 7, P["ink"])
    b += circle(CX + 22, CY, 7, P["ink"])
    b += path(f"M {CX - 8} {CY + 24} Q {CX} {CY + 32} {CX + 8} {CY + 24}", stroke=P["ink"], sw=3)  # mouth
    b += circle(CX, CY + 16, 5, P["skin"])                          # nose
    for dy in (14, 22):
        b += line(CX - 30, CY + dy, CX - 66, CY + dy - 4, P["line"], 2)
        b += line(CX + 30, CY + dy, CX + 66, CY + dy - 4, P["line"], 2)
    return svg(b)


def luk() -> str:  # лук (onion)
    b = ellipse(CX, CY + 10, 54, 62, P["paper"], P["brownD"], 5)
    b += path(f"M {CX} {CY - 48} q -10 -30 -18 -42", stroke=P["greenD"], sw=6)  # sprout
    b += path(f"M {CX} {CY - 48} q 10 -30 18 -42", stroke=P["greenD"], sw=6)
    b += line(CX - 20, CY - 20, CX - 14, CY + 60, P["shadow"], 3)
    b += line(CX + 20, CY - 20, CX + 14, CY + 60, P["shadow"], 3)
    return svg(b)


def shar() -> str:  # шар (balloon)
    b = ellipse(CX, CY - 12, 54, 62, P["purple"], P["ink"], 5)
    b += path(f"M {CX} {CY + 50} l -6 8 l 12 0 Z", P["purple"], P["ink"], 3)  # knot
    b += path(f"M {CX} {CY + 58} q 14 30 -6 60 q -20 30 6 68", stroke=P["line"], sw=3)  # string
    b += ellipse(CX - 18, CY - 30, 10, 16, P["white"], sw=0)         # highlight
    return svg(b)


def zhuk() -> str:  # жук
    b = ellipse(CX, CY + 12, 46, 58, P["greenD"], P["ink"], 5)       # body
    b += circle(CX, CY - 44, 24, P["ink"])                          # head
    b += line(CX, CY - 40, CX, CY + 66, P["ink"], 3)                # seam
    for dy, sx in ((-6, 1), (18, 1), (42, 1)):                      # legs
        b += line(CX - 42, CY + dy, CX - 74, CY + dy - 8, P["ink"], 3)
        b += line(CX + 42, CY + dy, CX + 74, CY + dy - 8, P["ink"], 3)
    b += line(CX - 14, CY - 62, CX - 28, CY - 84, P["ink"], 3)       # antennae
    b += line(CX + 14, CY - 62, CX + 28, CY - 84, P["ink"], 3)
    return svg(b)


def zont() -> str:  # зонт
    b = path(f"M 56 {CY} A 72 72 0 0 1 200 {CY} Z", P["red"], P["ink"], 5)  # canopy
    for x in (92, CX, 164):
        b += line(x, CY, x, CY, P["ink"], 0)
    b += path(f"M 56 {CY} q 18 18 36 0 q 18 18 36 0 q 18 18 36 0 q 18 18 36 0",
              stroke=P["ink"], sw=4)  # scallop
    b += line(CX, CY, CX, 200, P["brownD"], 5)                       # pole
    b += path(f"M {CX} 200 q 0 16 -16 16", stroke=P["brownD"], sw=5)  # handle
    return svg(b)


def stol() -> str:  # стол (table)
    b = rect(56, 96, 144, 20, P["brown"], P["ink"], 5, rx=4)         # top
    b += rect(70, 116, 14, 82, P["brownD"], P["ink"], 4)            # leg
    b += rect(172, 116, 14, 82, P["brownD"], P["ink"], 4)          # leg
    return svg(b)


def stul() -> str:  # стул (chair)
    b = rect(96, 60, 18, 100, P["brownD"], P["ink"], 4)            # backrest post
    for y in (78, 98):
        b += rect(96, y, 66, 12, P["brown"], P["ink"], 3, rx=3)     # back slats
    b += rect(96, 128, 66, 16, P["brown"], P["ink"], 4, rx=3)       # seat
    b += rect(100, 144, 12, 56, P["brownD"], P["ink"], 4)          # front leg
    b += rect(150, 144, 12, 56, P["brownD"], P["ink"], 4)          # back leg
    return svg(b)


def luna() -> str:  # луна
    b = circle(CX, CY, 70, P["yellow"], P["greyD"], 4)
    b += circle(CX + 26, CY - 22, 12, P["shadow"], sw=0)
    b += circle(CX - 20, CY + 24, 16, P["shadow"], sw=0)
    b += circle(CX + 14, CY + 34, 9, P["shadow"], sw=0)
    return svg(b)


def grib() -> str:  # гриб
    b = path(f"M 72 {CY} A 56 40 0 0 1 184 {CY} Z", P["red"], P["ink"], 5)  # cap
    b += circle(108, CY - 18, 8, P["paper"], sw=0)                   # spots
    b += circle(148, CY - 10, 7, P["paper"], sw=0)
    b += circle(CX, CY - 26, 6, P["paper"], sw=0)
    b += path(f"M 112 {CY} q 0 44 -6 60 q 22 8 44 0 q -6 -16 -6 -60 Z",
              P["white"], P["ink"], 5)                              # stem
    return svg(b)


def tsvetok() -> str:  # цветок
    b = ""
    for i in range(6):
        a = i * math.tau / 6
        px, py = CX + 32 * math.cos(a), (CY - 24) + 32 * math.sin(a)
        b += ellipse(px, py, 20, 12, P["purple"], P["greyD"], 3, rot=math.degrees(a))
    b += circle(CX, CY - 24, 18, P["yellow"], P["greyD"], 3)         # center
    b += line(CX, CY - 6, CX, CY + 84, P["greenD"], 5)             # stem
    b += ellipse(CX - 26, CY + 40, 20, 10, P["green"], P["greenD"], 3, rot=-30)  # leaf
    return svg(b)


def mashina() -> str:  # машина
    b = rect(48, 128, 160, 44, P["blue"], P["ink"], 5, rx=10)        # body
    b += path("M 78 128 q 14 -34 44 -34 l 40 0 q 26 0 34 34 Z", P["blue"], P["ink"], 5)  # cabin
    b += rect(96, 104, 30, 24, P["white"], P["ink"], 3, rx=3)        # window
    b += rect(132, 104, 30, 24, P["white"], P["ink"], 3, rx=3)       # window
    b += circle(88, 176, 18, P["ink"])
    b += circle(88, 176, 8, P["grey"])
    b += circle(172, 176, 18, P["ink"])
    b += circle(172, 176, 8, P["grey"])
    return svg(b)


def samolyot() -> str:  # самолёт
    b = ellipse(CX, CY, 66, 22, P["paper"], P["ink"], 5)            # fuselage
    b += path(f"M {CX - 10} {CY} L {CX + 34} {CY - 56} L {CX + 46} {CY - 56} L {CX + 8} {CY} Z",
              P["blue"], P["ink"], 4)                               # wing up
    b += path(f"M {CX - 10} {CY} L {CX + 34} {CY + 56} L {CX + 46} {CY + 56} L {CX + 8} {CY} Z",
              P["blue"], P["ink"], 4)                               # wing down
    b += path(f"M {CX - 66} {CY} L {CX - 90} {CY - 22} L {CX - 78} {CY} L {CX - 90} {CY + 22} Z",
              P["blueD"], P["ink"], 4)                              # tail
    b += circle(CX + 40, CY, 8, P["blue"])                          # cockpit
    return svg(b)


def lodka() -> str:  # лодка
    b = path(f"M 52 {CY + 8} L 204 {CY + 8} L 178 {CY + 54} L 78 {CY + 54} Z",
             P["brown"], P["ink"], 5)                               # hull
    b += line(CX, CY + 8, CX, CY - 76, P["brownD"], 5)             # mast
    b += path(f"M {CX + 6} {CY - 72} L {CX + 6} {CY - 4} L 168 {CY - 4} Z",
              P["red"], P["ink"], 4)                                # sail
    b += line(60, CY + 32, 196, CY + 32, P["shadow"], 3)          # waterline detail
    return svg(b)


def lozhka() -> str:  # ложка
    b = ellipse(CX, CY - 44, 34, 44, P["grey"], P["ink"], 5)        # bowl
    b += ellipse(CX, CY - 44, 22, 30, P["paper"], sw=0)            # bowl hollow
    b += rect(CX - 8, CY - 6, 16, 96, P["grey"], P["ink"], 4, rx=8)  # handle
    return svg(b)


def vilka() -> str:  # вилка
    b = rect(CX - 8, CY - 4, 16, 96, P["grey"], P["ink"], 4, rx=8)  # handle
    b += rect(CX - 26, CY - 82, 52, 22, P["grey"], P["ink"], 4, rx=6)  # head
    for dx in (-18, -6, 6, 18):
        b += line(CX + dx, CY - 60, CX + dx, CY - 96, P["grey"], 6)  # tines
    return svg(b)


def okno() -> str:  # окно
    b = rect(72, 64, 112, 128, P["blue"], P["ink"], 6, rx=4)        # glass
    b += line(CX, 64, CX, 192, P["ink"], 5)                        # mullion v
    b += line(72, CY, 184, CY, P["ink"], 5)                        # mullion h
    b += rect(64, 56, 128, 12, P["brown"], P["ink"], 4, rx=3)       # sill top
    return svg(b)


def dver() -> str:  # дверь
    b = rect(84, 48, 88, 168, P["brown"], P["ink"], 6, rx=4)        # door
    b += rect(96, 62, 64, 60, P["brownD"], P["ink"], 3, rx=3)       # panel
    b += rect(96, 132, 64, 60, P["brownD"], P["ink"], 3, rx=3)      # panel
    b += circle(154, CY + 8, 7, P["yellow"], P["ink"], 3)           # knob
    return svg(b)


def chasy() -> str:  # часы
    b = circle(CX, CY, 72, P["white"], P["ink"], 6)
    for i in range(12):
        a = i * math.tau / 12
        x1, y1 = CX + 58 * math.cos(a), CY + 58 * math.sin(a)
        x2, y2 = CX + 66 * math.cos(a), CY + 66 * math.sin(a)
        b += line(x1, y1, x2, y2, P["line"], 3)
    b += line(CX, CY, CX, CY - 42, P["ink"], 5)                     # minute hand
    b += line(CX, CY, CX + 30, CY + 10, P["ink"], 5)               # hour hand
    b += circle(CX, CY, 6, P["ink"])
    return svg(b)


def mysh() -> str:  # мышь
    b = ellipse(CX + 8, CY + 12, 58, 40, P["grey"], P["ink"], 5)    # body
    b += circle(CX - 44, CY, 34, P["grey"], P["ink"], 5)          # head
    b += circle(CX - 40, CY - 30, 18, P["grey"], P["ink"], 4)      # ear
    b += circle(CX - 40, CY - 30, 9, P["skin"], sw=0)             # inner ear
    b += circle(CX - 66, CY + 4, 5, P["ink"])                      # eye
    b += circle(CX - 74, CY + 12, 4, P["skin"])                    # nose
    b += path(f"M {CX + 64} {CY + 16} q 40 4 40 -34", stroke=P["line"], sw=4)  # tail
    return svg(b)


def syr() -> str:  # сыр
    b = path(f"M 56 168 L 56 120 L 200 96 L 200 168 Z", P["yellow"], P["ink"], 5)  # wedge
    b += path(f"M 56 120 L 200 96 L 200 108 L 56 132 Z", P["shadow"], sw=0)  # top face
    for cx, cy in ((96, 150), (140, 140), (170, 128), (118, 158)):
        b += circle(cx, cy, 9, P["paper"], P["greyD"], 2)          # holes
    return svg(b)


def sup() -> str:  # суп
    b = path(f"M 68 {CY - 6} L 76 {CY + 62} q 52 16 104 0 L 188 {CY - 6} Z",
             P["white"], P["ink"], 5)                              # bowl
    b += ellipse(CX, CY - 6, 62, 16, P["orange"], P["ink"], 4)     # soup surface
    b += ellipse(CX - 14, CY - 8, 10, 4, P["yellow"], sw=0)        # bits
    b += ellipse(CX + 18, CY - 4, 10, 4, P["green"], sw=0)
    b += path(f"M {CX - 20} {CY - 30} q 6 -12 0 -22", stroke=P["grey"], sw=4)  # steam
    b += path(f"M {CX + 20} {CY - 30} q 6 -12 0 -22", stroke=P["grey"], sw=4)
    return svg(b)


def shapka() -> str:  # шапка
    b = path(f"M 66 {CY + 20} A 62 56 0 0 1 190 {CY + 20} Z", P["blue"], P["ink"], 5)  # dome
    b += rect(58, CY + 18, 140, 22, P["white"], P["ink"], 5, rx=10)  # brim
    b += circle(CX, CY - 44, 14, P["white"], P["ink"], 4)          # pompom
    return svg(b)


def shuba() -> str:  # шуба (fur coat)
    b = path("M 84 84 L 108 66 L 148 66 L 172 84 L 158 108 L 168 196 L 88 196 L 98 108 Z",
             P["brown"], P["ink"], 5)                              # coat
    b += line(CX, 96, CX, 196, P["brownD"], 3)                     # front seam
    b += path("M 84 84 L 62 132 L 78 140 L 98 108 Z", P["brown"], P["ink"], 4)   # sleeve
    b += path("M 172 84 L 194 132 L 178 140 L 158 108 Z", P["brown"], P["ink"], 4)  # sleeve
    b += path("M 108 66 q 20 18 40 0", stroke=P["shadow"], sw=4)   # collar
    return svg(b)


def sanki() -> str:  # санки (sledge)
    b = rect(60, 120, 136, 16, P["brown"], P["ink"], 5, rx=4)       # seat
    b += line(72, 136, 72, 176, P["brownD"], 6)                    # post
    b += line(184, 136, 184, 176, P["brownD"], 6)                  # post
    b += path("M 52 176 L 196 176 q 20 0 26 -18", stroke=P["greyD"], sw=6)  # runner
    return svg(b)


def roza() -> str:  # роза
    b = circle(CX, CY - 30, 40, P["red"], P["ink"], 4)             # bloom
    b += path(f"M {CX} {CY - 58} q -20 8 -20 28 q 0 20 20 28 q 20 -8 20 -28 q 0 -20 -20 -28",
              fill=P["red"], stroke=P["brownD"], sw=2)             # inner spiral hint
    b += circle(CX, CY - 30, 14, P["brownD"], sw=0)
    b += line(CX, CY + 8, CX, CY + 88, P["greenD"], 5)           # stem
    b += ellipse(CX - 26, CY + 44, 18, 9, P["green"], P["greenD"], 3, rot=-30)  # leaf
    b += ellipse(CX + 26, CY + 62, 18, 9, P["green"], P["greenD"], 3, rot=30)   # leaf
    return svg(b)


def ruka() -> str:  # рука (hand)
    b = rect(96, 120, 64, 72, P["skin"], P["ink"], 5, rx=14)       # palm
    for dx in (-24, -8, 8, 24):
        b += rect(CX + dx - 7, 78, 14, 48, P["skin"], P["ink"], 4, rx=7)  # fingers
    b += rect(74, 128, 24, 40, P["skin"], P["ink"], 4, rx=10, rot=-30)    # thumb
    return svg(b)


def noga() -> str:  # нога (leg/foot)
    b = rect(108, 56, 30, 96, P["skin"], P["ink"], 5, rx=12)        # leg
    b += path(f"M 108 148 L 108 176 q 0 12 12 12 L 188 188 q 12 0 12 -14 "
              f"q 0 -12 -18 -18 L 138 152 Z", P["skin"], P["ink"], 5)  # foot
    b += line(120, 168, 190, 174, P["brownD"], 3)                 # sole line
    return svg(b)


def glaz() -> str:  # глаз
    b = path(f"M 52 {CY} Q {CX} {CY - 54} 204 {CY} Q {CX} {CY + 54} 52 {CY} Z",
             P["white"], P["ink"], 5)                              # eye outline
    b += circle(CX, CY, 30, P["blue"], P["ink"], 3)               # iris
    b += circle(CX, CY, 14, P["ink"])                            # pupil
    b += circle(CX - 8, CY - 8, 5, P["white"])                   # glint
    return svg(b)


def ukho() -> str:  # ухо
    b = path(
        f"M {CX - 6} {CY - 66} C {CX + 52} {CY - 74} {CX + 62} {CY + 6} "
        f"{CX + 30} {CY + 52} C {CX + 12} {CY + 80} {CX - 30} {CY + 74} "
        f"{CX - 40} {CY + 40} C {CX - 46} {CY + 18} {CX - 38} {CY - 8} "
        f"{CX - 20} {CY - 12} C {CX - 4} {CY - 16} {CX - 6} {CY + 10} {CX - 14} {CY + 24}",
        fill=P["skin"], stroke=P["ink"], sw=5,
    )
    return svg(b)


def nos() -> str:  # нос
    b = path(
        f"M {CX} 72 C {CX - 14} 118 {CX - 34} 150 {CX - 34} 168 "
        f"C {CX - 34} 196 {CX + 34} 196 {CX + 34} 168 "
        f"C {CX + 34} 150 {CX + 14} 118 {CX} 72 Z",
        fill=P["skin"], stroke=P["ink"], sw=5,
    )
    b += ellipse(CX - 16, 176, 7, 5, P["ink"])                    # nostril
    b += ellipse(CX + 16, 176, 7, 5, P["ink"])                    # nostril
    return svg(b)


def dym() -> str:  # дым
    b = ""
    pts = [(CX - 10, 200, 22), (CX + 8, 156, 26), (CX - 6, 112, 30), (CX + 6, 74, 34)]
    for cx, cy, r in pts:
        b += circle(cx, cy, r, P["grey"], P["greyD"], 3)
    return svg(b)


def klyuch() -> str:  # ключ
    b = circle(84, CY, 34, P["yellow"], P["ink"], 5)              # bow
    b += circle(84, CY, 14, P["paper"], P["ink"], 3)             # hole
    b += rect(114, CY - 8, 96, 16, P["yellow"], P["ink"], 4, rx=4)  # shaft
    b += rect(178, CY + 6, 12, 20, P["yellow"], P["ink"], 3)       # tooth
    b += rect(196, CY + 6, 12, 26, P["yellow"], P["ink"], 3)       # tooth
    return svg(b)


# Registry: slug -> builder. Slugs MUST match PICTURES[].file in
# frontend/src/data/speech/pictures.ts.
PICTURES = {
    "myach": myach, "dom": dom, "solntse": solntse, "ryba": ryba,
    "yabloko": yabloko, "list": list_, "kniga": kniga, "chashka": chashka,
    "kot": kot, "luk": luk, "shar": shar, "zhuk": zhuk, "zont": zont,
    "stol": stol, "stul": stul, "luna": luna, "grib": grib, "tsvetok": tsvetok,
    "mashina": mashina, "samolyot": samolyot, "lodka": lodka, "lozhka": lozhka,
    "vilka": vilka, "okno": okno, "dver": dver, "chasy": chasy, "mysh": mysh,
    "syr": syr, "sup": sup, "shapka": shapka, "shuba": shuba, "sanki": sanki,
    "roza": roza, "ruka": ruka, "noga": noga, "glaz": glaz, "ukho": ukho,
    "nos": nos, "dym": dym, "klyuch": klyuch,
}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--list", action="store_true", help="list slugs and exit")
    args = parser.parse_args()

    if args.list:
        print("pictures:", ", ".join(PICTURES))
        return

    PICTURES_OUT.mkdir(parents=True, exist_ok=True)
    for slug, fn in PICTURES.items():
        out = PICTURES_OUT / f"{slug}.svg"
        out.write_text(fn(), encoding="utf-8")
        print(f"wrote {out.relative_to(REPO_ROOT)}")
    print(f"done: {len(PICTURES)} pictures")


if __name__ == "__main__":
    main()
