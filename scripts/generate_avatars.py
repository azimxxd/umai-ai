"""Generate KidZo-style SVG avatars and decorative blobs procedurally.

No API keys, no image models, no dependencies beyond the stdlib: every asset
is deterministic vector art built from the app's Tailwind palette, so the
output always matches the design system (clay shadows, grape purple, pastel
sunny/mint/sky).

Usage (any Python 3.10+, from repo root):

    python scripts/generate_avatars.py            # writes all assets
    python scripts/generate_avatars.py --list     # list asset names

Output:
    frontend/public/avatars/<animal>.svg   (fox, bear, bunny, lion, panda,
                                             unicorn, cat, frog)
    frontend/public/decor/<name>.svg        (blob backgrounds, confetti)

The first six animals match the emoji order of AVATARS in
frontend/src/lib/profile.ts — the stored profile value stays the emoji,
the UI maps it to these files (see components/shared/Avatar.tsx).
"""
from __future__ import annotations

import argparse
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
AVATARS_OUT = REPO_ROOT / "frontend" / "public" / "avatars"
DECOR_OUT = REPO_ROOT / "frontend" / "public" / "decor"

# Tailwind palette (tailwind.config.js) + a rose accent for cheeks.
P = {
    "brand50": "#f3f0ff", "brand100": "#e5deff", "brand200": "#cdbdfe",
    "brand300": "#ab8ffc", "brand400": "#8f63f6", "brand500": "#7c3aed",
    "brand600": "#6d28d9", "brand700": "#5b21b6",
    "sunny100": "#fef3c7", "sunny300": "#fcd34d", "sunny400": "#fbbf24",
    "sunny500": "#f59e0b",
    "mint100": "#d1fae5", "mint400": "#34d399", "mint500": "#10b981",
    "sky100": "#e0f2fe", "sky400": "#38bdf8", "sky500": "#0ea5e9",
    "ink": "#211a35", "white": "#ffffff", "cheek": "#fda4af",
}


# ---------------------------------------------------------------------------
# SVG primitives
# ---------------------------------------------------------------------------

def svg(body: str, size: int = 256) -> str:
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {size} {size}" '
        f'width="{size}" height="{size}">{body}</svg>'
    )


def grad(gid: str, c1: str, c2: str) -> str:
    """Soft top-left-lit linear gradient — the clay look."""
    return (
        f'<linearGradient id="{gid}" x1="0" y1="0" x2="1" y2="1">'
        f'<stop offset="0" stop-color="{c1}"/><stop offset="1" stop-color="{c2}"/>'
        f"</linearGradient>"
    )


def blob_path(cx: float, cy: float, r: float) -> str:
    """Organic squircle-ish blob (four asymmetric bezier lobes)."""
    return (
        f"M {cx - r} {cy} "
        f"C {cx - r} {cy - r * 0.62} {cx - r * 0.55} {cy - r} {cx} {cy - r * 0.94} "
        f"C {cx + r * 0.58} {cy - r * 0.88} {cx + r * 0.96} {cy - r * 0.55} {cx + r * 0.92} {cy} "
        f"C {cx + r * 0.88} {cy + r * 0.60} {cx + r * 0.55} {cy + r * 0.96} {cx} {cy + r * 0.92} "
        f"C {cx - r * 0.60} {cy + r * 0.88} {cx - r} {cy + r * 0.58} {cx - r} {cy} Z"
    )


def bg(gid: str) -> str:
    """Avatar backdrop: gradient blob + soft inner highlight."""
    return (
        f'<path d="{blob_path(128, 128, 118)}" fill="url(#{gid})"/>'
        f'<ellipse cx="96" cy="72" rx="64" ry="38" fill="{P["white"]}" opacity="0.18"/>'
    )


def eyes(y: int = 128, dx: int = 34, r: int = 10) -> str:
    e = ""
    for cx in (128 - dx, 128 + dx):
        e += (
            f'<circle cx="{cx}" cy="{y}" r="{r}" fill="{P["ink"]}"/>'
            f'<circle cx="{cx + 3}" cy="{y - 3}" r="{r * 0.32:.0f}" fill="{P["white"]}"/>'
        )
    return e


def cheeks(y: int = 150, dx: int = 52, r: int = 11) -> str:
    return (
        f'<circle cx="{128 - dx}" cy="{y}" r="{r}" fill="{P["cheek"]}" opacity="0.75"/>'
        f'<circle cx="{128 + dx}" cy="{y}" r="{r}" fill="{P["cheek"]}" opacity="0.75"/>'
    )


