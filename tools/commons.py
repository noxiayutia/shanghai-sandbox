# -*- coding: utf-8 -*-
"""Commons 辅助：用 curl 走系统证书库（schannel）访问，规避 python OpenSSL 被中间人代理打断的问题。"""
import json, subprocess, os, sys, time, urllib.parse

UA = "BundSandboxRef/1.0 (educational 3D modeling reference collection)"
API = "https://commons.wikimedia.org/w/api.php"


def _curl(url, timeout=90):
    cmd = ["curl", "-sS", "--ssl-no-revoke", "--max-time", str(timeout),
           "-A", UA, "-H", "Accept: application/json", url]
    p = subprocess.run(cmd, capture_output=True)
    if p.returncode != 0:
        raise RuntimeError(p.stderr.decode("utf-8", "replace")[:300])
    return p.stdout.decode("utf-8", "replace")


def api(**params):
    params.setdefault("format", "json")
    params.setdefault("formatversion", "2")
    q = "&".join(f"{k}={urllib.parse.quote(str(v), safe='')}" for k, v in params.items())
    return json.loads(_curl(f"{API}?{q}"))


def search(term, limit=40):
    """按关键词搜索文件，返回候选（含尺寸/许可/来源页/缩略地址）。"""
    d = api(action="query", generator="search", gsrsearch=f"filetype:bitmap {term}",
            gsrnamespace="6", gsrlimit=str(limit), prop="imageinfo",
            iiprop="url|size|extmetadata", iiurlwidth="2600")
    out = []
    for p in d.get("query", {}).get("pages", []):
        ii = (p.get("imageinfo") or [{}])[0]
        em = ii.get("extmetadata", {}) or {}
        out.append({
            "title": p["title"],
            "w": ii.get("width"), "h": ii.get("height"),
            "url": ii.get("url"),
            "thumb": ii.get("thumburl"),
            "page": ii.get("descriptionurl"),
            "artist": (em.get("Artist", {}) or {}).get("value", ""),
            "license": (em.get("LicenseShortName", {}) or {}).get("value", ""),
            "date": (em.get("DateTimeOriginal", {}) or {}).get("value", ""),
        })
    return out


def category(cat, limit=100):
    d = api(action="query", generator="categorymembers", gcmtitle=f"Category:{cat}",
            gcmtype="file", gcmlimit=str(limit), prop="imageinfo",
            iiprop="url|size|extmetadata", iiurlwidth="2600")
    out = []
    for p in d.get("query", {}).get("pages", []):
        ii = (p.get("imageinfo") or [{}])[0]
        em = ii.get("extmetadata", {}) or {}
        out.append({
            "title": p["title"], "w": ii.get("width"), "h": ii.get("height"),
            "url": ii.get("url"), "thumb": ii.get("thumburl"),
            "page": ii.get("descriptionurl"),
            "artist": (em.get("Artist", {}) or {}).get("value", ""),
            "license": (em.get("LicenseShortName", {}) or {}).get("value", ""),
            "date": (em.get("DateTimeOriginal", {}) or {}).get("value", ""),
        })
    return out


def download(url, dest, timeout=180, tries=4):
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    last = ""
    for _ in range(tries):
        cmd = ["curl", "-sS", "--ssl-no-revoke", "-L", "--max-time", str(timeout),
               "-A", UA, "-o", dest, url]
        p = subprocess.run(cmd, capture_output=True)
        if p.returncode == 0 and os.path.exists(dest) and os.path.getsize(dest) > 5000:
            with open(dest, "rb") as f:
                if f.read(2) == b"\xff\xd8" or f.read(4)[:4] in (b"\x89PNG", b"RIFF"):
                    return os.path.getsize(dest)
        last = (p.stderr.decode("utf-8", "replace") or "bad payload")[:200]
        time.sleep(0.6)
    raise RuntimeError(last)


if __name__ == "__main__":
    import pprint
    term = sys.argv[1] if len(sys.argv) > 1 else "Oriental Pearl Tower"
    for r in search(term, 20):
        print(f"{r['w']}x{r['h']:<5} {r['license'][:14]:16s} {r['title'][5:]}")
