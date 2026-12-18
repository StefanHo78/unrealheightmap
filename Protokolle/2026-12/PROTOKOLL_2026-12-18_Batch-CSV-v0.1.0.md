# Protokoll: CSV-Batch-Modus v0.1.0

- **Version:** v0.1.0 (`VERSION.txt`, `src/batch/version.ts`, `CHANGELOG.md`, Überschrift des Batch-Bereichs, Kopfzeile von `batch-report.csv`)
- **Datum:** 2026-12-18
- **Branch:** `feature/batch-csv`
- **Repo-Fork:** https://github.com/StefanHo78/unrealheightmap (origin = Fork, upstream = manticorp/unrealheightmap)

## Auftrag

- Grundlage: Briefing `..\BRIEFING-heightmap-batch.md` – CSV-Batch-Modus für den Fork von unrealheightmap.
- Ablauf laut Briefing: Schritt 0 Analyse, dann Refactoring der Exportpipeline, CSV/Validierung/Mapping, Runner/Ausgabe, UI, Abnahme, Doku.
- Vorgabe des Nutzers: „alles nach deinen besten Empfehlungen umsetzen, über Agenten“.
- Entscheidung: GitHub-Fork StefanHo78/unrealheightmap angelegt (origin = Fork, upstream = manticorp), Arbeit auf Branch `feature/batch-csv`.
- Entscheidung: Refactoring über ein Settings-Objekt (`ExportSettings`) statt Lesen aus dem DOM.
- Entscheidung: Georeferenz-Dateien optional, Standard an.
- Entscheidung: Version 0.1.0 mit `VERSION.txt`, `CHANGELOG.md` und `src/batch/version.ts`; Version in der Überschrift des Batch-Bereichs und im Protokoll `batch-report.csv`.
- Entscheidung: keine GoatCounter-Analytics aus dem Batch.

## Umsetzung

Commits auf `feature/batch-csv` (`git log --oneline main..HEAD`):

| Commit | Inhalt | Neue Tests |
|---|---|---|
| `dbb1104` | Grundgerüst: Version 0.1.0, Pipeline-Schnittstelle `src/batch/types.ts`, `csv-schema.json`, `beispiel.csv` | – |
| `f6d44b5` | Runner, Ausgabemodi (Ordner, ZIP, Einzeldownloads) und Protokoll `batch-report.csv` | 46 |
| `1378ca1` | CSV-Parser, Validierung und Mapping auf den URL-State | 52 |
| `52eabbf` | Exportpipeline aus der UI gelöst (`runHeightmapExport`, `src/export-settings.ts`, `src/heightmap-export.ts`; `src/app.ts` +497/−584) | 28 |
| `ed39466` | Reiter „Batch (CSV)“ mit Vorschau, Ausgabemodi, Fortschritt und Protokoll; Einhängepunkte im Bestand nur 11 Zeilen (TABS, `main.ts`, `main.scss`, `ui.ts`) | 16 |
| dieser Commit | Doku `docs/batch.md`, CHANGELOG 0.1.0, dieses Protokoll | – |

Neue Module unter `src/batch/`: `csv.ts`, `validate.ts`, `schema.ts`, `mapping.ts`, `runner.ts`, `output.ts`, `report.ts`, `ui.ts`, `view-model.ts`, `types.ts`, `version.ts`, `csv-schema.json` (zusammen rund 2.440 Zeilen TypeScript). Logik ohne GUI (CSV, Validierung, Mapping, Runner, Ausgabe, Protokoll, View-Model) ist von der Oberfläche (`ui.ts`) getrennt.

Arbeitsteilung: 5 Agenten (Refactoring, CSV/Validierung, Runner/Ausgabe, UI, Doku). Die Hauptsitzung übernahm Schritt 0, die Schnittstelle `src/batch/types.ts`, Review, Commits und die Browser-Abnahme.

Schritt-0-Abgleich des Batch-Schemas mit `url-params.json`:

- `oz` Minimum 1 (die App klemmt auf 1..18); Maximum je Höhenquelle: aws 15, mapterhorn 18, etopo 12, landsea 18.
- `fmt`: `png16`, `exr16`, `exr32`, `geotiff`.
- `tw`/`th`: 1..8129.
- `nfrom`/`nto`: Standard leer (`""`).
- `forcedDefaults` ergänzt um `bands`, `osm`, `osmw`, `croad`, `crail`, `criv`, `clake`, `paint`, `scat`, `spl`, `seam`.
- `z` als abgeleiteter Wert (`z = oz`).

Baseline-Befund: Unter Windows mit `core.autocrlf=true` schlägt `tests/agent-docs.test.ts` schon auf dem unveränderten Stand fehl, weil `url-params.json` byte-genau verglichen wird. Abhilfe im Repo: `core.autocrlf=false`, `core.eol=lf`.

Prüfungen:

- `npm test`: 37 Suites, 437 Tests grün.
- `npx tsc --noEmit -p . --skipLibCheck`: fehlerfrei.
- `npm run author`: fehlerfrei; 27 Warnungen (Sass-Deprecations, tippy-CSS, 3 webpack-Größenhinweise des Produktions-Builds), keine aus dem Batch-Code.

## Sichtpruefung

Chromium über Playwright, lokaler Server auf dem Produktions-Build.