def smile(y: int = 152, w: int = 22) -> str:
    return (
        f'<path d="M {128 - w} {y} Q 128 {y + 16} {128 + w} {y}" stroke="{P["ink"]}" '
        f'stroke-width="6" stroke-linecap="round" fill="none"/>'
    )


def nose_triangle(y: int = 140, color: str | None = None) -> str:
    c = color or P["ink"]
    return f'<path d="M 120 {y} L 136 {y} L 128 {y + 11} Z" fill="{c}" ' \
           f'stroke="{c}" stroke-width="4" stroke-linejoin="round"/>'


# ---------------------------------------------------------------------------
# Animals (each returns full svg string)
# ---------------------------------------------------------------------------

def fox() -> str:
    body = f"<defs>{grad('g', P['brand300'], P['brand500'])}{grad('f', P['sunny300'], P['sunny500'])}</defs>"
    body += bg("g")
    # ears
    for sx, tip in ((-1, 62), (1, 194)):
        body += (
            f'<path d="M {tip} 34 L {128 + sx * 22} 92 L {128 + sx * 78} 96 Z" '
            f'fill="url(#f)" stroke="{P["sunny500"]}" stroke-width="4" stroke-linejoin="round"/>'
            f'<path d="M {tip + (8 * -sx)} 52 L {128 + sx * 34} 90 L {128 + sx * 62} 92 Z" fill="{P["white"]}" opacity="0.85"/>'
        )
    # head
    body += f'<path d="{blob_path(128, 138, 74)}" fill="url(#f)"/>'
    # muzzle
    body += f'<ellipse cx="128" cy="160" rx="40" ry="30" fill="{P["white"]}"/>'
    body += eyes(y=126, dx=34)
    body += cheeks(y=150, dx=56, r=10)
    body += nose_triangle(y=150)
    body += smile(y=168, w=14)
    return svg(body)


def bear() -> str:
    body = f"<defs>{grad('g', P['sky100'], P['sky400'])}{grad('b', P['sunny400'], P['sunny500'])}</defs>"
    body += bg("g")
    # ears
    for cx in (72, 184):
        body += (
            f'<circle cx="{cx}" cy="66" r="26" fill="url(#b)"/>'
            f'<circle cx="{cx}" cy="66" r="13" fill="{P["sunny100"]}"/>'
        )
    body += f'<path d="{blob_path(128, 140, 76)}" fill="url(#b)"/>'
    body += f'<ellipse cx="128" cy="162" rx="38" ry="28" fill="{P["sunny100"]}"/>'
    body += eyes(y=126, dx=32)
    body += cheeks(y=148, dx=56, r=10)
    body += f'<ellipse cx="128" cy="150" rx="11" ry="8" fill="{P["ink"]}"/>'
    body += smile(y=166, w=13)
    return svg(body)


def bunny() -> str:
    body = f"<defs>{grad('g', P['mint100'], P['mint400'])}</defs>"
    body += bg("g")
    # ears
    for cx in (98, 158):
        body += (
            f'<ellipse cx="{cx}" cy="58" rx="20" ry="46" fill="{P["white"]}"/>'
            f'<ellipse cx="{cx}" cy="62" rx="10" ry="32" fill="{P["cheek"]}" opacity="0.7"/>'
        )
    body += f'<path d="{blob_path(128, 146, 70)}" fill="{P["white"]}"/>'
    body += eyes(y=136, dx=30)
    body += cheeks(y=158, dx=50, r=10)
    body += f'<ellipse cx="128" cy="156" rx="8" ry="6" fill="{P["cheek"]}"/>'
    body += smile(y=170, w=12)
    # front teeth
    body += f'<rect x="120" y="176" width="16" height="12" rx="4" fill="{P["white"]}" stroke="{P["brand100"]}" stroke-width="2"/>'
    return svg(body)


