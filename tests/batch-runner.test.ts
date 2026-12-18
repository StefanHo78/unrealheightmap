import {runBatch, BatchJob, BatchProgress, RowFileNamer} from '../src/batch/runner';
import type {BatchOutput, BatchOutputKind} from '../src/batch/output';
import type {HeightmapFile, HeightmapPipeline, HeightmapRunSummary} from '../src/batch/types';
import {BATCH_VERSION} from '../src/batch/version';

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

/** In-memory output that logs every step and can be slowed down or made to fail. */
class MemoryOutput implements BatchOutput {
  kind: BatchOutputKind = 'directory';
  filesWritten = 0;
  bytesWritten = 0;
  files = new Map<string, string>();
  finished = 0;
  constructor(private log: string[] = [], private delayMs = 0, private failOn?: (path: string) => boolean) {}
  async write(path: string, data: Blob): Promise<void> {
    this.log.push(`write-start ${path}`);
    if (this.delayMs) {
      await sleep(this.delayMs);
    }
    if (this.failOn && this.failOn(path)) {
      this.log.push(`write-fail ${path}`);
      throw new Error('Platte voll');
    }
    // Keep a BOM, if any, so the report can be checked byte for byte.
    this.files.set(path, new TextDecoder('utf-8', {ignoreBOM: true}).decode(await data.arrayBuffer()));
    this.filesWritten++;
    this.bytesWritten += data.size;
    this.log.push(`write-end ${path}`);
  }
  async finish(): Promise<void> {
    this.finished++;
    this.log.push('finish');
  }
}

const job = (line: number, name: string, extra: BatchJob["values"] = {}): BatchJob => ({
  line, name, values: {latitude: String(line), ...extra}, editorUrl: `https://example.test/#lat=${line}`,
});

const summary = (files: number): HeightmapRunSummary => ({files, bytes: 0, width: 1, height: 1, minHeight: 0, maxHeight: 1});

const heightmap = (filename: string, extra: Partial<HeightmapFile> = {}): HeightmapFile => ({
  filename, extension: 'png', kind: 'heightmap', tileSuffix: '', data: new Blob([`data:${filename}`]), ...extra,
});

const georef = (heightmapFilename: string, extension: string, extra: Partial<HeightmapFile> = {}): HeightmapFile => ({
  filename: heightmapFilename.replace(/\.png$/, `.${extension}`), extension, kind: 'georef', tileSuffix: '',
  heightmapFilename, data: new Blob([`${extension}:${heightmapFilename}`]), ...extra,
});

/** Pipeline that emits one PNG and its georef files, awaiting the sink like the real one. */
const singleFilePipeline = (log: string[] = []): HeightmapPipeline => async (values, sink) => {
  log.push(`pipeline-start ${values.latitude}`);
  const fn = `${values.latitude}_16bit.png`;
  await sink(heightmap(fn));
  await sink(georef(fn, 'pgw'));
  await sink(georef(fn, 'prj'));
  log.push(`pipeline-end ${values.latitude}`);
  return summary(3);
};

let clock = 0;
const fakeNow = () => clock;

beforeEach(() => {
  clock = 0;
});

