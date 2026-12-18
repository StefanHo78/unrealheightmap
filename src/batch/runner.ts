/**
 * Runs the CSV batch: one row after the other through the heightmap pipeline,
 * renaming each file after the row's name and writing it to the output at once.
 *
 * Strictly sequential: row n+1 starts only after row n and all its writes are
 * done. No Blob is kept after it has been written. Pure apart from the given
 * pipeline and output, so it runs under Jest.
 */
import type {SettingValues} from '../url-state';
import type {HeightmapFile, HeightmapFileSink, HeightmapPipeline} from './types';
import type {BatchOutput} from './output';
import {BATCH_VERSION} from './version';
import {REPORT_FILENAME, buildReportCsv} from './report';

/** One valid CSV row, ready to run. */
export interface BatchJob {
  /** Line number in the CSV file (for messages and the report). */
  line: number;
  /** File name without extension, already cleaned to A-Z a-z 0-9 _ -. */
  name: string;
  /** Complete settings for the pipeline. */
  values: SettingValues;
  /** URL of the normal editor with exactly these settings. */
  editorUrl: string;
}

/** A row that validation rejected; it only appears in the report. */
export interface BatchSkippedRow {
  line: number;
  name: string;
  error: string;
  editorUrl?: string;
}

export type BatchRowFinalStatus = 'done' | 'error' | 'cancelled';
export type BatchRowStatus = 'pending' | 'running' | BatchRowFinalStatus;

export interface BatchRowResult {
  line: number;
  name: string;
  /** 'skipped' only for rows passed in as skippedRows (report only). */
  status: BatchRowFinalStatus | 'skipped';
  durationMs: number;
  /** Paths written for this row, as given to the output ("name/name_tile_00_00.png"). */
  files: string[];
  bytes: number;
  error?: string;
  editorUrl: string;
}

export interface BatchProgress {
  phase: 'row-start' | 'file' | 'row-end' | 'finished';
  /** 0-based index of the current row; equals total when finished. */
  index: number;
  total: number;
  /** Current row (not set when finished). */
  job?: BatchJob;
  /** Status per job, same order as the jobs. A copy. */
  statuses: BatchRowStatus[];
  /** Rows with a final status. */
  completed: number;
  /** completed / total, 0..1. */
  fraction: number;
  /** Files written in this run so far (without the report). */
  filesWritten: number;
  bytesWritten: number;
  /** Short status line for the user (German). */
  message: string;
}

export type CancelSource = AbortSignal | (() => boolean);

export interface BatchRunOptions {
  /** Write georeferencing files (.pgw/.wld/.prj) next to the heightmaps. */
  includeGeoref: boolean;
  onProgress?: (progress: BatchProgress) => void;
  /** Checked between rows; the running row always finishes. */
  signal?: CancelSource;
  /** Clock in milliseconds, for durations. Default Date.now. */
  now?: () => number;
  /** Start time for the report. Default: new Date(). */
  startedAt?: Date;
  /** Rows rejected by validation, listed in the report as 'skipped'. */
  skippedRows?: BatchSkippedRow[];
}

export interface BatchRunResult {
  /** One result per job, same order. */
  results: BatchRowResult[];
  /** True when the run was stopped before all rows ran. */
  cancelled: boolean;
  startedAt: Date;
  durationMs: number;
  /** Files written (without the report). */
  filesWritten: number;
  bytesWritten: number;
  /** Text of batch-report.csv (with BOM), e.g. for a separate download button. */
  reportCsv: string;
  /** Set when writing batch-report.csv failed. */
  reportError?: string;
  /** Set when output.finish() failed (ZIP: the archive could not be built). */
  finishError?: string;
}

const isCancelled = (signal?: CancelSource): boolean => {
  if (!signal) {
    return false;
  }
  return typeof signal === 'function' ? !!signal() : !!signal.aborted;
};

export const errorMessage = (e: unknown): string => {
  if (e instanceof Error) {
    return e.message || e.name || 'Unbekannter Fehler';
  }
  if (typeof e === 'string' && e) {
    return e;
  }
  return 'Unbekannter Fehler';
};

