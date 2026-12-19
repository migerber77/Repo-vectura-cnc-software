# Vectura CNC Software

Web-Steuerung für **GRBL-Fräsen** mit eingebautem CAM, für kleine und mittlere CNC-Maschinen verschiedener Hersteller
(z. B. 3018, 4040, 6040, Genmitsu, Two Trees, VEVOR, Shapeoko, WorkBee). Entwickelt und getestet mit der TTC3018 Pro.
Der Arbeitsbereich ist im Maschinenprofil frei einstellbar, eine Liste beliebter Maschinen füllt die Werte automatisch.
Läuft **ohne Docker** auf jedem Linux mit Python 3 und systemd: Raspberry Pi, Odroid, Mini-PC, Laptop oder Server
(Debian, Ubuntu, Raspberry Pi OS, Fedora, Arch, openSUSE).
Ersetzt CNCjs und kann zusätzlich **Text, SVG und Bilder direkt in G-Code umwandeln**.

## Installation (auf dem Linux-Rechner)

1. ZIP entpacken, z. B. nach `/home/pi/cnc-station`.
2. `cd cnc-station && ./install.sh`
3. Browser öffnen: `http://<IP-des-Rechners>:8080`

Das Skript erkennt den Paketmanager (`apt`, `dnf`, `pacman` oder `zypper`) und installiert nur Python-Pakete (Pillow, numpy, fontTools, Schriften),
legt einen systemd-Dienst an und startet ihn. Es wird nichts aus dem Internet nachgeladen ausser den Systempaketen. Auf anderen Systemen die Pakete von Hand installieren und `python3 server.py` starten. Voraussetzung: GRBL-Steuerung über USB-Seriell. Getestet wurde nur auf Debian/Raspberry Pi; die anderen Distributionen sind nicht geprüft.

**Wichtig:** CNCjs und Vectura CNC Software dürfen nicht gleichzeitig den USB-Port öffnen.
`sudo systemctl disable --now cncjs`, falls CNCjs als Dienst läuft.

Ohne Dienst zum Ausprobieren: `python3 server.py` (Port 8080).

## Bedienung

| Reiter | Inhalt |
|---|---|
| Steuerung | Position, Nullpunkt, Verfahren (Pfeil-Ring mit Diagonalen, Z-Pfeile, Schrittweiten, Geschwindigkeitsregler, Tastatur), Spindel, Übersteuerung, Z-Sonde, Halt/Weiter/Reset |
| Auftrag | G-Code laden/hochladen, Start/Pause/Stopp, Vorschau mit Live-Fortschritt, Restzeit, Rahmen abfahren |
| Fräsen | Eigener Editor (früher «Zeichnen», jetzt inkl. Schrift-Gravur): Formen und Text auf dem kalibrierten Tisch, pro Form Tiefe und Bearbeitung wählen, direkt fräsen |
| CAM | Text, SVG, Bild, Planfräsen -> G-Code, mit Vorschau |
| Konsole | G-Code und `$`-Befehle direkt senden |
| Werkstatt | Werkzeugbibliothek, Werkzeugwechsel-Assistent, Betriebsstunden, Wartungsliste, letzte Aufträge |
| Einstellungen | Port/Baudrate, GRBL-Einstellungen `$$`, Maschinenprofil, USB-Webcam |
| Benutzer (Admin) | Konten, Rollen, Passwörter, Protokoll |

### Gravieren in drei Schritten
1. Fräser auf die Materialecke fahren, **XY = 0** und mit der Sonde (oder von Hand) **Z = 0** setzen.
2. Reiter **CAM**: Text eingeben bzw. Datei wählen, Tiefe/Vorschub einstellen, **Berechnen**.
3. **Als Auftrag laden**, **Start**.

Das Design liegt mit der linken unteren Ecke auf X0/Y0 (plus Versatz).

### Fräsen (2D mit Tiefe pro Form, inkl. Text)
Reiter **Fräsen**: Rechteck (mit Eckenradius, drehbar), Kreis, Ellipse, Linie, Polygon, Linienzug, Text und Bohrung. Formen antippen und ziehen, an den Griffen in der Grösse ändern, Zahlen exakt eintippen, Raster/Punkt-Einrasten, Rückgängig, Duplizieren, Raster-Kopien, SVG-/DXF-/PDF-Import und SVG-Export.
- **Frästisch:** Die Zeichenfläche ist genau der Tisch aus dem Maschinenprofil (Einstellungen). Alles, was du zeichnest, hat die Originalmasse in mm und wird so gefräst. Objekte ausserhalb des Tisches werden rot gestrichelt markiert, vor dem Berechnen kommt eine Warnung. «Auf Tisch zentrieren» schiebt die Zeichnung in die Mitte.
- **Bearbeitung pro Form:** *auf der Linie*, *aussen herum* (Ausschneiden), *innen* (Löcher), *Tasche* (Fläche ausräumen) oder *keine* (Hilfslinie). Aussen/innen gleichen den Fräserradius aus. Bohrungen fräsen in Zustellschritten.
- **Tiefe pro Form** (2.5D): z. B. Text 0.3 mm, Tasche 2 mm, Ausschnitt durchs Material. Reihenfolge im G-Code automatisch: Bohrungen, Taschen, Innenkonturen, zuletzt aussen.
- **Berechnen** zeigt den Werkzeugweg im Editor, **3D-Ansicht** dreht ihn, **Als Auftrag laden** schickt ihn in den Reiter Auftrag. Zeichnungen lassen sich auf dem Pi speichern.
- Grenzen: kein echtes 3D-Modellieren (keine Körper/Relief aus Formen; Relief aus Bildern geht im Reiter CAM), Haltestege und Rampen-Einstich vorhanden, Ausgleich bei sehr verwinkelten Formen nur näherungsweise. Immer erst Vorschau und »Rahmen abfahren« prüfen.

### Was das CAM kann
- **Text:** alle TrueType/OpenType-Schriften des Systems (eigene `.ttf` in den Ordner `fonts/` legen).
  *Kontur* fährt die Buchstabenränder ab (Gravur mit V-Stichel), *Füllen* räumt die Fläche aus.
- **SVG:** Pfade, Rechtecke, Kreise, Polygone, Transformationen. Text im SVG vorher in Inkscape in Pfade wandeln.
- **Bild:** *Graustufen* = Relief (dunkel = tief) oder Laser-Leistung; *Schwarz-Weiss*; *Gerastert* (Laser).
- **Planfräsen:** Fläche abfräsen (Opferplatte planen).
- Laser: Haken bei Werkzeug *Laser* setzen. Voraussetzung: `$32=1` im Controller.

Bei einem V-Stichel hängt die Strichbreite von der Tiefe ab. Dafür gibt es im CAM-Reiter einen kleinen Rechner.

## Konfiguration (`config.json`)

- Der Zugang ist immer geschützt (siehe Benutzer). Es gibt kein `auth` mehr in der Konfiguration.
- `serial.port`: `auto` oder fester Pfad, z. B. `/dev/ttyUSB0`.
- `camera`: USB-Webcam (siehe unten). `camera_url`: optional, fremder MJPEG-Stream statt der USB-Kamera.
- Dateien liegen unter `data/jobs/`.

## Benutzer

Beim ersten Aufruf im Browser legst du den Admin an. Danach braucht jeder Zugriff eine Anmeldung (Cookie, 30 Tage mit »Angemeldet bleiben«).

| Rolle | Darf |
|---|---|
| Betrachter | zusehen: Position, Vorschau, Fortschritt, Kamera |
| Bediener | zusätzlich fräsen, verfahren, Nullpunkt, CAM, Dateien, Konsole (ohne gefährliche `$`-Befehle) |
| Admin | zusätzlich Benutzer, Einstellungen, GRBL-Parameter, Kamera-Konfiguration |

- Passwörter werden mit scrypt gespeichert (`data/users.json`), nach 5 Fehlversuchen wird die IP 5 Minuten gesperrt.
- Rollen- und Passwortänderungen gelten sofort, laufende Sitzungen werden getrennt.
- Alle wichtigen Aktionen stehen mit Benutzername im Protokoll (`data/audit.log`).
- Passwort vergessen: `python3 server.py passwd NAME` auf dem Pi. Weitere Befehle: `users`, `useradd NAME ROLLE`, `setrole NAME ROLLE`, `userdel NAME`.
- Achtung: Ohne HTTPS gehen Passwörter im Klartext durchs Netz. Nur im vertrauten Heimnetz verwenden oder HTTPS-Proxy (z. B. Caddy) davorsetzen.

## USB-Webcam

Braucht `ffmpeg` (macht `install.sh`). Die Kamera startet nur, solange jemand zuschaut, und stoppt 5 Sekunden danach. Bei MJPEG-Kameras wird das Bild ohne Umrechnung durchgereicht (kaum Last auf dem Pi 3B), sonst rechnet ffmpeg um (dann besser 320x240 oder 640x480 bei 10 fps).
Anzeige im Reiter Steuerung und Auftrag, mit Fadenkreuz und Foto-Download. «Werkzeug verfolgen» (Klick auf die Werkzeugspitze) und «Farbmarke» (Klick auf einen farbigen Punkt) verfolgen das Werkzeug im Bild mit Spur und Abstand zur Bildmitte; das rechnet der Browser, nicht der Pi. Einstellungen (Gerät, Auflösung, Bilder/s) als Admin unter Einstellungen. Läuft nichts, steht der Grund im Kamerafeld. Der Benutzer braucht die Gruppe `video` (macht `install.sh`, danach neu starten).

## Status-Display (optional)

