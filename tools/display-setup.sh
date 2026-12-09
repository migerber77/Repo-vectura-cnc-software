#!/usr/bin/env bash
# Richtet die Status-Anzeige (Joy-IT RB-TFT1.8, ST7735) als Dienst ein. Aufruf:  bash tools/display-setup.sh
# Verkabelung (Pi): VCC=3.3V (Pin 1), GND (Pin 6), SCL=GPIO11 (Pin 23), SDA=GPIO10 (Pin 19), CS=GPIO8 (Pin 24),
#                   RS/DC=GPIO25 (Pin 22), RES=GPIO24 (Pin 18). SPI muss aktiv sein (ls /dev/spidev0.0).
set -e
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUN_USER="${SUDO_USER:-$USER}"
PORT=$(python3 -c "import json;print(json.load(open('$DIR/config.json')).get('port',8080))" 2>/dev/null || echo 8080)
CONF=/etc/vectura-display.conf
if [ $# -gt 0 ]; then
  echo "OPTS=\"$*\"" | sudo tee "$CONF" >/dev/null        # z. B. --bgr --rotate 2 --dc 25 --rst 24
elif [ ! -f "$CONF" ]; then
  OLD=$(grep -o 'status_display.py --port [0-9]* .*' /etc/systemd/system/vectura-display.service 2>/dev/null | sed 's/status_display.py --port [0-9]* *//')
  echo "OPTS=\"$OLD\"" | sudo tee "$CONF" >/dev/null     # bisherige Optionen (z. B. --rotate 2) übernehmen
fi
echo "==> Pakete"
sudo apt-get update -qq
sudo apt-get install -y python3-venv python3-pil python3-spidev python3-lgpio fonts-dejavu-core >/dev/null
sudo apt-get install -y python3-rpi-lgpio >/dev/null 2>&1 || true
echo "==> Python-Umgebung (/opt/vectura-display)"
sudo python3 -m venv --system-site-packages /opt/vectura-display
sudo /opt/vectura-display/bin/pip install -q luma.lcd
[ -c /dev/spidev0.0 ] || echo "!! /dev/spidev0.0 fehlt: in /boot/firmware/config.txt 'dtparam=spi=on' eintragen und neu starten."
echo "==> Dienst einrichten"
sudo tee /etc/systemd/system/vectura-display.service >/dev/null <<UNIT
[Unit]
Description=Vectura Status-Display
After=network.target cnc-station.service

[Service]
Type=simple
User=root
EnvironmentFile=-/etc/vectura-display.conf
ExecStart=/opt/vectura-display/bin/python $DIR/tools/status_display.py --port $PORT \$OPTS
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
UNIT
sudo systemctl daemon-reload
sudo systemctl enable vectura-display
sudo systemctl restart vectura-display
echo "Fertig. Status:  systemctl status vectura-display   (Log: journalctl -u vectura-display -e)"
