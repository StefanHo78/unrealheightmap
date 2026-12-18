/**
 * Output targets for the CSV batch: a folder picked with the File System
 * Access API, one ZIP file, or one browser download per file.
 *
 * Browser dependencies (document, URL, timers, showDirectoryPicker) are passed
 * in through small interfaces so the module runs under Jest in Node.
 */
import JSZip from 'jszip';

export type BatchOutputKind = 'directory' | 'zip' | 'downloads';

/**
 * Where the runner puts files. Paths use "/" as separator; "a/b.png" means
 * file b.png in folder a. Outputs that cannot create folders keep only the
 * last path segment.
 */
export interface BatchOutput {
  readonly kind: BatchOutputKind;
  /** Number of files written so far. */
  readonly filesWritten: number;
  /** Sum of the sizes of the files written so far. */
  readonly bytesWritten: number;
  write(path: string, data: Blob): Promise<void>;
  /** Called once after the last write (ZIP: builds and downloads the archive). */
  finish(): Promise<void>;
}

/** Splits a "/" path into safe segments; rejects empty, "." and ".." segments. */
export const splitOutputPath = (path: string): string[] => {
  const parts = path.split('/');
  for (const part of parts) {
    if (part === '' || part === '.' || part === '..' || part.indexOf('\\') !== -1) {
      throw new Error(`Ungültiger Dateipfad: "${path}"`);
    }
  }
  return parts;
};

/* ------------------------------------------------------------------ */
/* Folder (File System Access API)                                     */
/* ------------------------------------------------------------------ */

/**
 * Minimal File System Access API types. TypeScript 4.9's lib.dom lacks
 * createWritable() and showDirectoryPicker(), so these are declared here.
 * A real FileSystemDirectoryHandle satisfies BatchDirectoryHandle.
 */
export interface BatchWritableStream {
  write(data: Blob): Promise<void>;
  close(): Promise<void>;
  abort?(reason?: unknown): Promise<void>;
}

export interface BatchFileHandle {
  createWritable(options?: {keepExistingData?: boolean}): Promise<BatchWritableStream>;
}

export interface BatchDirectoryHandle {
  readonly name: string;
  getDirectoryHandle(name: string, options?: {create?: boolean}): Promise<BatchDirectoryHandle>;
  getFileHandle(name: string, options?: {create?: boolean}): Promise<BatchFileHandle>;
}

type DirectoryPickerHost = {
  showDirectoryPicker?: (options?: {mode?: 'read' | 'readwrite', id?: string, startIn?: string}) => Promise<unknown>;
};

const defaultHost = (): DirectoryPickerHost => (typeof window !== 'undefined' ? (window as unknown as DirectoryPickerHost) : {});

/** True when the browser offers showDirectoryPicker (Chromium on https or localhost). */
export const supportsDirectoryPicker = (host: DirectoryPickerHost = defaultHost()): boolean =>
  typeof host.showDirectoryPicker === 'function';

/**
 * Asks the user for an output folder with write access. Must be called from a
 * user action (click). Returns null when the user closes the dialog.
 */
export const pickOutputDirectory = async (host: DirectoryPickerHost = defaultHost()): Promise<BatchDirectoryHandle | null> => {
  if (!supportsDirectoryPicker(host)) {
    throw new Error('Dieser Browser kann keinen Ordner zum Speichern öffnen. Bitte ZIP oder einzelne Downloads wählen.');
  }
  try {
    const handle = await host.showDirectoryPicker!({mode: 'readwrite', id: 'heightmap-batch'});
    return handle as BatchDirectoryHandle;
  } catch (e) {
    if (e && (e as {name?: string}).name === 'AbortError') {
      return null;
    }
    throw e;
  }
};

/** Writes each file straight into the chosen folder; subfolders are created on demand. */
export class DirectoryOutput implements BatchOutput {
  readonly kind = 'directory' as const;
  filesWritten = 0;
  bytesWritten = 0;
  private readonly dirs = new Map<string, Promise<BatchDirectoryHandle>>();

  constructor(private readonly root: BatchDirectoryHandle) {}

  private dir(segments: string[]): Promise<BatchDirectoryHandle> {
    if (segments.length === 0) {
      return Promise.resolve(this.root);
    }
    const key = segments.join('/');
    let cached = this.dirs.get(key);
    if (!cached) {
      cached = this.dir(segments.slice(0, -1)).then(parent => parent.getDirectoryHandle(segments[segments.length - 1], {create: true}));
      // Do not cache failures, so a later write can try again.
      const attempt = cached;
      attempt.catch(() => {
        if (this.dirs.get(key) === attempt) {
          this.dirs.delete(key);
        }
      });
      this.dirs.set(key, attempt);
    }
    return cached;
  }

