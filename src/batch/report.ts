/**
 * batch-report.csv: one line per CSV row with status, duration, written files,
 * error message and the editor URL, so each row can be checked in the normal UI.
 */
import type {BatchOutputKind} from './output';
import type {BatchRowResult} from './runner';

export const REPORT_FILENAME = 'batch-report.csv';
export const REPORT_DELIMITER = ';';
export const REPORT_COLUMNS = ['name', 'status', 'dauer_s', 'dateien', 'fehler', 'url'];

const BOM = '﻿';
const EOL = '\r\n';

export interface ReportMeta {
  version: string;
  startedAt: Date;
  outputKind: BatchOutputKind;
}

/** Quotes a cell when it contains the delimiter, a quote or a line break; quotes are doubled. */
export const csvCell = (value: string): string => {
  if (/[;"\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
};

/** Seconds with one decimal and a dot, e.g. 12.3. */
export const formatDurationSeconds = (ms: number): string => (Math.max(0, ms) / 1000).toFixed(1);

/**
 * Builds the report as text: UTF-8 BOM (so Excel reads umlauts), a "#" comment
 * line the batch CSV parser skips, the header and one line per result, in the
 * given order. Lines end with CRLF.
 */
export const buildReportCsv = (results: BatchRowResult[], meta: ReportMeta): string => {
  const lines: string[] = [];
  lines.push(`# unrealheightmap batch v${meta.version}, ${meta.startedAt.toISOString()}, Ausgabe: ${meta.outputKind}`);
  lines.push(REPORT_COLUMNS.join(REPORT_DELIMITER));
  for (const r of results) {
    lines.push([
      r.name,
      r.status,
      formatDurationSeconds(r.durationMs),
      r.files.join('|'),
      r.error ?? '',
      r.editorUrl,
    ].map(csvCell).join(REPORT_DELIMITER));
  }
  return BOM + lines.join(EOL) + EOL;
};

/** The report as a Blob for writing or downloading. */
export const buildReportBlob = (results: BatchRowResult[], meta: ReportMeta): Blob =>
  new Blob([buildReportCsv(results, meta)], {type: 'text/csv;charset=utf-8'});
