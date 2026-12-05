#!/usr/bin/env bash
# Installiert Vectura CNC Software als Dienst (Raspberry Pi OS / Debian / Ubuntu, ohne Docker).
set -e
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RUN_USER="${SUDO_USER:-$USER}"

echo "==> Pakete installieren (Python, Pillow, numpy, fontTools, Schriften)"
sudo apt-get update
sudo apt-get install -y python3 python3-pil python3-numpy python3-fonttools fonts-dejavu-core fonts-liberation
sudo apt-get install -y poppler-utils || echo '!! poppler-utils nicht installiert: PDF-Import bleibt aus.'
sudo apt-get install -y ffmpeg || echo '!! ffmpeg nicht installiert: Webcam-Funktion bleibt aus.'

echo "==> Benutzer $RUN_USER darf die serielle Schnittstelle und die Webcam nutzen (Gruppen dialout, video)"
sudo usermod -aG dialout,video "$RUN_USER"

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
Group=dialout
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
echo
echo "Fertig. Öffnen im Browser:  http://${IP:-<IP-des-Pi>}:8080"
echo "Status:  sudo systemctl status cnc-station     Log:  journalctl -u cnc-station -f"
