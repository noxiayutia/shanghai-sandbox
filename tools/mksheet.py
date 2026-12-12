# -*- coding: utf-8 -*-
import sys, os, json, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import commons, imgdl
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageDraw

T = r"D:/shanghai-sandbox/tools"
UA = "BundSandboxRef/1.0"
TD = os.path.join(T, "thumbs")
os.makedirs(TD, exist_ok=True)


def turl(u, px=320):
    u = u.split("?")[0]
    m = re.match(r"(.*/thumb/.*?)/(\d+)px-([^/]+)$", u)
    if m:
        return f"{m.group(1)}/{px}px-{m.group(3)}"
    parts = u.split("/wikipedia/commons/")
    if len(parts) == 2:
        return f"{parts[0]}/wikipedia/commons/thumb/{parts[1]}/{px}px-{os.path.basename(parts[1])}"
    return u


def get(idx, url, prefix="t"):
    dest = os.path.join(TD, f"{prefix}{idx:03d}.jpg")
    if os.path.exists(dest) and os.path.getsize(dest) > 2000:
        return dest
    ok, _ = imgdl.fetch(url, dest, px=640, order=[640, 500, 800, 320])
    return dest if ok else None


def build(items, out, cols=6, cell=250, limit=36):
    prefix = os.path.basename(out).replace("sheet_", "").replace(".jpg", "")
    items = items[:limit]
    with ThreadPoolExecutor(max_workers=8) as ex:
        paths = list(ex.map(lambda a: get(a[0], a[1].get("thumb") or a[1]["url"], prefix), enumerate(items)))
    ok = [(i, p) for i, p in enumerate(paths) if p]
    rows = (len(ok) + cols - 1) // cols
    canvas = Image.new("RGB", (cols * cell, rows * (cell + 16)), "white")
    d = ImageDraw.Draw(canvas)
    for k, (i, p) in enumerate(ok):
        r, c = divmod(k, cols)
        try:
            im = Image.open(p).convert("RGB")
        except Exception:
            continue
        im.thumbnail((cell - 6, cell - 6))
        canvas.paste(im, (c * cell + (cell - im.width) // 2,
                          r * (cell + 16) + 16 + (cell - im.height) // 2))
        d.text((c * cell + 3, r * (cell + 16) + 2), str(i), fill="black")
    canvas.save(out, quality=85)
    return out, len(ok)


if __name__ == "__main__":
    pool = json.load(open(os.path.join(T, "pool.json"), encoding="utf-8"))
    for k in ["pearl", "jinmao", "swfc", "tower", "skyline"]:
        sel = pool[k][:36]
        p, c = build(sel, os.path.join(T, f"sheet_{k}.jpg"))
        json.dump(sel, open(os.path.join(T, f"sel_{k}.json"), "w", encoding="utf-8"),
                  ensure_ascii=False, indent=1)
        print(k, c, p, flush=True)