Ein kleines SPI-Display (Joy-IT RB-TFT1.8, ST7735, 160x128) zeigt an der Fräse Zustand, X/Y/Z, Spindel, Auftragsfortschritt mit Restzeit und die IP-Adresse. Verkabelung (Pi aus, nur die 7 rechten Display-Pins; die vier SD-Pins links frei): VCC an Pin 1 (3.3 V), GND an Pin 6, SCL an Pin 23 (GPIO 11), SDA an Pin 19 (GPIO 10), CS (5. Pin von links) an Pin 24 (GPIO 8), RS/DC an Pin 22 (GPIO 25), RES an Pin 18 (GPIO 24). SPI aktivieren (`dtparam=spi=on` in `/boot/firmware/config.txt`, neu starten), dann `bash tools/display-setup.sh` (macht `install.sh` automatisch, wenn `/dev/spidev0.0` da ist; überspringen mit `VECTURA_NO_DISPLAY=1`). Optionen: `--bgr` (Farben vertauscht), `--rotate 2` (180 Grad), `--dc`/`--rst` (andere Pins); sie stehen in `/etc/vectura-display.conf`. Log: `journalctl -u vectura-display -e`. Test ohne Display: `python3 tools/status_display.py --png test.png`. Ausführlich im Handbuch, Kapitel 15.

## Software-Update

Als Admin unter **Einstellungen > Software-Update**:
- **ZIP einspielen:** neue `Vectura-CNC-Software.zip` im Browser auswählen. Die Software prüft das Paket (Syntax, Import-Test), sichert die alte Version, ersetzt die Programmdateien und startet sich selbst neu. Die Seite lädt danach von selbst neu, Anmeldungen bleiben gültig.
- **Von Adresse aktualisieren:** Link zu einer ZIP-Datei eintragen (z. B. GitHub-Archiv `https://github.com/BENUTZER/REPO/archive/refs/heads/main.zip` oder eine Datei auf deinem Server). **Auf Update prüfen** zeigt die verfügbare Version, **Von Adresse aktualisieren** spielt sie ein.
- **Zurückrollen:** die letzten 5 Versionen werden gesichert und lassen sich per Knopf wiederherstellen.

`config.json`, `data/` (Benutzer, Aufträge, Protokoll) und `fonts/` bleiben immer unverändert. Während eines Auftrags wird nicht aktualisiert. Ein fehlerhaftes Paket wird vor dem Einspielen abgelehnt, die laufende Version bleibt dann unberührt.
Neue Systempakete (apt) installiert das Update nicht: dafür einmal `sudo ./install.sh` ausführen.
Ohne Weboberfläche: `python3 updater.py apply DATEI.zip` bzw. `python3 updater.py rollback`, danach `sudo systemctl restart cnc-station`.

## Neu in 3.0

- **Höhenkarte (Auto-Leveling)** (Steuerung): Raster mit der Z-Sonde abtasten, Karte speichern, per «Auf Auftrag» wird der geladene Auftrag der gemessenen Oberfläche angepasst. Nur GRBL.
- **Ab Zeile fortsetzen** (Auftrag): nach Abbruch, Stromausfall oder Fräserbruch ab einer Zeile weiter. Spindel, sichere Höhe, Vorschub werden aus den Zeilen davor rekonstruiert; die Maschine fährt erst hoch, dann seitlich, dann runter. Nullpunkt darf sich nicht verändert haben.
- **Werkstatt:** Werkzeugbibliothek (in CAM und Fräsen mit «Aus Bibliothek» übernehmen), Betriebsstunden pro Werkzeug, Wartungsaufgaben mit Fälligkeit, Auftragsprotokoll.
- **Start-Prüfung:** Vor jedem Start Checkliste und Warnungen (Auftrag ausserhalb des Tisches, zu tief, Wartung fällig …). Abschaltbar im Maschinenprofil.
- **Meldungen** (Einstellungen): Push (z. B. ntfy.sh), Webhook oder E-Mail bei Auftrag fertig, Alarm, NOT-HALT, Wartung fällig.
- **Import:** DXF (Linien, Polylinien, Kreise, Bögen) und PDF (Vektoren; braucht `poppler-utils`).
- **CAM:** Haltestege (Anzahl, Breite, Höhe) und Rampen-Einstich statt senkrechtem Eintauchen.
- **Kamera-Kalibrierung:** Kamera fest über dem Tisch. «Kalibrieren»: Werkzeugspitze an mindestens 3 verteilte Stellen fahren und jeweils im Bild anklicken. Danach «Klick-Fahrt» (Werkzeug zum Klickpunkt fahren) und «Nullpunkt klicken» (X0/Y0 dorthin, nur GRBL). Die Kalibrierung wird im Browser gespeichert. Bewegt sich die Kamera, neu kalibrieren.
- **Spannmittel (Schrauben, Klemmen):** Im Reiter Fräsen auf den Tisch setzen (rund oder eckig, mit Höhe über Z0). Der Fräserradius wird als gestrichelter Rand mitgerechnet. Berechnen, Laden und Start-Prüfung melden Kollisionen, im Editor erscheinen rote Kreuze, und der **Start wird gesperrt**, solange der Weg ein Spannmittel unterhalb seiner Höhe trifft. Die Positionen gelten bezogen auf X0/Y0, also am besten mit Nullpunkt in der Tischecke. Geprüft wird der Weg im G-Code, nicht die Spindel oder der Fräserschaft.
- **Fräser auf der Zeichnung:** Im Reiter Fräsen zeigt ein grüner Kreis live, wo der Fräser steht. «Punkt wählen» (rastet an Ecken und Mittelpunkten ein), dann «Fräser hierhin fahren» (hebt zuerst auf die sichere Höhe) oder den Fräser mit den kleinen Pfeilen von Hand an die echte Stelle auf dem Werkstück bringen und «Hier nullen + Bahn berechnen»: die Fräser-Position gilt dann als dieser Zeichnungspunkt, die Bahn wird neu berechnet. Z bleibt unberührt (Z-Nullpunkt separat). Der gezeichnete Tischrahmen stimmt nur, solange der Nullpunkt in der Tischecke liegt.
- **Material-Auswahl:** In CAM und Fräsen «Material wählen → Werkzeug vorschlagen»: 13 Materialien (Hölzer, MDF, Acryl, Kunststoff, Alu blank/eloxiert, Messing, Kupfer, Platine, Carbon, Balsa), je für Gravieren, Ausschneiden und Tasche mit Empfehlung und Alternative samt Startwerten. Angezeigt werden Drehzahl, Fräsgeschwindigkeit (Vorschub), Schnittgeschwindigkeit und ob manuell gekühlt werden muss (mit Hinweis, z. B. Öl bei Alu, kein Alkohol auf Acryl). Wer zuletzt ein Material mit Kühlung gewählt hat, bekommt in der Start-Prüfung eine Kühl-Abfrage. Die Drehzahl wird über das Maschinenprofil (S max $30 und Drehzahl bei S max) in den S-Wert umgerechnet.
- **Hilfe-Assistent** (Symbol «Hilfe» unten links): beantwortet Fragen wie «Wie graviere ich Alu?», «Fräser bricht», «Alarm 2» aus einer eingebauten Wissensbasis (ca. 30 Themen, läuft offline). «Lage prüfen» schaut auf Verbindung, Alarm, Auftrag, Wartung und Werkzeug. Optional: In den Einstellungen einen API-Schlüssel eintragen, dann beantwortet ein KI-Modell auch freie Fragen (braucht Internet; Frage und Maschinenlage werden dann an den Dienst gesendet). Die Werte sind Startwerte aus allgemeiner Erfahrung, am Reststück testen. Die KI-Anbindung ist nicht gegen den echten Dienst getestet.
- **NOT-HALT:** Roter Knopf immer sichtbar. Er ist Software und **kein Ersatz für einen Hardware-Not-Aus** in der Netzzuleitung.

