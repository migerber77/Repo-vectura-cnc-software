#!/usr/bin/env python3
"""Status-Anzeige für ein kleines SPI-Display (Joy-IT RB-TFT1.8, ST7735, 160x128) an der Fräse.

Zeigt Verbindung/Zustand, Position X/Y/Z, Auftragsfortschritt und die IP-Adresse des Pi.
Die Daten kommen von Vectura (http://127.0.0.1:<port>/api/display, nur vom Gerät selbst erreichbar).

Einrichtung: siehe tools/display-setup.sh.  Test ohne Display:  python3 status_display.py --png test.png
"""
import argparse, json, socket, sys, time, urllib.request
from pathlib import Path

W, H = 160, 128
COL = {"Idle": (80, 220, 120), "Run": (80, 170, 255), "Hold": (255, 200, 60), "Alarm": (255, 80, 80),
       "Door": (255, 200, 60), "Jog": (80, 170, 255), "Home": (80, 170, 255), "Check": (200, 200, 200)}


def my_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("10.255.255.255", 1))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except OSError:
        return "keine Verbindung"


def fetch(port):
    try:
        with urllib.request.urlopen("http://127.0.0.1:%d/api/display" % port, timeout=2) as r:
            return json.loads(r.read().decode())
    except Exception:
        return None


def mmss(sec):
    sec = int(max(0, sec))
    return "%d:%02d:%02d" % (sec // 3600, sec % 3600 // 60, sec % 60) if sec >= 3600 else "%d:%02d" % (sec // 60, sec % 60)


def render(d, ip, fonts):
    from PIL import Image, ImageDraw
    img = Image.new("RGB", (W, H), (8, 14, 22))
    dr = ImageDraw.Draw(img)
    big, mid, small = fonts
    dr.rectangle([0, 0, W, 15], fill=(24, 60, 100))
    dr.text((4, 2), "Vectura CNC", font=mid, fill=(255, 255, 255))
    if d:
        dr.text((W - 4, 2), "v" + str(d.get("version", "")), font=small, fill=(180, 210, 240), anchor="ra")
        conn = d.get("conn") or {}
        if conn.get("estop"):
            state = "NOT-AUS"
        elif not conn.get("connected"):
            state = "getrennt"
        else:
            state = (d.get("state") or "?").split(":")[0]
        dr.text((4, 19), state, font=big, fill=COL.get(state, (255, 90, 90) if state in ("NOT-AUS", "getrennt") else (220, 220, 220)))
        wp = d.get("wpos") or [0, 0, 0]
        for i, (ax, v) in enumerate(zip("XYZ", wp)):
            dr.text((4, 44 + i * 13), ax, font=mid, fill=(130, 160, 190))
            dr.text((20, 44 + i * 13), "%8.2f" % v, font=mid, fill=(240, 240, 240))
        sp = d.get("spindle")
        if sp:
            dr.text((W - 4, 44), "S %d" % sp, font=mid, fill=(255, 200, 60), anchor="ra")
        job = d.get("job")
        if job and job.get("state") in ("running", "paused", "done"):
            tot = max(1, job.get("total") or 1)
            pct = min(100, int(100 * (job.get("acked") or 0) / tot))
            dr.text((4, 85), (job.get("name") or "")[:22], font=small, fill=(200, 220, 240))
            dr.rectangle([4, 98, W - 5, 108], outline=(90, 120, 150))
            dr.rectangle([5, 99, 5 + int((W - 11) * pct / 100), 107], fill=(80, 200, 120) if job["state"] != "paused" else (255, 200, 60))
            lab = "%d %%" % pct + ("  Rest " + mmss(job.get("remaining") or 0) if job["state"] == "running" else "  Pause" if job["state"] == "paused" else "  fertig")
            dr.text((4, 110), lab, font=small, fill=(220, 230, 240))
        else:
            dr.text((4, 90), "Kein Auftrag", font=small, fill=(120, 140, 160))
    else:
        dr.text((4, 22), "Vectura startet ...", font=mid, fill=(255, 200, 60))
    dr.text((W - 4, H - 3), ip, font=small, fill=(130, 200, 255), anchor="rd")
    return img


def load_fonts():
    from PIL import ImageFont
    for base in ("/usr/share/fonts/truetype/dejavu/", "/usr/share/fonts/dejavu/", "/usr/share/fonts/TTF/"):
        if (Path(base) / "DejaVuSans.ttf").exists():
            return (ImageFont.truetype(base + "DejaVuSans-Bold.ttf", 17), ImageFont.truetype(base + "DejaVuSans.ttf", 11),
                    ImageFont.truetype(base + "DejaVuSans.ttf", 9))
    f = ImageFont.load_default()
    return f, f, f


def open_device(a):
    from luma.core.interface.serial import spi
    from luma.lcd.device import st7735
    serial = spi(port=0, device=a.cs, gpio_DC=a.dc, gpio_RST=a.rst, bus_speed_hz=16000000)
    return st7735(serial, width=W if a.rotate % 2 == 0 else H, height=H if a.rotate % 2 == 0 else W, rotate=a.rotate,
                  bgr=a.bgr, h_offset=a.h_offset, v_offset=a.v_offset)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8080, help="Port von Vectura")
    ap.add_argument("--dc", type=int, default=25, help="GPIO für RS/DC")
    ap.add_argument("--rst", type=int, default=24, help="GPIO für RES")
    ap.add_argument("--cs", type=int, default=0, help="SPI-Chip-Select (0 = CE0)")
    ap.add_argument("--rotate", type=int, default=1, help="Drehung 0-3 (1 = quer)")
    ap.add_argument("--bgr", action="store_true", help="Farben vertauscht (rot/blau)? Dann diese Option setzen")
    ap.add_argument("--h-offset", type=int, default=0, dest="h_offset")
    ap.add_argument("--v-offset", type=int, default=0, dest="v_offset")
    ap.add_argument("--png", help="Nur ein Testbild in diese Datei schreiben (ohne Display)")
    a = ap.parse_args()
    fonts = load_fonts()
    if a.png:
        demo = {"version": "4.x", "conn": {"connected": True}, "state": "Run", "wpos": [12.5, -3.25, -0.2], "spindle": 1000,
                "job": {"name": "zeichnung.nc", "state": "running", "total": 925, "acked": 400, "remaining": 150}}
        render(demo, "10.0.55.61", fonts).save(a.png)
        print("Testbild:", a.png)
        return
    dev = open_device(a)
    while True:
        dev.display(render(fetch(a.port), my_ip(), fonts))
        time.sleep(1)


if __name__ == "__main__":
    main()
