#!/usr/bin/env python3
"""Marlin-Modus gegen tools/fake_marlin.py (nur Simulator, keine echte Maschine)."""
import asyncio, os, subprocess, sys, tempfile
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
import grbl

ok_n = fail_n = 0
def check(c, msg):
    global ok_n, fail_n
    if c: ok_n += 1
    else: fail_n += 1; print("  FEHLER:", msg)

check(grbl.marlin_split("G90 G21") == ["G90", "G21"], "split G90 G21")
check(grbl.marlin_split("G0 X1 Y2") == ["G0 X1 Y2"], "split einfach")
check(grbl.marlin_split("G91 G0 Z5 M3 S1000") == ["G91", "G0 Z5", "M3 S1000"], "split gemischt")
check(grbl.marlin_translate("$J=G91 G21 X5 Y-3 F600") == ["G91", "G1 X5 Y-3 F600", "G90"], "Jog")
check(grbl.marlin_translate("G10 L20 P1 X0 Y0") == ["G92 X0 Y0"], "Nullpunkt")
check(grbl.marlin_translate("$H") == ["G28"] and grbl.marlin_translate("$X") == ["M999"], "Home/Entsperren")

async def main():
    log = os.path.join(tempfile.mkdtemp(), "m.log")
    p = subprocess.Popen([sys.executable, os.path.join(ROOT, "tools", "fake_marlin.py")], stdout=subprocess.PIPE,
                         env=dict(os.environ, FAKE_LOG=log, FAKE_SPEEDUP="40"), text=True)
    port = p.stdout.readline().strip()
    ev = []
    g = grbl.Grbl(asyncio.get_running_loop(), lambda k, **kw: ev.append((k, kw)))
    g.connect(port, 115200, "marlin")
    for _ in range(80):
        if g.ready: break
        await asyncio.sleep(0.1)
    check(g.ready, "Marlin meldet sich (M115)")
    check("Marlin" in g.version, "Version: " + g.version)
    await asyncio.sleep(1.0)
    check(g.status["state"] == "Idle", "Status Idle (%s)" % g.status["state"])
    g.send("$J=G91 G21 X5 Y3 F600")
    seen_run = False
    for _ in range(40):
        await asyncio.sleep(0.1)
        seen_run |= g.status["state"] == "Run"
    check(seen_run, "Status Run während Bewegung")
    check(abs(g.status["wpos"][0] - 5) < 0.05 and abs(g.status["wpos"][1] - 3) < 0.05, "Position 5/3: %s" % g.status["wpos"])
    g.send("G10 L20 P1 X0 Y0 Z0")
    await asyncio.sleep(1.0)
    check(abs(g.status["wpos"][0]) < 0.05, "Nullpunkt gesetzt: %s" % g.status["wpos"])
    job = grbl.Job("t.nc", ["G21 G90 G94 G17", "G0 X2 Y2", "G1 X10 Y2 F600", "G1 Y8", "M5"], [0, .1, .2, .3, .4], {"time": 1})
    g.job_load(job); g.job_start()
    for _ in range(150):
        await asyncio.sleep(0.1)
        if job.state in ("done", "error", "stopped"): break
    check(job.state == "done", "Auftrag fertig: %s %s" % (job.state, job.msg))
    check(job.total == 8, "Zeilen aufgeteilt: %d" % job.total)
    lines = open(log).read().split("\n")
    check("G90" in lines and "G21" in lines and "G94" in lines, "Einzelbefehle gesendet")
    check(not any(len(__import__('re').findall(r"[GM]\d+", l)) > 1 for l in lines), "keine Mehrfachbefehle auf einer Zeile")
    check(abs(g.status["wpos"][0] - 10) < 0.1 and abs(g.status["wpos"][1] - 8) < 0.1, "Endposition: %s" % g.status["wpos"])
    job2 = grbl.Job("u.nc", ["G1 X0 Y0 F100"] + ["G1 X%d" % i for i in range(1, 30)], [0] * 30, {"time": 5})
    g.job_load(job2); g.job_start(); await asyncio.sleep(0.5); g.job_pause()
    check(job2.state == "paused", "Pause")
    n = job2.next; await asyncio.sleep(0.5)
    check(job2.next == n, "Pause: keine neuen Zeilen")
    g.job_resume(); check(job2.state == "running", "Weiter")
    g.job_stop(); await asyncio.sleep(0.8)
    check(job2.state == "stopped", "Stopp")
    check("M410" in open(log).read(), "Stopp sendet M410")
    g.disconnect(); p.terminate()

asyncio.run(main())
print("Marlin: %d Prüfungen bestanden" % ok_n if not fail_n else "Marlin: %d FEHLER" % fail_n)
sys.exit(1 if fail_n else 0)
