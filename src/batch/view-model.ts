/**
 * DOM-free helpers for the batch panel (src/batch/ui.ts): German labels and
 * number formats, the jobs and skipped rows built from a validation, and the
 * texts of the summary, progress and result lines.
 *
 * Pure module: no DOM, no jQuery, no app imports, so Jest can test it.
 */
import type {BatchSummary, BatchValidation, RowStatus, ValidatedRow} from './validate';
import type {BatchJob, BatchRowStatus, BatchRunResult, BatchSkippedRow} from './runner';
import type {BatchOutputKind} from './output';
import {buildEditorUrl} from './mapping';

/* ------------------------------------------------------------------ */
/* Number formats (German)                                             */
/* ------------------------------------------------------------------ */

/** Integer with "." as thousands separator, e.g. 12.345. */
export const formatInteger = (value: number): string => {
  const n = Math.round(Number.isFinite(value) ? value : 0);
  const digits = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (n < 0 ? '-' : '') + digits;
};

/** Number with a fixed count of decimals and a decimal comma. */
export const formatDecimal = (value: number, decimals: number): string => {
  const v = Number.isFinite(value) ? value : 0;
  const fixed = Math.abs(v).toFixed(decimals);
  const [int, frac] = fixed.split('.');
  const sign = v < 0 && Number(fixed) !== 0 ? '-' : '';
  return sign + formatInteger(Number(int)) + (frac ? ',' + frac : '');
};

const UNITS = ['Bytes', 'KB', 'MB', 'GB', 'TB'];

/**
 * Size with binary steps (1 KB = 1024 bytes, as zipSizeWarning counts GB) and a
 * decimal comma: "512 Bytes", "1,5 KB", "263 MB", "1,2 GB".
 */
export const formatBytes = (bytes: number): string => {
  let value = Math.max(0, Number.isFinite(bytes) ? bytes : 0);
  let unit = 0;
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit++;
  }
  if (unit === 0) {
    return `${Math.round(value)} ${value === 1 ? 'Byte' : 'Bytes'}`;
  }
  // One decimal below 10, none above (and never "1024 MB" after rounding)
  const decimals = value < 10 ? 1 : 0;
  let text = formatDecimal(value, decimals);
  if (Number(value.toFixed(decimals)) >= 1024 && unit < UNITS.length - 1) {
    text = '1,0';
    unit++;
  }
  return `${text} ${UNITS[unit]}`;
};

/** Duration for the table and summaries: "0,4 s", "12 s", "3 min 05 s", "1 h 02 min". */
export const formatDuration = (ms: number): string => {
  const safe = Math.max(0, Number.isFinite(ms) ? ms : 0);
  if (safe < 10000) {
    return `${formatDecimal(safe / 1000, 1)} s`;
  }
  const totalSeconds = Math.round(safe / 1000);
  if (totalSeconds < 60) {
    return `${totalSeconds} s`;
  }
  const pad = (n: number) => (n < 10 ? '0' : '') + n;
  const minutes = Math.floor(totalSeconds / 60);
  if (minutes < 60) {
    return `${minutes} min ${pad(totalSeconds % 60)} s`;
  }
  return `${Math.floor(minutes / 60)} h ${pad(minutes % 60)} min`;
};

/** "8129 × 8129" (no thousands separator, so it reads like the CSV values). */
export const formatPixelSize = (width: number, height: number): string => `${Math.round(width)} × ${Math.round(height)}`;

/** "1 Datei", "3 Dateien" and the like. */
export const plural = (count: number, one: string, many: string): string => `${formatInteger(count)} ${count === 1 ? one : many}`;

/* ------------------------------------------------------------------ */
/* Status labels                                                       */
/* ------------------------------------------------------------------ */

export interface StatusLabel {
  text: string;
  /** Bulma tag colour class, e.g. "is-success". */
  tagClass: string;
}

const VALIDATION_LABELS: Record<RowStatus, StatusLabel> = {
  ok: {text: 'OK', tagClass: 'is-success'},
  warning: {text: 'Warnung', tagClass: 'is-warning'},
  error: {text: 'Fehler', tagClass: 'is-danger'},
};

/** Label of a row's validation result. */
export const validationLabel = (status: RowStatus): StatusLabel => VALIDATION_LABELS[status];

