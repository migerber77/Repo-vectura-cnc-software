#!/usr/bin/env bash
# Richtet HTTPS mit Let's Encrypt für Vectura CNC Software ein (Raspberry Pi OS / Debian / Ubuntu).
#
# Aufruf:  sudo ./tools/https-setup.sh DOMAIN E-MAIL [--port 443|8443] [--dns]
#   DOMAIN   Name, der auf den Pi zeigt, z. B. cnc.beispiel.ch
#   E-MAIL   für Hinweise von Let's Encrypt (z. B. Zertifikat läuft ab)
#   --port   HTTPS-Port der Station (Standard 8443; 443 geht auch)
#   --dns    Bestätigung über einen DNS-TXT-Eintrag statt über Port 80 (der Pi muss dann
#            nicht aus dem Internet erreichbar sein, die Erneuerung ist aber von Hand)
#
# Ohne --dns muss Port 80 des Pi aus dem Internet erreichbar sein (Router: Port 80 -> Pi)
# und die Domain öffentlich auf Ihre Internetadresse zeigen. Let's Encrypt gibt keine
# Zertifikate für reine IP-Adressen aus (10.x.x.x, 192.168.x.x).
set -e
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUN_USER="${SUDO_USER:-$USER}"
DOMAIN="$1"; EMAIL="$2"; shift 2 || true
PORT=8443; MODE=http
while [ $# -gt 0 ]; do
  case "$1" in
    --port) PORT="$2"; shift 2;;
    --dns) MODE=dns; shift;;
    *) echo "Unbekannte Option: $1"; exit 1;;
  esac
done
if [ -z "$DOMAIN" ] || [ -z "$EMAIL" ]; then
  sed -n 2,14p "$0" | sed 's/^# \{0,1\}//'; exit 1
fi
if [ "$(id -u)" != 0 ]; then echo "Bitte mit sudo ausführen."; exit 1; fi
case "$DOMAIN" in *[!a-zA-Z0-9.-]*|"") echo "Ungültiger Domainname."; exit 1;; esac

echo "==> certbot installieren"
apt-get update
apt-get install -y certbot openssl

echo "==> Zertifikat holen ($MODE)"
if [ "$MODE" = dns ]; then
  certbot certonly --manual --preferred-challenges dns -d "$DOMAIN" -m "$EMAIL" --agree-tos
else
  certbot certonly --standalone -d "$DOMAIN" -m "$EMAIL" --agree-tos --non-interactive
fi

echo "==> Erneuerungs-Hook einrichten (kopiert das Zertifikat für die Station)"
HOOK=/etc/letsencrypt/renewal-hooks/deploy/vectura-cnc.sh
mkdir -p "$(dirname "$HOOK")"
cat > "$HOOK" <<HOOKEOF
#!/usr/bin/env bash
# Von certbot nach jeder Erneuerung aufgerufen. Die Station lädt das Zertifikat selbst neu.
set -e
SRC=/etc/letsencrypt/live/$DOMAIN
DST="$DIR/data/tls"
mkdir -p "\$DST"
install -m 644 -o $RUN_USER "\$SRC/fullchain.pem" "\$DST/fullchain.pem"
install -m 600 -o $RUN_USER "\$SRC/privkey.pem" "\$DST/privkey.pem"
HOOKEOF
chmod 755 "$HOOK"
"$HOOK"

if [ "$PORT" -lt 1024 ]; then
  echo "==> Port $PORT erlauben (Dienst darf niedrige Ports belegen)"
  mkdir -p /etc/systemd/system/cnc-station.service.d
  printf '[Service]\nAmbientCapabilities=CAP_NET_BIND_SERVICE\n' > /etc/systemd/system/cnc-station.service.d/https.conf
  systemctl daemon-reload
fi

echo "==> HTTPS in der Konfiguration einschalten"
CFG="$DIR/config.json"
sudo -u "$RUN_USER" python3 - "$CFG" "$DOMAIN" "$PORT" <<'PYEOF'
import json, sys, os
p, dom, port = sys.argv[1], sys.argv[2], int(sys.argv[3])
c = {}
if os.path.exists(p):
    c = json.load(open(p, encoding="utf-8"))
h = c.setdefault("https", {})
h.update(enabled=True, domain=dom, port=port, redirect=True,
         cert="data/tls/fullchain.pem", key="data/tls/privkey.pem")
json.dump(c, open(p, "w", encoding="utf-8"), indent=2, ensure_ascii=False)
PYEOF

systemctl restart cnc-station 2>/dev/null || echo "Dienst bitte von Hand neu starten: sudo systemctl restart cnc-station"
echo
if [ "$PORT" = 443 ]; then echo "Fertig. Öffnen: https://$DOMAIN"; else echo "Fertig. Öffnen: https://$DOMAIN:$PORT"; fi
if [ "$MODE" = dns ]; then
  echo "Hinweis: Mit --dns erneuert certbot nicht von selbst. In ca. 80 Tagen den Befehl wiederholen,"
  echo "oder ein DNS-Plugin Ihres Anbieters für certbot verwenden."
else
  echo "Erneuerung: automatisch (certbot-Timer). Test:  sudo certbot renew --dry-run"
fi