- **Pfeiltasten-Steuerung im Fräsen:** Pfeil-Kreuz plus Z▲/Z▼, Schritt von 0.01 mm bis «Dauer» (gedrückt halten); optional fahren die Tastatur-Pfeile (Bild↑/↓ = Z) den Fräser statt die Form zu verschieben.
- **Frästisch kalibrieren (Fräsen):** Fräser nacheinander an die vier Ecken fahren, je «Ecke setzen» tippen → Breite/Höhe werden berechnet und als Tischgrösse übernommen (Zeichenfläche, Kollisions- und Randprüfung). Optional wird der Nullpunkt auf die Ecke «Links unten» gelegt (GRBL). Warnung, wenn die Ecken nicht rechtwinklig liegen.
- **Seitenverkehrte Ansicht korrigieren:** Läuft die Fräse physisch anders als die Anzeige (z. B. Fräser erscheint links, steht aber rechts), im Reiter Fräsen unter «Frästisch kalibrieren» «X-Achse läuft nach links» / «Y-Achse läuft nach vorn» umschalten. Die 4-Ecken-Kalibrierung erkennt die Richtung automatisch und legt den Nullpunkt auf die untere Ecke der Ansicht.
- **Bildauswahl zeigt auch den Katalog:** In «Aus Bibliothek wählen …» erscheinen unten alle Katalog-Werkzeuge (inkl. aller Bohrer) mit Bild. Antippen nimmt sie in die Bibliothek auf und übernimmt die Werte.
- **Hilfe-Knopf verschiebbar:** Den Assistenten-Knopf mit dem Finger/der Maus an eine freie Stelle ziehen (Position wird gemerkt); er ist kleiner und halbtransparent, die Seiten haben unten Platz, damit nichts verdeckt bleibt.
- **Wandwinkel (schräge Wand):** In den Eigenschaften einer Form (Tasche, innen, aussen herum) «Wandwinkel °» eintragen (0 = senkrecht, max. 60). Tasche/Loch werden nach unten kleiner, die Aussenkontur grösser; gerechnet wird Schicht für Schicht (Zustellung = Schichthöhe, klein = glatter). Stufen: Formen mit unterschiedlicher Tiefe übereinanderlegen.
- **Spezialformen ausfräsen:** Unter den Werkzeugen: Stern, Herz, Sechseck, Achteck, Dreieck, Pfeil, Kreuz, Zahnrad, Langloch mit Breite (und Zacken/Zähnen) wählen, «Form einfügen» (in der Tischmitte, danach verschieb- und skalierbar, auf Wunsch komplett ausgefräst). Jede andere geschlossene Form (Rechteck, Kreis, Ellipse, Polygon, importierte Kontur) wird mit «Auswahl ausfräsen» zur Tasche.
- **Fläche ausfräsen (Reiter Fräsen):** «Fläche ausfräsen» (Rechteck aufziehen) oder «Fläche frei» (Polygon) markiert die Fläche, die komplett ausgeräumt wird; die Fräsbahn wird sofort berechnet und angezeigt. «Ganzer Tisch» markiert die ganze Tischfläche (Planfräsen). Tiefe, Zustellung und Überlappung stehen im Kasten «Fräsen» bzw. in den Eigenschaften der Fläche.
- **Werkzeugart «Bohrer» (Reiter Fräsen):** Neben Fräser und Laser wählbar; blendet Fräs-Optionen aus, schaltet auf das Werkzeug «Bohrung» und bohrt in Stufen (Zustellung). Katalog-Bohrer jetzt bis Ø 4 mm.
- **Ansicht um 180° drehen:** Knopf unter «Frästisch kalibrieren» spiegelt X und Y zugleich, falls die Anzeige gegenüber der echten Fräse auf dem Kopf steht.
- **Bohrer im Katalog:** Ø 0.5 bis 4 mm (grössere passen nicht in die Spannzange; grosse Löcher besser mit dem Schaftfräser kreisförmig fräsen). Im Reiter Fräsen «Bohrung» setzen; Bohren geschieht in Stufen.
- **Werkzeug-Auswahl:** «Aus Bibliothek wählen …» öffnet die Bildauswahl mit Beschreibung (im Reiter Fräsen und in Import & CAM); die Dropdown-Liste gibt es nicht mehr.
- **Fräsen = Zeichnen + Schrift-Gravur:** Der Reiter «Zeichnen» heisst jetzt «Fräsen». Text (Schriftart, Höhe, Ausrichtung, Zeichenabstand, mehrzeilig) setzt du direkt auf dem kalibrierten Tisch. Im Reiter «Import & CAM» bleiben Vektor-Import, Bild und Planfräsen.
- **Umbenannt in «Vectura CNC Software».** Interne Ordner-/Dienstnamen (`cnc-station`) bleiben, damit Updates weiterlaufen.

## Grenzen (ehrlich)

- GRBL 1.1 (Arduino-Boards wie die 3018), Marlin eingeschränkt. Höhenkarte und Kamera-Nullpunkt nur GRBL. Kein automatischer Werkzeugwechsler (der Assistent führt dich von Hand durch). Kein V-Carve und keine Helix-Einfahrt.
- Ein Z-Neutaster nach dem Wechsel geht über die Z-Sonde im Reiter Steuerung.
- Vorschau ist eine 2D-Draufsicht, kein 3D.
- Kein Kerning in Texten. Konturfräsen ohne Werkzeugradius-Ausgleich (Fräser fährt auf der Linie).
- Während eines Auftrags wird bewusst nicht gerechnet, damit der Vorschub nicht ruckelt.
- Die Software wurde gegen einen **simulierten GRBL-Controller** und im Browser getestet (`python3 tests/test_all.py`),
  **nicht an einer echten Fräse**. Ersten Lauf deshalb ohne Werkstück, mit angehobenem Z und Finger am Not-Aus.
  Die Software ersetzt keinen Hardware-Not-Aus.

## Test

```
python3 tests/test_all.py        # Einheiten, CAM, kompletter Ablauf gegen tools/fake_grbl.py
```


## Schriften
Im Ordner `bundled_fonts/` (wird bei Updates immer erneuert) liegen Arial (Liberation Sans, auch fett), Helvetica (TeX Gyre Heros), Antiqua (TeX Gyre Pagella) und Edwardian Script ITC (von Michel Gerber bereitgestellt, nur für den eigenen Gebrauch: vor einer Weitergabe der Vectura CNC Software aus `bundled_fonts/` entfernen). Eigene Schriften (`.ttf`/`.otf`) kommen in den Ordner `fonts/` und erscheinen nach einem Neustart automatisch in der Schriftliste.

## Andere Steuerungen: Marlin
Unter Einstellungen → Verbindung gibt es «Steuerung»: GRBL (Standard) oder Marlin. Bei Marlin übersetzt die Station die Befehle selbst: Verfahren (G91/G1/G90), Nullpunkt (G92), Referenzfahrt (G28), Entsperren (M999), Halt/Stopp (Pause bzw. M410), Vorschub-Übersteuerung (M220). Mehrere G-Befehle in einer Zeile werden aufgeteilt, die Position kommt per M114.
Grenzen: Baudrate 250000 wird nicht unterstützt (Marlin auf 115200 stellen oder 230400 verwenden); Spindel-/Laser-Übersteuerung, Eilgang-Übersteuerung und Z-Sonde (G38.2) hängen von der Marlin-Konfiguration ab; Marlin meldet «ok» schon bei Annahme der Zeile, «Fertig» gilt deshalb, sobald die Maschine stillsteht. Die Marlin-Firmware muss für Fräse/Laser konfiguriert sein (SPINDLE_FEATURE oder SPINDLE_LASER_ENABLE). Getestet nur gegen einen Simulator.


## Prüfen, ob das Update wirklich läuft
Die Version steht im Menü unter «Über Vectura CNC Software» (4.32.7). Zeigt sie noch 3.0.0 oder heisst der Reiter noch «Zeichnen», läuft die alte Version noch:
1. ZIP entpacken und den Ordner `cnc-station` über den bestehenden Ordner kopieren (`config.json` und `data/` bleiben unangetastet).
2. Dienst neu starten: `sudo systemctl restart cnc-station`
3. Im Browser hart neu laden (Strg+F5, am Handy: Seite schliessen und neu öffnen).
Alternativ im Browser unter Einstellungen → Update die ZIP-Datei hochladen: der Dienst startet danach selbst neu.

## Neu in 3.5.0 (Reiter «Fräsen»)
- **Loch fräsen (Spirale):** Kreis zeichnen, Art «Loch fräsen (Spirale, nur Kreis)». Der Fräser fährt spiralförmig hinunter – für Löcher, die grösser als der Fräser sind.
- **Wenden / Rückseite:** Bereich «Wenden» aufklappen, Achse eintragen (leer = Tischmitte), «Passbohrungen setzen» und «Spiegeln». Texte werden mitgespiegelt.
- **Zeichnung im Kamerabild:** In der Kamera-Kalibrierung «Formen»/«Fräsbahn» einblenden.
- **Abtrag-Vorschau:** Nach «Berechnen» zeigt der Knopf das erwartete Fräsergebnis (vereinfacht, Flachfräser).
- **Bild / Logo → Kontur:** Bild laden, Breite und Schwelle wählen, «Konturen erzeugen».
Getestet nur im Simulator und Browser, nicht an der echten Fräse.

## Neu in 3.6.0 (Reiter «Fräsen»)
- **3D-Ansicht des Tisches:** Der Knopf «3D-Ansicht» geht jetzt immer, auch ohne berechnete Fräsbahn. Du siehst den Tisch mit Raster, Achsen X/Y und deinen Formen. Ziehen = drehen, Mausrad = zoomen, «Drehen» = automatische Drehung.
- **Rechte Maustaste:** Im Zeichenfeld verschiebt Rechts-Ziehen die Ansicht. Ein einfacher Rechtsklick öffnet ein Menü (Duplizieren, Löschen, Rückgängig, Ansicht einpassen, 3D-Ansicht); bei einem Polygon in Arbeit schliesst er es ab. In der 3D-Ansicht dreht die rechte Maustaste den Tisch (ab 3.8.2; Umschalt = schieben).
Getestet nur im Browser/Simulator.

## Neu in 3.7.0
- **Text auf Bogen:** Text anklicken, «Bogenradius» eintragen (0 = gerade). X/Y ist dann der Kreismittelpunkt; «Oben» = aussen lesbar, «Unten» = innen lesbar. Die Fräsbahn folgt exakt dem Kreis, die Vorschau ist angenähert.
- **QR-Code:** Bereich «QR-Code» im Reiter Fräsen. Der Code wird als viele kleine Taschen eingefügt (gelesen mit einem Referenz-Decoder getestet). Ein Modul sollte mindestens 1,5 × so breit wie der Fräser sein. «Helle Module ausfräsen» fräst zusätzlich einen hellen Rahmen für dunkles Material. Immer mit dem Handy prüfen.
- **Vorlagen:** Karte «Vorlagen»: Namensschild, Schlüsselanhänger, rundes Schild mit Bogentext oder eigene Zeichnung samt Fräs-Einstellungen speichern und laden.
- **Ebenen-Liste:** Karte «Ebenen»: Auge (ausblenden, wird nicht gefräst), Schloss (gegen Verschieben sperren), Reihenfolge, Umbenennen (Doppelklick), Löschen.
- **Werkzeugverschleiss:** Im Reiter Werkstatt pro Werkzeug Standzeit (h) und/oder Schnittweg (m) eintragen und das Werkzeug «Aktiv» setzen. Nach jedem Auftrag wird gezählt (Abbruch anteilig). Ab 80 % Warnung, auch in der Start-Prüfung. «Neu (Zähler 0)» nach dem Fräsertausch. Die Grenzen sind Erfahrungswerte; die Software misst den echten Zustand nicht.
- **Bild/Logo → Kontur, Taschen:** Innenlöcher werden bei «Flächen ausfräsen» mit ausgefräst (Taschen kennen keine Inseln); bei Logos mit Löchern «Linien» wählen.
Getestet nur im Browser und Simulator, nicht an der echten Fräse.

