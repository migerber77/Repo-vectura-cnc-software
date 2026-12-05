#!/usr/bin/env python3
"""Software-Update für Vectura CNC Software: ZIP einspielen, prüfen, sichern, zurückrollen.

Geschützt werden config.json, data/ (Benutzer, Aufträge, Protokoll) und fonts/.
Ohne laufenden Server: python3 updater.py rollback [BACKUP.zip] | list | apply DATEI.zip
"""
import io
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import zipfile
from pathlib import Path

APP_DIR = Path(__file__).resolve().parent
KEEP = ("config.json", "data", "fonts")          # wird nie überschrieben oder gesichert
MAX_UNPACKED = 100 * 1024 * 1024
MAX_ENTRIES = 2000
KEEP_BACKUPS = 5
CHECK_IMPORTS = "import sys; sys.path.insert(0, '.'); import server, auth, camera, grbl, cam, shapes, gcode_utils, updater"


class UpdateError(Exception):
    pass


def current_version(app_dir=APP_DIR):
    try:
        return (Path(app_dir) / "version.txt").read_text("utf-8").strip()[:40] or "?"
    except OSError:
        return "?"


def _skip(rel):
    parts = Path(rel).parts
    return (not parts or parts[0] in KEEP or "__pycache__" in parts or rel.endswith(".pyc"))


def _read_zip(data):
    """Prüft das ZIP und gibt (ZipFile, Wurzelpfad, Version) zurück."""
    try:
        zf = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile:
        raise UpdateError("Das ist keine gültige ZIP-Datei.")
    infos = zf.infolist()
    if len(infos) > MAX_ENTRIES or sum(i.file_size for i in infos) > MAX_UNPACKED:
        raise UpdateError("Das ZIP ist unerwartet gross.")
    for i in infos:
        n = i.filename
        if n.startswith("/") or "\\" in n or ".." in Path(n).parts:
            raise UpdateError("Unsicherer Pfad im ZIP: %s" % n)
    roots = [Path(i.filename).parent.as_posix() for i in infos if Path(i.filename).name == "server.py"]
    roots = [r for r in roots if len(Path(r).parts) <= 1]
    if not roots:
        raise UpdateError("Im ZIP fehlt server.py. Das ist kein Vectura CNC Software-Paket.")
    root = "" if roots[0] == "." else roots[0] + "/"
    names = {i.filename for i in infos}
    for need in ("web/index.html", "web/app.js", "auth.py", "grbl.py"):
        if root + need not in names:
            raise UpdateError("Im ZIP fehlt %s. Paket unvollständig." % need)
    try:
        ver = zf.read(root + "version.txt").decode().strip()[:40] or "?"
    except KeyError:
        ver = "?"
    return zf, root, ver


def peek_version(data):
    return _read_zip(data)[2]


def _backup_dir(app_dir, data_dir):
    d = Path(data_dir) / "backup"
    d.mkdir(parents=True, exist_ok=True)
    return d


def list_backups(data_dir):
    d = Path(data_dir) / "backup"
    if not d.is_dir():
        return []
    return [{"name": p.name, "size": p.stat().st_size, "mtime": int(p.stat().st_mtime)}
            for p in sorted(d.glob("backup-*.zip"), key=lambda q: q.stat().st_mtime, reverse=True)]


def make_backup(app_dir, data_dir):
    app_dir = Path(app_dir)
    out = _backup_dir(app_dir, data_dir) / ("backup-%s-%s.zip" % (
        re.sub(r"[^\w.\-]", "_", current_version(app_dir)), time.strftime("%Y%m%d-%H%M%S")))
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for p in sorted(app_dir.rglob("*")):
            rel = p.relative_to(app_dir).as_posix()
            if p.is_file() and not _skip(rel):
                z.write(p, "cnc-station/" + rel)
    old = sorted(out.parent.glob("backup-*.zip"), key=lambda q: q.stat().st_mtime, reverse=True)
    for p in old[KEEP_BACKUPS:]:
        p.unlink()
    return out.name