/** Same rule as the CSV validation; applied again so no path separator can slip in. */
const safeSegment = (value: string): string => value.replace(/[^A-Za-z0-9_-]/g, '_');

const cleanExtension = (ext: string): string => safeSegment(ext.replace(/^\.+/, '')) || 'bin';

/**
 * Maps the pipeline's files of one row to output paths.
 *
 * - single file:  <name>.<ext>
 * - tiled export: <name>/<name><tileSuffix>.<ext> (the name becomes a folder;
 *   outputs without folders keep only the file name)
 * - georef files get the base of the heightmap they describe.
 * A path that is already taken in this row gets _2, _3, ... appended.
 */
export class RowFileNamer {
  private tiled = false;
  private readonly used = new Set<string>();
  private readonly heightmapBases = new Map<string, string>();
  private readonly name: string;

  constructor(name: string, line: number) {
    this.name = safeSegment(name) || `zeile_${line}`;
  }

  pathFor(file: HeightmapFile): string {
    const ext = cleanExtension(file.extension);
    if (file.tile || file.tileSuffix) {
      this.tiled = true;
    }
    let base: string | undefined;
    if (file.kind === 'georef' && file.heightmapFilename) {
      base = this.heightmapBases.get(file.heightmapFilename);
    }
    if (base === undefined) {
      const folder = this.tiled ? `${this.name}/` : '';
      base = `${folder}${this.name}${safeSegment(file.tileSuffix || '')}`;
    }
    let path = `${base}.${ext}`;
    let n = 2;
    while (this.used.has(path)) {
      path = `${base}_${n}.${ext}`;
      n++;
    }
    this.used.add(path);
    if (file.kind === 'heightmap') {
      this.heightmapBases.set(file.filename, path.slice(0, -(ext.length + 1)));
    }
    return path;
  }
}

/**
 * Runs all jobs one after the other. Never rejects because of a single row:
 * failures end up in the row's result. Writes batch-report.csv to the output
 * and calls output.finish() at the end.
 */
