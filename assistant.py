"""Hilfe-Assistent: Wissensbasis (offline) für Fräsen/Gravieren mit der 3018 und GRBL, Lage-Prüfung,
optional Anfrage an ein KI-Modell (nur wenn ein API-Schlüssel eingetragen ist)."""
import json
import re
import unicodedata
import urllib.request

# ---------------------------------------------------------------- Wissensbasis
# k = Stichwörter (werden ohne Umlaute/Gross-Kleinschreibung verglichen, Wortanfang genügt), tab = Reiter zum Öffnen
KB = [
 {"id": "alu-gravieren", "t": "Aluminium gravieren", "tab": "cam",
  "k": ["alu", "aluminium", "graviere", "gravur", "eloxiert", "metall"],
  "a": "**Aluminium gravieren mit der 3018 (Startwerte, am Reststück testen):**\n"
       "- Werkzeug: V-Stichel 20–30° mit 0.1–0.2 mm Spitze oder flacher Gravierstichel (Katalog → Gravieren).\n"
       "- Tiefe: nur 0.05–0.15 mm, lieber zwei flache Durchgänge als ein tiefer. Bei V-Stichel bestimmt die Tiefe die Strichbreite.\n"
       "- Drehzahl: so hoch wie die Spindel kann (ca. 10 000 U/min). Vorschub 100–250 mm/min, Eintauchen 50–80 mm/min.\n"
       "- Schmieren: einen Tropfen Schneidöl, Spiritus oder Isopropanol auf die Stelle. Trocken verschmiert Alu und verklebt den Stichel.\n"
       "- Z-Nullpunkt genau auf der Oberfläche setzen (Spitze liegt auf). Alu ist selten ganz plan: bei grossen Flächen Höhenkarte verwenden.\n"
       "- Material fest spannen (Klemmen oder Doppelklebeband plus Klemme), keine Vibrationen.\n"
       "- Eloxiertes Alu: Gravur legt das blanke Metall frei, schöner Kontrast. Der Diodenlaser markiert blankes Alu nicht, nur eloxiertes oder lackiertes."},
 {"id": "alu-fraesen", "t": "Aluminium fräsen / ausschneiden", "tab": "draw",
  "k": ["alu", "aluminium", "fraes", "ausschneid", "schneid", "metall", "tasche"],
  "a": "**Aluminium fräsen (3018 ist dafür an der Grenze):**\n"
       "- Einschneider-Fräser 3.175 mm (Katalog → Schaftfräser) oder 1–2 mm Schaftfräser, scharf und neu.\n"
       "- Zustellung klein: 0.1–0.3 mm pro Durchgang, Vorschub 300–500 mm/min, Eintauchen 80–120 mm/min. Rampen-Einstich (CAM/Fräsen) schont den Fräser.\n"
       "- Schmieren/Kühlen mit Öl oder Alkohol, Späne mit Luft wegblasen, sonst verschweisst der Span am Fräser.\n"
       "- Dünnes Blech (1–3 mm) ist gut machbar, 10 mm Vollmaterial nicht. Haltestege verwenden, damit das Teil nicht mitschwingt.\n"
       "- Erst auf der Aussenseite von Hand probieren: Klingt es kreischend, Vorschub erhöhen oder Zustellung senken."},
 {"id": "holz", "t": "Holz fräsen und gravieren", "tab": "cam",
  "k": ["holz", "sperrholz", "mdf", "hartholz", "weichholz", "buche", "birke"],
  "a": "**Holz:**\n"
       "- Gravur: V-Stichel 30–60°, Tiefe 0.3–1 mm, Vorschub 400–800 mm/min.\n"
       "- Ausschneiden: Spiral-Fräser 3.175 mm, Zustellung 0.5–1 mm, Vorschub 600–900 mm/min. Sperrholz/Furnier: Spiral abwärts oder Kompressionsfräser für saubere Kanten.\n"
       "- Brandspuren: Vorschub erhöhen oder Drehzahl senken, Fräser schärfen. Quer zur Faser fräsen reisst leichter aus: erst Konturen, dann Ausschnitt.\n"
       "- MDF staubt stark und schadet der Lunge: Absaugung und Staubmaske."},
 {"id": "kunststoff", "t": "Kunststoff, Plexi, Acryl", "tab": "cam",
  "k": ["kunststoff", "plexi", "acryl", "pvc", "pom", "plastik", "schmilz", "abs"],
  "a": "**Kunststoffe:**\n"
       "- Einschneider-Fräser, schneller Vorschub (600–1000 mm/min) und kleine Drehzahl, sonst schmilzt der Span und klebt am Fräser.\n"
       "- Acryl/Plexi: nicht zu tief pro Durchgang (0.3–0.5 mm), Luft zum Kühlen, Schutzfolie draufkleben lassen.\n"
       "- Gravur in Plexi: V-Stichel, Tiefe 0.1–0.3 mm. Kanten bleiben matt, auf der Rückseite graviert wirkt es besonders sauber."},
 {"id": "messing", "t": "Messing, Kupfer, Schilder gravieren", "tab": "cam",
  "k": ["messing", "kupfer", "schild", "bronze", "kupfer"],
  "a": "**Messing und Kupfer gravieren:**\n"
       "- Flacher Gravierstichel (0.1–0.2 mm) hält Strichbreite konstant, V-Stichel 30° geht auch.\n"
       "- Tiefe 0.05–0.1 mm, Vorschub 100–200 mm/min, ein Tropfen Öl. Messing ist gutmütiger als Alu, Kupfer schmiert eher.\n"
       "- Z-Nullpunkt per Papier-/Aufliege-Methode sehr genau setzen."},
 {"id": "platine", "t": "Leiterplatten (Platinen) fräsen", "tab": "control",
  "k": ["platine", "leiterplatte", "pcb", "fr4", "isolation", "leiterbahn"],
  "a": "**Platinen isolieren:**\n"
       "- V-Stichel 20–30° mit 0.1 mm Spitze, Tiefe 0.05–0.1 mm. Die Kupferschicht ist nur etwa 0.035 mm dick.\n"
       "- Platine muss absolut plan aufliegen: **Höhenkarte** messen und auf den Auftrag anwenden (Steuerung → Höhenkarte). Sonst fehlen Bahnen oder der Stichel bricht.\n"
       "- Bohren: Bohrer 0.8–1 mm, langsam. Ausschneiden mit Maisfräser 2 mm. FR4-Staub nicht einatmen: Absaugung!"},
 {"id": "z-null", "t": "Z-Nullpunkt setzen", "tab": "control",
  "k": ["z", "nullpunkt", "null", "hoehe", "aufliegt", "papier", "antast", "oberflaeche", "setzen"],
  "a": "**Z-Nullpunkt (Oberfläche des Werkstücks):**\n"
       "1. Fräser mit «Z−» im Schritt 1, dann 0.1, dann 0.01 mm langsam absenken, bis die Spitze das Material berührt (oder ein Blatt Papier gerade klemmt).\n"
       "2. Steuerung → «Spitze liegt auf → Z = 0» drücken (bei Papier die Papierdicke eintragen, z. B. 0.1 mm).\n"
       "3. Alternative mit Antast-Platte: «Z antasten und Z=0 setzen» (Sonde anschliessen, Plattendicke eintragen).\n"
       "Danach Z hochfahren. Bei Werkzeugwechsel Z neu setzen (Werkstatt → Werkzeugwechsel)."},
 {"id": "xy-null", "t": "X/Y-Nullpunkt setzen", "tab": "control",
  "k": ["xy", "x0", "y0", "ecke", "nullpunkt", "null", "anfang", "startpunkt", "werkstueckecke"],
  "a": "**X/Y-Nullpunkt:**\n"
       "- Fräserspitze auf die untere linke Ecke des Werkstücks fahren, «XY = 0» drücken. Das Design liegt mit seiner linken unteren Ecke auf X0/Y0.\n"
       "- Mit kalibrierter Kamera: «Nullpunkt klicken» und im Bild auf die Ecke tippen.\n"
       "- Tipp: Vor dem Start «Rahmen abfahren» (bei angehobenem Fräser und Spindel aus), ob alles ins Material passt."},
 {"id": "hoehenkarte", "t": "Höhenkarte (Auto-Leveling): wann und wie", "tab": "control",
  "k": ["hoehenkarte", "leveling", "level", "uneben", "schief", "plan", "verzogen", "antasten"],
  "a": "**Höhenkarte:**\n"
       "- Sinnvoll bei Gravuren und Platinen auf nicht ganz ebenem Material, wenn Tiefe wichtiger ist als Zeit.\n"
       "- Z-Nullpunkt an der Ecke unten links, Sonde anklemmen, Bereich (z. B. «Bereich vom Auftrag»), Abstand 5–10 mm, Messen. Dann «Auf Auftrag».\n"
       "- Nach dem Spannen messen, nicht vorher. Ändert sich das Werkstück, neu messen. Nur mit GRBL."},
 {"id": "ratter", "t": "Rattern, Vibrationen, Lärm", "tab": "cam",
  "k": ["ratter", "vibration", "laut", "kreisch", "schwing", "quietsch", "ruckel"],
  "a": "**Rattern/Kreischen:**\n"
       "- Zuerst Spannung prüfen: Wackelt das Werkstück oder die Opferplatte? Die meisten Probleme sind Spannprobleme.\n"
       "- Zustellung halbieren. Vorschub ändern (meist **höher**, nicht niedriger: ein zu langsamer Fräser reibt statt zu schneiden).\n"
       "- Spindel-Drehzahl ändern (Resonanz), Fräser kürzer einspannen, Spannzange sauber und fest.\n"
       "- Dünne Teile: Haltestege oder Klebeband unterlegen."},
 {"id": "fraeser-bricht", "t": "Fräser bricht oder wird stumpf", "tab": "cam",
  "k": ["bricht", "gebrochen", "abgebrochen", "bruch", "stumpf", "brechen", "verbrannt"],
  "a": "**Fräser bricht:**\n"
       "- Häufigste Ursachen: zu tief pro Durchgang, zu langsamer Vorschub beim Eintauchen, Spänestau, Fräser im Material verkantet, Werkstück gerutscht.\n"
       "- Zustellung klein (Durchmesser × 0.1–0.2), Eintauchen langsam, **Rampen-Einstich** verwenden, Späne wegblasen.\n"
       "- Kleine Fräser (≤1 mm) vertragen kaum Seitenkraft. Katalog-Werte als Start nehmen.\n"
       "- Nach einem Bruch: Auftrag → «Ab Zeile fortsetzen» (Zeile vom Abbruch eintragen), neuen Fräser einspannen und **Z-Nullpunkt neu setzen**."},
 {"id": "oberflaeche", "t": "Schlechte Oberfläche, Grat, Ausrisse", "tab": "cam",
  "k": ["grat", "oberflaeche", "ausriss", "rau", "ausfransen", "fransen", "unsauber", "kante", "schmutzig"],
  "a": "**Grat und rauhe Kanten:**\n"
       "- Scharfen, passenden Fräser nehmen (Furnier: Spiral abwärts / Kompression, Alu: Einschneider).\n"
       "- Letzten Durchgang flach (0.1–0.2 mm) und mit höherem Vorschub. Gleichlauf/Gegenlauf: für beste Kante zuerst grob, dann ein Schlichtgang.\n"
       "- Bei Gravuren: Z-Nullpunkt genau, Spindel ruhig, Material plan."},
 {"id": "masse", "t": "Masse stimmen nicht / Verzug", "tab": "settings",
  "k": ["mass", "masse", "ungenau", "genauigkeit", "falsch", "kalibrier", "steps", "$100", "$101", "klein", "gross", "abweichung"],
  "a": "**Masse stimmen nicht:**\n"
       "1. Prüfe Steps/mm: Einstellungen → GRBL-Einstellungen: $100 (X), $101 (Y), $102 (Z). Test: 100 mm verfahren und messen, neu = alt × 100 / gemessen.\n"
       "2. Konturen aussen/innen: der Fräserdurchmesser verändert die Masse. Fräser-Ø im Fräsen/CAM richtig eintragen, Aussen/Innen passend wählen.\n"
       "3. Spiel/lose Riemen/Spindelmutter nachstellen. Bei Gewindestangen kommt etwas Umkehrspiel vor.\n"
       "4. Material hat Toleranz: Passungen immer als Test ausschneiden."},
 {"id": "schritte-verloren", "t": "Position verschiebt sich / Schritte verloren", "tab": "settings",
  "k": ["verschiebt", "verloren", "versatz", "versetzt", "drift", "springt", "position"],
  "a": "**Position driftet:**\n"
       "- Meist zu hohe Beschleunigung/Vorschub: $110/$111 (max. Vorschub) und $120/$121 (Beschleunigung) senken.\n"
       "- Motorstrom am Treiber (Poti) prüfen, Netzteil ausreichend, Kupplungen und Riemenscheiben-Madenschrauben festziehen.\n"
       "- Nach hartem Anschlag/Stopp ist die Position unsicher: neu nullen. Mit Endschaltern: neu referenzieren ($H)."},
 {"id": "verbindung", "t": "Verbindung klappt nicht / Port", "tab": "settings",
  "k": ["verbind", "port", "usb", "getrennt", "serial", "baud", "ttyusb", "dialout", "nicht erkannt", "connect"],
  "a": "**Verbindung:**\n"
       "- Einstellungen → Ports neu suchen, Port wählen, Baudrate 115200, Steuerung GRBL, Verbinden.\n"
       "- Anderes USB-Kabel (Datenkabel, nicht nur Ladekabel) und anderen USB-Port probieren. Die Fräse muss Strom haben.\n"
       "- Linux: Benutzer muss in der Gruppe «dialout» sein (`sudo usermod -aG dialout $USER`, danach neu starten).\n"
       "- Ein anderes Programm (z. B. CNCjs) darf den Port nicht gleichzeitig belegen."},
 {"id": "alarm", "t": "ALARM-Meldungen (GRBL)", "tab": "console",
  "k": ["alarm", "gesperrt", "$x", "unlock", "locked"],
  "a": "**GRBL-Alarme:**\n"
       "- **1** Hard-Limit: Endschalter ausgelöst. **2** Soft-Limit: Fahrt über den Verfahrweg hinaus. **3** Abbruch während der Fahrt: Position unsicher.\n"
       "- **4/5** Antasten fehlgeschlagen (Sonde nicht angeschlossen oder zu weit weg). **6–9** Referenzfahrt fehlgeschlagen.\n"
       "- Quittieren: «Entsperren» ($X). Danach Position prüfen und ggf. neu nullen. Bei Alarm 1/2 zuerst Z hoch und von der Grenze wegfahren.\n"
       "Frag mich mit der Nummer, z. B. «alarm 2»."},
 {"id": "error", "t": "error:-Meldungen (GRBL)", "tab": "console",
  "k": ["error", "fehler", "meldung", "fehlermeldung"],
  "a": "**Häufige error:-Codes:**\n"
       "- **error:1/2** G-Code-Zeile fehlerhaft (Buchstabe/Zahl fehlt). **error:3** unbekannter $-Befehl. **error:8** nicht im Leerlauf. **error:9** gesperrt (erst $X).\n"
       "- **error:20** nicht unterstützter G-Code. **error:22** Vorschub (F) fehlt. **error:33** ungültiger Bogen.\n"
       "- Welche Zeile? Im Reiter Auftrag steht die Meldung mit Zeilennummer; «Ab Zeile fortsetzen» hilft nach Korrektur."},
 {"id": "referenz", "t": "Referenzfahrt, Endschalter, Hard Limit", "tab": "settings",
  "k": ["referenz", "homing", "endschalter", "limit", "$h", "home", "hard"],
  "a": "**Endschalter und Referenzfahrt:**\n"
       "- Die 3018 hat standardmässig keine Endschalter ($21=0, $22=0). Dann gibt es keine Referenzfahrt: Nullpunkt nach jedem Einschalten neu setzen.\n"
       "- Mit Endschaltern: $21=1 (Hard-Limits), $22=1 (Homing), dann $H. Schalter prellen schnell: Kabel abschirmen, ggf. Kondensator.\n"
       "- Ohne Endschalter Soft-Limits ($20) nicht aktivieren."},
 {"id": "spindel-laser", "t": "Spindel, Laser-Modus, $30/$32", "tab": "settings",
  "k": ["laser", "spindel", "$32", "$30", "drehzahl", "pwm", "s-wert", "leistung"],
  "a": "**Spindel und Laser:**\n"
       "- Laser braucht $32=1 (Laser-Modus), sonst stoppt die Leistung bei Pausen nicht sauber. Für die Spindel $32=0.\n"
       "- $30 = maximaler S-Wert (meist 1000). Drehzahl S im Fräsen/CAM bezieht sich darauf.\n"
       "- Laser: immer Schutzbrille passend zur Wellenlänge, nie unbeaufsichtigt, Brandgefahr."},
 {"id": "vorschub-drehzahl", "t": "Vorschub und Drehzahl bestimmen", "tab": "cam",
  "k": ["vorschub", "drehzahl", "feed", "formel", "zahnvorschub", "geschwindigkeit", "schnellig"],
  "a": "**Faustformel:** Vorschub (mm/min) = Drehzahl × Schneiden × Zahnvorschub.\n"
       "- Beispiel: 10 000 U/min × 2 Schneiden × 0.02 mm = 400 mm/min (2-mm-Fräser in Holz).\n"
       "- Zahnvorschub grob: Hartholz 0.02–0.04, Weichholz/MDF 0.04–0.08, Kunststoff 0.04–0.08, Alu (Einschneider) 0.01–0.03, Gravierstichel 0.005–0.02 mm.\n"
       "- Werte im Katalog sind sichere Startwerte für kleine Fräsen. Hört es sich nach Reiben an, Vorschub hoch; nach Kreischen/Rattern Zustellung runter."},
 {"id": "haltestege", "t": "Haltestege (Tabs)", "tab": "cam",
  "k": ["haltesteg", "haltestege", "tab", "tabs", "wegfliegen", "herausspringen", "herausfliegen", "stege"],
  "a": "**Haltestege:** Beim Ausschneiden hält ein kleiner Steg das Teil am Material, damit es nicht wegfliegt oder den Fräser klemmt.\n"
       "- Im Fräsen/CAM «Haltestege (Anzahl)» 2–4, Breite 3 mm, Höhe 1 mm. Gilt für «aussen herum»/«innen».\n"
       "- Danach Stege mit Messer, Zange oder Feile entfernen. Bei dünnem Material Höhe 0.5–1 mm."},
 {"id": "3d-formen", "t": "3D-Formen, Mulden, Rampen, Fase, Höhenbild", "tab": "draw",
  "k": ["3d", "wuerfel", "quader", "zylinder", "pyramide", "keil", "satteldach", "erhaben", "kugel", "mulde", "kegel", "senkung", "rampe", "rinne", "kuppel", "fase", "abschraegung", "hoehenbild", "relief", "kugelfraeser", "wolbung", "koerper"],
  "a": "**3D-Formen (Reiter Fräsen):**\n"
       "- **Einfügen:** Zeile «3D-Form»: Kugelmulde, Kegelsenkung, Rampe, runde Rinne, V-Rinne oder Kuppel. Breite, Länge, Tiefe eintragen und «3D-Form einfügen».\n"
       "- **Werkzeug:** Bei den Einstellungen die Werkzeugform wählen (Kugel oder V-Spitze). Mit Flachfräser bleiben Stufen stehen.\n"
       "- **Fase:** Form markieren, «Fase Breite» ausfüllen. Mit V-Stichel wird die Kante sauber.\n"
       "- **Höhenbild:** Graustufenbild laden: hell = hoch, dunkel = tief.\n"
       "- **Kontrolle:** «3D-Ansicht» mit «Körper» zeigt das Werkstück. Form anklicken und verschieben geht auch dort.\n"
       "- Erst auf Abfallmaterial testen."},
 {"id": "schraege-wand", "t": "Schräge Wand, Stufen, tiefere Bereiche", "tab": "draw",
  "k": ["schraeg", "schraege", "wandwinkel", "winkel", "stufe", "stufen", "tiefer", "boeschung", "konisch", "kegel", "layer", "ebene", "ebenen"],
  "a": "**Schräge Wand und Stufen:**\n"
       "- **Wandwinkel:** Form markieren, Bearbeitung «Tasche», «innen» oder «aussen herum», dann Feld «Wandwinkel °» (z. B. 10). Tasche und Loch werden nach unten kleiner, die Aussenkontur nach unten grösser. Die Software fräst Schicht für Schicht einen versetzten Umriss.\n"
       "- **Glatter:** Kleine Zustellung (0.1–0.2 mm) macht eine feinere Treppe. Mit Kugelfräser wird die Wand glatt, mit Schaftfräser bleibt eine feine Stufung zum Verschleifen.\n"
       "- **Stufen/tiefere Bereiche:** Jede Form hat ihre eigene Tiefe: grosse Tasche flach, kleinere darin tiefer.\n"
       "- **Nicht alles auf einmal:** «Zustellung» teilt die Tiefe in Schichten (bei der 3018 eher 0.3–0.6 mm).\n"
       "- **Nur eine Fase:** Fasen-/V-Fräser mit «auf der Linie» fräsen, der Winkel kommt vom Werkzeug."},
 {"id": "qr-bogen", "t": "QR-Code, Text auf Bogen, Vorlagen, Ebenen", "tab": "draw",
  "k": ["qr", "qrcode", "bogen", "kreis", "rund", "vorlage", "vorlagen", "ebene", "ebenen", "verstecken", "sperren", "schild", "namensschild"],
  "a": "**Neue Funktionen im Reiter Fräsen:**\n"
       "- **QR-Code:** Bereich «QR-Code» aufklappen, Inhalt und Grösse eintragen. Ein Modul sollte mindestens 1.5 × so breit sein wie der Fräser. Immer mit dem Handy testen.\n"
       "- **Text auf Bogen:** Text anklicken, «Bogenradius» eintragen. X/Y ist dann der Kreismittelpunkt. «Oben» liest aussen, «Unten» innen.\n"
       "- **Vorlagen:** Namensschild, Schlüsselanhänger, rundes Schild einfügen oder die eigene Zeichnung samt Einstellungen speichern.\n"
       "- **Ebenen:** Auge = ausblenden (wird nicht gefräst), Schloss = sperren, Pfeile = Reihenfolge, Doppelklick = umbenennen."},
 {"id": "verschleiss", "t": "Werkzeugverschleiss und Standzeit", "tab": "shop",
  "k": ["verschleiss", "standzeit", "stumpf", "abgenutzt", "wechseln", "schnittweg", "zaehler", "werkzeugwechsel"],
  "a": "**Verschleiss-Zähler:** Im Reiter Werkstatt beim Werkzeug «Bearbeiten» eine Standzeit (Stunden) und/oder einen Schnittweg (Meter) eintragen und das Werkzeug «Aktiv» setzen. Nach jedem Auftrag wird gezählt (abgebrochene anteilig). Ab 80 % kommt eine Warnung, vor dem Start erscheint sie in der Start-Prüfung. Nach dem Fräsertausch «Neu (Zähler 0)». Die Grenzwerte sind Erfahrungswerte (Alu eher kurz, Holz länger), die Software kann den echten Zustand nicht messen."},
 {"id": "weiter", "t": "Nach Abbruch weiterfräsen", "tab": "job",
  "k": ["fortsetzen", "weiter", "abbruch", "stromausfall", "unterbrochen", "weitermachen", "wiederaufnahme"],
  "a": "**Weiterfräsen nach Abbruch:**\n"
       "- Auftrag → Feld «Ab Zeile» (die letzte erledigte Zeile steht oft schon da), «Ab Zeile fortsetzen».\n"
       "- Nullpunkt (X/Y/Z) und Werkstück dürfen sich nicht verändert haben. Bei Fräserwechsel Z neu setzen.\n"
       "- Maschine fährt erst hoch, dann seitlich, dann runter. Danach Start."},
 {"id": "text", "t": "Schrift, Text, Schriftarten", "tab": "cam",
  "k": ["schrift", "text", "font", "schriftart", "buchstaben", "ttf", "kontur", "fuellen", "edwardian"],
  "a": "**Text gravieren:**\n"
       "- CAM → Text. «Kontur» für Gravur mit Stichel, «Füllen» räumt Flächen aus (grosse Buchstaben).\n"
       "- Feine Schriften brauchen feine Fräser: Strichbreite der Schrift muss grösser sein als der Fräser. Mindestens ca. 6–8 mm Schrifthöhe bei Zierschriften.\n"
       "- Eigene Schriften (.ttf) in den Ordner `fonts/` legen."},
 {"id": "bild", "t": "Fotos und Bilder gravieren", "tab": "cam",
  "k": ["bild", "foto", "image", "graustufen", "relief", "png", "jpg", "dither"],
  "a": "**Bild gravieren:**\n"
       "- CAM → Bild. «Graustufen» = Relief (dunkel tief) mit Kugelfräser/V-Stichel, «Gerastert» für Laser.\n"
       "- Kontrastreiche Bilder funktionieren besser; Zeilenabstand etwa die halbe Werkzeugbreite. Auflösung nicht übertreiben: sonst dauert es Stunden."},
 {"id": "import", "t": "SVG, DXF, PDF importieren", "tab": "draw",
  "k": ["svg", "dxf", "pdf", "import", "inkscape", "laden", "datei", "vektor"],
  "a": "**Import:**\n"
       "- Fräsen → «SVG, DXF oder PDF importieren». Breite eintragen, wenn die Originalgrösse nicht stimmt (0 = Original).\n"
       "- Text im SVG vorher in Inkscape in Pfade umwandeln. DXF: Linien, Polylinien, Kreise, Bögen. PDF: Vektoren (braucht poppler-utils).\n"
       "- Nach dem Import je Form «Bearbeitung» (auf der Linie, aussen, innen, Tasche) und Tiefe prüfen."},
 {"id": "spannen", "t": "Spannen, Opferplatte, Befestigung", "tab": "draw",
  "k": ["spann", "klemm", "opferplatte", "befestig", "klebeband", "schraube", "fixier", "halt"],
  "a": "**Werkstück befestigen:**\n"
       "- Klemmen oder Schrauben am Rand, in der Software als **Spannmittel** auf dem Tisch eintragen (Fräsen). Der Fräser fährt nicht hinein, der Start wird sonst gesperrt.\n"
       "- Doppelseitiges Klebeband plus Klemme hält dünne Teile. Opferplatte (MDF) unterlegen, damit durchfräsen die Maschine nicht beschädigt; Opferplatte vorher plan fräsen (CAM → Planfräsen)."},
 {"id": "sicherheit", "t": "Sicherheit", "tab": "control",
  "k": ["sicher", "schutz", "brille", "absaug", "staub", "not-aus", "notaus", "gefahr", "handschuh", "feuer"],
  "a": "**Sicherheit:**\n"
       "- Schutzbrille und Gehörschutz, Absaugung/Staubmaske (MDF, FR4, Kohlefaser sind gesundheitsschädlich). Lange Haare und Ärmel sichern, keine Handschuhe an rotierenden Teilen.\n"
       "- Nie unbeaufsichtigt laufen lassen, besonders Laser und Holz (Brandgefahr). Feuerlöscher in Reichweite.\n"
       "- Der rote NOT-HALT-Knopf ist **Software**. Ein echter Not-Aus-Schalter in der Netzzuleitung ist dringend empfohlen."},
 {"id": "werkzeugwechsel", "t": "Werkzeug wechseln", "tab": "shop",
  "k": ["wechsel", "werkzeugwechsel", "fraeser wechseln", "einspann", "spannzange"],
  "a": "**Werkzeugwechsel:** Werkstatt → «Werkzeugwechsel …»: Spindel aus, Z hoch, neuen Fräser einspannen (Spannzange sauber, Fräser tief genug, Mutter fest), Werkzeug wählen, Z neu antasten.\n"
       "Nach jedem Wechsel ist Z-Null neu fällig, die Länge ist anders."},
 {"id": "wartung", "t": "Wartung und Pflege", "tab": "shop",
  "k": ["wartung", "pflege", "schmier", "reinigen", "ol", "fett", "lagerspiel"],
  "a": "**Wartung:** Führungen und Spindeln sauber halten und leicht schmieren, Spannzange/Aufnahme prüfen, Schrauben und Kupplungen nachziehen. Die Werkstatt zeigt fällige Aufgaben nach Betriebsstunden und meldet sie auf Wunsch aufs Handy."},
 {"id": "kamera", "t": "Kamera und Kalibrierung", "tab": "settings",
  "k": ["kamera", "webcam", "kalibrier", "bild", "klick-fahrt", "ffmpeg"],
  "a": "**Kamera:** Einstellungen → USB-Webcam aktivieren (ffmpeg muss installiert sein). Kamera fest über dem Tisch montieren.\n"
       "Kalibrieren: Spitze an 3+ verteilte Stellen fahren, jeweils im Bild anklicken. Danach «Klick-Fahrt» und «Nullpunkt klicken». Bewegt sich die Kamera, neu kalibrieren."},
 {"id": "meldungen", "t": "Meldungen aufs Handy einrichten", "tab": "settings",
  "k": ["meldung", "push", "ntfy", "handy", "email", "benachrichtig", "webhook"],
  "a": "**Meldungen:** Einstellungen → Meldungen. Am einfachsten Push über ntfy.sh: App «ntfy» auf dem Handy, ein geheimes Thema abonnieren (z. B. `cnc-michel-4711`) und `https://ntfy.sh/cnc-michel-4711` als Push-URL eintragen. «Testmeldung senden» prüfen."},
 {"id": "update", "t": "Update und Sicherung", "tab": "settings",
  "k": ["update", "aktualisier", "version", "sicherung", "backup", "zip"],
  "a": "**Update:** Einstellungen → Software-Update, ZIP hochladen. Konfiguration, Daten und eigene Schriften bleiben erhalten; die alte Version wird gesichert. Wichtig: vorher keinen Auftrag laufen lassen."},
 {"id": "marlin", "t": "Marlin statt GRBL", "tab": "settings",
  "k": ["marlin", "3d-drucker", "ender"],
  "a": "**Marlin:** Einstellungen → Steuerung «Marlin» wählen. Höhenkarte und Kamera-Nullpunkt gehen nur mit GRBL, der Rest funktioniert eingeschränkt."},
 {"id": "material-wahl", "t": "Material wählen und Werkzeug vorschlagen lassen", "tab": "cam",
  "k": ["material", "welches", "welcher", "empfehl", "vorschlag", "passend", "werkzeug", "fraeser", "waehlen"],
  "a": "**Material-Auswahl:** In CAM («Werkzeug und Tiefe») und im Reiter Fräsen («Fräsen») gibt es «Material wählen → Werkzeug vorschlagen». Material antippen, Arbeit wählen (Gravieren, Ausschneiden, Tasche/Fläche): du bekommst ein empfohlenes Werkzeug mit Bild und eine Alternative. Die Karten zeigen auch Drehzahl (U/min), Fräsgeschwindigkeit (Vorschub), Schnittgeschwindigkeit und ob manuell gekühlt werden muss (nicht nötig / empfohlen / erforderlich, mit Hinweis). «Übernehmen» trägt Durchmesser, Drehzahl (als S-Wert), Vorschub, Eintauchen, Zustellung und bei Gravur die Tiefe ein, nimmt das Werkzeug in die Bibliothek auf und setzt es aktiv. Alles sind Startwerte: am Reststück testen."},
 {"id": "tiefe-v", "t": "V-Stichel: Strichbreite und Tiefe", "tab": "cam",
  "k": ["v-stichel", "stichel", "strichbreite", "tiefe", "winkel", "vbit", "v-bit", "spitze"],
  "a": "**V-Stichel:** Strichbreite = Spitze + 2 × Tiefe × tan(Winkel/2). Beispiel 30°, Spitze 0.2, Tiefe 0.2 → ca. 0.31 mm.\n"
       "- Im CAM/Fräsen unter «Gravier-Tiefe wählen» Tiefe antippen oder gewünschte Strichbreite eingeben. Dafür das Werkzeug mit Winkel aktiv setzen.\n"
       "- Z-Nullpunkt genau auf Oberfläche: schon 0.05 mm Fehler ändert die Strichbreite deutlich."},
]