export type RunRowState = BatchRowStatus | 'skipped';

const RUN_LABELS: Record<RunRowState, StatusLabel> = {
  pending: {text: 'wartet', tagClass: 'is-light'},
  running: {text: 'läuft', tagClass: 'is-info'},
  done: {text: 'fertig', tagClass: 'is-success'},
  error: {text: 'Fehler', tagClass: 'is-danger'},
  cancelled: {text: 'abgebrochen', tagClass: 'is-warning'},
  skipped: {text: 'übersprungen', tagClass: 'is-dark'},
};

/** Label of a row's state in a run. */
export const runStatusLabel = (status: RunRowState): StatusLabel => RUN_LABELS[status];

/* ------------------------------------------------------------------ */
/* Plan: jobs and skipped rows from a validation                       */
/* ------------------------------------------------------------------ */

/** One CSV row in the preview table. */
export interface PlanRow {
  row: ValidatedRow;
  /** Index into plan.jobs, or null when the row is skipped. */
  jobIndex: number | null;
  /** Name used for files (cleaned), or the fallback for rows without a name. */
  displayName: string;
  /** Editor URL, null for rows with errors (they have no complete settings). */
  editorUrl: string | null;
}

export interface BatchPlan {
  jobs: BatchJob[];
  skippedRows: BatchSkippedRow[];
  /** All CSV rows in file order. */
  rows: PlanRow[];
}

/** Name for rows whose name is empty or unusable. */
const fallbackName = (row: ValidatedRow): string => row.safeName || `zeile_${row.line}`;

/**
 * Splits a validation into jobs for runBatch (rows without errors) and
 * skipped rows for the report (rows with errors). `baseUrl` is the page the
 * editor links point to, e.g. location.href (its hash is replaced).
 */
export const buildBatchPlan = (validation: BatchValidation, baseUrl: string): BatchPlan => {
  const jobs: BatchJob[] = [];
  const skippedRows: BatchSkippedRow[] = [];
  const rows: PlanRow[] = validation.rows.map(row => {
    const displayName = fallbackName(row);
    if (row.status !== 'error' && row.values) {
      const editorUrl = buildEditorUrl(row.values, baseUrl);
      jobs.push({line: row.line, name: row.safeName || displayName, values: row.values, editorUrl});
      return {row, jobIndex: jobs.length - 1, displayName, editorUrl};
    }
    skippedRows.push({
      line: row.line,
      name: displayName,
      error: row.errors.length ? row.errors.join('; ') : 'Zeile ist ungültig.',
    });
    return {row, jobIndex: null, displayName, editorUrl: null};
  });
  return {jobs, skippedRows, rows};
};

/** Files a row writes: heightmaps plus, if wanted, georeferencing files. */
export const rowFileCount = (row: ValidatedRow, includeGeoref: boolean): number | null => {
  if (!row.estimate) {
    return null;
  }
  return row.estimate.outputFiles + (includeGeoref ? row.estimate.georefFiles : 0);
};

/** Sum of the files of all runnable rows. */
export const totalFileCount = (validation: BatchValidation, includeGeoref: boolean): number =>
  validation.rows
    .filter(r => r.status !== 'error')
    .reduce((sum, r) => sum + (rowFileCount(r, includeGeoref) ?? 0), 0);

/* ------------------------------------------------------------------ */
/* Texts                                                               */
/* ------------------------------------------------------------------ */

/** One line under the file name: counts per status. */
export const summaryCounts = (summary: BatchSummary): string => {
  return `${plural(summary.total, 'Zeile', 'Zeilen')}: ${formatInteger(summary.ok)} OK, `
    + `${formatInteger(summary.warning)} mit Warnung, ${formatInteger(summary.error)} mit Fehler`;
};

/** Second summary line: what the runnable rows produce. */
export const summaryTotals = (validation: BatchValidation, includeGeoref: boolean): string => {
  const s = validation.summary;
  if (s.runnable === 0) {
    return 'Keine Zeile kann laufen.';
  }
  return `${plural(s.runnable, 'Zeile wird', 'Zeilen werden')} erzeugt: `
    + `${plural(totalFileCount(validation, includeGeoref), 'Datei', 'Dateien')}, `
    + `ca. ${formatBytes(s.approxBytes)}, ${plural(s.sourceTiles, 'Quellkachel', 'Quellkacheln')} zu laden.`;
};

