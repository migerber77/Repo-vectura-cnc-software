#!/usr/bin/env python3
"""Simulierter Marlin-Controller über ein Pseudo-Terminal (zum Testen ohne Maschine).

Gibt in der ersten Zeile den Pfad des virtuellen Ports aus. Merkwürdigkeiten wie bei Marlin:
pro Zeile nur ein G/M-Befehl, «ok» sobald die Zeile angenommen ist (nicht erst bei Fertigstellung),
Position per M114, kein «?».  FAKE_LOG=/tmp/log.txt schreibt alle empfangenen Zeilen mit.
"""
import math, os, pty, re, select, sys, time, tty

SPEEDUP = float(os.environ.get("FAKE_SPEEDUP", "200"))
LOG = os.environ.get("FAKE_LOG")


def main():
    master, slave = pty.openpty()
    tty.setraw(slave)
    print(os.ttyname(slave), flush=True)
    logf = open(LOG, "w", buffering=1) if LOG else None
    out = lambda s: os.write(master, (s + "\r\n").encode())
    st = dict(a=[0.0, 0.0, 0.0], b=[0.0, 0.0, 0.0], t0=0.0, t1=0.0, off=[0.0, 0.0, 0.0], abs=True, feed=1500.0, fov=100, halted=False)

    def pos():
        now = time.time()
        if now >= st["t1"]:
            return list(st["b"])
        f = (now - st["t0"]) / max(1e-6, st["t1"] - st["t0"])
        return [a + (b - a) * f for a, b in zip(st["a"], st["b"])]

    def words(line):
        return {k.upper(): float(v) for k, v in re.findall(r"([A-Za-z])(-?\d+\.?\d*|-?\.\d+)", line)}

    def move(tgt, rapid):
        cur = pos()
        dist = math.dist(cur, tgt)
        f = 3000.0 if rapid else st["feed"] * st["fov"] / 100.0
        st["a"], st["b"] = cur, tgt
        st["t0"] = time.time()
        st["t1"] = st["t0"] + dist / f * 60.0 / SPEEDUP

    def execute(line):
        if logf:
            logf.write(line + "\n")
        if st["halted"] and not line.startswith("M999"):
            out("Error:Printer halted. kill() called!")
            return
        if len(re.findall(r"[GM]\d+", line)) > 1:
            out('echo:Unknown command: "%s"' % line)
            return True
        w = words(line)
        m = re.match(r"^([GM])(\d+)", line)
        if not m:
            return True
        c = m.group(1) + m.group(2)
        if c in ("G0", "G1"):
            base = list(st["b"])           # Marlin plant ab dem Ziel der vorigen Bewegung
            tgt = list(base)
            for i, a in enumerate("XYZ"):
                if a in w:
                    tgt[i] = (w[a] + st["off"][i]) if st["abs"] else base[i] + w[a]
            if "F" in w:
                st["feed"] = w["F"]
            move(tgt, c == "G0")
        elif c == "G90":
            st["abs"] = True
        elif c == "G91":
            st["abs"] = False
        elif c == "G92":
            cur = pos()
            for i, a in enumerate("XYZ"):
                if a in w:
                    st["off"][i] = cur[i] - w[a]
        elif c == "G28":
            move([0.0, 0.0, 0.0], True)
        elif c == "G4":
            st["t1"] = max(st["t1"], time.time()) + w.get("P", 0) / 1000.0 / SPEEDUP
        elif c == "M114":
            p = pos()
            l = [p[i] - st["off"][i] for i in range(3)]
            out("X:%.2f Y:%.2f Z:%.2f E:0.00 Count X:%d Y:%d Z:%d" % (l[0], l[1], l[2], p[0] * 80, p[1] * 80, p[2] * 400))
        elif c == "M115":
            out("FIRMWARE_NAME:Marlin 2.1.2 (fake) SOURCE_CODE_URL:https://github.com/MarlinFirmware/Marlin")
        elif c == "M410":
            cur = pos(); st["a"] = st["b"] = cur; st["t1"] = 0
        elif c == "M220":
            st["fov"] = int(w.get("S", 100))
        elif c == "M503":
            out("echo:  M203 X500.00 Y500.00 Z10.00")
        elif c == "M112":
            st["halted"] = True
        elif c == "M999":
            st["halted"] = False
        return True

    out("start")
    out("echo:Marlin 2.1.2 (fake)")
    buf = b""
    while True:
        r, _, _ = select.select([master], [], [], 0.01)
        if not r:
            continue
        try:
            data = os.read(master, 4096)
        except OSError:
            break
        buf += data
        while b"\n" in buf:
            raw, buf = buf.split(b"\n", 1)
            line = raw.decode(errors="replace").strip()
            if not line:
                continue
            res = execute(line)
            if res is True or res is None:
                out("ok")
            else:
                out("ok")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
