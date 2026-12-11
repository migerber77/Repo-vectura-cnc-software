# Vectura CNC Software

[Deutsche Version](README.md)

Web-based control for **GRBL milling machines** with built-in CAM, for small and medium CNC machines from various makers
(e.g. 3018, 4040, 6040, Genmitsu, Two Trees, VEVOR, Shapeoko, WorkBee). Developed and tested on the TTC3018 Pro.
The work area is freely adjustable in the machine profile; a list of popular machines fills in the values automatically.
Runs **without Docker** on any Linux with Python 3 and systemd: Raspberry Pi, Odroid, mini PC, laptop or server
(Debian, Ubuntu, Raspberry Pi OS, Fedora, Arch, openSUSE).
Replaces CNCjs and can also **turn text, SVG and images directly into G-code**.

The user interface is available in German, English, French, Italian and Spanish. Translations were done by Claude (AI) and have not been checked by native speakers.

## Installation (on the Linux machine)

1. Unpack the ZIP, e.g. to `/home/pi/cnc-station`.
2. `cd cnc-station && ./install.sh`
3. Open in a browser: `http://<IP-of-the-machine>:8080`

The script detects the package manager (`apt`, `dnf`, `pacman` or `zypper`) and installs only Python packages (Pillow, numpy, fontTools, fonts), creates a systemd service and starts it. Nothing is downloaded from the internet except system packages. On other systems, install the packages by hand and run `python3 server.py`. Requirement: a GRBL controller over USB serial. Only tested on Debian/Raspberry Pi; other distributions are untested.

**Important:** CNCjs and Vectura CNC Software must not open the USB port at the same time. Run `sudo systemctl disable --now cncjs` if CNCjs runs as a service.

To try it without a service: `python3 server.py` (port 8080).

## Usage

| Tab | Content |
|---|---|
| Control | Position, zero point, jogging (arrow ring with diagonals, Z arrows, step sizes, speed presets, keyboard), spindle, overrides, Z probe, hold/resume/reset |
| Job | Load/upload G-code, start/pause/stop, preview with live progress, remaining time, trace frame |
| Milling | Own editor incl. text engraving: shapes and text on the calibrated table, depth and operation per shape, mill directly |
| CAM | Text, SVG, image, facing -> G-code, with preview |
| Console | Send G-code and `$` commands directly |
| Workshop | Tool library, tool-change assistant, operating hours, maintenance list, recent jobs |
| Settings | Port/baud rate, GRBL settings `$$`, machine profile, USB webcam |
| Users (admin) | Accounts, roles, passwords, log |

### Engraving in three steps
1. Move the bit to the corner of the material, set **XY = 0** and **Z = 0** (with the probe or by hand).
2. **CAM** tab: enter text or choose a file, set depth/feed, click **Calculate**.
3. **Load as job**, **Start**.

The design sits with its lower left corner at X0/Y0 (plus offset).

### Milling (2D with depth per shape, incl. text)
Shapes: rectangle (corner radius, rotatable), circle, ellipse, line, polygon, polyline, text and drill hole. Drag shapes, resize with handles, type exact numbers, grid/point snapping, undo, duplicate, grid copies, SVG/DXF/PDF import and SVG export. There is also a gallery of ready-made motifs.
- **Table:** The drawing area is exactly the table from the machine profile. Everything is drawn in real mm. Objects outside the table are marked with red dashes and you get a warning before calculating.
- **Operation per shape:** *on the line*, *outside* (cut out), *inside* (holes), *pocket* (clear area) or *none* (guide line). Outside/inside compensate the bit radius. Drilling is done in pecks.
- **Depth per shape** (2.5D), e.g. text 0.3 mm, pocket 2 mm, cut-out through the material. G-code order is automatic: drills, pockets, inner contours, outer contour last.
- **Calculate** shows the toolpath, **3D view** rotates it, **Load as job** sends it to the Job tab. Drawings can be saved on the Pi.
- Limits: no real 3D modelling (relief from images works in the CAM tab). Tabs and ramp entry exist; compensation on very intricate shapes is only approximate. Always check the preview and trace the frame first.

### What the CAM can do
- **Text:** all TrueType/OpenType fonts on the system (put your own `.ttf` into the `fonts/` folder). *Contour* follows the letter outlines (engraving with a V-bit), *Fill* clears the area.
- **SVG:** paths, rectangles, circles, polygons, transforms. Convert text in SVG to paths in Inkscape first.
- **Image:** *Grayscale* = relief (dark = deep) or laser power; *black and white*; *dithered* (laser).
- **Facing:** mill a surface flat (level the spoilboard).
- Laser: tick *Laser* as tool. Requires `$32=1` in the controller.

With a V-bit the line width depends on depth; the CAM tab has a small calculator for that.

## Configuration (`config.json`)

- Access is always protected (see Users).
- `serial.port`: `auto` or a fixed path such as `/dev/ttyUSB0`.
- `camera`: USB webcam. `camera_url`: optional external MJPEG stream instead of the USB camera.
- Files are stored under `data/jobs/`.

## Users

On first visit you create the admin. After that everyone needs to log in (cookie, 30 days with "stay signed in").

| Role | May |
|---|---|
| Viewer | watch: position, preview, progress, camera |
| Operator | also mill, jog, set zero, CAM, files, console (without dangerous `$` commands) |
| Admin | also users, settings, GRBL parameters, camera configuration |

- Passwords are stored with scrypt (`data/users.json`); after 5 failed attempts the IP is blocked for 5 minutes.
- Important actions are logged with the user name (`data/audit.log`).
- Forgot password: `python3 server.py passwd NAME` on the Pi. Other commands: `users`, `useradd NAME ROLE`, `setrole NAME ROLE`, `userdel NAME`.
- **Warning:** Without HTTPS, passwords travel in plain text. Use only in a trusted home network, or put an HTTPS proxy (e.g. Caddy) in front.

## USB webcam

Needs `ffmpeg` (installed by `install.sh`). The camera runs only while someone is watching. MJPEG cameras are passed through without re-encoding (little load on a Pi 3B). Shown in the Control and Job tabs with crosshair and photo download; tool tracking runs in the browser.

## Status display (optional)

A small SPI display (Joy-IT RB-TFT1.8, ST7735, 160x128) shows state, X/Y/Z, spindle, job progress and the IP address. Set up by `install.sh` if SPI is enabled, or manually with `tools/display-setup.sh`. See the manual (chapter 15) for the wiring.

## Software update

As admin under **Settings > Software update**: upload a new ZIP, or update from a URL. The software checks the package, backs up the old version, replaces the program files and restarts itself. The last 5 versions can be restored. `config.json`, `data/` and `fonts/` are never touched. Updates are refused while a job is running.

## Honest limits

- Tested in the browser and in a simulator, and on a TTC3018 Pro with an MKS DLC32 controller. Other machines and controllers are untested.
- Always check the preview, trace the frame and watch the first run, with the spindle clear of your hands.
- Use at your own risk (MIT license, see `LICENSE`).
