#!/usr/bin/env bash
# Installiert Vectura CNC Software als Dienst (Linux mit systemd: Debian, Ubuntu, Raspberry Pi OS, Fedora, Arch, openSUSE; ohne Docker).
set -e
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RUN_USER="${SUDO_USER:-$USER}"

echo "==> Pakete installieren (Python, Pillow, numpy, fontTools, Schriften)"
if command -v apt-get >/dev/null; then
  sudo apt-get update
  sudo apt-get install -y python3 python3-pil python3-numpy python3-fonttools fonts-dejavu-core fonts-liberation
  sudo apt-get install -y poppler-utils || echo '!! poppler-utils nicht installiert: PDF-Import bleibt aus.'
  sudo apt-get install -y ffmpeg || echo '!! ffmpeg nicht installiert: Webcam-Funktion bleibt aus.'
elif command -v dnf >/dev/null; then
  sudo dnf install -y python3 python3-pillow python3-numpy python3-fonttools dejavu-sans-fonts liberation-fonts
  sudo dnf install -y poppler-utils || echo '!! poppler-utils nicht installiert: PDF-Import bleibt aus.'
  sudo dnf install -y ffmpeg || echo '!! ffmpeg nicht installiert (bei Fedora evtl. RPM Fusion nötig): Webcam bleibt aus.'
elif command -v pacman >/dev/null; then
  sudo pacman -S --needed --noconfirm python python-pillow python-numpy python-fonttools ttf-dejavu ttf-liberation
  sudo pacman -S --needed --noconfirm poppler || echo '!! poppler nicht installiert: PDF-Import bleibt aus.'
  sudo pacman -S --needed --noconfirm ffmpeg || echo '!! ffmpeg nicht installiert: Webcam-Funktion bleibt aus.'
elif command -v zypper >/dev/null; then
  sudo zypper --non-interactive install python3 python3-Pillow python3-numpy python3-fonttools dejavu-fonts liberation-fonts
  sudo zypper --non-interactive install poppler-tools || echo '!! poppler nicht installiert: PDF-Import bleibt aus.'
  sudo zypper --non-interactive install ffmpeg || echo '!! ffmpeg nicht installiert: Webcam-Funktion bleibt aus.'
else
  echo '!! Kein bekannter Paketmanager (apt, dnf, pacman, zypper). Bitte von Hand installieren:'
  echo '   Python 3, Pillow, numpy, fontTools, Schriften; optional poppler-utils und ffmpeg.'
fi

# Gruppe für die serielle Schnittstelle: dialout (Debian, Ubuntu, Fedora, openSUSE) oder uucp (Arch)
SGRP=dialout; getent group dialout >/dev/null || SGRP=uucp
echo "==> Benutzer $RUN_USER darf die serielle Schnittstelle (Gruppe $SGRP) und die Webcam (video) nutzen"
sudo usermod -aG "$SGRP" "$RUN_USER"
getent group video >/dev/null && sudo usermod -aG video "$RUN_USER" || true

if systemctl is-active --quiet cncjs 2>/dev/null; then
  echo "!! Ein Dienst 'cncjs' läuft und belegt vermutlich den USB-Port der Fräse."
  echo "   Zum Wechseln:  sudo systemctl disable --now cncjs"
fi

echo "==> Dienst einrichten"
sudo tee /etc/systemd/system/cnc-station.service >/dev/null <<UNIT
[Unit]
Description=Vectura CNC Software (GRBL Web-Steuerung)
After=network.target

[Service]
Type=simple
User=$RUN_USER
Group=$SGRP
SupplementaryGroups=video
WorkingDirectory=$DIR
ExecStart=/usr/bin/python3 $DIR/server.py $DIR/config.json
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
UNIT
sudo systemctl daemon-reload
sudo systemctl enable --now cnc-station
sleep 1
IP=$(hostname -I 2>/dev/null | awk '{print $1}')
# Status-Display (Joy-IT RB-TFT1.8) automatisch einrichten, wenn SPI aktiv ist oder ein Dienst schon besteht.
# Überspringen mit:  VECTURA_NO_DISPLAY=1 bash install.sh
if [ -z "$VECTURA_NO_DISPLAY" ] && { [ -c /dev/spidev0.0 ] || [ -f /etc/systemd/system/vectura-display.service ]; }; then
  echo "==> Status-Display einrichten"
  bash "$DIR/tools/display-setup.sh" || echo '!! Status-Display konnte nicht eingerichtet werden (später: bash tools/display-setup.sh).'
fi
echo
echo "Fertig. Öffnen im Browser:  http://${IP:-<IP-des-Rechners>}:8080"
echo "Status:  sudo systemctl status cnc-station     Log:  journalctl -u cnc-station -f"
