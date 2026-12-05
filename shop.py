"""Werkzeugbibliothek, Betriebsstunden und Wartungsplan (data/shop.json)."""
import json
import os
import threading
import time
import uuid

DEFAULT_TOOLS = [
    {"name": "Gravierstichel 30°", "type": "vbit", "dia": 0.3, "feed": 300, "plunge": 100, "spindle": 10000,
     "pass_depth": 0.15, "stepover": 40, "notes": ""},
    {"name": "Fräser 1 mm", "type": "flat", "dia": 1.0, "feed": 400, "plunge": 120, "spindle": 10000,
     "pass_depth": 0.3, "stepover": 40, "notes": ""},
    {"name": "Fräser 3.175 mm", "type": "flat", "dia": 3.175, "feed": 600, "plunge": 150, "spindle": 10000,
     "pass_depth": 0.6, "stepover": 40, "notes": ""},
]
DEFAULT_MAINT = [
    {"name": "Spindel/Führungen reinigen und schmieren", "every_h": 20},
    {"name": "Spannzange und Spindelaufnahme prüfen", "every_h": 50},
    {"name": "Riemen/Spindel-Kupplung und Schrauben nachziehen", "every_h": 100},
]
TOOL_TYPES = ("flat", "single", "upcut", "downcut", "comp", "corn", "ball", "bull", "vbit", "engr", "chamfer", "drill", "face", "laser")
TOOL_KEYS = ("name", "type", "dia", "angle", "flutes", "feed", "plunge", "spindle", "pass_depth", "stepover", "notes")


def wear(t):
    """Verschleiss eines Werkzeugs in %: Betriebsstunden und Schnittweg gegen die eingestellten Grenzen."""
    parts = []
    if t.get("limit_h", 0) > 0:
        parts.append(t.get("hours", 0.0) / t["limit_h"])
    if t.get("limit_m", 0) > 0:
        parts.append(t.get("cut_m", 0.0) / t["limit_m"])
    if not parts:
        return {"pct": 0, "level": "none"}
    pct = int(round(max(parts) * 100))
    return {"pct": pct, "level": "over" if pct >= 100 else ("warn" if pct >= 80 else "ok")}


def _num(v, lo, hi, default):
    try:
        v = float(v)
    except (TypeError, ValueError):
        return default
    return max(lo, min(hi, v))