  async write(path: string, data: Blob): Promise<void> {
    const segments = splitOutputPath(path);
    const fileName = segments[segments.length - 1];
    const dir = await this.dir(segments.slice(0, -1));
    const fileHandle = await dir.getFileHandle(fileName, {create: true});
    const writable = await fileHandle.createWritable();
    try {
      await writable.write(data);
      await writable.close();
    } catch (e) {
      if (writable.abort) {
        try { await writable.abort(e); } catch (_) { /* ignore */ }
      }
      throw e;
    }
    this.filesWritten++;
    this.bytesWritten += data.size;
  }

  async finish(): Promise<void> {
    // Nothing to do: every file is already on disk.
  }
}

/* ------------------------------------------------------------------ */
/* Download helper                                                     */
/* ------------------------------------------------------------------ */

/** Browser pieces the download helper needs; replaceable in tests. */
export interface DownloadEnv {
  document: {
    createElement(tag: 'a'): {href: string, download: string, dispatchEvent(event: unknown): boolean};
    body: {appendChild(node: unknown): unknown, removeChild(node: unknown): unknown};
  };
  createObjectURL(blob: Blob): string;
  revokeObjectURL(url: string): void;
  setTimeout(fn: () => void, ms: number): unknown;
  createClickEvent(): unknown;
}

export const browserDownloadEnv = (): DownloadEnv => ({
  document: document as unknown as DownloadEnv['document'],
  createObjectURL: blob => URL.createObjectURL(blob),
  revokeObjectURL: url => URL.revokeObjectURL(url),
  setTimeout: (fn, ms) => window.setTimeout(fn, ms),
  // link.click() does not work in every Firefox version, so dispatch a real event (as App.download does).
  createClickEvent: () => new MouseEvent('click', {bubbles: true, cancelable: true, view: window}),
});

/** Time until a download's Blob URL is released. Long enough for the browser to pick it up. */
export const DEFAULT_REVOKE_DELAY_MS = 30000;

/**
 * Starts a browser download for a Blob, like App.download but without
 * analytics or export totals. The Blob URL is revoked after a delay.
 */
export const downloadBlob = (blob: Blob, filename: string, env: DownloadEnv = browserDownloadEnv(), revokeDelayMs = DEFAULT_REVOKE_DELAY_MS): void => {
  const url = env.createObjectURL(blob);
  const link = env.document.createElement('a');
  link.href = url;
  link.download = filename;
  env.document.body.appendChild(link);
  try {
    link.dispatchEvent(env.createClickEvent());
  } finally {
    env.document.body.removeChild(link);
    env.setTimeout(() => env.revokeObjectURL(url), revokeDelayMs);
  }
};

export type DownloadFn = (blob: Blob, filename: string) => void;

/* ------------------------------------------------------------------ */
/* Single downloads                                                    */
/* ------------------------------------------------------------------ */

export const DOWNLOADS_HINT = 'Der Browser muss erlauben, dass diese Seite mehrere Dateien herunterlädt. '
  + 'Fragt er nach („Mehrere Dateien herunterladen?“), bitte „Zulassen“ wählen, sonst fehlen Dateien. '
  + 'Unterordner sind hier nicht möglich: Kacheln landen mit ihrem Namen direkt im Download-Ordner.';

export const DEFAULT_DOWNLOAD_PAUSE_MS = 400;

export interface DownloadsOutputOptions {
  download?: DownloadFn;
  /** Pause between two downloads, in milliseconds (default 400). */
  pauseMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

const realSleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

/** One browser download per file; folders in the path are dropped. */
export class DownloadsOutput implements BatchOutput {
  readonly kind = 'downloads' as const;
  filesWritten = 0;
  bytesWritten = 0;
  private readonly download: DownloadFn;
  private readonly pauseMs: number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(options: DownloadsOutputOptions = {}) {
    this.download = options.download ?? ((blob, name) => downloadBlob(blob, name));
    this.pauseMs = options.pauseMs ?? DEFAULT_DOWNLOAD_PAUSE_MS;
    this.sleep = options.sleep ?? realSleep;
  }

  async write(path: string, data: Blob): Promise<void> {
    const segments = splitOutputPath(path);
    // Browsers block or merge downloads that follow each other too closely.
    if (this.filesWritten > 0 && this.pauseMs > 0) {
      await this.sleep(this.pauseMs);
    }
    this.download(data, segments[segments.length - 1]);
    this.filesWritten++;
    this.bytesWritten += data.size;
  }