def lion() -> str:
    body = f"<defs>{grad('g', P['brand100'], P['brand300'])}{grad('m', P['sunny400'], P['sunny500'])}{grad('h', P['sunny100'], P['sunny300'])}</defs>"
    body += bg("g")
    # mane: ring of petals
    import math
    for i in range(10):
        a = i * math.tau / 10
        px, py = 128 + 84 * math.cos(a), 132 + 84 * math.sin(a)
        body += f'<circle cx="{px:.0f}" cy="{py:.0f}" r="26" fill="url(#m)"/>'
    body += f'<path d="{blob_path(128, 138, 66)}" fill="url(#h)"/>'
    body += f'<ellipse cx="128" cy="160" rx="34" ry="24" fill="{P["white"]}" opacity="0.9"/>'
    body += eyes(y=126, dx=30)
    body += cheeks(y=148, dx=50, r=9)
    body += nose_triangle(y=150, color=P["sunny500"])
    body += smile(y=168, w=12)
    return svg(body)


def panda() -> str:
    body = f"<defs>{grad('g', P['brand200'], P['brand400'])}</defs>"
    body += bg("g")
    for cx in (74, 182):
        body += f'<circle cx="{cx}" cy="70" r="24" fill="{P["ink"]}"/>'
    body += f'<path d="{blob_path(128, 140, 72)}" fill="{P["white"]}"/>'
    # eye patches
    for sx in (-1, 1):
        body += f'<ellipse cx="{128 + sx * 34}" cy="128" rx="20" ry="24" fill="{P["ink"]}" transform="rotate({sx * 18} {128 + sx * 34} 128)"/>'
    body += eyes(y=128, dx=34, r=7)
    body += cheeks(y=154, dx=54, r=9)
    body += f'<ellipse cx="128" cy="152" rx="10" ry="7" fill="{P["ink"]}"/>'
    body += smile(y=168, w=12)
    return svg(body)


def unicorn() -> str:
    body = f"<defs>{grad('g', P['sunny100'], P['sunny300'])}{grad('u', P['brand300'], P['brand500'])}</defs>"
    body += bg("g")
    # mane curls
    for cx, cy, r, col in ((84, 66, 20, P["brand300"]), (112, 50, 22, P["sky400"]),
                            (146, 46, 20, P["cheek"]), (176, 60, 18, P["mint400"])):
        body += f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{col}"/>'
    # horn
    body += (
        f'<path d="M 118 58 L 138 58 L 128 8 Z" fill="url(#u)" '
        f'stroke="{P["brand600"]}" stroke-width="3" stroke-linejoin="round"/>'
        f'<line x1="121" y1="44" x2="133" y2="38" stroke="{P["white"]}" stroke-width="3" opacity="0.7"/>'
        f'<line x1="123" y1="30" x2="132" y2="26" stroke="{P["white"]}" stroke-width="3" opacity="0.7"/>'
    )
    # ears
    for sx in (-1, 1):
        body += f'<path d="M {128 + sx * 64} 52 L {128 + sx * 40} 84 L {128 + sx * 78} 92 Z" fill="{P["white"]}"/>'
    body += f'<path d="{blob_path(128, 142, 70)}" fill="{P["white"]}"/>'
    body += eyes(y=132, dx=32)
    body += cheeks(y=156, dx=52, r=10)
    body += smile(y=164, w=14)
    # star sparkle
    body += f'<path d="M 196 118 l 4 10 10 4 -10 4 -4 10 -4 -10 -10 -4 10 -4 Z" fill="{P["sunny400"]}"/>'
    return svg(body)


def cat() -> str:
    body = f"<defs>{grad('g', P['sunny100'], P['sunny400'])}{grad('c', P['sky400'], P['sky500'])}</defs>"
    body += bg("g")
    for sx, tip in ((-1, 66), (1, 190)):
        body += (
            f'<path d="M {tip} 40 L {128 + sx * 20} 90 L {128 + sx * 74} 98 Z" '
            f'fill="url(#c)" stroke="{P["sky500"]}" stroke-width="4" stroke-linejoin="round"/>'
            f'<path d="M {tip + (7 * -sx)} 56 L {128 + sx * 32} 88 L {128 + sx * 58} 94 Z" fill="{P["cheek"]}" opacity="0.8"/>'
        )
    body += f'<path d="{blob_path(128, 140, 72)}" fill="url(#c)"/>'
    body += f'<ellipse cx="128" cy="162" rx="36" ry="26" fill="{P["white"]}" opacity="0.92"/>'
    body += eyes(y=128, dx=32)
    body += cheeks(y=150, dx=54, r=9)
    body += nose_triangle(y=150, color=P["cheek"])
    # whiskers
    for sx in (-1, 1):
        for wy, rot in ((150, -8), (158, 0), (166, 8)):
            x1, x2 = 128 + sx * 44, 128 + sx * 78
            body += (
                f'<line x1="{x1}" y1="{wy}" x2="{x2}" y2="{wy + rot}" '
                f'stroke="{P["white"]}" stroke-width="4" stroke-linecap="round" opacity="0.9"/>'
            )
    body += smile(y=168, w=11)
    return svg(body)