## Neu in 3.8.0 (3D-Formen im Reiter «Fräsen»)
- **3D-Formen:** Zeile «3D-Form»: Kugelmulde, Kegelsenkung, Rampe/Schräge, runde Rinne, V-Rinne, Kuppel (erhaben). Breite, Länge, Tiefe eintragen, «3D-Form einfügen». Die Fräsbahn folgt der echten Oberfläche: erst Schruppen in Stufen, dann Schlichten in feinen Bahnen.
- **Werkzeugform:** In den Einstellungen «Flach», «Kugel» oder «V-Spitze» (mit Spitzenwinkel) wählen; aus der Bibliothek wird sie automatisch übernommen. Für 3D-Formen sind Kugelfräser (Mulden, Rinnen) und V-Stichel (Kegel, V-Rinne) am besten, mit dem Flachfräser bleiben Stufen stehen.
- **Fase / Abschrägung:** Bei Rechteck, Kreis und Polygon das Feld «Fase Breite» ausfüllen (Tiefe und Seite einstellbar). Sauber wird die Kante mit V-Stichel oder Kugelfräser.
- **Höhenbild:** Knopf «Höhenbild …», Graustufenbild laden: hell = hoch, dunkel = tief (umkehrbar). Das Bild wird auf höchstens 160 Punkte verkleinert.
- **3D-Körperansicht:** «3D-Ansicht» zeigt mit «Körper» das gefräste Werkstück schattiert und drehbar (rechnet bei Bedarf selbst). Form anklicken = auswählen, gedrückt halten = verschieben; danach wird neu gerechnet. Leere Fläche ziehen = drehen, rechte Maustaste = Ansicht schieben.
- Die Abtrag-Vorschau berücksichtigt jetzt Kugel- und V-Form.
- Grenzen: Rastermass ca. 0,25 mm; sehr grosse Formen werden gröber gerechnet. Laser kann keine 3D-Formen. Getestet nur mit einer Referenz-Simulation des G-Codes, im Browser und im Fräsen-Simulator, nicht an der echten Fräse. Erst auf Abfallmaterial probieren.

## Neu in 3.8.1
- **Masse eintippen:** Form anklicken, dann im Feld exakte Werte in mm eingeben: Kreis (Durchmesser, Mitte), Ellipse (Durchmesser X/Y), Linie (Start, Ende, Länge, Winkel), Rechteck (Breite, Höhe, Eckenradius), Linienzug/Polygon (Gesamtbreite und -höhe, Position). Getestet nur im Browser.

## Neu in 3.8.3
- **Tisch direkt drehen:** Im Zeichenfeld die rechte Maustaste gedrückt halten und ziehen: der Rastertisch kippt und dreht sich samt Formen (und Körper/Fräsbahn). Form anklicken und ziehen verschiebt sie auch in der 3D-Ansicht; Umschalt oder mittlere Maustaste schiebt die Ansicht; «Zurück zu 2D» (oder ein Zeichenwerkzeug wählen) geht zurück. Rechtsklick ohne Ziehen öffnet weiter das Menü. Das separate 3D-Fenster ist weg. Neue Formen zeichnest du in 2D. Getestet nur im Browser.

## Neu in 3.8.4
- 3D-Drehung mit echter Perspektive und fester Skalierung (der Tisch wird beim Drehen nicht mehr grösser/kleiner), Kanten bleiben gerade.

## Neu in 3.9.0
- **Tisch als Aluminium-Profilplatte:** In der 3D-Ansicht siehst du den Frästisch wie in echt: 5 Leisten mit T-Nuten dazwischen, Raster (10 mm, alle 50 mm kräftiger) darüber. Das Werkstück («Körper») erscheint nur dort, wo gezeichnet ist (Zeichnung plus 5 mm Rand). Leistenzahl und Nutbreite sind geschätzt, nicht gemessen.

## Neu in 3.9.1
- **Tisch immer als Aluminium-Profilplatte:** Auch in der normalen 2D-Ansicht siehst du jetzt die 5 Leisten mit Nuten, Raster darüber. Formen haben einen dunklen Rand, damit sie auf dem hellen Tisch lesbar bleiben.
- **Kugel-Drehung:** Rechte Maustaste halten und ziehen dreht den Tisch frei in alle Richtungen, auch von unten (kein Anschlag). Ansicht «Von unten» im Menü.
- **Drehringe:** Rot = um X, grün = um Y, blau = um Z. Ring anfassen und ziehen dreht genau um diese Achse. Getestet nur im Browser.

## Neu in 3.9.2
- Ein Klick ins Leere in der gedrehten Tischansicht bringt die Draufsicht (2D) zurück.
- «Ganzer Tisch» legt nur noch ein einziges Rechteck an; mehrfaches Klicken stapelte halbtransparente Flächen und färbte den Tisch rosa.

## Neu in 3.9.3
- Die 3D-Ansicht startet deckungsgleich mit 2D (gleicher Massstab, gleiche Rasterweite). Das Raster hat in der 3D-Ansicht eine feste Weite in Millimetern und bleibt beim Drehen gleich; nur die Perspektive lässt nahe Bereiche grösser wirken.

## Neu in 3.9.4
- Taschen (ausgefräste Flächen) werden schraffiert statt deckend gefüllt; mehrere übereinanderliegende Formen färben den Tisch nicht mehr pink.
- Beim Laden der gespeicherten Zeichnung werden genau doppelte Formen entfernt (Altlast von mehrfachem «Ganzer Tisch»).

## Neu in 3.10.0 (erhabene 3D-Körper mit Bildern)
- **Bilder-Auswahl:** Im Reiter Fräsen siehst du die 3D-Formen als Kacheln mit Symbol. Vertieft: Kugelmulde, Kegelsenkung, Rampe, runde Rinne, V-Rinne. Erhaben: Kugel/Halbkugel, Quader, Würfel, Zylinder, Kegel, Kegelstumpf, Pyramide, Keil, Satteldach.
- **Erhaben heisst:** Der Körper bleibt stehen, das Material rundherum wird bis zur eingegebenen Höhe abgetragen («Freiräumen rundherum» einstellbar, Standard 4 mm). Die Fräszeit wird bei grossen Körpern schnell lang (feine Schlichtbahnen), siehe Dauer nach «Berechnen».
- Keil: «Höchste Seite» wählbar; Satteldach: Richtung des Firsts wählbar. Würfel = Quader mit gleichen Massen (Breite eintragen). Getestet gegen eine Simulation des G-Codes und im Browser, nicht an der echten Fräse.

## Neu in 3.11.0
- Aufgeräumte Palette im Reiter Zeichnen: **Formen · Schrift · 3D-Körper · Bild & QR · Wenden**.
- Neuer Schrift-Reiter: Text, Schriftart, Schriftgrösse (mm), **Fett**, *Kursiv*, VERSALIEN, Ausrichtung, Zeichen- und Zeilenabstand, Bogenradius, Bearbeitung; «Text einfügen» setzt in die Tischmitte.
- Fett/Kursiv wählen die passende Schriftvariante; fehlt Kursiv, wird 12° schräg gestellt; fehlt Fett, erscheint eine Warnung.

## Neu in 3.11.1
- Reiter «Formen» wie bei den 3D-Körpern als Symbolraster: Zeichenwerkzeuge und Spezialformen (Stern, Herz, Sechseck, Achteck, Dreieck, Pfeil, Kreuz, Zahnrad, Langloch) mit Bildern.

## Neu in 3.11.2
- 3D-Körper erscheinen in der 3D-Ansicht sofort als echte Körper (ohne «Berechnen»).
- Fix: Wurde ein Körper gelöscht, während die Bahn noch berechnet wurde, blieb die orange Grundfläche stehen; veraltete Berechnungen werden jetzt verworfen.

## Neu in 3.12.0
- Reiter «Formen» wie die 3D-Körper: Symbol anklicken (Rechteck, Quadrat, Kreis, Ellipse, Dreieck, Sechseck, Achteck, Stern, Herz, Pfeil, Kreuz, Zahnrad, Langloch, Linie, Bohrung), Breite/Höhe/Drehung/Bearbeitung eingeben, einfügen. Zeichnen mit der Maus steht darunter.
- 3D-Ansicht: gewählte Form (auch 3D-Körper) mit «⟲ 15° / ⟳ 15°» drehbar; unberührte Fläche bleibt als Tisch sichtbar.

## Neu in 3.12.1
- 3D-Ansicht: Der Rohling liegt als Block auf dem Tisch (Tischoberfläche bei −Materialdicke); erhabene Körper stehen auf dem Tisch statt in ihn hineinzureichen.

## Neu in 3.12.2
- 3D-Ansicht: Rohling-Dicke passt sich der tiefsten Form an, hohe Körper stehen komplett auf dem Tisch.

## Neu in 3.12.3
- 3D-Ansicht: erhabene Körper (Zylinder, Kugel, Kegel, Pyramide, Würfel …) werden als echte Körper mit der eingestellten Höhe auf dem Tisch dargestellt, nicht mehr als Scheibe in einem Loch.

## Neu in 3.12.4
- 2D-Ansicht: Zylinder, Kegel, Kugel, Halbkugel und Kegelstumpf werden rund statt viereckig dargestellt.