describe('runBatch: order', () => {
  test('row 2 starts only after row 1 and all its (slow) writes are finished', async () => {
    const log: string[] = [];
    const output = new MemoryOutput(log, 15);
    const result = await runBatch([job(1, 'a'), job(2, 'b'), job(3, 'c')], singleFilePipeline(log), output, {includeGeoref: true});

    expect(result.results.map(r => r.status)).toEqual(['done', 'done', 'done']);
    const idx = (entry: string) => log.indexOf(entry);
    expect(idx('pipeline-end 1')).toBeLessThan(idx('pipeline-start 2'));
    expect(idx('write-end a.prj')).toBeLessThan(idx('pipeline-start 2'));
    expect(idx('write-end b.prj')).toBeLessThan(idx('pipeline-start 3'));
    // No write overlaps another one.
    const starts = log.filter(l => l.startsWith('write-start')).length;
    let open = 0;
    for (const entry of log) {
      if (entry.startsWith('write-start')) open++;
      if (entry.startsWith('write-end')) open--;
      expect(open).toBeLessThanOrEqual(1);
    }
    expect(starts).toBe(10); // 3 rows x 3 files + report
    expect(log[log.length - 1]).toBe('finish');
  });

  test('waits for writes even when the pipeline does not await the sink', async () => {
    const log: string[] = [];
    const output = new MemoryOutput(log, 20);
    const careless: HeightmapPipeline = async (values, sink) => {
      log.push(`pipeline-start ${values.latitude}`);
      void sink(heightmap(`${values.latitude}.png`, {tileSuffix: '_tile_00_00', tile: {row: 1, column: 1, totalRows: 1, totalColumns: 2}}));
      void sink(heightmap(`${values.latitude}b.png`, {tileSuffix: '_tile_00_01', tile: {row: 1, column: 2, totalRows: 1, totalColumns: 2}}));
      log.push(`pipeline-end ${values.latitude}`);
      return summary(2);
    };
    const result = await runBatch([job(1, 'a'), job(2, 'b')], careless, output, {includeGeoref: false});
    expect(result.results.map(r => r.status)).toEqual(['done', 'done']);
    expect(log.indexOf('write-end a/a_tile_00_01.png')).toBeLessThan(log.indexOf('pipeline-start 2'));
    expect(result.results[0].files).toEqual(['a/a_tile_00_00.png', 'a/a_tile_00_01.png']);
  });

  test('a file delivered after the row ended is refused', async () => {
    let late: Promise<void> | undefined;
    const pipeline: HeightmapPipeline = async (values, sink) => {
      await sink(heightmap('x.png'));
      setTimeout(() => {
        late = sink(heightmap('late.png'));
        late.catch(() => undefined);
      }, 0);
      return summary(1);
    };
    const output = new MemoryOutput();
    await runBatch([job(1, 'a')], pipeline, output, {includeGeoref: false});
    await sleep(5);
    await expect(late).rejects.toThrow('nach dem Ende der Zeile');
    expect(Array.from(output.files.keys())).toEqual(['a.png', 'batch-report.csv']);
  });
});