export const runBatch = async (
  jobs: BatchJob[],
  pipeline: HeightmapPipeline,
  output: BatchOutput,
  options: BatchRunOptions,
): Promise<BatchRunResult> => {
  const now = options.now ?? (() => Date.now());
  const startedAt = options.startedAt ?? new Date();
  const runStart = now();
  const total = jobs.length;
  const statuses: BatchRowStatus[] = jobs.map(() => 'pending');
  const results: BatchRowResult[] = [];
  let filesWritten = 0;
  let bytesWritten = 0;
  let cancelled = false;

  const completedCount = () => statuses.filter(s => s === 'done' || s === 'error' || s === 'cancelled').length;
  const emit = (phase: BatchProgress['phase'], index: number, message: string, job?: BatchJob) => {
    if (!options.onProgress) {
      return;
    }
    const completed = completedCount();
    try {
      options.onProgress({
        phase, index, total, job,
        statuses: statuses.slice(),
        completed,
        fraction: total > 0 ? completed / total : 1,
        filesWritten, bytesWritten, message,
      });
    } catch (_) {
      // A failing progress callback must not stop the batch.
    }
  };

  for (let i = 0; i < total; i++) {
    const job = jobs[i];
    if (isCancelled(options.signal)) {
      cancelled = true;
      for (let j = i; j < total; j++) {
        statuses[j] = 'cancelled';
        results.push({
          line: jobs[j].line, name: jobs[j].name, status: 'cancelled',
          durationMs: 0, files: [], bytes: 0,
          error: 'Abgebrochen, bevor die Zeile an der Reihe war.',
          editorUrl: jobs[j].editorUrl,
        });
      }
      break;
    }

    statuses[i] = 'running';
    emit('row-start', i, `Zeile ${i + 1} von ${total}: „${job.name}“ wird berechnet …`, job);
    const rowStart = now();
    const namer = new RowFileNamer(job.name, job.line);
    const files: string[] = [];
    let rowBytes = 0;
    let heightmaps = 0;
    let writeError: string | undefined;
    let closed = false;
    // Writes of one row run one at a time, even if the pipeline does not await the sink.
    let queue: Promise<void> = Promise.resolve();

    const writeOne = async (file: HeightmapFile) => {
      if (file.kind === 'georef' && !options.includeGeoref) {
        return;
      }
      const path = namer.pathFor(file);
      try {
        await output.write(path, file.data);
      } catch (e) {
        const message = `Speichern von „${path}“ fehlgeschlagen: ${errorMessage(e)}`;
        if (!writeError) {
          writeError = message;
        }
        throw new Error(message);
      }
      files.push(path);
      rowBytes += file.data.size;
      filesWritten++;
      bytesWritten += file.data.size;
      if (file.kind === 'heightmap') {
        heightmaps++;
      }
      emit('file', i, `„${job.name}“: ${path} gespeichert`, job);
    };

    const sink: HeightmapFileSink = (file: HeightmapFile) => {
      if (closed) {
        return Promise.reject(new Error('Datei kam erst nach dem Ende der Zeile an und wurde nicht gespeichert.'));
      }
      const p = queue.then(() => writeOne(file));
      queue = p.catch(() => undefined);
      return p;
    };

    let pipelineError: string | undefined;
    try {
      await Promise.resolve().then(() => pipeline(job.values, sink));
    } catch (e) {
      pipelineError = errorMessage(e);
    }
    // Make sure every write of this row has finished before the next row starts.
    await queue;
    closed = true;

    let error = writeError ?? pipelineError;
    if (!error && heightmaps === 0) {
      error = 'Es wurde keine Heightmap erzeugt.';
    }
    const status: BatchRowFinalStatus = error ? 'error' : 'done';
    statuses[i] = status;
    results.push({
      line: job.line, name: job.name, status,
      durationMs: Math.max(0, now() - rowStart),
      files, bytes: rowBytes,
      ...(error ? {error} : {}),
      editorUrl: job.editorUrl,
    });
    emit('row-end', i, error
      ? `„${job.name}“: Fehler – ${error}`
      : `„${job.name}“: fertig (${files.length} ${files.length === 1 ? 'Datei' : 'Dateien'})`, job);
  }

  const skipped: BatchRowResult[] = (options.skippedRows ?? []).map(row => ({
    line: row.line, name: row.name, status: 'skipped' as const,
    durationMs: 0, files: [], bytes: 0, error: row.error, editorUrl: row.editorUrl ?? '',
  }));
  const reportRows = results.concat(skipped).sort((a, b) => a.line - b.line);
  const reportCsv = buildReportCsv(reportRows, {version: BATCH_VERSION, startedAt, outputKind: output.kind});

  let reportError: string | undefined;
  try {
    await output.write(REPORT_FILENAME, new Blob([reportCsv], {type: 'text/csv;charset=utf-8'}));
  } catch (e) {
    reportError = `Das Protokoll ${REPORT_FILENAME} konnte nicht gespeichert werden: ${errorMessage(e)}`;
  }

  let finishError: string | undefined;
  try {
    await output.finish();
  } catch (e) {
    finishError = output.kind === 'zip'
      ? `Die ZIP-Datei konnte nicht erstellt werden: ${errorMessage(e)}`
      : `Abschluss der Ausgabe fehlgeschlagen: ${errorMessage(e)}`;
  }

  const done = results.filter(r => r.status === 'done').length;
  const failed = results.filter(r => r.status === 'error').length;
  const notRun = results.filter(r => r.status === 'cancelled').length;
  emit('finished', total, cancelled
    ? `Abgebrochen: ${done} fertig, ${failed} mit Fehler, ${notRun} nicht gestartet.`
    : `Fertig: ${done} erfolgreich, ${failed} mit Fehler.`);

  return {
    results, cancelled, startedAt,
    durationMs: Math.max(0, now() - runStart),
    filesWritten, bytesWritten, reportCsv,
    ...(reportError ? {reportError} : {}),
    ...(finishError ? {finishError} : {}),
  };
};