class Shop:
    def __init__(self, path):
        self.path = path
        self.lock = threading.Lock()
        self.d = {"tools": [], "active_tool": "", "total_h": 0.0, "jobs": 0, "jobs_done": 0, "maint": [], "log": []}
        try:
            with open(path, encoding="utf-8") as f:
                self.d.update(json.load(f))
        except (OSError, ValueError):
            for t in DEFAULT_TOOLS:
                self.d["tools"].append(dict(t, id=uuid.uuid4().hex[:8], hours=0.0))
            for m in DEFAULT_MAINT:
                self.d["maint"].append(dict(m, id=uuid.uuid4().hex[:8], last_h=0.0))
            self.save()

    def save(self):
        tmp = self.path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(self.d, f, ensure_ascii=False, indent=1)
        os.replace(tmp, self.path)

    # ------------------------------------------------------------ Ansicht
    def view(self):
        d = json.loads(json.dumps(self.d))
        for m in d["maint"]:
            m["due_in"] = round(m["every_h"] - (d["total_h"] - m["last_h"]), 2)
            m["due"] = m["due_in"] <= 0
        d["total_h"] = round(d["total_h"], 3)
        for t in d["tools"]:
            t["cut_m"] = round(t.get("cut_m", 0.0), 2)
            t["wear"] = wear(t)
        return d

    def due(self):
        return [m for m in self.view()["maint"] if m["due"]]

    # ---------------------------------------------------------- Werkzeuge
    def save_tool(self, t):
        with self.lock:
            name = str(t.get("name", "")).strip()[:60]
            if not name:
                raise ValueError("Name fehlt")
            ttype = t.get("type") if t.get("type") in TOOL_TYPES else "flat"
            new = {"name": name, "type": ttype, "dia": _num(t.get("dia"), 0.01, 50, 1.0), "angle": _num(t.get("angle"), 0, 180, 0), "flutes": int(_num(t.get("flutes"), 0, 8, 0)),
                   "feed": _num(t.get("feed"), 1, 20000, 300), "plunge": _num(t.get("plunge"), 1, 20000, 100),
                   "spindle": _num(t.get("spindle"), 0, 100000, 10000), "pass_depth": _num(t.get("pass_depth"), 0.01, 100, 0.3),
                   "stepover": _num(t.get("stepover"), 5, 100, 40), "notes": str(t.get("notes", ""))[:200],
                   "limit_h": _num(t.get("limit_h"), 0, 100000, 0), "limit_m": _num(t.get("limit_m"), 0, 10000000, 0)}
            tid = str(t.get("id", ""))
            for x in self.d["tools"]:
                if x["id"] == tid:
                    x.update(new)
                    self.save()
                    return x
            new["id"] = uuid.uuid4().hex[:8]
            new["hours"] = 0.0
            self.d["tools"].append(new)
            if len(self.d["tools"]) > 200:
                raise ValueError("Zu viele Werkzeuge")
            self.save()
            return new

    def delete_tool(self, tid):
        with self.lock:
            self.d["tools"] = [t for t in self.d["tools"] if t["id"] != tid]
            if self.d["active_tool"] == tid:
                self.d["active_tool"] = ""
            self.save()

    def set_active(self, tid):
        with self.lock:
            if tid and not any(t["id"] == tid for t in self.d["tools"]):
                raise ValueError("Unbekanntes Werkzeug")
            self.d["active_tool"] = tid
            self.save()

    def reset_tool_hours(self, tid):
        with self.lock:
            for t in self.d["tools"]:
                if t["id"] == tid:
                    t["hours"] = 0.0
                    t["cut_m"] = 0.0
            self.save()

    # ------------------------------------------------------------ Stunden
    def add_job(self, name, seconds, state, user="", length_mm=0.0, frac=1.0):
        """Nach Auftragsende: Laufzeit und Schnittweg buchen (auch bei Abbruch, dann anteilig).
        Gibt eine Warnung zurück, wenn das aktive Werkzeug die Standzeit erreicht hat."""
        with self.lock:
            alert = ""
            h = max(0.0, float(seconds)) / 3600.0
            self.d["total_h"] += h
            self.d["jobs"] += 1
            if state == "done":
                self.d["jobs_done"] += 1
            for t in self.d["tools"]:
                if t["id"] == self.d["active_tool"]:
                    before = wear(t)["level"]
                    t["hours"] = round(t.get("hours", 0.0) + h, 4)
                    t["cut_m"] = round(t.get("cut_m", 0.0) + max(0.0, float(length_mm)) * max(0.0, min(1.0, float(frac))) / 1000.0, 4)
                    w = wear(t)
                    if w["level"] != before and w["level"] in ("warn", "over"):
                        alert = "Werkzeug «%s»: %s (%d %% der Standzeit)." % (t["name"], "Standzeit erreicht – bitte wechseln" if w["level"] == "over" else "bald verbraucht", w["pct"])
            self.d["log"].append({"t": int(time.time()), "name": name, "min": round(seconds / 60.0, 1), "state": state,
                                  "tool": self.tool_name(self.d["active_tool"]), "user": user})
            self.d["log"] = self.d["log"][-40:]
            self.save()
            return alert

    def tool_name(self, tid):
        for t in self.d["tools"]:
            if t["id"] == tid:
                return t["name"]
        return ""

    # ------------------------------------------------------------ Wartung
    def add_maint(self, name, every_h):
        with self.lock:
            name = str(name).strip()[:80]
            if not name:
                raise ValueError("Name fehlt")
            m = {"id": uuid.uuid4().hex[:8], "name": name, "every_h": _num(every_h, 0.5, 100000, 50),
                 "last_h": self.d["total_h"]}
            self.d["maint"].append(m)
            self.save()
            return m

    def maint_done(self, mid):
        with self.lock:
            for m in self.d["maint"]:
                if m["id"] == mid:
                    m["last_h"] = self.d["total_h"]
            self.save()

    def delete_maint(self, mid):
        with self.lock:
            self.d["maint"] = [m for m in self.d["maint"] if m["id"] != mid]
            self.save()
