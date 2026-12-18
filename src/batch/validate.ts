/**
 * Validation of a batch CSV before anything is downloaded.
 *
 * Every row is checked against the schema (src/batch/csv-schema.json):
 * required fields, types, limits, enums, oz per elevation source, nfrom/nto,
 * shape, file names (sanitised, duplicates case-insensitive for Windows).
 * Valid rows are mapped to complete SettingValues (mapping.ts) and get an
 * estimate of pixel size, output files, source tiles and bytes.
 *
 * Messages are German (shown in the batch UI). Pure module: no DOM, no app imports.
 */
import {SettingValues} from '../url-state';
import {decodeShape, normaliseAngle, rotatedBounds} from '../area';
import {CsvDelimiter, CsvParseResult, parseCsv} from './csv';
import {buildEditorHash, paramsToSettingValues} from './mapping';
import {COLUMN_BY_NAME, FORMAT_EXTENSIONS, MAX_ZOOM_BY_SOURCE, REQUIRED_COLUMNS, SCHEMA_COLUMNS, SchemaColumn} from './schema';

export type RowStatus = 'ok' | 'warning' | 'error';

export interface RowEstimate {
  /** Output size in pixels; height already trimmed near the poles like the app does. */
  width: number;
  height: number;
  /** True if the app trims the requested height near the poles. */
  heightTrimmed: boolean;
  /** Heightmap files (tiles), as getTileExportConfig counts them. */
  outputFiles: number;
  /** World file + .prj per heightmap file (not for GeoTIFF), if the pipeline writes them. */
  georefFiles: number;
  /** 256 px source tiles to download (as getCurrentState/planFor/buildTileFetchList). */
  sourceTiles: number;
  /** Upper bound of the uncompressed heightmap size: 2 B/px (png16, exr16) or 4 B/px (exr32, geotiff). */
  approxBytes: number;
}

export interface ValidatedRow {
  /** Line in the CSV file where the row starts. */
  line: number;
  /** Name as written in the CSV (trimmed). */
  name: string;
  /** File-name-safe name (A-Z a-z 0-9 _ -); "" if the name is empty. */
  safeName: string;
  status: RowStatus;
  /** errors followed by warnings. */
  messages: string[];
  errors: string[];
  warnings: string[];
  /** Normalised URL parameters taken from the row (empty cells left out); null if the row has errors. */
  params: Record<string, string> | null;
  /** Complete settings for the pipeline; null if the row has errors. */
  values: SettingValues | null;
  /** Hash ("#lat=...") that opens the row in the normal editor; null if the row has errors. */
  editorHash: string | null;
  /** Output format (fmt) and its file extension, when known. */
  format: string | null;
  extension: string | null;
  /** Estimate, when lat, lng, oz, w and h are valid (also for rows with other errors). */
  estimate: RowEstimate | null;
}

export interface FileMessage {
  level: 'error' | 'warning';
  /** Line in the file, or null for the whole file. */
  line: number | null;
  message: string;
}

export interface BatchSummary {
  total: number;
  ok: number;
  warning: number;
  error: number;
  /** Rows that can run (ok + warning). */
  runnable: number;
  /** Sums over runnable rows. */
  outputFiles: number;
  sourceTiles: number;
  approxBytes: number;
}

export interface BatchValidation {
  delimiter: CsvDelimiter;
  header: string[];
  unknownColumns: string[];
  fileMessages: FileMessage[];
  rows: ValidatedRow[];
  summary: BatchSummary;
}

/** More heightmap files than this in one row gives a warning. */
export const MANY_FILES_WARNING = 256;

const BYTES_PER_PIXEL: Record<string, number> = {png16: 2, exr16: 2, exr32: 4, geotiff: 4};

const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/** Replace every character outside A-Z a-z 0-9 _ - with "_". */
export const sanitizeName = (name: string): string => name.replace(/[^A-Za-z0-9_-]/g, '_');

const NUMBER_RE = /^[+-]?(\d+(\.\d*)?|\.\d+)$/;
const INTEGER_RE = /^[+-]?\d+$/;
const DECIMAL_COMMA_RE = /^[+-]?\d*,\d+$/;

type CellResult = {value?: string; error?: string};