describe('runBatch: errors', () => {
  test('a failing row is recorded and the next row still runs', async () => {
    const pipeline: HeightmapPipeline = async (values, sink) => {
      if (values.latitude === '2') {
        throw new Error('Kachel 3/4 konnte nicht geladen werden');
      }
      await sink(heightmap(`${values.latitude}.png`));
      return summary(1);
    };
    const output = new MemoryOutput();
    const result = await runBatch([job(1, 'a'), job(2, 'b'), job(3, 'c')], pipeline, output, {includeGeoref: false});
    expect(result.results.map(r => r.status)).toEqual(['done', 'error', 'done']);
    expect(result.results[1].error).toBe('Kachel 3/4 konnte nicht geladen werden');
    expect(result.results[1].files).toEqual([]);
    expect(output.files.has('c.png')).toBe(true);
    expect(result.cancelled).toBe(false);
    expect(output.finished).toBe(1);
  });

  test('a synchronous throw and a non-Error rejection are both caught', async () => {
    const pipeline: HeightmapPipeline = (values) => {
      if (values.latitude === '1') {
        throw new Error('sofort');
      }
      return Promise.reject('Zeichenkette');
    };
    const result = await runBatch([job(1, 'a'), job(2, 'b')], pipeline, new MemoryOutput(), {includeGeoref: false});
    expect(result.results.map(r => r.error)).toEqual(['sofort', 'Zeichenkette']);
  });

  test('a failing write marks the row as error and the run goes on', async () => {
    const output = new MemoryOutput([], 0, path => path === 'b.pgw');
    const result = await runBatch([job(1, 'a'), job(2, 'b'), job(3, 'c')], singleFilePipeline(), output, {includeGeoref: true});
    expect(result.results.map(r => r.status)).toEqual(['done', 'error', 'done']);
    expect(result.results[1].error).toBe('Speichern von „b.pgw“ fehlgeschlagen: Platte voll');
    expect(result.results[1].files).toEqual(['b.png']);
    expect(output.files.has('c.png')).toBe(true);
  });

  test('a write error is reported even if the pipeline swallows it', async () => {
    const output = new MemoryOutput([], 0, () => true);
    const pipeline: HeightmapPipeline = async (values, sink) => {
      await sink(heightmap('x.png')).catch(() => undefined);
      return summary(1);
    };
    const result = await runBatch([job(1, 'a')], pipeline, output, {includeGeoref: false});
    expect(result.results[0].status).toBe('error');
    expect(result.results[0].error).toContain('Platte voll');
    expect(result.reportError).toContain('batch-report.csv');
  });

  test('a row without any heightmap is an error', async () => {
    const pipeline: HeightmapPipeline = async () => summary(0);
    const result = await runBatch([job(1, 'a')], pipeline, new MemoryOutput(), {includeGeoref: false});
    expect(result.results[0]).toMatchObject({status: 'error', error: 'Es wurde keine Heightmap erzeugt.'});
  });

  test('a failing finish() is reported, not thrown', async () => {
    const output = new MemoryOutput();
    output.kind = 'zip';
    output.finish = async () => { throw new Error('Out of memory'); };
    const result = await runBatch([job(1, 'a')], singleFilePipeline(), output, {includeGeoref: false});
    expect(result.finishError).toBe('Die ZIP-Datei konnte nicht erstellt werden: Out of memory');
    expect(result.results[0].status).toBe('done');
  });

  test('a throwing progress callback does not stop the run', async () => {
    const result = await runBatch([job(1, 'a'), job(2, 'b')], singleFilePipeline(), new MemoryOutput(), {
      includeGeoref: false,
      onProgress: () => { throw new Error('UI kaputt'); },
    });
    expect(result.results.map(r => r.status)).toEqual(['done', 'done']);
  });
});

describe('runBatch: cancel', () => {
  test('cancel during row 1 finishes row 1 and skips the rest', async () => {
    const log: string[] = [];
    let stop = false;
    const pipeline: HeightmapPipeline = async (values, sink) => {
      log.push(`pipeline-start ${values.latitude}`);
      stop = true; // user clicks "Abbrechen" while the row is running
      await sleep(10);
      await sink(heightmap(`${values.latitude}.png`));
      log.push(`pipeline-end ${values.latitude}`);
      return summary(1);
    };
    const output = new MemoryOutput(log, 5);
    const result = await runBatch([job(1, 'a'), job(2, 'b'), job(3, 'c')], pipeline, output, {includeGeoref: false, signal: () => stop});

    expect(result.cancelled).toBe(true);
    expect(result.results.map(r => r.status)).toEqual(['done', 'cancelled', 'cancelled']);
    expect(result.results[0].files).toEqual(['a.png']);
    expect(log).not.toContain('pipeline-start 2');
    expect(output.files.get('a.png')).toBe('data:1.png');
    // Report and finish still happen.
    expect(output.files.get('batch-report.csv')).toContain('b;cancelled;');
    expect(output.finished).toBe(1);
  });

  test('works with an AbortSignal', async () => {
    const controller = new AbortController();
    const pipeline: HeightmapPipeline = async (values, sink) => {
      await sink(heightmap('x.png'));
      if (values.latitude === '2') {
        controller.abort();
      }
      return summary(1);
    };
    const result = await runBatch([job(1, 'a'), job(2, 'b'), job(3, 'c')], pipeline, new MemoryOutput(), {includeGeoref: false, signal: controller.signal});
    expect(result.results.map(r => r.status)).toEqual(['done', 'done', 'cancelled']);
  });

  test('cancelled before the start: nothing runs', async () => {
    const pipeline = jest.fn(singleFilePipeline());
    const result = await runBatch([job(1, 'a'), job(2, 'b')], pipeline, new MemoryOutput(), {includeGeoref: false, signal: () => true});
    expect(pipeline).not.toHaveBeenCalled();
    expect(result.results.map(r => r.status)).toEqual(['cancelled', 'cancelled']);
  });
});