STOP = set("wie ich kann man das der die und ein eine einen ist zu mit auf fuer für von bei im in am an es mir mein meine meinen was wo wann warum welche welcher welchen bitte kannst du mal noch auch oder nicht gibt gibts muss soll sollte wird wenn dass dann denn doch ja nur so sehr mehr".split())
SYN = {"graviern": "graviere", "gravieren": "graviere", "gravierung": "gravur", "fraesen": "fraes", "frasen": "fraes",
       "bohren": "bohr", "aluminum": "aluminium", "kaputt": "bricht", "abgebrochen": "bricht", "ungenau": "masse"}

ALARMS = {
 1: "Hard-Limit ausgelöst (Endschalter). Von der Grenze wegfahren, entsperren ($X), prüfen ob ein Schalter klemmt oder störungsbehaftet ist.",
 2: "Soft-Limit: Der G-Code wollte über den Verfahrweg hinaus fahren. Nullpunkt/Position prüfen, Auftrag liegt zu weit aussen? Entsperren ($X), neu positionieren.",
 3: "Abbruch während der Fahrt (Reset/Not-Halt): Die Position ist nicht mehr sicher. Entsperren und Nullpunkt neu setzen, ggf. neu referenzieren.",
 4: "Antasten fehlgeschlagen: Die Sonde war schon verbunden, bevor es losging. Klemme/Kabel prüfen, Fräser nicht auf der Platte starten.",
 5: "Antasten fehlgeschlagen: Die Sonde hat nichts berührt. Sonde angeschlossen? Max. Weg höher einstellen, Fräser näher an die Platte.",
 6: "Referenzfahrt abgebrochen (Reset während der Fahrt). Erneut $H.",
 7: "Referenzfahrt fehlgeschlagen (Tür offen).",
 8: "Referenzfahrt fehlgeschlagen: Schalter blieb gedrückt. Mechanik/Schalter prüfen, Abstand ($27).",
 9: "Referenzfahrt fehlgeschlagen: Schalter nicht gefunden. Verdrahtung/Schalter prüfen, Suchweg ($27) erhöhen.",
}
ERRORS = {
 1: "G-Code-Zeile hat einen Befehl ohne Buchstaben (Format).", 2: "Zahl fehlt oder hat falsches Format.", 3: "Unbekannter $-Befehl.",
 4: "Negative Zahl, wo nur positive erlaubt ist.", 5: "Referenzfahrt ist nicht aktiviert ($22=1).", 8: "Das geht nur im Leerlauf (Idle).",
 9: "Gesperrt: erst entsperren ($X).", 10: "Soft-Limits gehen nur mit aktiver Referenzfahrt.", 15: "Verfahrbefehl liegt ausserhalb des Verfahrwegs.",
 20: "Nicht unterstützter oder ungültiger G-Code.", 21: "Zwei Befehle der gleichen Gruppe in einer Zeile.", 22: "Vorschub (F) wurde noch nicht gesetzt.",
 23: "Befehl braucht eine ganze Zahl.", 24: "Zwei Befehle benutzen die gleichen Achsen.", 33: "Ungültiges Ziel bei Bogen (G2/G3).",
}