- **Abnahme 2:** Reiter „Batch“ geöffnet, `beispiel.csv` geladen: 3 von 3 Zeilen gültig.
- **Abnahme 3, Ordner-Modus:** File System Access API; der Zielordner wurde per OPFS bereitgestellt, weil der Ordner-Dialog nicht automatisierbar ist. Ergebnis: `grand_canyon_8k.png` (132.189.639 B), `harz_brocken_4k.png`, `alpen_zugspitze_2k.png`, je mit `.pgw`/`.prj`, dazu `batch-report.csv`. Laufzeit 4 min 00 s.
- **Abnahme 4, Byte-Gleichheit:** SHA-256 identisch zwischen Batch, „Im Editor öffnen“ und Button „Generate Heightmap“:
  - `alpen_zugspitze_2k` (mapterhorn, `rot=15`, `nfrom=500`/`nto=3000`): `fd77b09f7882daff…`
  - `harz_brocken_4k` (aws, `norm=regular`): `dd306f72dab9d86c…`
  - Streaming-Kacheln, 4 Stück: `d39a45887db97a6b`, `2a8f00b4d136408d`, `de8fa79f1a001425`, `7343d46a2f37083f`
  - GeoTIFF: `00e25de1136043cc`
  - Zusätzlich gegen das unveränderte Upstream-Original (Worktree von `main`, eigener Server): `klein_ok` (`94693d1dd35b4d13`), die 4 Streaming-Kacheln und `alpen_zugspitze_2k` byte-identisch.
- **Abnahme 5, ungültige Zeile:** Zeile mit `lat=95` in der Vorschau als Fehler markiert („lat: 95 liegt außerhalb des erlaubten Bereichs -90 bis 90“), im Lauf übersprungen, im Protokoll mit Status `skipped`.
- **ZIP-Modus:** Kacheln im Unterordner `kacheln_stream/`, Georeferenz je Kachel, GeoTIFF ohne Georeferenz-Dateien, Protokoll mit BOM/UTF-8 korrekt.
- **Einzeldownloads:** 17 Dateien, Kacheln flach, Protokoll zuletzt.
- **Abbrechen:** Meldung „Wird nach der aktuellen Zeile gestoppt …“, restliche Zeilen „abgebrochen“, ZIP und Protokoll trotzdem geschrieben.
- **Abnahme 6, normales UI:** Button-Exporte PNG, Streaming-Kacheln, GeoTIFF sowie Kachel-ZIP + EXR16 + Normal Map: Downloads `…_heightmap.zip` und `…_maps.zip`, Import-Helfer-Links, Höhenangaben, keine Fehlermeldung. Konsole ohne Fehler (nur fehlendes favicon und GoatCounter auf localhost).
- **Nach der Sichtprüfung korrigiert:** Die Tabelle war breiter als die Seitenleiste (Lauf-Status und Editor-Link nur per Scrollen erreichbar) → jetzt 4 Spalten plus Unterzeile. Die Endmeldung erschien doppelt → jetzt einmal.

## Erkenntnisse

- `app.ts` las die Exporteinstellungen direkt aus dem DOM, und `url-state.ts` validiert nicht; die Validierung des Batch stützt sich deshalb auf `PARAM_META` plus das verengende Batch-Schema.
- Die Byte-Gleichheit zwischen Batch und Button ist durch denselben Code-Weg (`runHeightmapExport`) gesichert und zusätzlich gegen das unveränderte Upstream-Original nachgewiesen.
- Streaming-Weg und Standardweg liefern untereinander unterschiedliche Dateien; das ist schon upstream so und keine Folge des Refactorings.
- Unter Windows mit `core.autocrlf=true` scheitert `tests/agent-docs.test.ts` am byte-genauen Vergleich von `url-params.json`; im Repo gilt daher `core.autocrlf=false`, `core.eol=lf`.
- `npm run build` überschreibt das eingecheckte `public/dist`; Builds müssen bewusst mit committet oder verworfen werden.
- JSZip kann kein ZIP64, ZIP-Dateien über 4 GB sind damit unmöglich; deshalb ist der Ordner-Modus der Standard.
- Der Schema-Test erzwingt, dass neue Upstream-Parameter in `url-params.json` im Batch-Schema eingeordnet werden (als CSV-Spalte, fest gesetzt, abgeleitet oder als ohne Einfluss auf die Heightmap bekannt).
- `lat`/`lng` werden wie im Editor auf 5 Nachkommastellen gerundet; Batch-URL und Editor ergeben so denselben State.

## Offen

- Excel-Formelschutz für Namen mit führendem `-` oder `=` im Protokoll `batch-report.csv` ist nicht eingebaut.
- ZIP-Modus nur in Chromium getestet, nicht in Firefox oder Safari.
- Ordner-Modus nur mit OPFS statt mit dem echten Ordner-Dialog getestet.
- Ein abgebrochener Kachel-Download kann beim Button weiterhin hängen (Upstream-Verhalten); im Batch ist das abgefangen.
- `src/app.ts` hat über 6.000 Zeilen; eine Aufteilung wurde bewusst nicht vorgenommen (Merge-Fähigkeit mit Upstream), Vorschlag für später.
- Push des Branches bzw. Pull Request und GitHub Pages des Forks nach Entscheidung des Nutzers.