/** Normalise one non-empty cell to its URL notation, or report why it is invalid. */
const normaliseCell = (col: SchemaColumn, raw: string, delimiter: CsvDelimiter): CellResult => {
  const c = col.column;
  switch (col.type) {
    case 'number':
    case 'integer': {
      let text = raw;
      if (DECIMAL_COMMA_RE.test(text)) {
        if (delimiter !== ';') {
          return {error: `${c}: „${raw}“ – Dezimalkomma ist nur bei Trennzeichen „;“ erlaubt, sonst Punkt verwenden`};
        }
        text = text.replace(',', '.');
      }
      if (!NUMBER_RE.test(text)) return {error: `${c}: „${raw}“ ist keine Zahl`};
      if (col.type === 'integer' && !INTEGER_RE.test(text)) return {error: `${c}: „${raw}“ ist keine ganze Zahl`};
      const num = Number(text);
      if ((col.min !== undefined && num < col.min) || (col.max !== undefined && num > col.max)) {
        return {error: `${c}: ${num} liegt außerhalb des erlaubten Bereichs ${col.min ?? '–∞'} bis ${col.max ?? '∞'}`};
      }
      return {value: String(num)};
    }
    case 'boolean': {
      const v = raw.toLowerCase();
      if (v === '1' || v === 'true') return {value: '1'};
      if (v === '0' || v === 'false') return {value: '0'};
      return {error: `${c}: „${raw}“ ist kein Wahrheitswert (erlaubt: 0, 1, true, false)`};
    }
    case 'enum': {
      const v = raw.toLowerCase();
      const values = col.values || [];
      if (values.indexOf(v) < 0) return {error: `${c}: „${raw}“ ist kein erlaubter Wert (erlaubt: ${values.join(', ')})`};
      return {value: v};
    }
    default:
      return {value: raw};
  }
};

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