def fold(s):
    s = unicodedata.normalize("NFKD", s.lower())
    s = "".join(c for c in s if not unicodedata.combining(c))
    return s.replace("ß", "ss")


def tokens(q):
    out = []
    for w in re.findall(r"[a-z0-9$äöü\-]+", fold(q)):
        w = SYN.get(w, w)
        if w in STOP or len(w) < 1:
            continue
        out.append(w)
    return out


def _match(tok, kw):
    kw = fold(kw)
    if tok == kw:
        return 3
    if len(tok) >= 4 and (kw.startswith(tok[:5]) or tok.startswith(kw[:5])) and len(kw) >= 4:
        return 2
    if len(tok) >= 4 and (tok in kw or (len(kw) >= 4 and kw in tok)):
        return 1
    return 0


def special(q):
    """ALARM:n / error:n direkt erklären."""
    m = re.search(r"alarm[: ]*(\d+)", fold(q))
    if m and int(m.group(1)) in ALARMS:
        n = int(m.group(1))
        return {"id": "alarm-%d" % n, "t": "ALARM:%d" % n, "tab": "console", "a": "**ALARM:%d** – %s" % (n, ALARMS[n])}
    m = re.search(r"error[: ]*(\d+)", fold(q))
    if m and int(m.group(1)) in ERRORS:
        n = int(m.group(1))
        return {"id": "error-%d" % n, "t": "error:%d" % n, "tab": "console", "a": "**error:%d** – %s" % (n, ERRORS[n])}
    return None


