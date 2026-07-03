"""Generate KidZo-style 3D clay illustration assets via the OpenAI Images API.

Usage (from repo root, backend venv has the openai + Pillow deps):

    backend\.venv\Scripts\python.exe scripts\generate_kidzo_assets.py --all
    backend\.venv\Scripts\python.exe scripts\generate_kidzo_assets.py --asset pencil_mascot
    backend\.venv\Scripts\python.exe scripts\generate_kidzo_assets.py --list

Requires OPENAI_API_KEY (env var, or falls back to backend/.env).

Strategy:
  1. Try gpt-image-1 with background="transparent" (native transparent PNG).
  2. If unavailable (unverified org / model access), fall back to dall-e-3
     with a plain white background, then remove the background locally by
     flood-filling from the image edges (keeps whites INSIDE the subject).

Output: frontend/public/kidzo/<name>.png (served by Next.js at /kidzo/<name>.png).
"""
from __future__ import annotations

import argparse
import base64
import os
import sys
from collections import deque
from io import BytesIO
from pathlib import Path

from PIL import Image

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_OUT = REPO_ROOT / "frontend" / "public" / "kidzo"

# Shared style suffix keeps all assets visually consistent with the KidZo reference.
STYLE = (
    "cute 3D claymation render, glossy plastic toy look, soft studio lighting, "
    "smooth rounded shapes, vibrant palette of purple #7C3AED and sunny yellow #FBBF24 "
    "with mint and sky-blue accents, children's education app illustration, "
    "single centered object, no text, isolated on a plain solid white background"
)

ASSETS: dict[str, str] = {
    "pencil_mascot": (
        "friendly anthropomorphic pencil mascot wearing round glasses, smiling, "
        "giving a thumbs up, " + STYLE
    ),
    "kids_running": (
        "happy cartoon boy and girl with school backpacks running joyfully, " + STYLE
    ),
    "puzzle_pieces": (
        "two interlocking jigsaw puzzle pieces, one purple one yellow, floating, " + STYLE
    ),
    "letter_a": ("bubbly balloon-like capital letter A in glossy yellow, " + STYLE),
    "number_one": ("bubbly balloon-like number 1 in glossy blue-purple, " + STYLE),
    "paint_palette": (
        "artist paint palette with colorful paint blobs and a brush, " + STYLE
    ),
    "book_mascot": (
        "friendly smiling open book mascot with cute eyes, waving, " + STYLE
    ),
    "trophy": ("shiny golden trophy cup with a star, " + STYLE),
    "rocket": ("cute toy rocket ship taking off with tiny clouds, " + STYLE),
    "headphones": ("chunky purple kids headphones with yellow stars, " + STYLE),
}


def load_api_key() -> str:
    key = os.environ.get("OPENAI_API_KEY", "")
    if not key:
        env_file = REPO_ROOT / "backend" / ".env"
        if env_file.exists():
            for line in env_file.read_text(encoding="utf-8").splitlines():
                if line.startswith("OPENAI_API_KEY=") and line.split("=", 1)[1].strip():
                    key = line.split("=", 1)[1].strip()
                    break
    if not key:
        sys.exit("OPENAI_API_KEY not set (env var or backend/.env). Aborting.")
    return key


def remove_background(img: Image.Image, tolerance: int = 28) -> Image.Image:
    """Make the background transparent by flood-filling from all edge pixels.

    Only pixels CONNECTED to the border and close to the border color are
    cleared, so white highlights inside the subject survive.
    """
    img = img.convert("RGBA")
    w, h = img.size
    px = img.load()

    # Background reference color: average of the four corners
    corners = [px[0, 0], px[w - 1, 0], px[0, h - 1], px[w - 1, h - 1]]
    bg = tuple(sum(c[i] for c in corners) // 4 for i in range(3))

    def is_bg(p: tuple) -> bool:
        return (
            abs(p[0] - bg[0]) <= tolerance
            and abs(p[1] - bg[1]) <= tolerance
            and abs(p[2] - bg[2]) <= tolerance
        )

    visited = bytearray(w * h)
    queue: deque[tuple[int, int]] = deque()
    for x in range(w):
        queue.append((x, 0))
        queue.append((x, h - 1))
    for y in range(h):
        queue.append((0, y))
        queue.append((w - 1, y))

    while queue:
        x, y = queue.popleft()
        idx = y * w + x
        if visited[idx]:
            continue
        visited[idx] = 1
        p = px[x, y]
        if not is_bg(p):
            continue
        px[x, y] = (p[0], p[1], p[2], 0)
        if x > 0:
            queue.append((x - 1, y))
        if x < w - 1:
            queue.append((x + 1, y))
        if y > 0:
            queue.append((x, y - 1))
        if y < h - 1:
            queue.append((x, y + 1))

    return img


def generate(client, name: str, prompt: str, size: str) -> Image.Image:
    """Generate one image. Returns an RGBA image with transparent background."""
    # Attempt 1: gpt-image-1 with native transparency
    try:
        result = client.images.generate(
            model="gpt-image-1",
            prompt=prompt,
            size=size,
            background="transparent",
            quality="medium",
        )
        raw = base64.b64decode(result.data[0].b64_json)
        print(f"  [{name}] gpt-image-1 (native transparent)")
        return Image.open(BytesIO(raw)).convert("RGBA")
    except Exception as exc:
        print(f"  [{name}] gpt-image-1 unavailable ({type(exc).__name__}), falling back to dall-e-3")

    # Attempt 2: dall-e-3 + local background removal
    result = client.images.generate(
        model="dall-e-3",
        prompt=prompt,
        size=size,
        quality="standard",
        response_format="b64_json",
    )
    raw = base64.b64decode(result.data[0].b64_json)
    img = Image.open(BytesIO(raw))
    print(f"  [{name}] dall-e-3 -> removing background locally")
    return remove_background(img)


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate KidZo-style app assets.")
    parser.add_argument("--asset", action="append", choices=sorted(ASSETS), help="asset name (repeatable)")
    parser.add_argument("--all", action="store_true", help="generate every asset")
    parser.add_argument("--list", action="store_true", help="list available assets")
    parser.add_argument("--size", default="1024x1024", help="image size (default 1024x1024)")
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT, help=f"output dir (default {DEFAULT_OUT})")
    args = parser.parse_args()

    if args.list:
        for name in sorted(ASSETS):
            print(name)
        return

    names = sorted(ASSETS) if args.all else (args.asset or [])
    if not names:
        parser.error("pass --all, --asset NAME, or --list")

    from openai import OpenAI

    client = OpenAI(api_key=load_api_key())
    args.out.mkdir(parents=True, exist_ok=True)

    print(f"Generating {len(names)} asset(s) -> {args.out}")
    for name in names:
        try:
            img = generate(client, name, ASSETS[name], args.size)
        except Exception as exc:
            print(f"  [{name}] FAILED: {exc}")
            continue
        out_path = args.out / f"{name}.png"
        img.save(out_path, "PNG")
        print(f"  [{name}] saved {out_path} ({out_path.stat().st_size // 1024} KB)")

    print("Done.")


if __name__ == "__main__":
    main()