describe('runBatch: file names', () => {
  test('single file, georef off: only <name>.png', async () => {
    const output = new MemoryOutput();
    const result = await runBatch([job(1, 'Alpen_Nord')], singleFilePipeline(), output, {includeGeoref: false});
    expect(result.results[0].files).toEqual(['Alpen_Nord.png']);
    expect(Array.from(output.files.keys())).toEqual(['Alpen_Nord.png', 'batch-report.csv']);
    expect(output.files.get('Alpen_Nord.png')).toBe('data:1_16bit.png');
  });

  test('single file, georef on: georef files share the heightmap name', async () => {
    const output = new MemoryOutput();
    const result = await runBatch([job(1, 'Alpen_Nord')], singleFilePipeline(), output, {includeGeoref: true});
    expect(result.results[0].files).toEqual(['Alpen_Nord.png', 'Alpen_Nord.pgw', 'Alpen_Nord.prj']);
    expect(result.results[0].bytes).toBe(
      new Blob(['data:1_16bit.png']).size + new Blob(['pgw:1_16bit.png']).size + new Blob(['prj:1_16bit.png']).size);
  });

  test('tiles: name becomes a folder, tile suffix kept, georef follows its tile', async () => {
    const pipeline: HeightmapPipeline = async (values, sink) => {
      for (const [row, col] of [[1, 1], [1, 2], [2, 1], [2, 2]]) {
        const suffix = `_x${String(col - 1).padStart(2, '0')}_y${String(row - 1).padStart(2, '0')}`;
        const fn = `36_1_-112_0_14_8129_8129${suffix}.exr`;
        const tile = {row, column: col, totalRows: 2, totalColumns: 2};
        await sink(heightmap(fn, {extension: 'exr', tileSuffix: suffix, tile}));
        await sink(georef(fn, 'wld', {tileSuffix: suffix, tile}));
      }
      return summary(8);
    };
    const output = new MemoryOutput();
    const resultWith = await runBatch([job(1, 'Grand-Canyon')], pipeline, output, {includeGeoref: true});
    expect(resultWith.results[0].files).toEqual([
      'Grand-Canyon/Grand-Canyon_x00_y00.exr', 'Grand-Canyon/Grand-Canyon_x00_y00.wld',
      'Grand-Canyon/Grand-Canyon_x01_y00.exr', 'Grand-Canyon/Grand-Canyon_x01_y00.wld',
      'Grand-Canyon/Grand-Canyon_x00_y01.exr', 'Grand-Canyon/Grand-Canyon_x00_y01.wld',
      'Grand-Canyon/Grand-Canyon_x01_y01.exr', 'Grand-Canyon/Grand-Canyon_x01_y01.wld',
    ]);
    const resultWithout = await runBatch([job(1, 'Grand-Canyon')], pipeline, new MemoryOutput(), {includeGeoref: false});
    expect(resultWithout.results[0].files).toEqual([
      'Grand-Canyon/Grand-Canyon_x00_y00.exr', 'Grand-Canyon/Grand-Canyon_x01_y00.exr',
      'Grand-Canyon/Grand-Canyon_x00_y01.exr', 'Grand-Canyon/Grand-Canyon_x01_y01.exr',
    ]);
  });

  test('namer: georef uses the base of its heightmap, duplicates get a counter, unsafe parts are cleaned', () => {
    const namer = new RowFileNamer('a', 7);
    expect(namer.pathFor(heightmap('one.png'))).toBe('a.png');
    expect(namer.pathFor(heightmap('two.png'))).toBe('a_2.png');
    expect(namer.pathFor(georef('two.png', 'pgw'))).toBe('a_2.pgw');
    expect(namer.pathFor(georef('one.png', 'pgw'))).toBe('a.pgw');
    expect(namer.pathFor(heightmap('three.tif', {extension: '.tif'}))).toBe('a.tif');

    const evil = new RowFileNamer('../x/y', 3);
    expect(evil.pathFor(heightmap('z.png', {tileSuffix: '_tile/../00'}))).toBe('___x_y/___x_y_tile____00.png');
    expect(new RowFileNamer('', 12).pathFor(heightmap('z.png'))).toBe('zeile_12.png');
  });
});

