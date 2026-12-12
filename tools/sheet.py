# -*- coding: utf-8 -*-
"""下载候选缩略图并拼成带编号的联络表，便于一次性目视判断各图视角。"""
import sys, os, json, subprocess
sys.path.insert(0, os.path.dirname(__file__))
import commons
from PIL import Image, ImageDraw

THUMB_DIR = r"D:/shanghai-sandbox/tools/thumbs"


def thumb(url, name, px=420):
    os.makedirs(THUMB_DIR, exist_ok=True)
    dest = os.path.join(THUMB_DIR, name + ".jpg")
    if os.path.exists(dest) and os.path.getsize(dest) > 3000:
        return dest
    u = url
    # 用 Commons 缩略服务降采样
    if "/thumb/" not in u:
        parts = u.split("/wikipedia/commons/")
        if len(parts) == 2:
            u = (parts[0] + "/wikipedia/commons/thumb/" + parts[1]
                 + f"/{px}px-" + os.path.basename(parts[1]))
    try:
        commons.download(u, dest, timeout=90)
        return dest
    except Exception as e:
        return None


def sheet(cands, out, cols=5, cell=300, label=True):
    """cands: [{'title','thumb','url'}]"""
    imgs = []
    for i, c in enumerate(cands):
        p = thumb(c.get("thumb") or c.get("url"), f"s{i:02d}")
        imgs.append((i, p))
    ok = [(i, p) for i, p in imgs if p]
    rows = (len(ok) + cols - 1) // cols
    W, H = cols * cell, rows * (cell + 18)
    canvas = Image.new("RGB", (W, H), "white")
    d = ImageDraw.Draw(canvas)
    for k, (i, p) in enumerate(ok):
        r, c = divmod(k, cols)
        try:
            im = Image.open(p).convert("RGB")
        except Exception:
            continue
        im.thumbnail((cell - 6, cell - 6))
        x = c * cell + (cell - im.width) // 2
        y = r * (cell + 18) + 18 + (cell - im.height) // 2
        canvas.paste(im, (x, y))
        d.text((c * cell + 4, r * (cell + 18) + 3), str(i), fill="black")
    canvas.save(out, quality=88)
    return out, len(ok)