## Neu in 3.13.0
- 3D-Körper: neue Formen **Bohrung** (rund, flacher Boden, Durchmesser + Tiefe) und **Abfräsung** (rechteckige Tasche mit Tiefe). Sie landen in der Mitte der gewählten Form, sind dort in 3D sichtbar und werden mit «Berechnen» in die Fräsbahn aufgenommen.

## Neu in 3.13.1
- Formen: neue Symbole **Bohrloch Ø** (Durchmesser + Tiefe, spiralförmig gefräst) und **Abfräsung** (Rechteck-Tasche mit Tiefe); neues Feld **Tiefe mm** für jede eingefügte Form; Bohrung/Abfräsung kommen in die Mitte der gewählten Form.

## Neu in 4.0.0
- **Umbenannt in «Vectura CNC Software»** mit neuem Logo (Kopfzeile, Menü, «Über», Browser-Symbol). Interne Ordner-/Dienstnamen (`cnc-station`) bleiben, damit Updates weiterlaufen. Die Update-Datei heisst jetzt `Vectura-CNC-Software.zip`.

## Neu in 4.0.1
- Formen: Zahnrad mit sauberen Zähnen (Standard 12) statt verzerrt; Sechseck, Stern, Herz, Pfeil, Kreuz u. a. werden nicht mehr gestaucht (nur Breite).

## Neu in 4.1.0
- Neue Bearbeitung **«Umgebung ausräumen (Form bleibt stehen)»** für alle geschlossenen Formen (z. B. Zahnrad, Stern, Logo): rundherum wird das Material bis zur Tiefe weggefräst, die Form bleibt als Insel stehen. Der Rand ist einstellbar («Rand mm» beim Einfügen bzw. «Freiräumen rundherum mm» in den Eigenschaften).

## Neu in 4.1.1
- Tiefe wählbar auch beim Zeichnen mit der Maus (Feld «Tiefe mm für gezeichnete Formen»: Bohrung, Rechteck, Kreis, Linie …).

## Neu in 4.1.2
- Bohrungen/Abfräsungen, die auf eine Form gesetzt wurden (2D und 3D), gehören jetzt zu ihr: Löschen der Form löscht sie mit, Verschieben (Maus, Pfeiltasten) nimmt sie mit.

## Neu in 4.2.0
- Text-Vorschau (2D und 3D) zeigt jetzt sofort die echte Schrift (z. B. Edwardian), mit Fett/Kursiv/Versalien/Bogen, genau wie später gefräst. Vorher kam zuerst eine Ersatzschrift.
- Hinweise zur Schrift-Lizenz in README/SCHRIFTEN.txt vereinfacht.

## Neu in 4.2.1
- Alte Ersatzschriften («… Ersatz TeX Gyre …») erscheinen nicht mehr in der Schriftliste; Fett-/Kursiv-Varianten stehen nicht mehr einzeln drin (dafür die Häkchen Fett / Kursiv).

## Neu in 4.3.0
- Aufgeräumte Darstellung im Reiter Zeichnen: kompaktere Symbolraster mit Titeln, Eingabezeilen als eigene Felder, grössere Zeichenfläche, «Frästisch kalibrieren» und «Fräser auf der Zeichnung» als einklappbare Bereiche (standardmässig zu).

## Neu in 4.3.1
- Reiter Schrift: Fett, Kursiv und Versalien als Schalter direkt neben Schriftart und Höhe, übrige Felder kompakt in einer Zeile.

## Neu in 4.3.2
- Zeichnen-Reiter deutlich weniger lang: Fräsen-Einstellungen über die volle Breite in mehreren Spalten, Listen (Ebenen, Vorlagen, Zeichnungen) mit begrenzter Höhe und eigenem Scrollen.

## Neu in 4.3.3
- Neues Logo: roter Frässpindel-Kopf mit Fräser (aus dem neuen Entwurf), im Kopfbereich etwas grösser.

## Neu in 4.3.4
- «Über Vectura CNC Software»: Hersteller Gerber Backoffice Solutions mit Webseite und Firmen-E-Mail.

## Neu in 4.4.0
- Update direkt von GitHub: Einstellungen > Software-Update > «Auf Update prüfen» / «Von GitHub aktualisieren» (Quelle: github.com/migerber77/Repo-vectura-cnc-software, Branch main). Der Pi braucht Internet. Sicherung, Prüfung und Zurückrollen wie bisher; Konfiguration, Benutzer, Aufträge und Schriften bleiben erhalten. Eine eigene ZIP-Adresse ist weiterhin möglich.
- Versionsvergleich: «neuer» nur, wenn die Version auf GitHub wirklich höher ist.

## Neu in 4.4.1
- Neues Schriftbild «VECTURA CNC Software» in einer Zeile im Kopfbereich (aus dem neuen Entwurf).

## Neu in 4.4.2
- Neuer NOT-HALT-Knopf (rot mit gelbem Ring, «EMERGENCY STOP / NOT-AUS») nach neuem Entwurf. Ausgelöst: dunkler, roter Rahmen und Pulsieren.

## Neu in 4.5.0
- HTTPS mit Let's Encrypt: eingebauter TLS-Server (zusätzlich zu HTTP), Skript `tools/https-setup.sh`, Einstellungen > HTTPS. Das Zertifikat wird von der Station stündlich auf Änderungen geprüft und nach einer Erneuerung ohne Neustart neu geladen. Der Anmelde-Cookie ist über HTTPS «Secure».

## HTTPS (Let's Encrypt)
Let's Encrypt stellt nur Zertifikate für **Domainnamen** aus, nicht für IP-Adressen wie 10.0.55.243. Du brauchst also einen Namen (z. B. `cnc.deine-domain.ch`).

**Variante A: Pi aus dem Internet erreichbar (einfach, erneuert sich selbst)**
1. Bei deinem DNS-Anbieter: `cnc.deine-domain.ch` auf deine Internetadresse zeigen lassen.
2. Im Router: Port 80 auf den Pi weiterleiten (und bei Bedarf 8443 bzw. 443, um von aussen zuzugreifen).
3. Auf dem Pi: `sudo ./tools/https-setup.sh cnc.deine-domain.ch deine@mail.ch`
   (mit `--port 443`, wenn die Adresse ohne Portnummer funktionieren soll).
4. Fertig: `https://cnc.deine-domain.ch:8443`. Erneuert wird automatisch (certbot-Timer; Test: `sudo certbot renew --dry-run`).

**Variante B: Pi nur im Heimnetz (DNS-Bestätigung)**
Der Name zeigt im Heimnetz auf die interne Adresse des Pi (Router-DNS oder `hosts`-Datei). Zum Bestätigen legt certbot einen TXT-Eintrag fest: `sudo ./tools/https-setup.sh cnc.deine-domain.ch deine@mail.ch --dns`. Die Erneuerung ist dann von Hand (Befehl wiederholen, ca. alle 80 Tage), oder du nutzt ein certbot-DNS-Plugin deines Anbieters.

In Einstellungen > HTTPS kannst du HTTPS ein- und ausschalten, den Port ändern und die Umleitung von HTTP einstellen. Das Umleiten gilt nur, wenn die Seite über den eingetragenen Domainnamen aufgerufen wird; über die IP-Adresse bleibt HTTP erreichbar (dort würde das Zertifikat nicht passen). Startet HTTPS nicht (z. B. Zertifikat fehlt), läuft die Station weiter mit HTTP.

## Neu in 4.5.1
- «Import & CAM» ist jetzt Teil des Reiters «Fräsen»: oben umschalten zwischen «Zeichnen & Formen» und «Datei / Bild importieren (CAM)». Ein Reiter weniger im Menü.
- Fehler behoben: Die HTTPS-Karte in den Einstellungen (4.5.0) wurde nicht geladen. Sie zeigt jetzt Status und Ablaufdatum an.

## Neu in 4.5.2
- Reiter heisst jetzt «Fräsen & CAM»; der alte Eintrag «Import & CAM» fehlte nur im oberen Menü, nicht im seitlichen Menü, und ist jetzt überall weg.

## Neu in 4.5.3
- 3D-Ansicht: Die mm-Beschriftung des Tisches (X und Y) steht jetzt am Tischrand in der 3D-Ansicht und dreht beim Drehen mit. Sie liegt immer an den Kanten, die dem Betrachter am nächsten sind.

## Neu in 4.6.0
- Neuer Bereich «Norm-Teile» im Reiter Fräsen & CAM (neben Formen, Schrift, 3D-Körper): Durchgangsloch (ISO 273 mittel), Gewinde-Kernloch, Zylindersenkung (DIN 974), Kegelsenkung 90° (Senkschraube), Lochkreis, Lochraster und Passfedernut (DIN 6885, Form A). Grösse wählen (M3 bis M12 bzw. Wellen-Ø 8 bis 50 mm), Tiefe eingeben, einfügen. Die Teile kommen in die Mitte der gewählten Form und bleiben mit ihr verbunden (verschieben, löschen). Die Werte sind Richtwerte; bitte vor dem Fräsen gegen die Normtabelle prüfen.

## Neu in 4.7.0
- Neuer Bereich «Bearbeiten» im Reiter Fräsen & CAM:
  - **Kopieren in Reihe** (Spalten × Zeilen, Schritt X/Y) und **im Kreis** (Anzahl, Gesamtwinkel, Mittelpunkt, mitdrehen). Löcher und Abfräsungen der Form werden mitkopiert.
  - **Spiegeln** links↔rechts oder oben↔unten (an der Kante, an der Mitte, an der Referenzform oder an der Tischmitte), mit oder ohne Original. Text lässt sich nur links↔rechts spiegeln.
  - **Ausrichten** an einer Referenzform oder am Tisch (links, Mitte, rechts, oben, Mitte senkrecht, unten).
  - **Boolesche Operationen** mit einer Referenzform: Vereinigen, Abziehen, Schnittmenge. Entsteht ein Loch, kommt es als Innenkontur dazu.
  - **Kontur versetzen** (aussen/innen) als neue Form und **Ecken runden oder fasen** bei beliebigen Polygonen und Rechtecken.