def search(q, limit=3):
    sp = special(q)
    if sp:
        return [sp]
    toks = tokens(q)
    if not toks:
        return []
    scored = []
    for e in KB:
        sc = 0
        kws = e["k"]
        for t in toks:
            best = max((_match(t, kw) for kw in kws), default=0)
            tb = max((_match(t, w) for w in re.findall(r"[a-z0-9$]+", fold(e["t"]))), default=0)
            sc += max(best, tb) + (1 if tb else 0)
        if sc:
            scored.append((sc, e))
    scored.sort(key=lambda x: -x[0])
    if not scored:
        return []
    top = scored[0][0]
    min_sc = 3 if len(toks) > 1 else 2
    if top < min_sc:
        return []
    return [e for sc, e in scored[:limit] if sc >= max(min_sc, top * 0.6)]


_MCACHE = {}


def _manual_chunks(web_dir, lang):
    """Handbuch-Abschnitte (Listenpunkte, Absätze, Bildlegenden) je Sprache, mit Kapitel-Überschrift."""
    import os
    lang = lang if lang in ("de", "en", "fr", "it", "es") else "de"
    fp = os.path.join(web_dir, "manual", lang + ".html")
    try:
        mt = os.path.getmtime(fp)
    except OSError:
        return []
    c = _MCACHE.get(lang)
    if c and c[0] == mt:
        return c[1]
    html = open(fp, encoding="utf-8").read()
    chunks = []
    for part in re.split(r'(?=<h2 id=")', html):
        m = re.match(r'<h2 id="(m\d+)">(.*?)</h2>', part, re.S)
        if not m:
            continue
        cid, title = m.group(1), re.sub(r"<[^>]+>", "", m.group(2)).strip()
        body = part[m.end():]
        for f in re.findall(r"<figcaption>(.*?)</figcaption>", body, re.S):
            cap = re.sub(r"<[^>]+>", "", re.search(r"<b>(.*?)</b>", f, re.S).group(1)) if "<b>" in f else ""
            items = [re.sub(r"<[^>]+>", "", i).strip() for i in re.findall(r"<li>(.*?)</li>", f, re.S)]
            chunks.append((cid, title, cap, cap + ": " + "; ".join("%d) %s" % (n + 1, i) for n, i in enumerate(items))))
        body = re.sub(r"<figure>.*?</figure>", "", body, flags=re.S)
        for blk in re.findall(r"<(?:li|p)[^>]*>(.*?)</(?:li|p)>", body, re.S):
            t = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", blk)).strip()
            t = t.replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">")
            if len(t) > 25:
                chunks.append((cid, title, title, t))
    _MCACHE[lang] = (mt, chunks)
    return chunks


