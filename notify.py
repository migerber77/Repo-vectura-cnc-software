"""Meldungen: ntfy/Push-URL, Webhook und E-Mail (nur Standardbibliothek). Läuft in eigenen Threads."""
import json
import smtplib
import ssl
import threading
import urllib.request
from email.message import EmailMessage
from email.header import Header

EVENTS = {"done": "Auftrag fertig", "error": "Auftrag abgebrochen/Fehler", "alarm": "Alarm der Maschine",
          "estop": "NOT-HALT ausgelöst", "maint": "Wartung fällig"}
DEFAULT = {"enabled": False, "events": {"done": True, "error": True, "alarm": True, "estop": True, "maint": True},
           "ntfy_url": "", "webhook_url": "",
           "smtp": {"host": "", "port": 587, "security": "starttls", "user": "", "password": "", "from": "", "to": ""}}


def public(cfg):
    c = json.loads(json.dumps(cfg))
    if c.get("smtp", {}).get("password"):
        c["smtp"]["password"] = "********"
    return c


def merge(old, new):
    out = json.loads(json.dumps(old))
    for k, v in new.items():
        if k == "smtp" and isinstance(v, dict):
            s = out.setdefault("smtp", {})
            for kk, vv in v.items():
                if kk == "password" and vv == "********":
                    continue
                s[kk] = vv
        elif k == "events" and isinstance(v, dict):
            out.setdefault("events", {}).update({a: bool(b) for a, b in v.items() if a in EVENTS})
        elif k in ("enabled",):
            out[k] = bool(v)
        elif k in ("ntfy_url", "webhook_url"):
            out[k] = str(v).strip()[:300]
    return out


def _post(url, data, headers):
    req = urllib.request.Request(url, data=data, headers=headers, method="POST")
    with urllib.request.urlopen(req, timeout=10) as r:
        r.read(200)


def _mail(s, title, text):
    if not (s.get("host") and s.get("to")):
        raise ValueError("SMTP-Server und Empfänger fehlen")
    msg = EmailMessage()
    msg["Subject"] = str(Header(title, "utf-8"))
    msg["From"] = s.get("from") or s.get("user") or "cnc-station@localhost"
    msg["To"] = s["to"]
    msg.set_content(text)
    port = int(s.get("port") or 587)
    sec = s.get("security", "starttls")
    if sec == "ssl":
        srv = smtplib.SMTP_SSL(s["host"], port, timeout=15, context=ssl.create_default_context())
    else:
        srv = smtplib.SMTP(s["host"], port, timeout=15)
    try:
        if sec == "starttls":
            srv.starttls(context=ssl.create_default_context())
        if s.get("user"):
            srv.login(s["user"], s.get("password", ""))
        srv.send_message(msg)
    finally:
        try:
            srv.quit()
        except Exception:
            pass


def send_now(cfg, title, text):
    """Synchron senden. Gibt Liste (Kanal, Fehler oder None) zurück."""
    res = []
    if cfg.get("ntfy_url"):
        try:
            _post(cfg["ntfy_url"], text.encode("utf-8"), {"Title": title.encode("utf-8").decode("latin-1", "ignore") or "Vectura CNC Software",
                                                          "Content-Type": "text/plain; charset=utf-8"})
            res.append(("Push", None))
        except Exception as e:
            res.append(("Push", str(e)))
    if cfg.get("webhook_url"):
        try:
            _post(cfg["webhook_url"], json.dumps({"title": title, "text": text}).encode("utf-8"),
                  {"Content-Type": "application/json"})
            res.append(("Webhook", None))
        except Exception as e:
            res.append(("Webhook", str(e)))
    if cfg.get("smtp", {}).get("host"):
        try:
            _mail(cfg["smtp"], title, text)
            res.append(("E-Mail", None))
        except Exception as e:
            res.append(("E-Mail", str(e)))
    return res


def fire(cfg, event, text, log=None):
    """Asynchron (Thread) melden, wenn aktiviert und das Ereignis gewählt ist."""
    if not cfg.get("enabled") or not cfg.get("events", {}).get(event):
        return

    def run():
        for ch, err in send_now(cfg, "Vectura CNC Software: " + EVENTS.get(event, event), text):
            if err and log:
                log("Meldung (%s) fehlgeschlagen: %s" % (ch, err))
    threading.Thread(target=run, daemon=True).start()
