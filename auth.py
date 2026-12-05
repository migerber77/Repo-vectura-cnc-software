"""Benutzerverwaltung: Konten, Rollen, signierte Sitzungs-Cookies, Login-Sperre, Protokoll.

Rollen:
  viewer    nur ansehen (Status, Vorschau, Kamera)
  operator  bedienen (Verfahren, Aufträge, CAM, Dateien, Konsole ohne $-Einstellungen)
  admin     alles, inkl. GRBL-Einstellungen, Maschinenprofil, Kamera und Benutzer
"""
import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import threading
import time
from pathlib import Path

ROLES = ("viewer", "operator", "admin")
RANK = {r: i for i, r in enumerate(ROLES)}
NAME_RE = re.compile(r"^[\w.\-]{2,32}$", re.UNICODE)
MIN_PW = 8
COOKIE = "cncs"


class AuthError(Exception):
    pass


def _hash(pw, salt, algo):
    if algo == "scrypt":
        return hashlib.scrypt(pw.encode(), salt=salt, n=2 ** 14, r=8, p=1, dklen=32)
    return hashlib.pbkdf2_hmac("sha256", pw.encode(), salt, 300_000, 32)


def _new_hash(pw):
    salt = os.urandom(16)
    try:
        algo = "scrypt"
        h = _hash(pw, salt, algo)
    except (AttributeError, ValueError, MemoryError):
        algo = "pbkdf2"
        h = _hash(pw, salt, algo)
    return {"algo": algo, "salt": salt.hex(), "hash": h.hex()}


class Users:
    def __init__(self, data_dir):
        self.dir = Path(data_dir)
        self.dir.mkdir(parents=True, exist_ok=True)
        self.path = self.dir / "users.json"
        self.lock = threading.Lock()
        self.users = {}
        if self.path.exists():
            try:
                self.users = json.loads(self.path.read_text("utf-8")).get("users", {})
            except Exception:
                raise RuntimeError("users.json ist beschädigt: " + str(self.path))
        kp = self.dir / "secret.key"
        if kp.exists() and len(kp.read_bytes()) >= 32:
            self.secret = kp.read_bytes()
        else:
            self.secret = secrets.token_bytes(32)
            self._write(kp, self.secret)

    @staticmethod
    def _write(path, data):
        if isinstance(data, str):
            data = data.encode()
        tmp = str(path) + ".tmp"
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "wb") as f:
            f.write(data)
        os.replace(tmp, path)

    def _save(self):
        self._write(self.path, json.dumps({"users": self.users}, indent=1, ensure_ascii=False))

    @property
    def empty(self):
        return not self.users

    def get(self, name):
        u = self.users.get((name or "").lower())
        return dict(u) if u else None

    def public(self):
        return [{"name": u["name"], "role": u["role"], "created": u.get("created", 0)}
                for u in sorted(self.users.values(), key=lambda x: x["name"].lower())]

    def admins(self):
        return [u for u in self.users.values() if u["role"] == "admin"]

    @staticmethod
    def check_name(name):
        name = (name or "").strip()
        if not NAME_RE.match(name):
            raise AuthError("Benutzername: 2 bis 32 Zeichen (Buchstaben, Ziffern, . _ -)")
        return name

    @staticmethod
    def check_pw(pw):
        if not isinstance(pw, str) or len(pw) < MIN_PW:
            raise AuthError("Das Passwort braucht mindestens %d Zeichen" % MIN_PW)
        if len(pw) > 200:
            raise AuthError("Passwort zu lang")

    def create(self, name, password, role):
        name = self.check_name(name)
        self.check_pw(password)
        if role not in ROLES:
            raise AuthError("Ungültige Rolle")
        with self.lock:
            if name.lower() in self.users:
                raise AuthError("Benutzer existiert bereits")
            rec = {"name": name, "role": role, "ver": 1, "created": int(time.time())}
            rec.update(_new_hash(password))
            self.users[name.lower()] = rec
            self._save()

    def verify(self, name, password):
        u = self.users.get((name or "").strip().lower())
        if not u:
            _new_hash(password or "x")      # gleiche Rechenzeit, damit Namen nicht erratbar sind
            return None
        h = _hash(password or "", bytes.fromhex(u["salt"]), u["algo"])
        return dict(u) if hmac.compare_digest(h.hex(), u["hash"]) else None

    def set_password(self, name, password):
        self.check_pw(password)
        with self.lock:
            u = self.users.get(name.lower())
            if not u:
                raise AuthError("Benutzer nicht gefunden")
            u.update(_new_hash(password))
            u["ver"] = u.get("ver", 1) + 1     # macht alte Sitzungen ungültig
            self._save()

    def set_role(self, name, role):
        if role not in ROLES:
            raise AuthError("Ungültige Rolle")
        with self.lock:
            u = self.users.get(name.lower())
            if not u:
                raise AuthError("Benutzer nicht gefunden")
            if u["role"] == "admin" and role != "admin" and len(self.admins()) <= 1:
                raise AuthError("Es muss mindestens ein Admin übrig bleiben")
            u["role"] = role
            self._save()

    def delete(self, name):
        with self.lock:
            u = self.users.get(name.lower())
            if not u:
                raise AuthError("Benutzer nicht gefunden")
            if u["role"] == "admin" and len(self.admins()) <= 1:
                raise AuthError("Der letzte Admin kann nicht gelöscht werden")
            del self.users[name.lower()]
            self._save()

    # ------------------------------------------------------------ Sitzungen
    def make_token(self, user, remember=False):
        exp = int(time.time()) + (30 * 86400 if remember else 12 * 3600)
        payload = base64.urlsafe_b64encode(json.dumps(
            {"u": user["name"], "v": user.get("ver", 1), "e": exp}).encode()).decode().rstrip("=")
        sig = hmac.new(self.secret, payload.encode(), hashlib.sha256).hexdigest()
        return payload + "." + sig, (30 * 86400 if remember else None)

    def user_from_token(self, token):
        try:
            payload, sig = token.rsplit(".", 1)
            good = hmac.new(self.secret, payload.encode(), hashlib.sha256).hexdigest()
            if not hmac.compare_digest(sig, good):
                return None
            data = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
            if data["e"] < time.time():
                return None
            u = self.users.get(data["u"].lower())
            if not u or u.get("ver", 1) != data["v"]:
                return None
            return dict(u)
        except Exception:
            return None

    def from_headers(self, headers):
        ck = headers.get("cookie", "")
        for part in ck.split(";"):
            k, _, v = part.strip().partition("=")
            if k == COOKIE and v:
                return self.user_from_token(v)
        return None