def manual_search(q, web_dir, lang="de", limit=2):
    toks = [t for t in re.findall(r"[a-z0-9$]+", fold(q)) if len(t) >= 3 and t not in STOP]
    if not toks:
        return []
    scored = []
    for cid, title, cap, text in _manual_chunks(web_dir, lang):
        words = set(re.findall(r"[a-z0-9$]+", fold(cap + " " + text)))
        sc = 0
        for t in toks:
            if t in words:
                sc += 3
            elif len(t) >= 5 and any(w.startswith(t[:5]) or (len(w) >= 5 and t.startswith(w[:5])) for w in words):
                sc += 2
        if sc:
            scored.append((sc, cid, title, cap, text))
    scored.sort(key=lambda x: -x[0])
    need = max(3, scored[0][0] * 0.6) if scored else 3
    out, seen = [], set()
    for sc, cid, title, cap, text in scored:
        if sc < need or (cid, cap) in seen or len(out) >= limit:
            continue
        seen.add((cid, cap))
        out.append({"id": "manual-" + cid, "t": "📖 " + title, "tab": "manual", "anchor": cid, "a": text[:700]})
    return out


def topics():
    return [{"id": e["id"], "t": e["t"], "k": e["k"]} for e in KB]


def entry(eid):
    for e in KB:
        if e["id"] == eid:
            return e
    return None


