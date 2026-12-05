"""USB-Webcam als MJPEG-Stream über ffmpeg (läuft nur, solange jemand zuschaut).

Fallback-Kette im Modus "auto":
  1. Kamera liefert MJPEG: Bilder werden unverändert durchgereicht (kaum CPU-Last).
     Das erste Bild wird mit Pillow geprüft, damit es auch im Browser sicher anzeigbar ist.
  2. Sonst/bei Fehler: ffmpeg wandelt selbst in MJPEG um.
Eigener Befehl (z. B. rpicam-vid für das Pi-Kameramodul): camera.command in config.json.
"""
import asyncio
import collections
import glob
import io
import shlex
import shutil
import time

SOI, EOI = b"\xff\xd8", b"\xff\xd9"


def list_devices():
    out = []
    for p in sorted(glob.glob("/dev/v4l/by-id/*-index0")):
        out.append(p)
    for p in sorted(glob.glob("/dev/video*")):
        if p not in out:
            out.append(p)
    return out


def split_frames(buf):
    """Zerlegt einen Puffer in komplette JPEGs. Gibt (Frames, Rest) zurück."""
    frames = []
    while True:
        s = buf.find(SOI)
        if s < 0:
            return frames, bytearray()
        if s > 0:
            del buf[:s]
        e = buf.find(EOI, 2)
        if e < 0:
            return frames, buf
        frames.append(bytes(buf[:e + 2]))
        del buf[:e + 2]


def jpeg_ok(data):
    try:
        from PIL import Image
        im = Image.open(io.BytesIO(data))
        im.load()
        return True
    except Exception:
        return False


