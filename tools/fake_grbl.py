#!/usr/bin/env python3
"""Simulierter GRBL-1.1-Controller über ein Pseudo-Terminal (zum Testen ohne Fräse).

Gibt in der ersten Zeile den Pfad des virtuellen Ports aus (z. B. /dev/pts/5).
Prüft nebenbei, dass der 127-Byte-Empfangspuffer nie überläuft.

  python3 tools/fake_grbl.py            # Pfad ausgeben, dann laufen lassen
  FAKE_LOG=/tmp/log.txt python3 ...     # empfangene Zeilen mitschreiben
"""
import math
import os
import pty
import re
import select
import sys
import termios
import time
import tty

SPEEDUP = float(os.environ.get("FAKE_SPEEDUP", "200"))
PARSE_TIME = float(os.environ.get("FAKE_PARSE", "0.004"))
LOG = os.environ.get("FAKE_LOG")


def SURFACE(x, y):
    return -2.0 + 0.01 * x + 0.004 * y



def main():
    master, slave = pty.openpty()
    tty.setraw(slave)
    print(os.ttyname(slave), flush=True)
    logf = open(LOG, "w", buffering=1) if LOG else None

    def log(s):
        if logf:
            logf.write(s + "\n")

    def out(s):
        os.write(master, (s + "\r\n").encode())

    st = dict(mpos=[0.0, 0.0, 0.0], wco=[0.0, 0.0, 0.0], abs=True, feed=0.0, spindle=0, hold=False,
              alarm=False, busy_until=0.0, polls=0, ov=[100, 100, 100], line_no=0)
    rxbuf = b""
    pending = []            # Zeilen im "seriellen Puffer": (bytes, time_parsed_at)
    rx_used = [0]
    max_used = [0]
    violations = [0]
    next_parse = [0.0]

    def greet():
        pending.clear()
        rx_used[0] = 0
        st["hold"] = False
        out("")
        out("Grbl 1.1h ['$' for help]")

    def status():
        st["polls"] += 1
        now = time.time()
        if st["alarm"]:
            state = "Alarm"
        elif st["hold"]:
            state = "Hold:0"
        elif now < st["busy_until"]:
            state = "Run"
        else:
            state = "Idle"
        m = st["mpos"]
        s = "<%s|MPos:%.3f,%.3f,%.3f|Bf:15,%d|FS:%g,%d" % (state, m[0], m[1], m[2], max(0, 127 - rx_used[0]),
                                                           st["feed"], st["spindle"])
        if st["polls"] % 5 == 1:
            s += "|WCO:%.3f,%.3f,%.3f" % tuple(st["wco"])
        s += "|Ov:%d,%d,%d>" % tuple(st["ov"])
        out(s)

    def words(line):
        return {k: float(v) for k, v in re.findall(r"([A-Z])(-?\d+\.?\d*|-?\.\d+)", line)}

    def execute(line):
        """Gibt True für ok, sonst Fehlercode-String."""
        log(line)
        if "BAD" in line:
            return "error:20"
        if line == "$$":
            for k, v in (("0", "10"), ("30", "1000"), ("32", "0"), ("100", "250.000"), ("101", "250.000"),
                         ("102", "250.000"), ("110", "500.000"), ("130", "300.000")):
                out("$%s=%s" % (k, v))
            return True
        if line == "$#":
            out("[G54:%.3f,%.3f,%.3f]" % tuple(st["wco"]))
            out("[PRB:0.000,0.000,0.000:0]")
            return True
        if line == "$G":
            out("[GC:G0 G54 G17 G21 G90 G94 M5 M9 T0 F0 S0]")
            return True
        if line == "$X":
            st["alarm"] = False
            return True
        if line == "$H":
            st["mpos"] = [0.0, 0.0, 0.0]
            return True
        if st["alarm"]:
            return "error:9"
        if line.startswith("$J="):
            line = line[3:]
        w = words(line)
        gs = [v for k, v in re.findall(r"(G)(\d+\.?\d*)", line) for v in [float(v)]]
        if "G91" in line:
            st["abs"] = False
        if "G90" in line and "G90.1" not in line:
            st["abs"] = True
        if "G10" in line and "L20" in line:
            for i, a in enumerate("XYZ"):
                if a in w:
                    st["wco"][i] = st["mpos"][i] - w[a]
            return True
        if "G10" in line and "L2 " in line + " " and "L20" not in line:
            for i, a_ in enumerate("XYZ"):
                if a_ in w:
                    st["wco"][i] = w[a_]
            return True
        if "F" in w:
            st["feed"] = w["F"]
        if "S" in w:
            st["spindle"] = int(w["S"])
        if re.search(r"M5", line):
            st["spindle"] = 0
        if re.search(r"G4", line) and "P" in w:
            st["busy_until"] = max(st["busy_until"], time.time()) + w["P"] / SPEEDUP
            return True
        if "G38.2" in line and "Z" in w:
            absm = st["abs"] and not line.startswith("G91")
            m = st["mpos"]
            tz = (w["Z"] + st["wco"][2]) if absm else m[2] + w["Z"]
            surf = SURFACE(m[0], m[1])            # simulierte, leicht schiefe Werkstückoberfläche
            if tz <= surf <= m[2]:
                st["mpos"][2] = surf
                ok = 1
            else:
                st["mpos"][2] = tz
                ok = 0
            out("[PRB:%.3f,%.3f,%.3f:%d]" % (m[0], m[1], st["mpos"][2], ok))
            if not ok:
                st["alarm"] = True
                out("ALARM:5")
            st["busy_until"] = time.time() + 0.01
            return True
        if any(a in w for a in "XYZ"):
            absmode = st["abs"] and not line.startswith("G91")
            if line.startswith("G91") and "G90" not in line:
                absmode = False
            tgt = list(st["mpos"])
            for i, a in enumerate("XYZ"):
                if a in w:
                    tgt[i] = (w[a] + st["wco"][i]) if absmode else st["mpos"][i] + w[a]
            if "G38.2" in line:
                tgt[2] = st["mpos"][2] - 5.0
            dist = math.dist(tgt, st["mpos"])
            rapid = 1 if re.search(r"G0(?!\d)", line) else 0
            f = 3000.0 if rapid else (st["feed"] or 500.0)
            st["busy_until"] = max(st["busy_until"], time.time()) + dist / f * 60.0 / SPEEDUP
            st["mpos"] = tgt
        return True

    greeted = False
    start = time.time()
    while True:
        r, _, _ = select.select([master], [], [], 0.002)
        if r:
            try:
                data = os.read(master, 4096)
            except OSError:
                break
            for b in data:
                if b == 0x18:
                    greet()
                elif b == ord("?"):
                    status()
                elif b == ord("!"):
                    st["hold"] = True
                elif b == ord("~"):
                    st["hold"] = False
                elif b == 0x85:
                    pass
                elif 0x90 <= b <= 0x9E:
                    pass
                else:
                    rxbuf += bytes([b])
                    rx_used[0] += 1
                    if rx_used[0] > max_used[0]:
                        max_used[0] = rx_used[0]
                        log("MAXUSED %d" % max_used[0])
                    if rx_used[0] > 127:
                        violations[0] += 1
                        log("!!! PUFFERÜBERLAUF %d" % rx_used[0])
                    if b == ord("\n"):
                        line = rxbuf.decode().strip()
                        rxbuf = b""
                        pending.append((line, len(line) + 1))
        now = time.time()
        if pending and now >= next_parse[0] and not st["hold"]:
            line, n = pending.pop(0)
            res = execute(line)
            rx_used[0] -= n
            out("ok" if res is True else res)
            next_parse[0] = now + PARSE_TIME
        if logf and int(now * 10) % 20 == 0:
            logf.flush()


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
