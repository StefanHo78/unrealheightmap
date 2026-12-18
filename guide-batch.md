<!-- Generated from guide-batch.html by scripts/build-agent-docs.js. Do not edit by hand. -->
Source: https://stefanho78.github.io/unrealheightmap/guide-batch.html
Title: Batch-Modus (CSV): Anleitung · 16/32 Bit Heightmap Generator
Summary: Viele Heightmaps in einem Durchgang: CSV-Datei vorbereiten und laden, Vorschau prüfen, Ausgabe wählen (Ordner, ZIP oder Einzeldownloads), Batch starten und das Protokoll batch-report.csv lesen.

# Batch-Modus (CSV): Anleitung

Anleitung für Version 0.1.0. Diese Seite führt Schritt für Schritt durch den ersten Batch-Lauf. Alle Spalten, Prüfregeln und Grenzen im Detail stehen im Nachschlagewerk [docs/batch.md](https://github.com/StefanHo78/unrealheightmap/blob/feature/batch-csv/docs/batch.md).

-   [Übersicht](https://stefanho78.github.io/unrealheightmap/guide-batch.md#uebersicht)
-   [Wie es funktioniert](https://stefanho78.github.io/unrealheightmap/guide-batch.md#funktionsweise)
-   [Bedienung in neun Schritten](https://stefanho78.github.io/unrealheightmap/guide-batch.md#bedienung)
-   [Dateinamen, Georeferenz und Protokoll](https://stefanho78.github.io/unrealheightmap/guide-batch.md#details)
-   [Bekannte Einschränkungen](https://stefanho78.github.io/unrealheightmap/guide-batch.md#einschraenkungen)
-   [Tipps](https://stefanho78.github.io/unrealheightmap/guide-batch.md#tipps)
-   [Version](https://stefanho78.github.io/unrealheightmap/guide-batch.md#version)

## Übersicht

Der Batch-Modus erzeugt Heightmaps für viele Gebiete in einem Durchgang. Statt jedes Gebiet einzeln im Editor einzustellen und zu exportieren, steht jedes Gebiet als eine Zeile in einer CSV-Datei. Die App rechnet die Zeilen nacheinander und speichert jede Heightmap unter dem Namen aus der Spalte `name`.

Der Batch liefert **nur Heightmaps** (PNG 16 Bit, EXR 16/32 Bit oder GeoTIFF) und auf Wunsch die Georeferenz-Dateien dazu. Texturkarten (Normal Map, Slope, AO usw.), 3D-Modelle, OSM-Masken, Einschnitte für Straßen und Flüsse, Bäume, Gebäude, Poster und Höhenlinien entstehen im Batch nicht. Dafür bleibt der normale Editor zuständig.

## Wie es funktioniert

1.  **CSV laden:** Eine Zeile der CSV-Datei beschreibt ein Gebiet: Mittelpunkt, Zoomstufe, Bildgröße und auf Wunsch weitere Einstellungen.
2.  **Prüfen:** Gleich nach dem Laden prüft die App jede Zeile und zeigt das Ergebnis in einer Vorschau-Tabelle. Noch wird nichts heruntergeladen.
3.  **Erzeugen:** Nach dem Start rechnet die App die gültigen Zeilen streng nacheinander. Fehlerhafte Zeilen werden übersprungen.
4.  **Speichern:** Jede fertige Heightmap geht sofort an die gewählte Ausgabe: in einen Ordner, als einzelner Download oder in eine ZIP-Datei, die am Ende heruntergeladen wird.
5.  **Protokoll:** Zum Schluss schreibt der Batch die Datei `batch-report.csv` mit dem Ergebnis jeder Zeile.

**Wichtig:** Die Einstellungen, die gerade im Editor stehen, spielen für den Batch keine Rolle. Es gilt nur, was in der CSV steht. Leere Zellen bekommen den Standardwert der Spalte.

Der Batch nutzt dieselbe Exportfunktion wie der Button **„Generate Heightmap“**. Eine Heightmap aus dem Batch ist deshalb byte-identisch mit dem manuellen Export derselben Einstellungen; nur der Dateiname unterscheidet sich.

## Bedienung in neun Schritten

### Schritt 1: Reiter „Batch“ öffnen

1.  Die [App](https://stefanho78.github.io/unrealheightmap/index.html) im Browser öffnen.
2.  In der rechten Seitenleiste oben in der Reiterleiste ganz rechts den Reiter **„Batch“** (Symbol ☰) anklicken.
3.  Der Bereich trägt die Überschrift **„Batch (CSV) · v0.1.0“** und hat vier Abschnitte: „CSV-Datei“, „Vorschau“, „Ausgabe“ und „Lauf“.

### Schritt 2: CSV-Datei vorbereiten

1.  Im Abschnitt „CSV-Datei“ auf **„Vorlage herunterladen“** klicken. Der Browser speichert `heightmap-batch-vorlage.csv`.
2.  Die Vorlage in Excel oder LibreOffice Calc öffnen. Sie enthält alle Spalten und eine Beispielzeile (Grand Canyon).
3.  Je Gebiet eine Zeile ausfüllen. Pflicht sind diese sechs Spalten:
    
    Spalte
    
    Bedeutung
    
    Beispiel
    
    `name`
    
    Dateiname ohne Endung
    
    `harz_brocken_4k`
    
    `lat`
    
    Breite des Mittelpunkts in Grad
    
    `51.7991`
    
    `lng`
    
    Länge des Mittelpunkts in Grad
    
    `10.6156`
    
    `oz`
    
    Zoomstufe des Exports (1 bis 18, je nach Höhenquelle)
    
    `13`
    
    `w`
    
    Breite in Pixeln (höchstens 8129)
    
    `4033`
    
    `h`
    
    Höhe in Pixeln (höchstens 8129)
    
    `4033`
    
    Alle weiteren Spalten (z. B. `dem` für die Höhenquelle, `fmt` für das Dateiformat, `rot` für die Drehung) dürfen leer bleiben oder ganz fehlen. Dann gilt der Standardwert. Die vollständige Spaltentabelle steht in [docs/batch.md, Abschnitt „Spalten“](https://github.com/StefanHo78/unrealheightmap/blob/feature/batch-csv/docs/batch.md#spalten).
    
4.  Zahlen mit Dezimalpunkt oder, wenn das Trennzeichen `;` ist, mit Dezimalkomma schreiben (`51,7991`). So speichert Excel mit deutschen Einstellungen. Ganze Zahlen (`oz`, `w`, `h`) ohne Nachkommastellen eintragen.
5.  Die Datei als CSV speichern. In Excel dafür den Dateityp **„CSV UTF-8 (durch Trennzeichen getrennt)“** wählen. Das einfache „CSV“ von Excel speichert Umlaute so, dass die App sie nicht lesen kann. In LibreOffice Calc beim Speichern als CSV den Zeichensatz UTF-8 wählen.

Ein fertiges Beispiel mit drei Zeilen liegt im Repository unter `tests/resources/batch/beispiel.csv`:

```
name;lat;lng;oz;w;h;dem;fmt;norm;nfrom;nto;rot
grand_canyon_8k;36.18112;-112.021;14;8129;8129;aws;png16;smart;;;0
harz_brocken_4k;51.7991;10.6156;13;4033;4033;aws;png16;regular;;;0
alpen_zugspitze_2k;47.4211;10.9853;13;2017;2017;mapterhorn;png16;off;500;3000;15
```

Zeilen, die mit `#` beginnen, gelten als Kommentar und werden übersprungen.

### Schritt 3: CSV-Datei laden

1.  Im Abschnitt „CSV-Datei“ auf **„CSV-Datei wählen …“** klicken und die Datei auswählen. Alternativ die Datei mit der Maus auf den gestrichelten Bereich „CSV-Datei hierher ziehen oder“ ziehen (Drag & Drop).
2.  Unter den Buttons erscheinen Dateiname und Größe, z. B. „beispiel.csv (262 Bytes)“.
3.  Nach einer Änderung in Excel dieselbe Datei einfach erneut wählen. Die Vorschau wird neu aufgebaut.

### Schritt 4: Vorschau lesen

![Abschnitte „CSV-Datei“ und „Vorschau“ nach dem Laden einer Testdatei mit vier Zeilen: drei Zeilen mit „OK“, eine Zeile mit „Fehler“ und dem Hinweis „übersprungen“](https://stefanho78.github.io/unrealheightmap/docs/features/img/batch-vorschau.png)

Vorschau nach dem Laden einer Testdatei mit vier Zeilen: drei mit „OK“, eine mit „Fehler“ (übersprungen).

Die Vorschau zeigt, was der Batch erzeugen wird, bevor etwas heruntergeladen wird.

-   **Zähler** rechts in der Überschrift „Vorschau“: wie viele Zeilen gültig sind. Bei `beispiel.csv` steht dort „3/3 gültig“.
-   **Zusammenfassung:** zuerst die Zahl der Zeilen je Status (z. B. „4 Zeilen: 3 OK, 0 mit Warnung, 1 mit Fehler“), darunter, was die gültigen Zeilen erzeugen (Dateien, geschätzte Größe, zu ladende Quellkacheln).
-   **Tabelle** mit den Spalten „Zeile“ (Zeilennummer in der CSV-Datei), „Name“, „Prüfung“ und „Lauf“.
-   **Spalte „Prüfung“:**
    -   **„OK“** (grün): Die Zeile läuft mit.
    -   **„Warnung“** (gelb): Die Zeile läuft mit, aber etwas wurde angepasst, z. B. ein Name mit Sonderzeichen („Name bereinigt zu …“).
    -   **„Fehler“** (rot): Die Zeile wird nicht gerechnet. In der Spalte „Lauf“ steht „übersprungen“. Unter der Zeile steht in Rot, was nicht stimmt, z. B. „lat: 95 liegt außerhalb des erlaubten Bereichs -90 bis 90“.
-   **Unterzeile** jeder Zeile (klein gedruckt): Bildgröße in Pixeln, Zahl der Dateien, Zahl der zu ladenden Kacheln, geschätzte Größe und der Link **„Im Editor öffnen“**.
-   **„Im Editor öffnen“** öffnet in einem neuen Tab den normalen Editor mit genau den Einstellungen dieser Zeile. So lässt sich vor dem Start prüfen, ob das Gebiet richtig sitzt. Den Link gibt es nur bei Zeilen ohne Fehler.
-   Fehler und Hinweise, die die ganze Datei betreffen, stehen oben in den Kästen „Fehler in der Datei“ und „Hinweise zur Datei“.

Fehlerhafte Zeilen in der CSV korrigieren, speichern und die Datei erneut laden. Welche Prüfungen es gibt, steht in [docs/batch.md, Abschnitt „Prüfung vor dem Start“](https://github.com/StefanHo78/unrealheightmap/blob/feature/batch-csv/docs/batch.md#prüfung-vor-dem-start).

### Schritt 5: Ausgabe wählen

Im Abschnitt „Ausgabe“ festlegen, wohin die Dateien geschrieben werden:

Option

Geeignet für

Was passiert

„Ordner wählen“

Chrome und Edge (empfohlen)

Jede Datei wird sofort in einen Ordner geschrieben. Braucht am wenigsten Arbeitsspeicher.

„ZIP-Datei“

Firefox und Safari

Alle Dateien kommen am Ende in eine ZIP-Datei. Sie entsteht komplett im Arbeitsspeicher.

„Einzelne Downloads“

alle Browser

Jede Datei wird als eigener Download gespeichert, ohne Unterordner.

-   In Browsern, die keinen Ordner öffnen können, ist „Ordner wählen“ ausgegraut und mit „nur Chrome/Edge“ markiert. Dann ist „ZIP-Datei“ voreingestellt.
-   Im Modus „ZIP-Datei“ erscheint bei großen Läufen eine Warnung zur Dateigröße.
-   Den Haken **„Georeferenz-Dateien (.pgw/.prj) mitschreiben“** gesetzt lassen, wenn die Heightmaps später in einem GIS oder einer Engine lagerichtig platziert werden sollen. Er ist voreingestellt eingeschaltet.
-   Ausgabemodus und Haken merkt sich der Browser für den nächsten Besuch.

### Schritt 6: Batch starten

1.  Im Abschnitt „Lauf“ auf **„Batch starten“** klicken.
2.  Nur im Modus „Ordner wählen“: Der Browser öffnet einen Dialog für den Zielordner. Ordner auswählen und bestätigen. Danach fragt der Browser, ob die Seite in diesem Ordner speichern darf. Das erlauben. Wird der Dialog geschlossen, startet der Batch nicht („Kein Ordner gewählt – der Batch wurde nicht gestartet.“).
3.  Nur im Modus „Einzelne Downloads“: Fragt der Browser „Mehrere Dateien herunterladen?“, **„Zulassen“** wählen. Sonst fehlen Dateien.

Ist „Batch starten“ ausgegraut, steht darunter der Grund, z. B. „Bitte zuerst eine CSV-Datei laden.“ oder „Keine gültige Zeile: bitte die Fehler in der CSV beheben.“

### Schritt 7: Fortschritt beobachten oder abbrechen

![Abschnitte „Ausgabe“ und „Lauf“ nach einem Lauf im Modus „Einzelne Downloads“: Ergebnis-Kasten „Fertig nach 7,5 s: 3 erfolgreich, 0 mit Fehler, 1 übersprungen.“ und Button „Protokoll herunterladen“](https://stefanho78.github.io/unrealheightmap/docs/features/img/batch-lauf.png)

Abschnitte „Ausgabe“ und „Lauf“ nach einem Lauf im Modus „Einzelne Downloads“.

Während des Laufs zeigt der Abschnitt „Lauf“:

-   die aktuelle Zeile, z. B. „Zeile 2 von 3: harz\_brocken\_4k“,
-   einen Fortschrittsbalken für den ganzen Lauf,
-   den Stand der laufenden Berechnung („Berechnung: …“; diese Meldungen sind englisch).

In der Tabelle wechselt die Spalte „Lauf“ je Zeile von „wartet“ über „läuft“ zu „fertig“ (oder „Fehler“). Nach dem Lauf stehen dort Dauer und Zahl der Dateien.

Während des Laufs sind Dateiauswahl und Ausgabe gesperrt, ebenso der Button „Generate Heightmap“ des Editors.

**Abbrechen:** Auf **„Abbrechen“** klicken. Der Button zeigt dann „Wird nach der aktuellen Zeile gestoppt …“. Die laufende Zeile wird noch fertig gerechnet und gespeichert, die übrigen Zeilen werden nicht mehr gestartet und als „abgebrochen“ markiert.

**Dauer:** Die drei Zeilen aus `beispiel.csv` brauchen zusammen etwa 4 Minuten; den größten Teil davon braucht die 8129 × 8129 px große Zeile. Die Dauer hängt von Bildgröße, Höhenquelle, Internetverbindung und Rechner ab.

### Schritt 8: Ergebnis und Protokoll

Nach dem Lauf erscheint ein Ergebnis-Kasten, z. B. nach einer kleinen Testdatei mit vier Zeilen, von denen eine fehlerhaft war:

> Fertig nach 7,5 s: 3 erfolgreich, 0 mit Fehler, 1 übersprungen.  
> 16 Dateien mit zusammen 2,5 MB geschrieben.

Darunter steht, wo die Dateien liegen. Bei `beispiel.csv` im Modus „Ordner wählen“ enthält der Zielordner danach:

```
grand_canyon_8k.png    grand_canyon_8k.pgw    grand_canyon_8k.prj
harz_brocken_4k.png    harz_brocken_4k.pgw    harz_brocken_4k.prj
alpen_zugspitze_2k.png alpen_zugspitze_2k.pgw alpen_zugspitze_2k.prj
batch-report.csv
```

-   `batch-report.csv` ist das **Protokoll**: je CSV-Zeile Status, Dauer, geschriebene Dateien, Fehlermeldung und eine Editor-URL.
-   Der Button **„Protokoll herunterladen“** lädt das Protokoll des letzten Laufs noch einmal herunter, z. B. wenn das Speichern im Ordner nicht geklappt hat.
-   Probleme beim Schreiben des Protokolls oder der ZIP-Datei stehen in einem eigenen Kasten „Probleme beim Speichern“.

### Schritt 9: Eine Zeile im Editor nachprüfen

1.  In der Vorschau-Tabelle bei der gewünschten Zeile auf **„Im Editor öffnen“** klicken. Alternativ die URL aus der Spalte `url` des Protokolls im Browser öffnen.
2.  Im neuen Tab zeigt der Editor das Gebiet mit genau den Einstellungen der Zeile. Er lädt nur die Einstellungen, ein Export startet noch nicht.
3.  Auf **„Generate Heightmap“** klicken. Die heruntergeladene Datei ist byte-identisch mit der Datei aus dem Batch; nur der Dateiname ist ein anderer (z. B. `36_181_-112_021_14_8129_8129_16bit.png` statt `grand_canyon_8k.png`).

Wie sich die beiden Dateien mit einer Prüfsumme vergleichen lassen, steht in [docs/batch.md, Abschnitt „Eine Zeile im Editor nachprüfen“](https://github.com/StefanHo78/unrealheightmap/blob/feature/batch-csv/docs/batch.md#eine-zeile-im-editor-nachprüfen).

## Dateinamen, Georeferenz und Protokoll

### Dateinamen

Grundlage ist die Spalte `name`. Jedes Zeichen außer `A-Z a-z 0-9 _ -` wird durch `_` ersetzt. Die Endung ergibt sich aus `fmt` (`.png`, `.exr` oder `.tif`).

Fall

Beispiel

Einzelne Datei

`grand_canyon_8k.png`

Kacheln (Ordner- und ZIP-Modus)

`zugspitze_kacheln/zugspitze_kacheln_tile_00_00.exr` (Unterordner mit dem Namen der Zeile)

Kacheln (Einzelne Downloads)

`zugspitze_kacheln_tile_00_00.exr` (ohne Unterordner)

Kacheln mit `ue=1` (Unreal-Schema)

`zugspitze_kacheln/zugspitze_kacheln_x01_y00.exr` (bei „Einzelne Downloads“ ohne Unterordner)

### Georeferenz-Dateien

Georeferenz-Dateien bekommen denselben Namen wie ihre Heightmap: zu `.png` gehören `.pgw` und `.prj`, zu `.exr` gehören `.wld` und `.prj`. GeoTIFF enthält die Lage selbst und bekommt keine zusätzlichen Dateien.

### Protokoll `batch-report.csv`

Trennzeichen `;`, UTF-8. Die erste Zeile ist ein Kommentar mit Version, Startzeit und Ausgabemodus. Danach folgen die Spalten:

Spalte

Inhalt

`name`

bereinigter Name der Zeile

`status`

`done` (fertig), `error` (Fehler im Lauf), `cancelled` (wegen Abbruch nicht gestartet), `skipped` (bei der Prüfung abgelehnt)

`dauer_s`

Dauer in Sekunden

`dateien`

geschriebene Dateien, getrennt durch `|`

`fehler`

Fehlermeldung, leer bei Erfolg

`url`

Editor-URL mit den Einstellungen der Zeile (leer bei `skipped`)

### Grenzwerte

Höchste Zoomstufe (`oz`) je Höhenquelle (`dem`):

`dem`

höchstes `oz`

`aws` (Standard)

15

`mapterhorn`

18

`etopo`

12

`landsea`

18

Bildgröße: `w` und `h` höchstens 8129 Pixel.

Alle Einzelheiten zu Spalten, Schreibweisen, Dateinamen, Ausgabemodi und Protokoll stehen in [docs/batch.md](https://github.com/StefanHo78/unrealheightmap/blob/feature/batch-csv/docs/batch.md).

## Bekannte Einschränkungen

-   **ZIP-Datei und Arbeitsspeicher:** Die ZIP-Datei entsteht erst am Ende vollständig im Arbeitsspeicher. Ab etwa 2 GB scheitert das oft (Absturz des Tabs oder leere Datei), über 4 GB ist ZIP gar nicht möglich. Große Listen aufteilen oder den Modus „Ordner wählen“ nutzen.
-   **„Ordner wählen“ nur in Chrome und Edge:** Firefox und Safari bieten die Funktion nicht an. Außerdem muss die Seite über `https://` oder `localhost` geöffnet sein.
-   **„Einzelne Downloads“ ohne Unterordner:** Kacheln landen mit ihrem vollen Namen direkt im Download-Ordner.
-   **Kein Upload, keine Planeten:** Eigene Höhendaten per Upload und die Planetendaten (Mars, Gale, Mond, Merkur) sind im Batch nicht möglich.
-   **Seite offen lassen:** Alles läuft im Browser. Der Tab muss bis zum Ende geöffnet bleiben. Beim Schließen oder Neuladen fragt der Browser nach.
-   **Nur ein Export gleichzeitig:** Läuft gerade ein manueller Export im Editor, lässt sich der Batch erst danach starten.
-   **Vorhandene Dateien:** Im Modus „Ordner wählen“ werden Dateien mit gleichem Namen im Zielordner überschrieben.
-   **Excel und Namen mit `-` am Anfang:** Beginnt ein Name mit `-`, kann Excel ihn beim Öffnen von `batch-report.csv` als Formel deuten und falsch anzeigen. Das betrifft nur die Anzeige in Excel, nicht die Heightmap-Datei. Ein `=` am Anfang kommt im Protokoll nicht vor, weil es beim Bereinigen zu `_` wird.

## Tipps

-   **Erst klein testen:** Vor einer langen Liste eine einzelne Zeile mit kleiner Bildgröße (z. B. `w` und `h` = 505) laufen lassen. Dann zeigt sich schnell, ob Ausgabe und Georeferenz passen.
-   **Große Läufe im Ordner-Modus:** Für viele Zeilen oder 8129-px-Exporte Chrome oder Edge mit „Ordner wählen“ nehmen. Jede Datei wird sofort geschrieben, der Arbeitsspeicher bleibt frei.
-   **`shape` in Anführungszeichen:** Ein eigener Umriss in der Spalte `shape` enthält `;` und `,` und muss deshalb in der CSV in Anführungszeichen stehen, z. B. `"47.45,10.95;47.45,11.02;47.39,11.02"`. Die Punkte immer mit Dezimalpunkt schreiben.
-   **Namen ohne Sonderzeichen:** Nur Buchstaben ohne Umlaute, Ziffern, `_` und `-` verwenden. Dann bleibt der Dateiname genau so, wie er in der CSV steht, und es gibt keine Warnung.
-   **Nachprüfen über das Protokoll:** Die URL in der Spalte `url` von `batch-report.csv` öffnet jede gültige Zeile später noch einmal im Editor, auch Tage nach dem Lauf. Bei Zeilen, die die Prüfung abgelehnt hat, ist die Spalte leer.
-   **Fehler gezielt beheben:** Nach einem Lauf mit Fehlern die Zeilen mit Status `done` in der CSV auskommentieren (`#` an den Zeilenanfang) und die Datei erneut laden. Dann laufen nur noch die übrigen Zeilen.

## Version

Diese Anleitung beschreibt den Batch-Modus in **Version 0.1.0** (2026-12-18), erkennbar an der Überschrift „Batch (CSV) · v0.1.0“ im Reiter „Batch“. Änderungen stehen im [CHANGELOG](https://github.com/StefanHo78/unrealheightmap/blob/feature/batch-csv/CHANGELOG.md).