describe('runBatch: progress and report', () => {
  test('progress events carry row, totals, statuses and file counts', async () => {
    const events: BatchProgress[] = [];
    const pipeline: HeightmapPipeline = async (values, sink) => {
      if (values.latitude === '2') throw new Error('kaputt');
      await sink(heightmap('x.png'));
      return summary(1);
    };
    await runBatch([job(1, 'a'), job(2, 'b')], pipeline, new MemoryOutput(), {includeGeoref: false, onProgress: p => events.push(p)});
    expect(events.map(e => `${e.phase}:${e.index}`)).toEqual(['row-start:0', 'file:0', 'row-end:0', 'row-start:1', 'row-end:1', 'finished:2']);
    expect(events[0]).toMatchObject({total: 2, completed: 0, fraction: 0, statuses: ['running', 'pending'], filesWritten: 0});
    expect(events[0].message).toBe('Zeile 1 von 2: „a“ wird berechnet …');
    expect(events[2]).toMatchObject({completed: 1, fraction: 0.5, statuses: ['done', 'pending'], filesWritten: 1});
    expect(events[4]).toMatchObject({statuses: ['done', 'error'], fraction: 1});
    expect(events[4].message).toBe('„b“: Fehler – kaputt');
    expect(events[5].message).toBe('Fertig: 1 erfolgreich, 1 mit Fehler.');
    expect(events[5].job).toBeUndefined();
  });

  test('durations come from the injected clock; report is written last before finish', async () => {
    const log: string[] = [];
    const pipeline: HeightmapPipeline = async (values, sink) => {
      clock += values.latitude === '1' ? 12345 : 500;
      await sink(heightmap('x.png'));
      return summary(1);
    };
    const output = new MemoryOutput(log);
    const startedAt = new Date('2026-12-18T10:00:00.000Z');
    const result = await runBatch([job(1, 'a'), job(3, 'c;d')], pipeline, output, {
      includeGeoref: false, now: fakeNow, startedAt,
      skippedRows: [{line: 2, name: 'kaputt', error: 'lat: 95 liegt über 90', editorUrl: ''}],
    });
    expect(result.results.map(r => r.durationMs)).toEqual([12345, 500]);
    expect(result.durationMs).toBe(12845);
    expect(log.slice(-3)).toEqual(['write-start batch-report.csv', 'write-end batch-report.csv', 'finish']);

    const report = output.files.get('batch-report.csv')!;
    expect(report).toBe(result.reportCsv);
    expect(report.split('\r\n')).toEqual([
      `﻿# unrealheightmap batch v${BATCH_VERSION}, 2026-12-18T10:00:00.000Z, Ausgabe: directory`,
      'name;status;dauer_s;dateien;fehler;url',
      'a;done;12.3;a.png;;https://example.test/#lat=1',
      'kaputt;skipped;0.0;;lat: 95 liegt über 90;',
      '"c;d";done;0.5;c_d.png;;https://example.test/#lat=3',
      '',
    ]);
    expect(result.filesWritten).toBe(2);
  });

  test('an empty job list still writes a report and finishes', async () => {
    const output = new MemoryOutput();
    const result = await runBatch([], singleFilePipeline(), output, {includeGeoref: false});
    expect(result.results).toEqual([]);
    expect(output.files.has('batch-report.csv')).toBe(true);
    expect(output.finished).toBe(1);
  });
});
