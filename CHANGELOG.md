# Changelog (Fork: CSV-Batch-Modus)

Änderungen dieses Forks gegenüber [manticorp/unrealheightmap](https://github.com/manticorp/unrealheightmap). Die Versionsnummer steht in `VERSION.txt` und `src/batch/version.ts`.

## 0.1.0 (2026-12-18)

- Neuer Reiter „Batch“ (Überschrift „Batch (CSV) · v0.1.0“): erzeugt Heightmaps für viele Gebiete aus einer CSV-Datei, eine Zeile je Gebiet, streng nacheinander. Nur Heightmaps (PNG 16 Bit, EXR 16/32 Bit, GeoTIFF); Normal Maps, Texturkarten, OSM, Einschnitte, Bäume, Gebäude, Höhenlinien, Seamless und Import-Skripte sind im Batch fest abgeschaltet (`forcedDefaults` in `src/batch/csv-schema.json`).
- CSV-Format: Trennzeichen `;` oder `,` automatisch erkannt, UTF-8 mit oder ohne BOM, Kommentarzeilen, Anführungszeichen, Spaltennamen ohne Beachtung der Groß-/Kleinschreibung. Pflichtspalten `name`, `lat`, `lng`, `oz`, `w`, `h`; leere Zellen erhalten den Standardwert. Button „Vorlage herunterladen“ (`heightmap-batch-vorlage.csv`, `;`, UTF-8 mit BOM, Beispielzeile).
- Validierung vor dem Start gegen die Parameterbeschreibung der App (`PARAM_META`) und das verengende Batch-Schema: Bereiche, `oz` je Höhenquelle (aws 15, mapterhorn 18, etopo 12, landsea 18), `nfrom`/`nto`, doppelte und bereinigte Dateinamen, Schätzung von Pixeln, Dateien und Quellkacheln. Fehlerhafte Zeilen werden in der Vorschau markiert und im Lauf übersprungen.
- Ausgabemodi: Ordner (File System Access API, Standard), ZIP (JSZip, ungepackt, mit Größenwarnungen) und Einzeldownloads. Georeferenz-Dateien (.pgw/.prj) optional, Standard an.
- Protokoll `batch-report.csv` (UTF-8 mit BOM, Version in der Kopfzeile) mit Status, Dauer, Dateien, Fehler und Editor-URL je Zeile; wird auch nach Abbruch geschrieben.
- „Im Editor öffnen“ je gültiger Zeile: öffnet den Editor mit genau den Einstellungen der Zeile (gleiches Mapping über `parseHash`/`buildHash`, `lat`/`lng` auf 5 Nachkommastellen gerundet).
- Refactoring der Exportpipeline: `runHeightmapExport` mit `ExportSettings`-Objekt (`src/export-settings.ts`, `src/heightmap-export.ts`) statt Lesen aus dem DOM. Button „Generate Heightmap“ und Batch nutzen dieselbe Pipeline; sichtbares Verhalten des Buttons unverändert (byte-gleiche Ausgaben gegen das Upstream-Original geprüft). Laufzustand je Export, Sperre gegen parallele Exporte; Kacheln ohne Streaming werden nacheinander statt parallel kodiert.
- Dokumentation `docs/batch.md` (Bedienung, CSV-Format, Prüfungen, Dateinamen, Ausgabemodi, Protokoll, Grenzen).
- Anleitung `docs/features/batch-modus-csv.md`: Schritt für Schritt durch den ersten Batch-Lauf, mit Bildern der Seitenleiste; Index `docs/features/INDEX.md`, Doku-Konfiguration `.doku-config.json`.
- HTML-Anleitung `guide-batch.html` (Deutsch, im Stil der übrigen Hilfeseiten, mit beiden Bildern), verlinkt aus `guides.html`; eingetragen in `sitemap.xml`, `PAGES` (`scripts/build-agent-docs.js`) und `llms.txt`, Spiegel `guide-batch.md` und `llms-full.txt` erzeugt. JSON-LD übernimmt die Sprache jetzt aus `<html lang>` (bisherige Seiten unverändert `en`).
