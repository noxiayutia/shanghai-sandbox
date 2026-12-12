# -*- coding: utf-8 -*-
import sys, os, json, re
sys.path.insert(0, r"D:/shanghai-sandbox/tools")
import commons

CATS = {
    "pearl": ["Oriental Pearl Tower", "Oriental Pearl Tower at night"],
    "jinmao": ["Jin Mao Tower"],
    "swfc": ["Shanghai World Financial Center"],
    "tower": ["Shanghai Tower"],
    "skyline": ["Lujiazui", "Pudong skyline", "Skylines of Shanghai", "Huangpu River"],
}


def clean(c):
    return not re.search(r"(ticket|stub|map|logo|diagram|interior|inside|lobby|elevator|hotel room|floor)",
                         c["title"], re.I)


pool = {}
for key, cats in CATS.items():
    seen, items = set(), []
    for cat in cats:
        for attempt in range(3):
            try:
                r = commons.category(cat, 200)
                break
            except Exception as e:
                r = []
        for x in r:
            t = x["title"]
            if t in seen:
                continue
            seen.add(t)
            if not x.get("w") or not x.get("thumb"):
                continue
            if x["w"] < 1100:
                continue
            items.append(x)
    pool[key] = items
    print(key, len(items))

json.dump(pool, open(r"D:/shanghai-sandbox/tools/pool.json", "w", encoding="utf-8"),
          ensure_ascii=False, indent=1)
