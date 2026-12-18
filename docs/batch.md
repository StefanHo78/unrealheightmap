# Batch-Modus (CSV)

Version 0.1.0 des Batch-Modus dieses Forks (`VERSION.txt`, `src/batch/version.ts`).

Der Batch-Modus erzeugt Heightmaps für viele Gebiete in einem Lauf. Eine CSV-Datei beschreibt je Zeile ein Gebiet und seine Einstellungen. Die App rechnet die Zeilen nacheinander und speichert jede Heightmap unter dem Namen aus der Spalte `name`.

## Inhalt

- [Zweck und Umfang](#zweck-und-umfang)
- [Schnellstart](#schnellstart)
- [Bedienung](#bedienung)
- [CSV-Format](#csv-format)
- [Prüfung vor dem Start](#prüfung-vor-dem-start)
- [Ablauf](#ablauf)
- [Dateinamen](#dateinamen)
- [Ausgabemodi](#ausgabemodi)
- [Protokoll `batch-report.csv`](#protokoll-batch-reportcsv)
- [Grenzen](#grenzen)
- [Eine Zeile im Editor nachprüfen](#eine-zeile-im-editor-nachprüfen)

## Zweck und Umfang

Der Batch erzeugt **nur die Heightmap** (PNG 16 Bit, EXR 16/32 Bit oder GeoTIFF) und auf Wunsch die Georeferenz-Dateien dazu.

Alles andere bleibt im Batch abgeschaltet. Dazu gehören Normal Maps, Slope-, Curvature-, AO-, Flow-, Aspect- und Sonnenkarten, Höhenbänder, Wassermasken, OSM-Daten, das Einschneiden von Straßen, Bahnlinien, Flüssen und Seen, Paint-, Scatter- und Spline-Ebenen, Bäume, Gebäude, Höhenlinien, Seamless-Optionen, Import-Skripte und das ZIP der Kacheln. Im normalen Editor sind diese Funktionen unverändert nutzbar.

Der Grund: Jede Zeile soll genau eine Heightmap liefern, so schnell und speichersparend wie möglich. Die abgeschalteten Funktionen laden zusätzliche Daten (z. B. OSM) oder erzeugen weitere große Dateien. Technisch setzt der Batch dafür in jeder Zeile feste Werte (`forcedDefaults` in `src/batch/csv-schema.json`), gleich, was in der CSV steht:

| Parameter | Wert | | Parameter | Wert |
|---|---|---|---|---|
| `nmap` | `off` | | `croad` | `0` |
| `slope` | `0` | | `crail` | `0` |
| `curv` | `0` | | `criv` | `0` |
| `bands` | leer | | `clake` | `0` |
| `ao` | `0` | | `paint` | leer |
| `flow` | `0` | | `scat` | leer |
| `aspect` | `0` | | `spl` | leer |
| `sunmap` | `0` | | `tree` | `0` |
| `wmask` | `0` | | `bld` | `0` |
| `osm` | leer | | `ci` | leer |
| `osmw` | `0` | | `seam` | `off` |
| `scripts` | `0` | | `zip` | `0` |

Außerdem wird der Kartenausschnitt der Vorschau (`z`) auf den Wert von `oz` gesetzt. `z` hat keinen Einfluss auf den Export.

Nicht im Batch vorgesehen sind eigene Höhendaten per Upload (`dem=upload`) und die Planetendaten (Mars, Gale, Mond, Merkur).

Die Einstellungen, die gerade im Editor stehen, werden im Batch nicht verwendet: Es gilt nur, was in der CSV steht, ergänzt um die Standardwerte und die festen Werte oben.

## Schnellstart

1. Die App öffnen und den Reiter **„Batch“** (Symbol ☰) wählen. Der Bereich trägt die Überschrift „Batch (CSV) · v0.1.0“.
2. Die Datei `tests/resources/batch/beispiel.csv` mit **„CSV-Datei wählen …“** oder per Drag & Drop laden. Sie enthält drei Zeilen:

   ```csv
   name;lat;lng;oz;w;h;dem;fmt;norm;nfrom;nto;rot
   grand_canyon_8k;36.18112;-112.021;14;8129;8129;aws;png16;smart;;;0
   harz_brocken_4k;51.7991;10.6156;13;4033;4033;aws;png16;regular;;;0
   alpen_zugspitze_2k;47.4211;10.9853;13;2017;2017;mapterhorn;png16;off;500;3000;15
   ```

3. Die Vorschau zeigt „3/3 gültig“ und alle drei Zeilen mit „OK“.
4. Unter „Ausgabe“ den Modus wählen (in Chrome und Edge „Ordner wählen“, sonst „ZIP-Datei“ oder „Einzelne Downloads“) und festlegen, ob Georeferenz-Dateien mitgeschrieben werden.
5. **„Batch starten“**. Ergebnis: `grand_canyon_8k.png`, `harz_brocken_4k.png`, `alpen_zugspitze_2k.png` (mit eingeschalteten Georeferenz-Dateien zusätzlich je eine `.pgw` und `.prj`) und das Protokoll `batch-report.csv`.

Eigene Listen lassen sich am einfachsten aus der Vorlage aufbauen: Der Button **„Vorlage herunterladen“** speichert `heightmap-batch-vorlage.csv` mit allen Spalten, Trennzeichen `;`, UTF-8 mit BOM (damit Excel die Umlaute richtig liest) und einer Beispielzeile (Grand Canyon, `oz=14`, 8129 × 8129 px) mit Dezimalkomma. Die optionalen Spalten der Beispielzeile sind mit ihren Standardwerten gefüllt.

## Bedienung

Der Reiter „Batch“ hat vier Abschnitte.

### CSV-Datei

- **„CSV-Datei wählen …“** öffnet die Dateiauswahl; alternativ die Datei auf den Bereich ziehen (Drag & Drop). Dieselbe Datei kann nach einer Änderung erneut gewählt werden.
- **„Vorlage herunterladen“** speichert die Vorlage `heightmap-batch-vorlage.csv` (siehe [Schnellstart](#schnellstart)).
- Unter den Buttons stehen Dateiname und Dateigröße der geladenen Datei.
- Enthält die Datei Zeichen, die nicht als UTF-8 lesbar sind (typisch für Excels einfaches „CSV“-Format mit Umlauten), erscheint ein Hinweis: in Excel beim Speichern „CSV UTF-8 (durch Trennzeichen getrennt)“ wählen.

### Vorschau

- Ein Zähler in der Abschnittsüberschrift zeigt, wie viele Zeilen gültig sind (z. B. „2/3 gültig“).
- Meldungen zur ganzen Datei stehen oben in den Kästen „Fehler in der Datei“ und „Hinweise zur Datei“, unbekannte Spalten in einer eigenen Zeile.
- Zwei Zusammenfassungszeilen: die Zahl der Zeilen je Status („3 Zeilen: 2 OK, 0 mit Warnung, 1 mit Fehler“) und was die gültigen Zeilen erzeugen (Dateien, geschätzte Größe, zu ladende Quellkacheln).
- Die Tabelle hat die Spalten **Zeile** (Zeilennummer in der CSV-Datei), **Name** (bei Bedarf mit dem bereinigten Namen „→ …“), **Prüfung** (OK / Warnung / Fehler) und **Lauf** (Status im Lauf).
- Unter jeder Zeile stehen klein die Schätzwerte: Pixelgröße (mit „(gekürzt)“, wenn die Höhe nahe dem Pol gekürzt wird), Zahl der Dateien (Heightmaps plus, wenn eingeschaltet, Georeferenz-Dateien), Zahl der zu ladenden Quellkacheln, geschätzte unkomprimierte Größe und der Link **„Im Editor öffnen“** (neuer Tab, nur bei Zeilen ohne Fehler). Darunter folgen die Fehler und Warnungen der Zeile und nach einem Lauf gegebenenfalls dessen Fehlermeldung („Lauf: …“).
- Status in der Spalte „Lauf“: „wartet“, „läuft“, „fertig“, „Fehler“, „abgebrochen“ und „übersprungen“ (Zeilen mit Prüffehler). Nach dem Lauf stehen dort Dauer und Zahl der Dateien.

### Ausgabe

- Drei Modi: **„Ordner wählen“**, **„ZIP-Datei“** und **„Einzelne Downloads“** (siehe [Ausgabemodi](#ausgabemodi)). Voreingestellt ist „Ordner wählen“, wenn der Browser das kann, sonst „ZIP-Datei“. Ohne Unterstützung ist „Ordner wählen“ ausgegraut und mit „nur Chrome/Edge“ markiert.
- Unter den Modi steht ein Hinweis zum gewählten Modus, im ZIP-Modus gegebenenfalls die Größenwarnung.
- Checkbox **„Georeferenz-Dateien (.pgw/.prj) mitschreiben“**, voreingestellt eingeschaltet. Bei EXR heißt die Weltdatei `.wld` statt `.pgw`; bei GeoTIFF entstehen keine Georeferenz-Dateien (siehe [Dateinamen](#dateinamen)).
- Gewählter Modus und Checkbox bleiben im Browser für den nächsten Besuch gespeichert.

### Lauf

- **„Batch starten“** ist nur aktiv, wenn eine Datei geladen ist, mindestens eine Zeile gültig ist und kein anderer Heightmap-Export läuft. Sonst steht der Grund unter dem Button („Bitte zuerst eine CSV-Datei laden.“, „Keine gültige Zeile: bitte die Fehler in der CSV beheben.“, „Es läuft gerade ein anderer Heightmap-Export. Bitte warten, bis er fertig ist.“).
- Im Modus „Ordner wählen“ fragt der Browser nach dem Klick nach dem Zielordner. Wird der Dialog geschlossen, startet der Batch nicht („Kein Ordner gewählt – der Batch wurde nicht gestartet.“).
- Während des Laufs sind Dateiauswahl, Ausgabemodus und Checkbox gesperrt, ebenso der Generate-Button des Editors. Beim Verlassen oder Neuladen der Seite fragt der Browser nach.
- Fortschritt: die aktuelle Zeile („Zeile 2 von 3: harz_brocken_4k“), ein Fortschrittsbalken für den ganzen Lauf und darunter der Stand der laufenden Berechnung („Berechnung: …“; diese Meldungen der Exportfunktion sind englisch).
- **„Abbrechen“** wechselt zu „Wird nach der aktuellen Zeile gestoppt …“; die laufende Zeile wird noch fertig gerechnet und gespeichert.
- Danach zeigt ein Ergebnis-Kasten die Bilanz, z. B. „Fertig nach 3 min 05 s: 2 erfolgreich, 0 mit Fehler, 1 übersprungen.“ (nach einem Abbruch „Abgebrochen nach …“, mit „n nicht gestartet“), die Zahl und Gesamtgröße der geschriebenen Dateien und wo sie liegen. Probleme beim Schreiben des Protokolls oder beim Erstellen der ZIP-Datei erscheinen in einem eigenen Kasten „Probleme beim Speichern“.
- **„Protokoll herunterladen“** lädt `batch-report.csv` des letzten Laufs noch einmal herunter.

## CSV-Format

### Datei-Regeln

- **Kodierung:** UTF-8, mit oder ohne BOM.
- **Kopfzeile:** Pflicht. Die erste Zeile, die weder leer noch Kommentar ist, gilt als Kopfzeile. Spaltennamen werden ohne Leerzeichen am Rand und ohne Beachtung der Groß-/Kleinschreibung gelesen (`Name` = `name`). Die Reihenfolge der Spalten ist frei.
- **Trennzeichen:** wird automatisch aus der Kopfzeile erkannt. Zählt die Kopfzeile außerhalb von Anführungszeichen mindestens so viele `;` wie `,` (und mindestens ein `;`), gilt `;`, sonst `,`.
- **Kommentare und Leerzeilen:** Zeilen, die mit `#` beginnen (das `#` muss das erste Zeichen sein), werden übersprungen. Ebenso leere Zeilen und Zeilen nur aus leeren Zellen (`;;;`, wie Excel sie manchmal anhängt).
- **Leere Zellen:** bekommen den Standardwert der Spalte. Fehlt eine Zelle am Zeilenende, gilt sie als leer. Leerzeichen am Rand einer Zelle werden entfernt.
- **Anführungszeichen:** wie in RFC 4180. Eine Zelle in `"…"` darf das Trennzeichen und Zeilenumbrüche enthalten; ein Anführungszeichen in der Zelle wird verdoppelt (`""`). Leerzeichen vor dem öffnenden Anführungszeichen sind erlaubt.
- **Zeilenenden:** `CRLF`, `LF` oder `CR`.
- **Überzählige Zellen:** Hat eine Zeile mehr gefüllte Zellen als die Kopfzeile, gibt es eine Warnung, die zusätzlichen Zellen werden ignoriert.
- **Unbekannte Spalten:** Warnung, die Werte werden nicht übernommen, die Zeile wird trotzdem verarbeitet. Eine Spalte ohne Namen, in der Werte stehen, gibt ebenfalls eine Warnung und wird ignoriert.

### Spalten

Pflichtspalten sind `name`, `lat`, `lng`, `oz`, `w` und `h`. Alle anderen Spalten dürfen fehlen oder leer bleiben, dann gilt der Standardwert.

| Spalte | Pflicht | Typ | Bereich / Werte | Standard | Bedeutung |
|---|---|---|---|---|---|
| `name` | ja | Text | | | Dateiname ohne Endung (siehe [Dateinamen](#dateinamen)) |
| `lat` | ja | Zahl | −90 bis 90 | | Breite des Mittelpunkts in Grad (WGS84), wird wie im Editor auf 5 Nachkommastellen gerundet |
| `lng` | ja | Zahl | −180 bis 180 | | Länge des Mittelpunkts in Grad (WGS84), wird auf 5 Nachkommastellen gerundet |
| `oz` | ja | ganze Zahl | 1 bis 18, je Quelle begrenzt (siehe unten) | | Zoomstufe des Exports; bestimmt mit `w` und `h` die Größe des Gebiets |
| `w` | ja | ganze Zahl | 1 bis 8129 | | Breite in Pixeln |
| `h` | ja | ganze Zahl | 1 bis 8129 | | Höhe in Pixeln (nahe den Polen kürzt die App die Höhe) |
| `dem` | nein | Auswahl | `aws`, `mapterhorn`, `etopo`, `landsea` | `aws` | Höhenquelle |
| `fmt` | nein | Auswahl | `png16`, `exr16`, `exr32`, `geotiff` | `png16` | Dateiformat |
| `norm` | nein | Auswahl | `off`, `regular`, `smart` | `smart` | Normalisierung der Höhen (bei GeoTIFF ohne Wirkung) |
| `nfrom` | nein | Zahl | | leer (automatisch) | Manuelle Minimalhöhe in Metern (bei GeoTIFF ohne Wirkung) |
| `nto` | nein | Zahl | größer als `nfrom` | leer (automatisch) | Manuelle Maximalhöhe in Metern (bei GeoTIFF ohne Wirkung) |
| `rot` | nein | Zahl | −180 bis 360 | `0` | Drehung des Gebiets um den Mittelpunkt in Grad, im Uhrzeigersinn |
| `shape` | nein | Text | mindestens 3 Punkte | leer (Rechteck) | Eigener Umriss als `lat,lng;lat,lng;…` |
| `water` | nein | Zahl | | `0` | Wasserstand in Metern |
| `flat` | nein | Wahrheitswert | `0`, `1` | `0` | Alles unter dem Wasserstand einebnen |
| `sea` | nein | Zahl | | `0` | Simulierte Meeresspiegeländerung in Metern (z. B. −120 für die letzte Eiszeit) |
| `tiles` | nein | Auswahl | `off`, `dimensions`, `count` | `off` | Aufteilung in Kacheln: `off` = eine Datei, `dimensions` = nach `tw`/`th`, `count` = nach `tx`/`ty` |
| `tw` | nein | ganze Zahl | 1 bis 8129 | `1024` | Kachelbreite in Pixeln bei `tiles=dimensions` |
| `th` | nein | ganze Zahl | 1 bis 8129 | `1024` | Kachelhöhe in Pixeln bei `tiles=dimensions` |
| `tx` | nein | ganze Zahl | 1 bis 64 | `1` | Kachelspalten bei `tiles=count` |
| `ty` | nein | ganze Zahl | 1 bis 64 | `1` | Kachelzeilen bei `tiles=count` |
| `pad` | nein | Wahrheitswert | `0`, `1` | `0` | Kantenpolsterung der Kacheln |
| `ue` | nein | Wahrheitswert | `0`, `1` | `0` | Unreal-Namensschema `_x00_y00` für Kacheln |

**Höhenquellen und höchste Zoomstufe (`oz`):**

| `dem` | Daten | höchstes `oz` |
|---|---|---|
| `aws` | AWS Terrain Tiles (Mapzen) | 15 |
| `mapterhorn` | Copernicus 30 m, wo vorhanden Lidar | 18 |
| `etopo` | NOAA ETOPO 2022, Land und Meeresboden (ca. 450 m) | 12 |
| `landsea` | Mapterhorn an Land, ETOPO am Meeresboden | 18 |

**Dateiformate (`fmt`):**

| `fmt` | Format | Endung |
|---|---|---|
| `png16` | PNG, 16 Bit | `.png` |
| `exr16` | OpenEXR, 16 Bit | `.exr` |
| `exr32` | OpenEXR, 32 Bit | `.exr` |
| `geotiff` | GeoTIFF, 32 Bit float, Höhen in Metern | `.tif` |

### Schreibweise der Werte

- **Zahlen:** Ziffern mit optionalem Vorzeichen und Dezimalpunkt, z. B. `-112.021`, `.5`, `+3`. Keine Tausendertrennzeichen, keine Exponenten (`1e3`), keine Einheiten.
- **Dezimalkomma:** Bei Trennzeichen `;` ist in Zahlenspalten auch ein Komma erlaubt (`36,18112`), so wie Excel mit deutschen Einstellungen speichert. Bei Trennzeichen `,` ist nur der Punkt zulässig.
- **Ganze Zahlen** (`oz`, `w`, `h`, `tw`, `th`, `tx`, `ty`): ohne Nachkommastellen; `14.0` oder `14,0` ist ein Fehler.
- **Wahrheitswerte** (`flat`, `pad`, `ue`): `0`, `1`, `true` oder `false`, ohne Beachtung der Groß-/Kleinschreibung.
- **Auswahlwerte** (`dem`, `fmt`, `norm`, `tiles`): ohne Beachtung der Groß-/Kleinschreibung (`PNG16` = `png16`).
- **`shape`:** Punkte als `lat,lng`, getrennt durch `;`, immer mit **Dezimalpunkt** (auch bei Trennzeichen `;`; das Dezimalkomma gilt hier nicht). Die Zelle enthält damit `;` und `,` und muss in der CSV in Anführungszeichen stehen.

### Beispiel

Trennzeichen `;`, Dezimalkomma, eine Zeile mit eigenem Umriss, eine gekachelte Zeile und ein Kommentar:

```csv
# Testgebiete Alpen
name;lat;lng;oz;w;h;dem;fmt;rot;shape;tiles;tw;th;ue
zugspitze_umriss;47,4211;10,9853;13;2017;2017;mapterhorn;png16;0;"47.45,10.95;47.45,11.02;47.39,11.02;47.39,10.95";off;;;
zugspitze_kacheln;47,4211;10,9853;14;4033;4033;mapterhorn;exr32;15;;dimensions;1009;1009;0
```

Dieselbe erste Zeile mit Trennzeichen `,` (dann nur Dezimalpunkt, `shape` ebenfalls in Anführungszeichen):

```csv
name,lat,lng,oz,w,h,dem,shape
zugspitze_umriss,47.4211,10.9853,13,2017,2017,mapterhorn,"47.45,10.95;47.45,11.02;47.39,11.02;47.39,10.95"
```

## Prüfung vor dem Start

Nach dem Laden prüft die App alle Zeilen, bevor irgendetwas heruntergeladen wird. Die Vorschau-Tabelle zeigt je Zeile in der Spalte „Prüfung“ **OK**, **Warnung** oder **Fehler** sowie eine Schätzung von Pixelgröße, Dateien, Quellkacheln und Größe. Zeilen mit Fehler werden markiert, in der Spalte „Lauf“ als „übersprungen“ geführt und im Protokoll mit Status `skipped` und ihren Fehlermeldungen aufgeführt. Zeilen mit Warnung laufen mit. Der Start ist nur möglich, wenn mindestens eine Zeile gültig ist.

### Fehler (Zeile wird übersprungen)

Fehler, die die ganze Datei betreffen, gelten für alle Zeilen:

- Die Datei enthält keine Kopfzeile und keine Daten, oder keine Datenzeilen.
- Eine Pflichtspalte (`name`, `lat`, `lng`, `oz`, `w`, `h`) fehlt in der Kopfzeile.
- Ein Spaltenname kommt in der Kopfzeile mehrfach vor.

Fehler einer einzelnen Zeile:

- Pflichtfeld leer (`name`, `lat`, `lng`, `oz`, `w`, `h`).
- Wert ist keine Zahl, keine ganze Zahl, kein Wahrheitswert oder kein erlaubter Auswahlwert.
- Dezimalkomma bei Trennzeichen `,`.
- Wert außerhalb des Bereichs aus der Spaltentabelle.
- `oz` höher als für die gewählte Quelle erlaubt (z. B. `oz=16` mit `dem=aws`).
- `nto` nicht größer als `nfrom` (geprüft, wenn beide gesetzt sind).
- `shape` mit weniger als 3 gültigen Punkten.
- Das Gebiet liegt jenseits von etwa 85° Breite, die Höhe wäre 0 px.
- `name` ergibt nach der Bereinigung einen unter Windows reservierten Dateinamen: `CON`, `PRN`, `AUX`, `NUL`, `COM1`–`COM9`, `LPT1`–`LPT9` (ohne Beachtung der Groß-/Kleinschreibung).
- Doppelter Name: Zwei oder mehr Zeilen ergeben nach der Bereinigung denselben Namen, ohne Beachtung der Groß-/Kleinschreibung (wegen Windows-Dateisystemen). Alle beteiligten Zeilen werden als Fehler markiert, die Meldung nennt die Zeilennummern.

### Warnungen (Zeile läuft mit)

- `name` enthält Zeichen außerhalb von `A-Z a-z 0-9 _ -`; die Meldung zeigt den bereinigten Namen.
- Bei `fmt=geotiff` sind `norm`, `nfrom` oder `nto` abweichend vom Standard gesetzt; sie werden ignoriert, GeoTIFF enthält immer Meter.
- Einzelne Punkte in `shape` sind ungültig und werden ignoriert (mindestens 3 gültige bleiben).
- Die Höhe wird nahe dem Pol gekürzt; die Meldung nennt die ungefähre Höhe in Pixeln.
- Sehr viele Ausgabedateien: mehr als 256 Kacheln in einer Zeile.
- Anführungszeichen nicht geschlossen (der Rest der Datei wird als eine Zelle gelesen).
- Mehr Zellen als Spalten in der Kopfzeile.
- Unbekannte Spalte oder Spalte ohne Namen (betrifft die ganze Datei).

### Schätzung

Für jede Zeile, bei der `lat`, `lng`, `oz`, `w` und `h` gültig sind, schätzt die App:

- die Pixelgröße der Heightmap (Höhe bereits so gekürzt, wie die App es nahe den Polen tut),
- die Zahl der Heightmap-Dateien (Kacheln): bei `tiles=dimensions` `⌈w / tw⌉ × ⌈h / th⌉`, bei `tiles=count` `tx × ty`, sonst 1,
- die Zahl der Quellkacheln (256 px), die geladen werden müssen; bei gedrehten Gebieten (`rot`) entsprechend mehr. Bei gestreamten Kachel-Exporten ist das ein Näherungswert,
- eine obere Grenze der unkomprimierten Größe: 2 Byte je Pixel bei `png16` und `exr16`, 4 Byte je Pixel bei `exr32` und `geotiff`.

## Ablauf

- **Streng nacheinander:** Eine Zeile beginnt erst, wenn die vorige berechnet und alle ihre Dateien geschrieben sind. Es werden keine Zeilen parallel geladen. Für das Laden der Höhendaten gelten der Cache und die Ratenbegrenzung der App wie bei einem manuellen Export.
- **Gleiche Pipeline wie der Export-Button:** Der Batch ruft dieselbe Exportfunktion auf wie der Button im Editor, nur ohne Ergebnisanzeige auf der Seite. Jede Datei geht sofort nach dem Kodieren an die Ausgabe und wird danach nicht im Speicher gehalten.
- **Fehler je Zeile:** Schlägt eine Zeile fehl (z. B. eine Höhenkachel lässt sich nicht laden, eine Datei lässt sich nicht speichern oder es entsteht keine Heightmap), wird der Fehler protokolliert und der Lauf mit der nächsten Zeile fortgesetzt. Meldungen aus der Exportfunktion selbst sind englisch (z. B. „Elevation tile x = … could not be loaded. Please try again.“).
- **Nur ein Export zur selben Zeit:** Die App rechnet immer nur einen Heightmap-Export. Läuft gerade ein manueller Export, lässt sich der Batch nicht starten; während des Batch-Laufs ist der Generate-Button des Editors gesperrt.
- **Abbrechen:** Der Abbruch wird zwischen zwei Zeilen geprüft. Die laufende Zeile wird noch fertig gerechnet und gespeichert, alle folgenden Zeilen werden nicht mehr gestartet und im Protokoll als `cancelled` geführt („Abgebrochen, bevor die Zeile an der Reihe war.“).
- **Fortschritt:** aktuelle Zeile, Stand der laufenden Berechnung, Status jeder Zeile in der Tabelle und ein Balken für den ganzen Lauf (Einzelheiten unter [Bedienung](#lauf)).
- **Ende:** Zum Schluss schreibt der Batch das Protokoll `batch-report.csv` in dieselbe Ausgabe und schließt die Ausgabe ab (im ZIP-Modus wird erst jetzt das Archiv gebaut und heruntergeladen). Der Ergebnis-Kasten nennt Dauer, erfolgreiche, fehlerhafte, nicht gestartete und übersprungene Zeilen sowie Zahl und Größe der geschriebenen Dateien.

## Dateinamen

Grundlage ist die Spalte `name`. Jedes Zeichen außerhalb von `A-Z a-z 0-9 _ -` wird durch `_` ersetzt (`Grand Canyon (8k)` → `Grand_Canyon__8k_`). Die Endung kommt aus `fmt`. Die Dateinamen, die die App bei einem manuellen Export vergibt (z. B. `36_181_-112_021_14_8129_8129_16bit.png`), werden im Batch nicht verwendet.

**Einzelne Datei** (`tiles=off`):

```
grand_canyon_8k.png
```

**Kacheln** (`tiles=dimensions` oder `tiles=count`): `name` wird zum Ordner und zum Präfix, die Kachelendung bestimmt die App.

```
zugspitze_kacheln/zugspitze_kacheln_tile_00_00.exr
zugspitze_kacheln/zugspitze_kacheln_tile_00_01.exr
…
```

- Standard-Schema: `_tile_<Zeile>_<Spalte>`, gezählt ab 0, mindestens zweistellig.
- Mit `ue=1` (Unreal Engine 5.7+): `_x<Spalte>_y<Zeile>`, z. B. `zugspitze_kacheln_x01_y00.exr`.
- Im Modus „Einzelne Downloads“ gibt es keine Unterordner; die Kacheln landen mit ihrem vollen Namen (`zugspitze_kacheln_tile_00_00.exr`) direkt im Download-Ordner.
- Ist ein Pfad innerhalb einer Zeile schon vergeben, wird `_2`, `_3` … angehängt.

**Georeferenz-Dateien** (wenn die Option im Batch eingeschaltet ist): Sie bekommen denselben Namen wie die Heightmap, zu der sie gehören.

| Heightmap | Weltdatei | Projektion |
|---|---|---|
| `name.png` | `name.pgw` | `name.prj` |
| `name.exr` | `name.wld` | `name.prj` |
| `name.tif` | keine (GeoTIFF enthält die Georeferenz selbst) | keine |

Die Dateien beschreiben die Heightmap in EPSG:3857 (Web Mercator); bei gedrehten Gebieten enthält die Weltdatei die Drehung. Bei Kacheln gibt es je Kachel ein eigenes Paar (`zugspitze_kacheln/zugspitze_kacheln_tile_00_00.wld` usw.).

## Ausgabemodi

| Modus | Browser | Speicherbedarf | Unterordner für Kacheln |
|---|---|---|---|
| Ordner wählen | Chromium (Chrome, Edge), nur über `https://` oder `localhost` | gering: jede Datei wird sofort geschrieben | ja |
| ZIP-Datei | alle | hoch: das ganze Archiv entsteht am Ende im Arbeitsspeicher | ja (im ZIP) |
| Einzelne Downloads | alle | gering | nein |

### Ordner wählen

Voreinstellung, wenn der Browser es kann. Nutzt die File System Access API (`showDirectoryPicker`). Nach dem Klick auf „Batch starten“ fragt der Browser nach einem Zielordner und nach Schreibrechten; den zuletzt gewählten Ordner schlägt er beim nächsten Mal wieder vor. Jede Datei wird direkt nach der Berechnung in den Ordner geschrieben, Unterordner für Kacheln legt der Batch selbst an. Dateien mit gleichem Namen im Zielordner werden überschrieben. Das Protokoll `batch-report.csv` landet ebenfalls im Ordner. Das ist der sparsamste Modus und für große Listen und 8129-px-Exporte die erste Wahl. Bietet der Browser die Funktion nicht an, ist der Modus ausgegraut („nur Chrome/Edge“).

### ZIP-Datei

Fallback für Firefox und Safari (dort voreingestellt). Alle Dateien werden gesammelt und am Ende als **ein** Archiv heruntergeladen:

```
heightmaps-batch-<JJJJ-MM-TT>_<HH-MM>.zip
```

(Startzeit des Laufs in Ortszeit). Die Dateien werden ohne Kompression abgelegt: PNG ist bereits komprimiert, und EXR/GeoTIFF zu komprimieren kostet im Browser viel Zeit und eine zweite Kopie im Speicher. Das Archiv enthält dieselbe Ordnerstruktur wie der Ordner-Modus und das Protokoll.

Weil das Archiv erst am Ende vollständig im Arbeitsspeicher entsteht, warnt die App schon bei der Wahl des Modus, wenn die geschätzte Gesamtgröße groß ist. Grundlage ist die Summe der geschätzten unkomprimierten Heightmap-Größen aller gültigen Zeilen (wie in der Vorschau):

- ab etwa **1 GB**: Hinweis, dass die ZIP-Datei sehr groß wird,
- ab etwa **2 GB**: deutliche Warnung; ab hier scheitert der Aufbau oft (Absturz des Tabs oder leere Datei), über 4 GB ist ZIP gar nicht möglich.

In beiden Fällen hilft es, die Liste aufzuteilen oder den Ordner-Modus in Chrome/Edge zu nutzen. Kann das Archiv nicht erstellt werden, meldet der Lauf „Die ZIP-Datei konnte nicht erstellt werden: …“.

### Einzelne Downloads

Jede Datei wird als eigener Browser-Download gespeichert, mit einer Pause von 400 ms zwischen zwei Downloads (Browser blockieren oder verschlucken Downloads, die zu dicht aufeinander folgen). Der Browser muss erlauben, dass die Seite mehrere Dateien herunterlädt; fragt er nach („Mehrere Dateien herunterladen?“), „Zulassen“ wählen, sonst fehlen Dateien. Unterordner sind nicht möglich (siehe [Dateinamen](#dateinamen)). Das Protokoll `batch-report.csv` kommt als letzter Download.

## Protokoll `batch-report.csv`

Nach jedem Lauf, auch nach einem Abbruch, schreibt der Batch `batch-report.csv` in die gewählte Ausgabe (Ordner, ZIP oder Download). Zusätzlich lässt es sich nach dem Lauf mit **„Protokoll herunterladen“** noch einmal herunterladen, etwa wenn das Speichern in der Ausgabe fehlgeschlagen ist.

Format: UTF-8 mit BOM, Trennzeichen `;`, Zeilenende `CRLF`. Die erste Zeile ist ein Kommentar mit Version, Startzeit (ISO 8601, UTC) und Ausgabemodus, z. B.:

```csv
# unrealheightmap batch v0.1.0, 2026-12-18T09:30:00.000Z, Ausgabe: directory
name;status;dauer_s;dateien;fehler;url
alpen_zugspitze_2k;done;21.7;alpen_zugspitze_2k.png|alpen_zugspitze_2k.pgw|alpen_zugspitze_2k.prj;;https://<host>/index.html#lat=47.4211&lng=10.9853&z=13&oz=13&…
test_pol;skipped;0.0;;lat: 95 liegt außerhalb des erlaubten Bereichs -90 bis 90;
```

| Spalte | Inhalt |
|---|---|
| `name` | bereinigter Name der Zeile |
| `status` | `done` = fertig, `error` = Fehler im Lauf, `cancelled` = wegen Abbruch nicht gestartet, `skipped` = bei der Prüfung abgelehnt |
| `dauer_s` | Dauer der Zeile in Sekunden, eine Nachkommastelle, Dezimalpunkt |
| `dateien` | geschriebene Dateien mit Pfad, getrennt durch `\|` |
| `fehler` | Fehlermeldung, leer bei Erfolg; bei `skipped` alle Prüffehler der Zeile, getrennt durch `; ` |
| `url` | Editor-URL mit genau den Einstellungen dieser Zeile: die Adresse der geöffneten Seite ohne Hash plus der Hash der Zeile (leer, wenn die Zeile bei der Prüfung abgelehnt wurde) |

Die Zeilen stehen in der Reihenfolge der CSV-Datei. Zellen mit `;`, `"` oder Zeilenumbruch stehen in Anführungszeichen. Ausgabemodus in der Kommentarzeile: `directory`, `zip` oder `downloads`.

## Grenzen

- **Bildgröße:** `w` und `h` höchstens 8129 px, Kacheln (`tw`, `th`) ebenso; `tx` und `ty` höchstens 64.
- **Zoomstufe je Quelle:** `aws` 15, `mapterhorn` 18, `etopo` 12, `landsea` 18.
- **Polnähe:** Die Karte reicht nur bis etwa 85° Nord/Süd. Darüber hinaus kürzt die App die Höhe; liegt das ganze Gebiet außerhalb, ist die Zeile ungültig.
- **Arbeitsspeicher:** Ein Export mit 8129 × 8129 px braucht viel Speicher; deshalb läuft der Batch streng nacheinander. Im ZIP-Modus wächst der Speicherbedarf mit jeder Datei bis zum Ende des Laufs (Warnung ab etwa 1 GB, kritisch ab etwa 2 GB, über 4 GB nicht möglich).
- **Nur Heightmaps:** keine Normal Maps, Masken, Meshes, OSM, Bäume, Gebäude, Poster oder Höhenlinien (siehe [Zweck und Umfang](#zweck-und-umfang)).
- **Kein Upload:** eigene Höhendaten (`dem=upload`) sind im Batch nicht möglich.
- **Keine Planeten:** Mars, Gale, Mond und Merkur sind im Batch nicht wählbar.
- **Ordner-Modus:** nur in Chromium-Browsern und nur in einem sicheren Kontext (`https://` oder `localhost`).
- **Kein Backend:** Alles läuft im Browser. Der Tab muss während des Laufs geöffnet bleiben; beim Schließen oder Neuladen fragt der Browser nach.

## Eine Zeile im Editor nachprüfen

Jede gültige Zeile hat in der Vorschau-Tabelle den Link **„Im Editor öffnen“** (öffnet einen neuen Tab); dieselbe URL steht im Protokoll in der Spalte `url`. Der Link öffnet die normale Ansicht mit genau den Einstellungen der Zeile, also mit Standardwerten für leere Zellen, den im Batch fest gesetzten Werten (`forcedDefaults`) und `lat`/`lng` auf 5 Nachkommastellen gerundet. Im Hash stehen nur die Werte, die vom Standard abweichen, z. B.:

```
https://<host>/index.html#lat=47.4211&lng=10.9853&z=12&oz=12&w=505&h=505&scripts=0
```

Die App lädt dabei nur die Einstellungen; der Export startet erst mit dem Generate-Button.

Batch und Generate-Button nutzen dieselbe Exportfunktion mit denselben Einstellungen. Die Heightmap aus dem Batch ist deshalb byte-identisch mit dem manuellen Export dieser Zeile, und ebenso mit dem Export der unveränderten Original-App (manticorp/unrealheightmap) bei gleichen Einstellungen. Das gilt für einzelne Dateien wie für Kacheln, für alle Normalisierungen, gedrehte Gebiete, manuelle Höhenbereiche und GeoTIFF. Voraussetzung sind gleiche Quelldaten, d. h. der Anbieter der Höhendaten darf seine Kacheln zwischen den beiden Exporten nicht geändert haben. Nur der Dateiname unterscheidet sich (Batch: `name.png`, manuell z. B. `36_181_-112_021_14_8129_8129_16bit.png`). Zum Vergleich eignet sich eine Prüfsumme, z. B. unter Windows:

```powershell
Get-FileHash grand_canyon_8k.png, 36_181_-112_021_14_8129_8129_16bit.png   # SHA-256
```

Da die Einstellungen der Zeile das Kachel-ZIP ausschalten (`zip=0`), lädt der Editor gekachelte Exporte dabei als einzelne Dateien herunter, wie im Batch.

## Version

Diese Beschreibung gilt für den Batch-Modus **0.1.0** (`VERSION.txt`, `src/batch/version.ts`, Kopfzeile von `batch-report.csv`). Änderungen stehen in `CHANGELOG.md`. Maßgeblich für Spalten, Grenzen und Standardwerte ist `src/batch/csv-schema.json`.