## Neu in 4.8.0
- **Objektfang:** beim Zeichnen rastet der Cursor auf Ecken, Kantenmitten, Mittelpunkten und Kreis-Quadranten ein (gelbes Quadrat mit Namen). Ein/Aus mit «Objektfang» in der Werkzeugleiste.
- **Messen:** neues Werkzeug «Messen». Zwei Punkte antippen, angezeigt werden Abstand, ΔX, ΔY und Winkel.
- **Masse:** Häkchen «Masse» zeigt Breite, Höhe und Position der gewählten Form an.
- **DXF-Export:** «Als DXF exportieren» (Millimeter; Konturen als Polylinien, Kreise und Bohrungen als Kreise, Schrift als Umrisse, Ebenen nach Bearbeitung).

## Neu in 4.9.0
- Neuer Palettenreiter **Fertigteile** mit Parametern, das Teil landet in der Tischmitte:
  - **Zahnrad** nach Modul (Evolventenverzahnung, Eingriffswinkel, Bohrung) und **Zahnstange**.
  - **Fingerzinken** und **Schwalbenschwanz** (zwei passende Teile mit Spiel).
  - **Gewinde fräsen** innen und aussen: neue Bearbeitung «Gewinde fräsen» (Spirale mit Steigung, Rechtsgewinde). Braucht einen Gewindefräser, Innengewinde bekommt das Kernloch automatisch dazu.
  - **T-Nut** (Hals wird gefräst, Hinterschnitt mit T-Nutenfräser von Hand), **Nutenstein** mit Kernloch.
  - **Platte mit Eckbohrungen** (Eckenradius, Randabstand) und **Flansch** (Lochkreis).
- Hinweis: Zahnräder mit weniger als 17 Zähnen haben Unterschnitt, der nicht korrigiert wird. Alle Werte sind Richtwerte.

## Neu in 4.9.1
- Im Reiter Fräsen & CAM, Karte «Fräser auf der Zeichnung», gibt es den ein- und ausklappbaren Bereich «Spindel und Nullpunkt»: Spindel ein/aus mit S-Wert, X = 0, Y = 0, Z = 0, XY = 0, Alle = 0, «Fahre X0 Y0» und «Z hoch». So kannst du den Fräser an die echte Ecke fahren und dort nullen, ohne den Reiter zu wechseln.

## Neu in 4.10.0
- **Fräsbereich (Rohteil)** als Karte im Reiter Fräsen & CAM: Rechteck oder Kreis, gelb gestrichelt in der Zeichnung. «Aus gewählter Form» übernimmt die Grösse eines Plättchens (Kreis bleibt Kreis), «Auf Tischmitte» zentriert, «Zeichnung hineinschieben» zentriert die Zeichnung im Bereich, «Rand ausschneiden» fügt die Aussenkontur zum Ausschneiden ein.
- Formen ausserhalb des Fräsbereichs werden rot markiert, vor dem Berechnen kommt eine Rückfrage. Der Bereich wird in der Zeichnung gespeichert.

## Neu in 4.10.1
- Formen einfügen: Das Feld «Höhe» ist jetzt auch bei Dreieck, Sechseck, Achteck, Stern, Herz, Pfeil und Kreuz aktiv. Ändert man die Höhe, bekommt die Form genau diese Breite und Höhe. Bleibt der Wert unberührt, bleibt die Form proportional wie bisher. Bei Quadrat, Kreis (dort gilt der Durchmesser), Loch, Bohrung, Linie und Zahnrad bleibt es gesperrt.

## Neu in 4.10.3
- Formen einfügen: «Höhe» heisst jetzt «Höhe (Y)», «Tiefe» heisst «Tiefe / Dicke mm» (dort gehört die Materialdicke hin, zum Beispiel 1 mm für ein Plättchen). Quadrat und Kreis behalten die gesperrte Höhe, damit sie rund bzw. quadratisch bleiben.

## Neu in 4.10.4
- Der Fräsbereich bestimmt jetzt auch das Material in der 3D-Ansicht: ein Kreis zeigt ein rundes, ein Rechteck ein rechteckiges Plättchen, nur noch in dieser Grösse und nicht mehr als Klotz rund um die Zeichnung. Neues Feld «Dicke mm» in der Karte Fräsbereich (ohne Eingabe gilt die Materialdicke der 3D-Ansicht). «Aus gewählter Form» übernimmt die Tiefe der Form als Dicke, «Rand ausschneiden» nimmt diese Dicke als Tiefe.

## Neu in 4.10.5
- 3D-Ansicht: Auch ohne gesetzten Fräsbereich nimmt das Material automatisch die Form der äussersten Kontur an, wenn ein Kreis oder ein Rechteck alle anderen Formen umschliesst (und nicht als Tasche, Loch oder Innenkontur gedacht ist). Dicke = Tiefe dieser Kontur. Ein gesetzter Fräsbereich hat Vorrang.

## Neu in 4.11.0
- 3D-Ansicht: neue Auswahl «Material» mit Nussbaum (neu als Standard statt Hellbraun), Ahorn hell, Eiche, Aluminium, Messing, Acryl schwarz, Kunststoff weiss und Alu blau eloxiert. Die Wahl wird im Browser gemerkt. Gefräste Stellen erscheinen je nach Tiefe dunkler (bei Acryl schwarz heller, wie eine Gravur).

## Neu in 4.11.1
- Das Material ist jetzt auch in der 2D-Zeichnung gefüllt: Der Fräsbereich bzw. die äusserste Kontur (Kreis oder Rechteck, die alles umschliesst) erscheint in der Farbe des gewählten Materials. Die Auswahl «Material» sitzt neu in der Werkzeugleiste und gilt für 2D und 3D.

## Neu in 4.11.2
- Jede geschlossene Form mit «Kontur fräsen», «Aussen herum» oder ohne Bearbeitung (Kreis, Rechteck, Polygon) wird in der Zeichnung in der Farbe des gewählten Materials gefüllt, auch wenn kein Fräsbereich gesetzt ist oder der Fräsbereich woanders liegt. Taschen, Löcher und Innenkonturen bleiben unverändert.

## Neu in 4.11.3
- Das Material, das du im Reiter Fräsen mit «Material wählen → Werkzeug vorschlagen» auswählst (z. B. Aluminium, Messing, Hartholz), färbt jetzt auch die Formen in 2D und 3D in der Farbe dieses Materials. Es erscheint in der Auswahl «Material» der Werkzeugleiste als «Fräsen: Name». Die eigenen Farben der Auswahl bleiben als Alternative.

## Neu in 4.32.7

- **Messen frei:** Das Werkzeug «Messen» misst jetzt standardmässig genau von dem Punkt, wo du klickst, bis zu dem Punkt, wo du ein zweites Mal klickst (ohne Einrasten auf Formen, Raster oder Rand). Mit dem Haken «Messen frei» unter der Zeichenfläche lässt sich das Einrasten (4.32.6) wieder einschalten.

## Neu in 4.32.6

- **Messen mit der Maus** (Werkzeug «Messen» im Reiter Fräsen): rastet jetzt auch auf Fräsbereich und Tisch ein (Ecken, Mitten und der Rand an jeder Stelle), zusätzlich zu Bohrlöchern, Ecken und Kantenmitten. Beispiel: Fräsrand antippen, dann die Bohrungsmitte antippen. Angezeigt werden Abstand, ΔX, ΔY, Winkel und die beiden Katheten.

## Neu in 4.32.5

- Neues Motiv «Lieferwagen von vorne» (Kategorie «Technik und Fahrzeuge»): klassischer Kastenwagen, ohne Markenlogo.

## Neu in 4.32.4

- **Status-Display in README und Handbuch:** Neuer Abschnitt «Status-Display (optional)» in der README und neues Kapitel 15 im Handbuch (Deutsch, Englisch, Französisch, Italienisch, Spanisch) mit Verkabelungstabelle, Einrichtung, Optionen und Fehlersuche. Der Werkstatt-Assistent findet es bei der Handbuch-Suche.

## Neu in 4.32.3

- **Status-Display wird bei der Installation automatisch eingerichtet:** `install.sh` ruft `tools/display-setup.sh` auf, wenn SPI aktiv ist (`/dev/spidev0.0`) oder der Dienst schon besteht. Überspringen mit `VECTURA_NO_DISPLAY=1 bash install.sh`. Die Display-Optionen (z. B. `--rotate 2`, `--bgr`) stehen jetzt in `/etc/vectura-display.conf` und bleiben bei Neuinstallation erhalten; bestehende Optionen werden automatisch übernommen. Ändern: `bash tools/display-setup.sh --rotate 2`.

## Neu in 4.32.2

- **Fix Status-Display:** Anzeigegrösse wurde falsch übergeben («Unsupported display mode: 128 x 160»). Jetzt 160x128 quer; Drehung nur noch `--rotate 0` oder `--rotate 2`.

## Neu in 4.32.1

- **Fix Status-Display:** Der Dienst `vectura-display` startete unter Ubuntu nicht («Failed to determine supplementary groups»), weil die Gruppen `spi`/`gpio` dort fehlen. Er läuft jetzt als root und braucht keine Gruppen.

## Neu in 4.32.0