class Camera:
    def __init__(self, get_cfg):
        self.get_cfg = get_cfg
        self.subs = set()
        self.latest = None
        self.latest_t = 0.0
        self.task = None
        self.proc = None
        self.error = ""
        self.mode = ""
        self.last_start = 0.0
        self.idle_since = 0.0
        self.stderr = collections.deque(maxlen=6)

    # ------------------------------------------------------------- Konfig
    def cfg(self):
        c = dict(enabled=True, device="auto", size="640x480", fps=15, format="auto", command="")
        c.update(self.get_cfg() or {})
        return c

    def device(self):
        d = self.cfg()["device"]
        if d in ("", "auto"):
            devs = list_devices()
            return devs[0] if devs else None
        return d

    def status(self):
        c = self.cfg()
        return {"enabled": bool(c["enabled"]), "running": bool(self.task and not self.task.done()),
                "viewers": len(self.subs), "device": self.device() or "", "mode": self.mode,
                "error": self.error, "ffmpeg": bool(shutil.which("ffmpeg")), "devices": list_devices()}

    def restart(self):
        """Nach Konfig-Änderung: laufenden Stream beenden, er startet bei Bedarf neu."""
        self.error = ""
        self.latest = None
        self.last_start = 0.0
        self._kill()

    # ------------------------------------------------------------ Zuschauer
    async def subscribe(self):
        q = asyncio.Queue(maxsize=2)
        self.subs.add(q)
        self.idle_since = 0.0
        if self.latest and time.time() - self.latest_t < 3:
            q.put_nowait(self.latest)
        self._ensure()
        return q

    def unsubscribe(self, q):
        self.subs.discard(q)
        if not self.subs:
            self.idle_since = time.time()

    def _ensure(self):
        if not self.cfg()["enabled"]:
            self.error = "Kamera ist ausgeschaltet"
            return
        if self.task and not self.task.done():
            return
        if self.error and time.time() - self.last_start < 8:
            return                    # nicht im Sekundentakt neu versuchen
        self.error = ""
        self.last_start = time.time()
        self.task = asyncio.get_running_loop().create_task(self._run())

    async def snapshot(self, timeout=6.0):
        q = await self.subscribe()
        try:
            return await asyncio.wait_for(q.get(), timeout)
        except asyncio.TimeoutError:
            return None
        finally:
            self.unsubscribe(q)

    # --------------------------------------------------------------- ffmpeg
    def _commands(self):
        c = self.cfg()
        if c["command"]:
            return [("custom", shlex.split(c["command"]))]
        dev = self.device()
        size, fps = str(c["size"]), str(int(c["fps"]))
        base = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin"]
        if dev == "test":
            return [("test", base + ["-f", "lavfi", "-i", "testsrc=size=%s:rate=%s" % (size, fps),
                                     "-f", "mjpeg", "-q:v", "7", "-"])]
        if not dev:
            return []
        v4l = ["-f", "v4l2", "-framerate", fps, "-video_size", size]
        copy = base + v4l[:2] + ["-input_format", "mjpeg"] + v4l[2:] + ["-i", dev, "-c:v", "copy", "-f", "mjpeg", "-"]
        enc = base + v4l + ["-i", dev, "-q:v", "7", "-f", "mjpeg", "-"]
        fmt = c["format"]
        if fmt == "mjpeg":
            return [("copy", copy)]
        if fmt == "yuyv":
            return [("encode", enc)]
        return [("copy", copy), ("encode", enc)]

    async def _run(self):
        cmds = self._commands()
        if not cmds:
            self.error = "Keine Kamera gefunden (/dev/video*). USB-Kamera angesteckt?"
            return
        if cmds[0][0] != "custom" and not shutil.which("ffmpeg"):
            self.error = "ffmpeg ist nicht installiert (sudo apt install ffmpeg)"
            return
        for mode, cmd in cmds:
            self.mode = mode
            self.stderr.clear()
            try:
                self.proc = await asyncio.create_subprocess_exec(
                    *cmd, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
            except OSError as e:
                self.error = "Kamera-Programm lässt sich nicht starten: %s" % e
                return
            err_task = asyncio.create_task(self._read_err(self.proc))
            ok = await self._pump(self.proc, validate=(mode == "copy"))
            self._kill()
            err_task.cancel()
            if ok:
                self.mode = ""
                return            # regulär beendet (keine Zuschauer mehr)
            self.error = (self.stderr[-1] if self.stderr else "Kein Bild von der Kamera")[:200]
        self.mode = ""

    async def _read_err(self, proc):
        try:
            while True:
                line = await proc.stderr.readline()
                if not line:
                    return
                self.stderr.append(line.decode("utf-8", "replace").strip())
        except asyncio.CancelledError:
            pass

    async def _pump(self, proc, validate):
        """True = sauber beendet, False = Fehler (kein/ungültiges Bild, Abbruch)."""
        buf = bytearray()
        got = 0
        last = time.time()
        while True:
            try:
                chunk = await asyncio.wait_for(proc.stdout.read(65536), 2.0)
            except asyncio.TimeoutError:
                chunk = None
            now = time.time()
            if chunk == b"":
                return False
            if chunk:
                buf += chunk
                if len(buf) > 8_000_000:
                    return False
                frames, buf = split_frames(buf)
                for fr in frames:
                    if validate and got == 0 and not jpeg_ok(fr):
                        self.stderr.append("Kamera-MJPEG nicht darstellbar, wandle um")
                        return False
                    got += 1
                    last = now
                    self.latest, self.latest_t = fr, now
                    for q in list(self.subs):
                        if q.full():
                            try:
                                q.get_nowait()
                            except asyncio.QueueEmpty:
                                pass
                        q.put_nowait(fr)
            if not self.subs:
                if not self.idle_since:
                    self.idle_since = now
                if now - self.idle_since > 5:
                    return True
            if now - last > (6 if got == 0 else 10):
                self.stderr.append("Kamera liefert keine Bilder")
                return False

    def _kill(self):
        p = self.proc
        self.proc = None
        if p and p.returncode is None:
            try:
                p.terminate()
            except ProcessLookupError:
                pass
            asyncio.get_running_loop().call_later(2, lambda: p.returncode is None and _safe_kill(p))


def _safe_kill(p):
    try:
        p.kill()
    except ProcessLookupError:
        pass