def frog() -> str:
    body = f"<defs>{grad('g', P['sky100'], P['sky400'])}{grad('fr', P['mint400'], P['mint500'])}</defs>"
    body += bg("g")
    # eye bumps on top
    for cx in (88, 168):
        body += (
            f'<circle cx="{cx}" cy="76" r="30" fill="url(#fr)"/>'
            f'<circle cx="{cx}" cy="72" r="16" fill="{P["white"]}"/>'
            f'<circle cx="{cx}" cy="72" r="9" fill="{P["ink"]}"/>'
            f'<circle cx="{cx + 3}" cy="69" r="3" fill="{P["white"]}"/>'
        )
    body += f'<path d="{blob_path(128, 148, 72)}" fill="url(#fr)"/>'
    body += f'<ellipse cx="128" cy="170" rx="44" ry="26" fill="{P["mint100"]}" opacity="0.85"/>'
    body += cheeks(y=152, dx=54, r=10)
    body += smile(y=156, w=26)
    # nostrils
    body += f'<circle cx="120" cy="134" r="4" fill="{P["ink"]}"/><circle cx="136" cy="134" r="4" fill="{P["ink"]}"/>'
    return svg(body)


ANIMALS = {
    # order matches AVATARS in frontend/src/lib/profile.ts
    "fox": fox, "bear": bear, "bunny": bunny,
    "lion": lion, "panda": panda, "unicorn": unicorn,
    # extras for future picker growth
    "cat": cat, "frog": frog,
}


# ---------------------------------------------------------------------------
# Decorative page assets
# ---------------------------------------------------------------------------

def decor_blob(name: str, c1: str, c2: str) -> str:
    body = f"<defs>{grad('g', c1, c2)}</defs>"
    body += f'<path d="{blob_path(200, 200, 190)}" fill="url(#g)"/>'
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="400" height="400">{body}</svg>'


def confetti() -> str:
    import random
    rnd = random.Random(7)  # deterministic
    cols = [P["brand400"], P["sunny400"], P["mint400"], P["sky400"], P["cheek"]]
    parts = []
    for _ in range(26):
        x, y = rnd.randint(10, 390), rnd.randint(10, 190)
        c = rnd.choice(cols)
        if rnd.random() < 0.5:
            parts.append(f'<circle cx="{x}" cy="{y}" r="{rnd.randint(3, 6)}" fill="{c}" opacity="0.9"/>')
        else:
            parts.append(
                f'<rect x="{x}" y="{y}" width="9" height="9" rx="2" fill="{c}" opacity="0.9" '
                f'transform="rotate({rnd.randint(0, 80)} {x} {y})"/>'
            )
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200" width="400" height="200">'
        + "".join(parts) + "</svg>"
    )


DECOR = {
    "blob-brand": lambda: decor_blob("blob-brand", P["brand100"], P["brand300"]),
    "blob-sunny": lambda: decor_blob("blob-sunny", P["sunny100"], P["sunny300"]),
    "blob-mint": lambda: decor_blob("blob-mint", P["mint100"], P["mint400"]),
    "confetti": confetti,
}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--list", action="store_true", help="list asset names and exit")
    args = parser.parse_args()

    if args.list:
        print("avatars:", ", ".join(ANIMALS))
        print("decor:  ", ", ".join(DECOR))
        return

    AVATARS_OUT.mkdir(parents=True, exist_ok=True)
    DECOR_OUT.mkdir(parents=True, exist_ok=True)

    for name, fn in ANIMALS.items():
        out = AVATARS_OUT / f"{name}.svg"
        out.write_text(fn(), encoding="utf-8")
        print(f"wrote {out.relative_to(REPO_ROOT)}")
    for name, fn in DECOR.items():
        out = DECOR_OUT / f"{name}.svg"
        out.write_text(fn(), encoding="utf-8")
        print(f"wrote {out.relative_to(REPO_ROOT)}")


if __name__ == "__main__":
    main()