/** Exact slippy tile coordinates, as App.getTileCoordsFromLatLngExact. */
const tileCoords = (lat: number, lng: number, z: number) => {
  const r = lat * Math.PI / 180;
  return {
    x: ((lng + 180) % 360) / 360 * (1 << z),
    y: (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * (1 << z),
  };
};

export interface EstimateInput {
  lat: number; lng: number; oz: number; w: number; h: number;
  rot?: number; fmt?: string; tiles?: string; tw?: number; th?: number; tx?: number; ty?: number;
}

/**
 * Size and download estimate for one export, following App.getCurrentState,
 * planFor (rotation; seam cutting is forced off), buildTileFetchList and
 * getTileExportConfig. Streamed tile exports load per chunk, so sourceTiles is
 * an approximation there.
 */
export const estimateExport = (o: EstimateInput): RowEstimate => {
  const T = 256;
  const z = o.oz;
  const pos = tileCoords(o.lat, o.lng, z);
  const maxY = Math.floor(tileCoords(-85, 179.999, z).y);
  const wTiles = o.w / T;
  const hTiles = o.h / T;
  // Height is trimmed to the map between ~85° N and 85° S
  const trimmedTiles = clamp(pos.y + hTiles / 2, 0, maxY) - clamp(pos.y - hTiles / 2, 0, maxY);
  const exactHeight = trimmedTiles * T;
  const height = Math.max(0, Math.floor(exactHeight));

  let startx = Math.floor(pos.x - wTiles / 2), endx = Math.floor(pos.x + wTiles / 2);
  let starty = clamp(Math.floor(pos.y - hTiles / 2), 0, maxY), endy = clamp(Math.floor(pos.y + hTiles / 2), 0, maxY);
  const rotation = Number.isFinite(o.rot) ? normaliseAngle(o.rot) : 0;
  if (rotation) {
    const b = rotatedBounds(o.w, exactHeight, o.w, exactHeight, rotation);
    const fw = Math.ceil(b.maxX - b.minX) + 2, fh = Math.ceil(b.maxY - b.minY) + 2;
    const cx = pos.x + (b.minX + b.maxX) / 2 / T, cy = pos.y + (b.minY + b.maxY) / 2 / T;
    startx = Math.floor(cx - fw / T / 2); endx = Math.floor(cx + fw / T / 2);
    starty = clamp(Math.floor(cy - fh / T / 2), 0, maxY); endy = clamp(Math.floor(cy + fh / T / 2), 0, maxY);
  }
  const sourceTiles = (endx - startx + 1) * (endy - starty + 1);

  const safeHeight = Math.max(1, height);
  let outputFiles = 1;
  if (o.tiles === 'dimensions') {
    outputFiles = Math.ceil(o.w / Math.max(1, o.tw || 1024)) * Math.ceil(safeHeight / Math.max(1, o.th || 1024));
  } else if (o.tiles === 'count') {
    outputFiles = Math.max(1, o.tx || 1) * Math.max(1, o.ty || 1);
  }
  const fmt = o.fmt || 'png16';
  return {
    width: o.w,
    height,
    heightTrimmed: exactHeight < o.h - 0.5,
    outputFiles,
    georefFiles: fmt === 'geotiff' ? 0 : outputFiles * 2,
    sourceTiles,
    approxBytes: o.w * height * (BYTES_PER_PIXEL[fmt] ?? 4),
  };
};

/** Validate CSV text (as read from the file, BOM allowed). */
export const validateCsvText = (text: string): BatchValidation => validateParsedCsv(parseCsv(text));

/** Validate an already parsed CSV. */
export const validateParsedCsv = (parsed: CsvParseResult): BatchValidation => {
  const {delimiter, header} = parsed;
  const fileMessages: FileMessage[] = [];
  const fileErrors: string[] = [];

  if (!header.length) {
    fileMessages.push({level: 'error', line: null, message: 'Die Datei enthält keine Kopfzeile und keine Daten.'});
  } else if (!parsed.rows.length) {
    fileMessages.push({level: 'error', line: parsed.headerLine, message: 'Die Datei enthält keine Datenzeilen.'});
  }

  // Header checks
  const unknownColumns: string[] = [];
  const seen: Record<string, number> = {};
  header.forEach((name, idx) => {
    if (name === '') {
      if (parsed.rows.some(r => (r.values[idx] ?? '').trim() !== '')) {
        fileMessages.push({level: 'warning', line: parsed.headerLine, message: `Spalte Nr. ${idx + 1} hat keinen Namen und wird ignoriert.`});
      }
      return;
    }
    seen[name] = (seen[name] || 0) + 1;
    if (seen[name] === 2) {
      const msg = `Spalte „${name}“ kommt in der Kopfzeile mehrfach vor.`;
      fileMessages.push({level: 'error', line: parsed.headerLine, message: msg});
      fileErrors.push(msg);
    }
    if (!COLUMN_BY_NAME[name] && unknownColumns.indexOf(name) < 0) {
      unknownColumns.push(name);
      fileMessages.push({level: 'warning', line: parsed.headerLine, message: `Unbekannte Spalte „${name}“: Werte werden nicht übernommen.`});
    }
  });
  if (header.length) {
    for (const req of REQUIRED_COLUMNS) {
      if (!seen[req]) {
        const msg = `Pflichtspalte „${req}“ fehlt in der Kopfzeile.`;
        fileMessages.push({level: 'error', line: parsed.headerLine, message: msg});
        fileErrors.push(msg);
      }
    }
  }

  // Parser warnings go to their row where possible
  const rowLines: Record<number, true> = {};
  for (const r of parsed.rows) rowLines[r.line] = true;
  const parserWarningsByLine: Record<number, string[]> = {};
  for (const w of parsed.warnings) {
    if (w.line !== null && rowLines[w.line]) (parserWarningsByLine[w.line] = parserWarningsByLine[w.line] || []).push(w.message);
    else fileMessages.push({level: 'warning', line: w.line, message: w.message});
  }

  // Normalised parameters per row, attached once duplicates are known
  const rowParams: Record<string, string>[] = [];
  const rows: ValidatedRow[] = parsed.rows.map(row => {
    const errors: string[] = fileErrors.slice();
    const warnings: string[] = (parserWarningsByLine[row.line] || []).slice();
    const cell = (c: string) => (Object.prototype.hasOwnProperty.call(row.cells, c) ? row.cells[c] : '').trim();

    const name = cell('name');
    const safeName = sanitizeName(name);
    if (seen.name) {
      if (name === '') errors.push('name: Pflichtfeld ist leer');
      else if (safeName !== name) warnings.push(`Name bereinigt zu „${safeName}“`);
      if (WINDOWS_RESERVED.test(safeName)) errors.push(`name: „${safeName}“ ist unter Windows als Dateiname reserviert`);
    }

    const params: Record<string, string> = {};
    rowParams.push(params);
    const bad: Record<string, true> = {};
    for (const col of SCHEMA_COLUMNS) {
      if (!col.urlParam || !seen[col.column]) continue;
      const raw = cell(col.column);
      if (raw === '') {
        if (col.required) { errors.push(`${col.column}: Pflichtfeld ist leer`); bad[col.column] = true; }
        continue;
      }
      const res = normaliseCell(col, raw, delimiter);
      if (res.error !== undefined) { errors.push(res.error); bad[col.column] = true; }
      else params[col.urlParam] = res.value;
    }
    const num = (p: string): number | undefined => (params[p] !== undefined && !bad[p] ? Number(params[p]) : undefined);
    const dem = params.dem ?? COLUMN_BY_NAME.dem.default;
    const fmt = params.fmt ?? COLUMN_BY_NAME.fmt.default;

    // oz per elevation source
    const oz = num('oz');
    if (oz !== undefined && !bad.dem && MAX_ZOOM_BY_SOURCE[dem] !== undefined && oz > MAX_ZOOM_BY_SOURCE[dem]) {
      errors.push(`oz: ${oz} ist für die Quelle „${dem}“ zu hoch (höchstens ${MAX_ZOOM_BY_SOURCE[dem]})`);
    }
    // Manual normalisation range
    const nfrom = num('nfrom'), nto = num('nto');
    if (nfrom !== undefined && nto !== undefined && !(nto > nfrom)) {
      errors.push(`nto (${nto}) muss größer als nfrom (${nfrom}) sein`);
    }
    if (fmt === 'geotiff' && !bad.fmt) {
      const ignored = ['norm', 'nfrom', 'nto'].filter(p => params[p] !== undefined && params[p] !== (COLUMN_BY_NAME[p].default ?? ''));
      if (ignored.length) warnings.push(`${ignored.join(', ')} wird bei GeoTIFF ignoriert (immer Meter)`);
    }
    // Custom outline
    if (params.shape !== undefined) {
      const parts = params.shape.split(';').filter(p => p.trim() !== '');
      const points = decodeShape(params.shape);
      if (points.length < 3) {
        errors.push('shape: braucht mindestens 3 gültige Punkte im Format „lat,lng;lat,lng;…“ (Punkt als Dezimaltrennzeichen, Zelle in Anführungszeichen)');
      } else if (points.length < parts.length) {
        warnings.push(`shape: ${parts.length - points.length} von ${parts.length} Punkten sind ungültig und werden ignoriert`);
      }
    }

    // Estimate
    let estimate: RowEstimate | null = null;
    const lat = num('lat'), lng = num('lng'), w = num('w'), h = num('h');
    if (lat !== undefined && lng !== undefined && oz !== undefined && w !== undefined && h !== undefined) {
      estimate = estimateExport({
        lat, lng, oz, w, h, rot: num('rot'), fmt: bad.fmt ? undefined : fmt,
        tiles: params.tiles ?? 'off', tw: num('tw'), th: num('th'), tx: num('tx'), ty: num('ty'),
      });
      if (estimate.height < 1) {
        errors.push('Das Gebiet liegt außerhalb der Karte (jenseits von etwa 85° Breite), die Höhe wäre 0 px');
      } else if (estimate.heightTrimmed) {
        warnings.push(`Höhe wird nahe dem Pol auf ca. ${estimate.height} px gekürzt`);
      }
      if (estimate.outputFiles > MANY_FILES_WARNING) {
        warnings.push(`Sehr viele Ausgabedateien (${estimate.outputFiles} Kacheln)`);
      }
    }

    return {
      line: row.line, name, safeName, status: 'ok', messages: [], errors, warnings,
      params: null, values: null, editorHash: null,
      format: bad.fmt ? null : fmt, extension: bad.fmt ? null : (FORMAT_EXTENSIONS[fmt] ?? null),
      estimate,
    };
  });

  // Duplicate names, case-insensitive (Windows file systems)
  const byName: Record<string, ValidatedRow[]> = {};
  for (const r of rows) {
    if (r.safeName === '') continue;
    const key = r.safeName.toLowerCase();
    (byName[key] = byName[key] || []).push(r);
  }
  for (const key of Object.keys(byName)) {
    const group = byName[key];
    if (group.length < 2) continue;
    const lines = group.map(r => r.line).join(', ');
    for (const r of group) r.errors.push(`Name „${r.safeName}“ kommt mehrfach vor (Zeilen ${lines}, ohne Beachtung der Groß-/Kleinschreibung)`);
  }

  const summary: BatchSummary = {total: rows.length, ok: 0, warning: 0, error: 0, runnable: 0, outputFiles: 0, sourceTiles: 0, approxBytes: 0};
  rows.forEach((r, idx) => {
    r.messages = r.errors.concat(r.warnings);
    r.status = r.errors.length ? 'error' : r.warnings.length ? 'warning' : 'ok';
    summary[r.status]++;
    if (r.status === 'error') return;
    r.params = rowParams[idx];
    r.values = paramsToSettingValues(r.params);
    r.editorHash = buildEditorHash(r.values);
    summary.runnable++;
    if (r.estimate) {
      summary.outputFiles += r.estimate.outputFiles;
      summary.sourceTiles += r.estimate.sourceTiles;
      summary.approxBytes += r.estimate.approxBytes;
    }
  });

  return {delimiter, header, unknownColumns, fileMessages, rows, summary};
};