class Limiter:
    """Sperrt eine IP nach zu vielen Fehlversuchen."""

    def __init__(self, max_fail=5, window=600, lock=300):
        self.max_fail, self.window, self.lock = max_fail, window, lock
        self.fails = {}
        self.locked = {}

    def check(self, ip):
        until = self.locked.get(ip, 0)
        if until > time.time():
            raise AuthError("Zu viele Fehlversuche. Bitte in %d Minuten erneut versuchen." % (int((until - time.time()) // 60) + 1))

    def fail(self, ip):
        now = time.time()
        lst = [t for t in self.fails.get(ip, []) if now - t < self.window] + [now]
        self.fails[ip] = lst
        if len(lst) >= self.max_fail:
            self.locked[ip] = now + self.lock
            self.fails[ip] = []

    def ok(self, ip):
        self.fails.pop(ip, None)
        self.locked.pop(ip, None)


class Audit:
    def __init__(self, data_dir):
        self.path = Path(data_dir) / "audit.log"

    def log(self, user, text):
        line = "%s\t%s\t%s\n" % (time.strftime("%Y-%m-%d %H:%M:%S"), user or "-", text.replace("\n", " ")[:300])
        try:
            with open(self.path, "a", encoding="utf-8") as f:
                f.write(line)
            if self.path.stat().st_size > 2_000_000:       # einfache Rotation
                os.replace(self.path, str(self.path) + ".1")
        except OSError:
            pass

    def tail(self, n=200):
        try:
            lines = self.path.read_text("utf-8").splitlines()[-n:]
        except OSError:
            return []
        out = []
        for ln in reversed(lines):
            p = ln.split("\t", 2)
            if len(p) == 3:
                out.append({"time": p[0], "user": p[1], "text": p[2]})
        return out