- **Status-Anzeige für kleines Display (Joy-IT RB-TFT1.8, ST7735, 160x128):** `tools/status_display.py` zeigt Zustand, X/Y/Z, Spindel, Auftragsfortschritt mit Restzeit und die IP-Adresse des Pi. Einrichten als Dienst: `bash tools/display-setup.sh` (Verkabelung im Kopf der Datei). Falls rot/blau vertauscht sind: `bash tools/display-setup.sh --bgr`; Um 180 Grad drehen mit `--rotate 2`. Die Daten kommen von der neuen Adresse `/api/display`, die nur vom Pi selbst (127.0.0.1) und ohne Anmeldung antwortet. Test ohne Display: `python3 tools/status_display.py --png test.png`.

## Neu in 4.31.8

- **Drehzahl-Tasten beziehen sich auf deine Zahl:** Gibst du bei «U/min» z. B. 1000 ein, ergeben 25 % / 50 % / 75 % / 100 % jetzt 250 / 500 / 750 / 1000 (statt Anteile von 8000). Die Beschriftung zeigt den Wert, und wiederholtes Klicken rechnet immer von deiner Zahl, nicht vom letzten Tastenwert.

## Neu in 4.31.7

- **Spindel manuell in U/min:** Das Feld bei «Spindel ein» ist jetzt in U/min (Vorgabe 8000) statt im S-Wert der Steuerung. Die Software rechnet automatisch um (U/min × «S max» ÷ «Drehzahl bei S max»). 25 % = 2000, 50 % = 4000, 75 % = 6000, Max = 8000.

## Neu in 4.31.6

- **Drehzahl-Tasten rechnen mit 8000 U/min:** Ein älterer gespeicherter Wert (10000) bei der TTC3018 Pro wird beim Start automatisch auf 8000 gesetzt. Die Tasten zeigen jetzt die Drehzahl direkt an (z. B. «25 % · 2000», «Max · 8000»).

## Neu in 4.31.5

- **TTC3018 Pro: 8000 U/min.** Voreinstellung «Drehzahl bei S max» ist jetzt 8000 (vorher 10000), ebenso im Maschinen-Katalog. Die Tasten 25 %/50 %/75 %/Max bei der Spindel zeigen als Tooltip die ungefähre Drehzahl. Bereits gespeicherte Installationen: unter Einstellungen → Maschine «Drehzahl bei S max U/min» auf 8000 setzen.

## Neu in 4.31.4

- **Schnellwahl Geschwindigkeit:** Bei «Spindel / Laser» (Steuerung und Fräsen) Tasten 25 %, 50 %, 75 % und Max für die Drehzahl (Max = «max. Drehzahl» aus den Maschinen-Einstellungen). Unter den Schiebern für XY- und Z-Tempo Tasten Langsam, Mittel, Schnell und Max.

## Neu in 4.31.3

- **Spindel stufenlos:** Hochfahren und neu auch Herunterfahren in feinen Stufen (ca. 4 pro Sekunde, 5 bis 40). Das gilt im G-Code (Anfang, Werkzeugwechsel, Ende des Auftrags) und bei manuell «Spindel ein/aus». Die Dauer ist das Feld «Sanftanlauf/-auslauf s» (0 = sofort). Not-Halt und Auftrag stoppen bleiben sofort.

## Neu in 4.31.2

- **Kamerabild vergrössern:** Neuer Knopf «Bild vergrössern» unter dem Kamerabild (Steuerung und Auftrag). Das Bild füllt dann fast den ganzen Bildschirm, Fadenkreuz und Werkzeug-Verfolgung bleiben. Schliessen mit «Bild verkleinern» oder Esc.

## Neu in 4.31.1

- **Fix: Fräser fuhr nach «Fortsetzen» in der Luft.** Die Pause vor dem ersten Schnitt (M0) wird jetzt von Vectura selbst gehalten, nicht mehr von GRBL: Sobald die Maschine steht, wartet der Auftrag; «Fortsetzen» sendet danach sicher das Eintauchen auf Gravierhöhe und den Rest.

## Neu in 4.31.0

- **Motive nach Gruppen sortiert:** Smileys, Menschen, Tiere, Pflanzen und Natur, Weihnachten und Ostern, Halloween und Totenkopf, Technik und Fahrzeuge, Gebäude, Sport und Musik, Symbole und Sonstiges (mit Überschriften in der Galerie).
- **Neue Motive:** Männlein, Weiblein, Kind. Das Haus ist neu gezeichnet (Satteldach, Kamin, Tür mit Rundbogen, Sprossenfenster, Dachfenster, Bodenlinie).
- **Übersetzungen:** Alle Motivnamen, die Gruppenüberschriften und weitere bisher deutsch gebliebene Texte sind jetzt in EN/FR/IT/ES übersetzt.

## Neu in 4.30.2

- Osterei neu gezeichnet (Eiform mit Zickzack-Band, Sternblüte und Punktreihen; die Verzierungen lassen einen Rand stehen, das Ei bleibt ein Stück).
- Lebkuchenmann mit runden, leicht gespreizten Armen und Beinen.

## Neu in 4.30.1

- Regenschirm neu gezeichnet: aufgespannter Schirm mit Zackenrand, Streben-Schlitzen, Stock und Krückgriff.

## Neu in 4.30.0

- **8 neue Smileys:** lachend, zwinkernd, cool, traurig, überrascht, Zunge, verliebt, schlafend.
- Neu gezeichnet: Flamme (echte Flammenform mit Innenflamme), Lebkuchenmann, Gitarre (mit Schallloch, Hals, Bünden) und Nikolausstiefel (mit Fellrand und Stern).

## Neu in 4.29.1

- Motive neu gezeichnet: Hund (Seitenansicht), Schaf (mit abgesetztem Kopf), Raupe, Fussball (Fünfeck mit Nähten), Schildkröte (Seitenansicht mit Panzerfeldern) und Flamme (mit Innenflamme).

## Neu in 4.29.0

- **8 neue Motive:** Calavera (Zuckerschädel, Día de Muertos), Totenkopf, Totenkopf mit Knochen, Rose, Ringelblume (Cempasúchil), Fledermaus, Spinne und Spinnennetz. Alle in 5 Sprachen benannt, Grösse/Tiefe/Spiegeln wie bei den anderen Motiven.

## Neu in 4.28.1

- Assistent: Begrüssung und Eingabefeld ohne Beispiel- und Vorschlagshinweise («Frage eingeben»). Die Vorschläge beim Tippen bleiben.

## Neu in 4.28.0

- **Assistent mit Vorschlägen beim Tippen:** Die Beispielfragen im Begrüssungstext sind weg. Schon nach dem ersten Buchstaben erscheinen bis zu 5 passende Themen (Pfeiltasten + Enter oder Antippen).

## Neu in 4.27.0

- **Der Hilfe-Assistent kennt das Handbuch:** Fragen werden zusätzlich im Handbuch der gewählten Sprache gesucht (Kapiteltexte und Bildlegenden). Treffer erscheinen mit «Im Handbuch öffnen», das zum Kapitel springt.
- Auch die optionale KI bekommt die Handbuchtreffer als Hintergrund.

## Neu in 4.26.0

- **Ausführliches, bebildertes Handbuch** in allen fünf Sprachen (DE/EN/FR/IT/ES): 41 Abbildungen mit nummerierten Markierungen und Legenden, passend zu den 12 Kapiteln.
- Die Screenshots sind je Sprache mit der jeweiligen Oberfläche aufgenommen (`web/manual/img/<sprache>/`), Klick auf ein Bild öffnet es gross.
- Hinweis: Die Bilder stammen aus einer Demo-Installation ohne angeschlossene Fräse, nicht von echter Hardware.

## Neu in 4.25.0
- **Sprachen**: Deutsch, Englisch, Französisch, Italienisch und Spanisch. Umschalter oben (auch auf der Anmeldeseite), die Wahl wird im Browser gemerkt. Alle Beschriftungen, Hinweise und Meldungen sind übersetzt. Nicht übersetzt sind der Hilfe-Assistent (deutsche Wissensbasis), einige Meldungen vom Server und freie Namen (Formen, Dateien).
- **Handbuch**: neuer Reiter «Handbuch» in allen fünf Sprachen, es erscheint immer in der gewählten Sprache (`web/manual/<sprache>.html`).
- Übersetzungen liegen in `web/lang/<sprache>.js` (Schlüssel = deutscher Text). Fehlende Texte bleiben deutsch.
- `install.sh` erkennt apt, dnf, pacman und zypper (nur auf Debian/Raspberry Pi getestet).

## Neu in 4.24.0
- **Maschinenauswahl**: Im Maschinenprofil gibt es eine Liste mit 14 beliebten kleinen CNC-Fräsen (Two Trees, Genmitsu, VEVOR, CNC 6040, Shapeoko, WorkBee). Ein Klick trägt Name, Arbeitsbereich, Eilgang und Drehzahl ein, auf Wunsch gleich mit Speichern.
- Die Bilder sind vereinfachte Zeichnungen, keine Fotos. Die Masse sind Richtwerte aus Herstellerangaben und sollten mit der eigenen Maschine verglichen werden.