# ---------------------------------------------------------------- Lage prüfen
def diagnose(ctx):
    """ctx: dict mit conn (bool), state, alarm, estop, job (dict), maint_due (Liste), tool (Name), fixtures (int), origin, camera."""
    tips = []
    if not ctx.get("conn"):
        tips.append(("Keine Verbindung zur Fräse.", "verbindung"))
        return tips
    if ctx.get("estop"):
        tips.append(("NOT-HALT ist ausgelöst. Ursache beheben, dann «Entsperren» drücken und Nullpunkt prüfen.", "alarm"))
    st = ctx.get("state", "")
    if st == "Alarm":
        tips.append(("Die Steuerung meldet einen Alarm%s. Entsperren ($X), dann Position prüfen." % (" (" + str(ctx["alarm"]) + ")" if ctx.get("alarm") else ""), "alarm"))
    if st == "Hold":
        tips.append(("Die Maschine ist angehalten (Hold). «Weiter» drücken oder Auftrag stoppen.", None))
    j = ctx.get("job") or {}
    if j.get("state") == "error":
        tips.append(("Der Auftrag wurde mit einem Fehler beendet: %s. Bei einer fehlerhaften Zeile korrigieren, dann «Ab Zeile fortsetzen»." % (j.get("msg") or "keine Meldung"), "error"))
    if j.get("state") in ("loaded",) and ctx.get("origin") == "free":
        tips.append(("Vor dem Start: X/Y/Z-Nullpunkt gesetzt und «Rahmen abfahren» gemacht?", "z-null"))
    if ctx.get("maint_due"):
        tips.append(("Wartung fällig: " + ", ".join(ctx["maint_due"]) + ".", "wartung"))
    if not ctx.get("tool"):
        tips.append(("Es ist kein Werkzeug aktiv. Im Reiter Werkstatt eines wählen, damit Werte und Betriebsstunden stimmen.", "werkzeugwechsel"))
    if not tips:
        tips.append(("Alles unauffällig: verbunden, kein Alarm, keine Wartung fällig. Vor dem Fräsen: Nullpunkt, Spannung, Rahmen prüfen.", None))
    return tips


