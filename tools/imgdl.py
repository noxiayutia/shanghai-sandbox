# -*- coding: utf-8 -*-
"""缩略/成图下载：Wikimedia 现在只允许"列出的标准宽度"，逐级回退。"""
import os, re, sys, json, subprocess
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import commons

SIZES = [2560, 1920, 1600, 1280, 1024, 800, 640, 500, 320]


def thumb_urls(url, px):
    """返回按优先级排列的候选地址（先试目标宽度，再退化）。"""
    u = url.split("?")[0]
    out = []
    m = re.match(r"(.*/thumb/.*?)/(\d+)px-([^/]+)$", u)
    if m:
        base, name = m.group(1), m.group(3)
        order = [px] + [s for s in SIZES if s != px]
        for s in order:
            out.append(f"{base}/{s}px-{name}")
        out.append(u)
        return out
    parts = u.split("/wikipedia/commons/")
    if len(parts) == 2:
        name = parts[1]
        base = f"{parts[0]}/wikipedia/commons/thumb/{name}"
        for s in [px] + [x for x in SIZES if x != px]:
            out.append(f"{base}/{s}px-{os.path.basename(name)}")
        out.append(u)
        return out
    return [u]


def fetch(url, dest, px=1280, order=None):
    """下载到 dest，返回 (ok, 实际使用的地址)。"""
    cands = thumb_urls(url, px)
    if order:
        cands = [c for c in cands if any(f"/{o}px-" in c for o in order)] or cands
    for cand in cands:
        try:
            commons.download(cand, dest, timeout=25, tries=1)
            return True, cand
        except Exception:
            continue
    return False, None
