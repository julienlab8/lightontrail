#!/usr/bin/env python3
"""Prépare les données de la section « Carte & profil » à partir des GPX.

Entrées :
  - assets/gpx/*.gpx        la trace de chaque parcours (export OpenRunner)
  - tools/parcours.json     les points clés de chaque parcours (nom, km, type)
Sortie :
  - assets/data/routes.js   tracé allégé + profil + points clés, lus par
                            assets/js/parcours.js

Distances et altitudes viennent du GPX : rien n'est saisi à la main. Relancer
ce script après toute modification d'un GPX ou de tools/parcours.json :
    python3 tools/build_routes.py
"""
import json, math, re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STEP = 25        # pas du profil, en mètres
TOL = 2.0        # tolérance d'allègement du tracé affiché, en mètres
SNAP = 200       # un sommet est calé sur le point le plus haut à +/- SNAP mètres

def hav(a, b):
    R = 6371000; p1, p2 = math.radians(a[0]), math.radians(b[0]); dl = math.radians(b[1] - a[1])
    h = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * R * math.asin(math.sqrt(h))

def simplify(pts, tol):
    """Douglas-Peucker sur des points (x, y) en mètres."""
    keep = [False] * len(pts); keep[0] = keep[-1] = True; stack = [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop(); (x1, y1), (x2, y2) = pts[a], pts[b]; dx, dy = x2 - x1, y2 - y1; n = math.hypot(dx, dy)
        best, bi = 0, None
        for i in range(a + 1, b):
            d = abs(dy * (pts[i][0] - x1) - dx * (pts[i][1] - y1)) / n if n else math.hypot(pts[i][0] - x1, pts[i][1] - y1)
            if d > best: best, bi = d, i
        if bi is not None and best > tol:
            keep[bi] = True; stack += [(a, bi), (bi, b)]
    return [i for i, k in enumerate(keep) if k]

def encode(pts):
    out = []; pl = pg = 0
    for la, lo in pts:
        a, g = round(la * 1e5), round(lo * 1e5)
        for v in (a - pl, g - pg):
            v = ~(v << 1) if v < 0 else v << 1
            while v >= 0x20: out.append(chr((0x20 | (v & 0x1f)) + 63)); v >>= 5
            out.append(chr(v + 63))
        pl, pg = a, g
    return "".join(out)

def fr(n, d=1):
    return ("%.*f" % (d, n)).replace(".", ",")

conf = json.loads((ROOT / "tools/parcours.json").read_text(encoding="utf-8"))
js = {}
for key, r in conf.items():
    if key.startswith("_"): continue
    txt = (ROOT / r["gpx"]).read_text(encoding="utf-8")
    trk = [(float(a), float(b), float(e)) for a, b, e in
           re.findall(r'<trkpt lat="([\d.\-]+)" lon="([\d.\-]+)">\s*<ele>([\d.\-]+)</ele>', txt)]
    pts = [(p[0], p[1]) for p in trk]; ele = [p[2] for p in trk]
    cum = [0.0]
    for i in range(1, len(pts)): cum.append(cum[-1] + hav(pts[i - 1], pts[i]))
    total = cum[-1]

    def idx(d):
        lo, hi = 0, len(cum) - 1
        while lo < hi:
            m = (lo + hi) // 2
            if cum[m] < d: lo = m + 1
            else: hi = m
        return lo
    def alt(d):
        j = idx(d)
        if j == 0: return ele[0]
        span = cum[j] - cum[j - 1]; t = (d - cum[j - 1]) / span if span else 0
        return ele[j - 1] + (ele[j] - ele[j - 1]) * t
    def pos(d):
        j = idx(d)
        if j == 0: return pts[0]
        span = cum[j] - cum[j - 1]; t = (d - cum[j - 1]) / span if span else 0
        return (pts[j - 1][0] + (pts[j][0] - pts[j - 1][0]) * t, pts[j - 1][1] + (pts[j][1] - pts[j - 1][1]) * t)

    # profil : altitude du GPX tous les STEP mètres
    n = int(total // STEP) + 1
    el = [round(alt(min(i * STEP, total))) for i in range(n)]
    if n * STEP - STEP < total: el.append(round(ele[-1]))

    # tracé allégé pour l'affichage
    lat0 = math.radians(sum(p[0] for p in pts) / len(pts))
    xy = [(math.radians(p[1]) * 6371000 * math.cos(lat0), math.radians(p[0]) * 6371000) for p in pts]
    keep = simplify(xy, TOL)

    out = []
    for p in sorted(r["points"], key=lambda p: p["km"]):
        d = p["km"] * 1000
        if not 0 <= d <= total: raise SystemExit("%s : km %s hors du parcours (%.1f km)" % (key, p["km"], total / 1000))
        if p["type"] == "sommet":
            cand = [i for i in range(len(cum)) if abs(cum[i] - d) <= SNAP]
            if cand: d = cum[max(cand, key=lambda i: ele[i])]
        ll = pos(d)
        item = {"t": p["type"], "km": round(d / 1000, 1), "alt": round(alt(d)), "ll": [round(ll[0], 5), round(ll[1], 5)]}
        if p.get("nom"): item["n"] = p["nom"]
        if p.get("lieu"): item["l"] = p["lieu"]
        for lg in ("en", "de"):
            if p.get("nom_" + lg): item["n_" + lg] = p["nom_" + lg]
        out.append(item)

    js[key] = {"km": round(total / 1000, 2), "line": encode([pts[i] for i in keep]), "el": el, "step": STEP, "pts": out}
    print("%s KM : %s km, %d points GPX (%d affichés), altitude %d à %d m" % (key, fr(total / 1000, 2), len(pts), len(keep), min(ele), max(ele)))
    for i, p in enumerate(out, 1):
        print("   %2d. %-7s km %5s  %4d m  %s" % (i, p["t"], fr(p["km"]), p["alt"], p.get("n") or p.get("l") or ""))

(ROOT / "assets/data").mkdir(parents=True, exist_ok=True)
(ROOT / "assets/data/routes.js").write_text(
    "/* Généré par tools/build_routes.py à partir des GPX : ne pas modifier à la main. */\nwindow.LOT_ROUTES=" +
    json.dumps(js, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
print("assets/data/routes.js : %.1f ko" % ((ROOT / "assets/data/routes.js").stat().st_size / 1024))