/** Hint when the file was probably not saved as UTF-8 (e.g. Excel's plain "CSV"). */
export const encodingWarning = (text: string): string | null =>
  text.indexOf('�') >= 0
    ? 'Die Datei enthält Zeichen, die nicht als UTF-8 gelesen werden konnten (z. B. Umlaute). '
      + 'In Excel beim Speichern „CSV UTF-8 (durch Trennzeichen getrennt)“ wählen.'
    : null;

export interface StartCheck {
  ok: boolean;
  /** Why the start button is disabled ("" when ok). */
  reason: string;
}

/** Whether a run can start now, and why not. */
export const canStart = (o: {hasFile: boolean, runnable: number, running: boolean, otherExportRunning: boolean}): StartCheck => {
  if (o.running) return {ok: false, reason: 'Der Batch läuft.'};
  if (!o.hasFile) return {ok: false, reason: 'Bitte zuerst eine CSV-Datei laden.'};
  if (o.runnable === 0) return {ok: false, reason: 'Keine gültige Zeile: bitte die Fehler in der CSV beheben.'};
  if (o.otherExportRunning) return {ok: false, reason: 'Es läuft gerade ein anderer Heightmap-Export. Bitte warten, bis er fertig ist.'};
  return {ok: true, reason: ''};
};

/** "Zeile 2 von 3: harz_brocken_4k" (position among the jobs, not the CSV line). */
export const currentRowText = (index: number, total: number, name: string): string =>
  `Zeile ${index + 1} von ${total}: ${name}`;

/** Progress inside a row; the pipeline's own message is English. */
export const rowProgressText = (message: string, percent: number): string => {
  const pct = Math.max(0, Math.min(100, Math.round(Number.isFinite(percent) ? percent : 0)));
  return `Berechnung: ${message || '…'}${pct > 0 && !/\d+\s*%/.test(message) ? ` (${pct} %)` : ''}`;
};

/** Overall progress 0..1: finished rows plus the part of the running row. */
export const overallFraction = (completed: number, total: number, rowPercent: number): number => {
  if (total <= 0) return 1;
  const part = Math.max(0, Math.min(100, Number.isFinite(rowPercent) ? rowPercent : 0)) / 100;
  return Math.max(0, Math.min(1, (completed + part) / total));
};

/** Text for the cell of a row after it ran: duration and files. */
export const rowRunDetail = (durationMs: number, files: number): string =>
  `${formatDuration(durationMs)} · ${plural(files, 'Datei', 'Dateien')}`;

const OUTPUT_PLACE: Record<BatchOutputKind, string> = {
  directory: 'Die Dateien und das Protokoll batch-report.csv liegen im gewählten Ordner.',
  zip: 'Die ZIP-Datei (mit batch-report.csv) wurde zum Herunterladen übergeben.',
  downloads: 'Die Dateien wurden einzeln heruntergeladen, zuletzt batch-report.csv.',
};

/** Result headline and detail lines after a run. */
export const finishTexts = (result: BatchRunResult, skipped: number, outputKind: BatchOutputKind): {title: string, level: 'success' | 'warning' | 'danger', lines: string[]} => {
  const done = result.results.filter(r => r.status === 'done').length;
  const failed = result.results.filter(r => r.status === 'error').length;
  const notRun = result.results.filter(r => r.status === 'cancelled').length;
  const parts = [`${formatInteger(done)} erfolgreich`, `${formatInteger(failed)} mit Fehler`];
  if (notRun) parts.push(`${formatInteger(notRun)} nicht gestartet`);
  if (skipped) parts.push(`${formatInteger(skipped)} übersprungen`);
  const title = `${result.cancelled ? 'Abgebrochen' : 'Fertig'} nach ${formatDuration(result.durationMs)}: ${parts.join(', ')}.`;
  const lines = [`${plural(result.filesWritten, 'Datei', 'Dateien')} mit zusammen ${formatBytes(result.bytesWritten)} geschrieben.`];
  if (!result.finishError) lines.push(OUTPUT_PLACE[outputKind]);
  const level = result.reportError || result.finishError || failed > 0 || done === 0
    ? (done === 0 ? 'danger' : 'warning')
    : (result.cancelled ? 'warning' : 'success');
  return {title, level, lines};
};
