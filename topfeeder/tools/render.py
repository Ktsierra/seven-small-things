#!/usr/bin/env python3
"""Turns `topfeeder --record` output into PNG frames, so the README can have moving pictures.

    topfeeder --demo --record 120x36 12 "2:tab 4:k 5:y" | python3 tools/render.py frames/
"""
import re, sys, os
from PIL import Image, ImageDraw, ImageFont

out = sys.argv[1]; only = [int(a) for a in sys.argv[2:]]
os.makedirs(out, exist_ok=True)
CW, CH = 10, 20
QUADS = {'▀': '1100', '▌': '1010', '▚': '1001', '▘': '1000', '▝': '0100', '▖': '0010', '▗': '0001'}
reg = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf", 16)
bold = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf", 16)
token = re.compile(r"\x1b\[([0-9;?]*)([A-Za-z])|([^\x1b])", re.S)
img = draw = None; col = row = 0; fg, bg, strong = (255,) * 3, (0,) * 3, False
cells, cols, rows, n = [], 0, 0, 0
data = sys.stdin.buffer

while True:
    head = data.readline()
    if not head: break
    text = data.read(int(head.split()[1])).decode()
    for m in token.finditer(text):
        args, cmd, ch = m.groups()
        if ch is None:
            a = [int(x) for x in args.split(";") if x.isdigit()] if args and args[0] != "?" else []
            if cmd == "H": row, col = a[0] - 1, a[1] - 1
            elif cmd == "m":
                if a[:2] == [38, 2]: fg = tuple(a[2:5])
                elif a[:2] == [48, 2]: bg = tuple(a[2:5])
                elif a == [1]: strong = True
                elif a == [22]: strong = False
        else: cells.append((col, row, ch, fg, bg, strong)); col += 1
    if img is None:
        cols, rows = max(c[0] for c in cells) + 1, max(c[1] for c in cells) + 1
        img = Image.new("RGB", (cols * CW, rows * CH)); draw = ImageDraw.Draw(img)
    for c, r, ch, f, b, s in cells:
        x, y = c * CW, r * CH
        draw.rectangle((x, y, x + CW - 1, y + CH - 1), fill=b)
        if ch in QUADS:
            for i, on in enumerate(QUADS[ch]):
                if on == "1": px, py = x + (i % 2) * CW // 2, y + (i // 2) * CH // 2; draw.rectangle((px, py, px + CW // 2 - 1, py + CH // 2 - 1), fill=f)
        elif ch != " ": draw.text((x, y), ch, font=bold if s else reg, fill=f)
    cells = []
    if not only or n in only: img.save(f"{out}/{n:04d}.png")
    n += 1
print(n, "frames")