# ---------------------------------------------------------------- Optional: KI-Anfrage
SYSTEM = ("Du bist der Hilfe-Assistent einer selbstgebauten CNC-Steuer-Webseite («Vectura CNC Software») für eine kleine GRBL-Fräse (TTC3018 Pro, Raspberry Pi). "
          "Antworte auf Deutsch (Schweizer Rechtschreibung, ss statt ß), kurz und praktisch, mit konkreten Startwerten und dem Hinweis, am Reststück zu testen. "
          "Nenne wenn passend die Reiter der Software (Steuerung, Auftrag, Fräsen, CAM, Werkstatt, Einstellungen). "
          "Gib keine Anweisungen, die Menschen oder Maschine gefährden, und erinnere bei Risiken an Schutzbrille, Absaugung und Hardware-Not-Aus.")


def ask_ai(cfg, question, context_text, kb_text, history=None, timeout=40):
    key = (cfg or {}).get("ai_key", "")
    if not key:
        raise ValueError("Kein KI-Schlüssel eingetragen.")
    model = (cfg or {}).get("ai_model") or "claude-sonnet-5-5"
    msgs = []
    for h in (history or [])[-6:]:
        if h.get("role") in ("user", "assistant") and str(h.get("text", "")).strip():
            msgs.append({"role": h["role"], "content": str(h["text"])[:2000]})
    user = question[:2000]
    extra = []
    if context_text:
        extra.append("Aktuelle Lage der Maschine:\n" + context_text)
    if kb_text:
        extra.append("Passende Notizen aus der Wissensbasis:\n" + kb_text)
    if extra:
        user = "\n\n".join(extra) + "\n\nFrage: " + user
    msgs.append({"role": "user", "content": user})
    if msgs and msgs[0]["role"] != "user":
        msgs = msgs[1:]
    body = json.dumps({"model": model, "max_tokens": 700, "system": SYSTEM, "messages": msgs}).encode()
    req = urllib.request.Request("https://api.anthropic.com/v1/messages", data=body, method="POST",
                                 headers={"content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            d = json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        raise ValueError("KI-Dienst meldet Fehler %s (Schlüssel/Modell prüfen)." % e.code)
    except Exception as e:
        raise ValueError("KI-Dienst nicht erreichbar: %s" % e)
    return "".join(b.get("text", "") for b in d.get("content", []) if b.get("type") == "text").strip()