def apply_zip(data, app_dir=APP_DIR, data_dir=None):
    """Spielt ein Update ein. Gibt {old, new, backup, files} zurück. Wirft UpdateError."""
    app_dir = Path(app_dir)
    data_dir = Path(data_dir) if data_dir else app_dir / "data"
    zf, root, new_ver = _read_zip(data)
    tmp = Path(tempfile.mkdtemp(prefix="cncupd-"))
    try:
        stage = tmp / "new"
        files = []
        for i in zf.infolist():
            if i.is_dir() or not i.filename.startswith(root):
                continue
            rel = i.filename[len(root):]
            if Path(rel).parts[:1] == ("fonts",) and not (app_dir / rel).exists() and ".." not in rel:
                pass                                       # neue Schriften werden ergänzt, vorhandene nie überschrieben
            elif _skip(rel):
                continue
            dst = stage / rel
            dst.parent.mkdir(parents=True, exist_ok=True)
            dst.write_bytes(zf.read(i))
            if (i.external_attr >> 16) & 0o111:
                dst.chmod(0o755)
            files.append(rel)
        for rel in files:                                  # Syntax prüfen
            if rel.endswith(".py"):
                try:
                    compile((stage / rel).read_text("utf-8"), rel, "exec")
                except SyntaxError as e:
                    raise UpdateError("Syntaxfehler in %s, Zeile %s. Update abgebrochen, nichts geändert." % (rel, e.lineno))
        # Importtest in frischem Prozess: fängt fehlende Module u. ä. ab
        env = dict(os.environ, PYTHONDONTWRITEBYTECODE="1")
        try:
            r = subprocess.run([sys.executable, "-c", CHECK_IMPORTS], cwd=stage, env=env, capture_output=True,
                               text=True, timeout=90)
        except subprocess.TimeoutExpired:
            raise UpdateError("Importtest dauerte zu lange. Update abgebrochen.")
        if r.returncode != 0:
            last = (r.stderr.strip().splitlines() or ["unbekannt"])[-1][:200]
            raise UpdateError("Die neue Version startet nicht (%s). Update abgebrochen, nichts geändert." % last)
        backup = make_backup(app_dir, data_dir)
        for rel in files:                                  # atomar ersetzen
            dst = app_dir / rel
            dst.parent.mkdir(parents=True, exist_ok=True)
            part = dst.with_name(dst.name + ".new")
            shutil.copyfile(stage / rel, part)
            shutil.copymode(stage / rel, part)
            os.replace(part, dst)
        return {"old": _old_version(backup), "new": new_ver,
                "backup": backup, "files": len(files)}
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def _old_version(backup_name):
    m = re.match(r"backup-(.+)-\d{8}-\d{6}\.zip$", backup_name)
    return m.group(1) if m else "?"


def restart():
    """Startet den Prozess neu (gleiche Argumente)."""
    sys.stdout.flush()
    os.execv(sys.executable, [sys.executable] + sys.argv)


if __name__ == "__main__":
    a = sys.argv[1:]
    dd = APP_DIR / "data"
    try:
        if a[:1] == ["list"]:
            for b in list_backups(dd):
                print(b["name"])
        elif a[:1] == ["rollback"]:
            bl = list_backups(dd)
            name = a[1] if len(a) > 1 else (bl[0]["name"] if bl else None)
            if not name:
                sys.exit("Keine Sicherung vorhanden.")
            res = apply_zip((dd / "backup" / os.path.basename(name)).read_bytes(), APP_DIR, dd)
            print("Zurückgerollt auf Version %s. Dienst neu starten: sudo systemctl restart cnc-station" % res["new"])
        elif a[:1] == ["apply"] and len(a) == 2:
            res = apply_zip(Path(a[1]).read_bytes(), APP_DIR, dd)
            print("Version %s eingespielt (vorher %s). Dienst neu starten: sudo systemctl restart cnc-station" % (res["new"], res["old"]))
        else:
            sys.exit(__doc__)
    except UpdateError as e:
        sys.exit("Fehler: %s" % e)