## Neu in 4.23.0
- **Sicherheits-Pause vor dem ersten Schnitt** (Einstellung «Vor dem ersten Schnitt», standardmässig an): Der Fräser fährt auf 0,5 mm über Z0 und hält an (M0). Prüfen, ob Nullpunkt und Höhe stimmen, dann «Weiter» drücken.
- **Mehrfachauswahl skalieren und drehen**: Eckpunkte der Auswahl ziehen = Grösse ändern (Umschalt = frei verzerren), im Eigenschaften-Feld «Grösse %» und «Drehen °» (mit 90°/180°/270°). Texte, Rechtecke, Kreise, Polygone, Bohrungen und Löcher werden mitgenommen.
- **Text in Konturen umwandeln** (Knopf bei den Text-Eigenschaften): Buchstaben werden zu Polygonen, Innenflächen (O, A, B …) zu Löchern. Danach lassen sie sich mit anderen Formen verschmelzen. «Verschmelzen» berücksichtigt jetzt Löcher.
- **Werkzeug pro Form** (aus der Werkzeugbibliothek): In den Eigenschaften «Werkzeug» wählen. Im G-Code kommt bei einem Wechsel: hochfahren, Spindel aus, Pause (M0), danach geht es weiter. **Nach dem Wechsel Z neu nullen**, weil jedes Werkzeug anders lang ist. Reihenfolge: Gravuren vor Ausschneiden.
- **Gravur am Rand abschneiden**: Im Fräsbereich «Am Rand abschneiden» einschalten. Linien-Bahnen ausserhalb werden nicht gefräst, Bohrungen ausserhalb entfallen. Flächen (Taschen) werden nicht abgeschnitten.
- Die Karten Vorlagen, Zeichnung, Fräsbereich und Spannmittel sind einklappbar (Überschrift anklicken) und beim ersten Start eingeklappt.
- 20 neue Motive (jetzt 79): Ente, Schildkröte, Wal, Tulpe, Burg, Leuchtturm, Uhr, Zahnrad, Diamant, Gitarre, Regenschirm, Osterei, Nikolausstiefel, Hund, Fuchs, Schaf, Raupe, Ahornblatt, Flamme, Mandala.
- SVG-Import und «Bild / Logo → Kontur» gab es schon (Zeichnen-Reiter und «Datei / Bild importieren»).

## Neu in 4.22.0
- Gesten für Touchscreen (Tablet/Smartphone) im Zeichnen-Reiter: Doppeltipp auf leere Fläche = alles zeigen; Zwei-Finger-Tipp = Rückgängig; Drei-Finger-Tipp = Wiederholen; langes Drücken = Menü (wie Rechtsklick). Zwei Finger zoomen und schieben wie bisher. Bei Touch sind die Anfasser und die Trefferfläche grösser. Ein Hinweis unter der Zeichenfläche erscheint beim ersten Berühren.

## Neu in 4.21.0
- Mehrfachauswahl: Umschalt- oder Strg-Klick auf Formen (oder Knopf «Mehrfach», praktisch am Handy), auf leere Fläche ziehen = Auswahlrahmen, Strg+A = alles. Verschieben, Pfeiltasten, Duplizieren und Löschen wirken auf die ganze Auswahl.
- **Gruppieren** (Strg+G): hält Formen dauerhaft zusammen. Ein Klick auf ein Teil wählt die ganze Gruppe, Ziehen verschiebt alle. «Gruppe lösen» (Strg+Umschalt+G) hebt das wieder auf. Gruppierte Ebenen haben in der Ebenenliste ein ⛓.
- **Verschmelzen**: macht aus mehreren Rechtecken, Kreisen/Ellipsen und Polygonen eine einzige Kontur (Vereinigung). Eingeschlossene Lücken bleiben als Innenkontur erhalten, getrennte Teile kommen als Gruppe. Text, Linien und 3D-Körper lassen sich nicht verschmelzen. Rückgängig geht mit Strg+Z.

## Neu in 4.20.0
- Motive-Galerie erweitert auf 59 Motive. Neu: Fussball, Basketball, Herz, Krone, Blitz, Anker, Kreuz, Sprechblase, Smiley, Peace, Berge, Segelboot, Fahrrad, Flugzeug, Rakete, Apfel, Tasse, Noten, Hammer, Kürbis, Geist, Zuckerstange, Weihnachtskugel, Pokal, Pinguin, Marienkäfer, Biene, Kaktus, Sonnenblume.

## Neu in 4.19.0
- Neuer Reiter «Motive» mit einer Galerie von 30 Motiven: Pfote, Knochen, Katze, Hase, Bär, Fisch, Schmetterling, Eule, Haus, Tannenbaum, Laubbaum, Schneemann, Schneestern, Schneeflocke, Stern, Weihnachtsstern, Mond, Sonne, Wolke, Blume, Kleeblatt, Tropfen, Blatt, Pilz, Glocke, Geschenk, Lebkuchenmann, Kerze, Schlüssel, Auto. Motiv anklicken, Breite, Drehung, Spiegeln, Tiefe und «Kontur fräsen» oder «Fläche ausfräsen» wählen, einfügen. Die Teile kommen als normale Formen in die Tischmitte und lassen sich einzeln verschieben, skalieren und löschen.

## Neu in 4.18.1
- Meldung, wenn die Steuerung mitten in der Sitzung neu startet (zum Beispiel wegen eines Spannungseinbruchs beim Spindelstart): Danach ist die Maschinenposition verloren, der Nullpunkt (X/Y/Z) muss neu gesetzt werden.

## Neu in 4.18.0
- Sanftanlauf der Spindel: Die Drehzahl fährt in 5 Stufen (20/40/60/80/100 %) hoch, verteilt auf die Zeit «Sanftanlauf s» (Standard 4 s, 0 = aus; Feld im Bereich Fräsen neben «Spindel S»). Gilt für den G-Code beim Start und für die Schalter «Spindel ein» in der Steuerung und im Reiter Fräsen. Grund: Der plötzliche Stromstoss kann die Steuerung zurücksetzen.

## Neu in 4.17.0
- Neue Einstellung «Am Ende» (im Bereich Fräsen, bei «Sicherheits-Z»): «Zu X0 Y0 fahren» (wie bisher), «Stehen bleiben (nur hochfahren)» oder «Zum Start der Fräsbahn». So fährt der Fräser am Ende nicht über eine Schraube/Klemme am Nullpunkt.

## Neu in 4.16.1
- «Punkt wählen» (Fräser auf der Zeichnung): Der Punkt lässt sich nun auch über einer Klemme/Schraube wählen, der Mauszeiger wird zum Fadenkreuz und eine Meldung sagt, was zu tun ist.

## Neu in 4.16.0
- Text lässt sich drehen: im Reiter «Schrift» (bei markiertem Text) Feld «Drehung °» und Knöpfe 0°/90°/180°/270°, in den Eigenschaften zusätzlich ein Schieberegler für freie Winkel. Gedreht wird um die Textmitte; die Fräsbahn, DXF-Export und 3D-Ansicht folgen der Drehung. Bei neuem Text gilt der eingestellte Winkel.

## Neu in 4.15.0
- Nach «Berechnen» wird die Fräsbahn rot gezeigt, und vom grünen Fräserkreuz führt eine orange gestrichelte Anfahrtslinie mit Pfeil zum Start der Fräsbahn (nur wenn mit der Fräse verbunden). Ausschalten: Häkchen «Bahn ab Fräser (rot)» unter der Zeichnung.

## Neu in 4.14.1
- Beim Markieren eines Textes springt oben automatisch der Reiter «Schrift» auf und zeigt Text, Schriftart, Höhe, Fett/Kursiv, Ausrichtung, Abstände und Bogen des markierten Textes. Änderungen dort wirken sofort auf den markierten Text. «Text einfügen» legt weiterhin einen neuen Text an.

## Neu in 4.14.0
- Text anklicken: unter «Eigenschaften» gibt es jetzt «Textform» (Gerade / Bogen oben / Bogen unten) mit Schieberegler für die Krümmung, und die Option «Spiegelverkehrt (links ⇄ rechts)». Die Textmitte bleibt beim Umschalten an Ort und Stelle.

## Neu in 4.13.3
- Text lässt sich nachträglich mit der Maus vergrössern/verkleinern: Text anklicken, an einem der beiden Griffe rechts ziehen. Die Schriftgrösse steht weiterhin auch unter «Eigenschaften». (Bei gebogenem oder gespiegeltem Text nur über die Zahl.)

## Neu in 4.13.2
- Spannmittel übersichtlicher: pro Klemme/Schraube eine Karte mit Gruppen «Position», «Grösse» (Länge/Breite bzw. Durchmesser) und «Höhe/Dicke» samt kleiner Seitenskizze. Angeklickte Karte ist hervorgehoben und gehört zum gewählten Spannmittel im Bild.

## Neu in 4.13.1
- Klemme und Schraube haben ein Feld «Dicke» (mm). In 3D reicht das Spannmittel von Höhe minus Dicke bis zur Höhe. Dicke 0 = bis zum Tisch (wie bisher). Die Sperrzone beim Berechnen bleibt unverändert (sicherheitshalber bis zum Tisch).

## Neu in 4.13.0
- Spannmittel (Klemme/Schraube) lassen sich im 2D mit der Maus verschieben; angeklickt erscheinen Griffe zum Vergrössern/Verkleinern (Klemme: Ecken, Schraube: Rand). «Entf» löscht. Danach unten «Speichern» tippen.
- In der 3D-Ansicht erscheinen die Spannmittel als Quader/Zylinder mit ihrer Höhe und drehen mit.
- «3D-Ansicht» aus dem Rechtsklick-Menü entfernt (Knopf in der Werkzeugleiste bleibt).

## Neu in 4.12.0
- **Material pro Form:** Rechtsklick (am Handy langer Druck) auf eine Form → «Material …» und eine Farbe wählen, oder in den Eigenschaften das Feld «Material (Farbe)». Die Form behält diese Farbe in 2D und, wenn sie das Plättchen ist, auch in 3D. «Standard» nimmt wieder die Auswahl «Material» der Werkzeugleiste. Zur Auswahl stehen die Darstellungsfarben und alle Materialien aus dem Reiter Fräsen (Holz, Alu, Messing, Kupfer, Acryl usw.). Die Farbe wird mit der Zeichnung gespeichert und ändert den G-Code nicht.
