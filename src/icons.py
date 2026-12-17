"""Draws the Crossguess home-screen icons (the four-tile logo on the game's red ground) as PNGs.

Usage: python src/icons.py   ->  writes game/icon-180.png, game/icon-192.png, game/icon-512.png
No dependencies: a tiny PNG writer with anti-aliased rounded squares.
"""
import os
import struct
import zlib

BG = (0xD9, 0x47, 0x2B)
# (x, y, colour, opacity) in a 24-unit design grid, same as the logo in index.html
TILES = [(1, 1, (255, 255, 255), 1.0), (13, 1, (0x3F, 0x8F, 0x47), 1.0),
         (1, 13, (0xC7, 0x9A, 0x1C), 1.0), (13, 13, (255, 255, 255), 0.35)]
OUT = os.path.join(os.path.dirname(__file__), "..", "game")


def coverage(px, py, x0, y0, size, radius):
    """Anti-aliased coverage (0..1) of a rounded square at pixel centre (px, py)."""
    cx, cy, h = x0 + size / 2, y0 + size / 2, size / 2 - radius
    dx, dy = max(abs(px - cx) - h, 0), max(abs(py - cy) - h, 0)
    dist = (dx * dx + dy * dy) ** 0.5 - radius
    return min(max(0.5 - dist, 0.0), 1.0)


def draw(n):
    # logo occupies the middle 58% so it also survives Android's round "maskable" crop
    scale, off = n * 0.58 / 24, n * 0.21
    rows = []
    for y in range(n):
        row = bytearray([0])
        for x in range(n):
            col = list(BG)
            for tx, ty, tc, op in TILES:
                a = coverage(x + 0.5, y + 0.5, off + tx * scale, off + ty * scale, 10 * scale, 2 * scale) * op
                if a:
                    col = [round(c * (1 - a) + t * a) for c, t in zip(col, tc)]
            row += bytes(col)
        rows.append(bytes(row))
    raw = zlib.compress(b"".join(rows), 9)
    chunk = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", n, n, 8, 2, 0, 0, 0)) + chunk(b"IDAT", raw) + chunk(b"IEND", b"")


for size in (180, 192, 512):
    with open(os.path.join(OUT, f"icon-{size}.png"), "wb") as f:
        f.write(draw(size))
    print("wrote", f"icon-{size}.png")