  async finish(): Promise<void> {
    // Nothing to do: each file was handed to the browser already.
  }
}

/* ------------------------------------------------------------------ */
/* ZIP                                                                 */
/* ------------------------------------------------------------------ */

const pad2 = (n: number) => (n < 10 ? '0' : '') + n;

/** heightmaps-batch-<YYYY-MM-DD_HH-MM>.zip in local time. */
export const zipFilenameFor = (date: Date): string =>
  `heightmaps-batch-${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}_${pad2(date.getHours())}-${pad2(date.getMinutes())}.zip`;

export const GIB = 1024 * 1024 * 1024;
/** From here on the ZIP gets a warning. */
export const ZIP_WARN_BYTES = GIB;
/** From here on many browsers fail to build or save the Blob. */
export const ZIP_CRITICAL_BYTES = 2 * GIB;

export interface ZipSizeWarning {
  level: 'none' | 'warn' | 'critical';
  message: string;
}

const formatGb = (bytes: number) => (bytes / GIB).toFixed(1).replace('.', ',');

/** Turns an estimated total size into a warning for the ZIP mode. */
export const zipSizeWarning = (estimatedBytes: number): ZipSizeWarning => {
  if (estimatedBytes >= ZIP_CRITICAL_BYTES) {
    return {
      level: 'critical',
      message: `Achtung: Die ZIP-Datei wird voraussichtlich etwa ${formatGb(estimatedBytes)} GB groß. `
        + 'Der Browser muss sie komplett im Arbeitsspeicher aufbauen; ab etwa 2 GB scheitert das oft '
        + '(Absturz des Tabs oder leere Datei), über 4 GB ist ZIP hier gar nicht möglich. '
        + 'Bitte die Liste aufteilen oder den Ordner-Modus in Chrome/Edge nutzen.',
    };
  }
  if (estimatedBytes >= ZIP_WARN_BYTES) {
    return {
      level: 'warn',
      message: `Die ZIP-Datei wird sehr groß (etwa ${formatGb(estimatedBytes)} GB). `
        + 'Sie entsteht erst am Ende komplett im Arbeitsspeicher. '
        + 'Bei Problemen die Liste aufteilen oder den Ordner-Modus in Chrome/Edge nutzen.',
    };
  }
  return {level: 'none', message: ''};
};

/**
 * Upper estimate of one heightmap file's size in bytes, for the ZIP warning.
 * PNG is deflated and usually smaller; EXR (no compression) and GeoTIFF are close.
 */
export const estimateHeightmapBytes = (width: number, height: number, fmt: string): number => {
  const pixels = Math.max(0, width) * Math.max(0, height);
  const bytesPerPixel = fmt === 'exr32' || fmt === 'geotiff' ? 4 : 2;
  return pixels * bytesPerPixel + 4096;
};

export interface ZipOutputOptions {
  download?: DownloadFn;
  /** Start of the run; names the ZIP file. Default: now. */
  startedAt?: Date;
  /**
   * STORE by default: PNG is already deflate-compressed and GeoTIFF/EXR are
   * large float or 16-bit data where deflate in JavaScript on the main thread
   * costs much time and a second copy in memory for a modest gain.
   */
  compression?: 'STORE' | 'DEFLATE';
}

/**
 * Collects all files in a ZIP and downloads it in finish(). Everything stays in
 * memory until then, so this is only the fallback for browsers without
 * showDirectoryPicker (Firefox, Safari).
 */
export class ZipOutput implements BatchOutput {
  readonly kind = 'zip' as const;
  filesWritten = 0;
  bytesWritten = 0;
  readonly filename: string;
  private zip: JSZip | null = new JSZip();
  private readonly download: DownloadFn;
  private readonly compression: 'STORE' | 'DEFLATE';
  private finished = false;

  constructor(options: ZipOutputOptions = {}) {
    this.download = options.download ?? ((blob, name) => downloadBlob(blob, name));
    this.filename = zipFilenameFor(options.startedAt ?? new Date());
    this.compression = options.compression ?? 'STORE';
  }

  async write(path: string, data: Blob): Promise<void> {
    if (this.finished || !this.zip) {
      throw new Error('Die ZIP-Datei ist bereits abgeschlossen.');
    }
    const segments = splitOutputPath(path);
    // In the browser JSZip reads Blobs lazily with FileReader, so the browser
    // may keep the bytes outside the JS heap. Node (tests) has no FileReader.
    const content: Blob | ArrayBuffer = typeof FileReader !== 'undefined' ? data : await data.arrayBuffer();
    this.zip.file(segments.join('/'), content, {binary: true});
    this.filesWritten++;
    this.bytesWritten += data.size;
  }

  /** Builds the archive without downloading it (used by finish and tests). */
  async generate(): Promise<Blob> {
    if (!this.zip) {
      throw new Error('Die ZIP-Datei ist bereits abgeschlossen.');
    }
    return this.zip.generateAsync({type: 'blob', streamFiles: true, compression: this.compression, mimeType: 'application/zip'});
  }

  async finish(): Promise<void> {
    if (this.finished) {
      return;
    }
    this.finished = true;
    const blob = await this.generate();
    // Drop the collected files before the download so only the archive stays in memory.
    this.zip = null;
    this.download(blob, this.filename);
  }
}
