# -*- coding: utf-8 -*-
"""审计 references 下每组图的"多视图"质量：检测同组内视觉重复（同一个面）。"""
import os, sys, json, itertools
from PIL import Image, ImageOps

ROOT = r"D:/shanghai-sandbox/references"

def dhash(img, size=8):
    g = img.convert("L").resize((size + 1, size), Image.LANCZOS)
    px = list(g.getdata())
    bits = []
    for r in range(size):
        for c in range(size):
            bits.append(px[r * (size + 1) + c] < px[r * (size + 1) + c + 1])
    return bits

def ahash(img, size=8):
    g = img.convert("L").resize((size, size), Image.LANCZOS)
    px = list(g.getdata())
    avg = sum(px) / len(px)
    return [p > avg for p in px]

def ham(a, b):
    return sum(1 for x, y in zip(a, b) if x != y)

def hist(img):
    h = img.convert("RGB").resize((64, 64), Image.LANCZOS)
    return h.histogram()

def histdist(h1, h2):
    return sum(abs(a - b) for a, b in zip(h1, h2)) / sum(h1)

def load(p):
    im = Image.open(p)
    im = ImageOps.exif_transpose(im)
    return im

rows = []
for group in sorted(os.listdir(ROOT)):
    gp = os.path.join(ROOT, group)
    if not os.path.isdir(gp):
        continue
    for folder in sorted(os.listdir(gp)):
        fp = os.path.join(gp, folder)
        if not os.path.isdir(fp):
            continue
        files = sorted(f for f in os.listdir(fp) if f.lower().endswith((".jpg", ".jpeg", ".png")))
        if len(files) < 2:
            continue
        data = []
        for f in files:
            p = os.path.join(fp, f)
            im = load(p)
            data.append({
                "file": f, "w": im.width, "h": im.height,
                "ar": round(im.width / im.height, 3),
                "dh": dhash(im), "ah": ahash(im), "hist": hist(im),
                "bytes": os.path.getsize(p),
            })
        pairs = []
        for a, b in itertools.combinations(data, 2):
            d = ham(a["dh"], b["dh"])
            a2 = ham(a["ah"], b["ah"])
            hd = histdist(a["hist"], b["hist"])
            pairs.append((a["file"], b["file"], d, a2, round(hd, 3)))
        rows.append({"group": group, "folder": folder, "n": len(files), "pairs": pairs,
                     "dims": [(d["file"], d["w"], d["h"]) for d in data]})

print(json.dumps(rows, ensure_ascii=False, indent=1))
