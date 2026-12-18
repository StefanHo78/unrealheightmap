import fs from 'fs';
import path from 'path';
import {parseHash} from '../src/url-state';
import {fillDefaults} from '../src/batch/mapping';
import {validateCsvText} from '../src/batch/validate';
import type {BatchRunResult} from '../src/batch/runner';
import {
  buildBatchPlan, canStart, currentRowText, encodingWarning, finishTexts, formatBytes, formatDecimal,
  formatDuration, formatInteger, formatPixelSize, overallFraction, rowFileCount, rowProgressText,
  rowRunDetail, runStatusLabel, summaryCounts, summaryTotals, totalFileCount, validationLabel,
} from '../src/batch/view-model';

const beispiel = fs.readFileSync(path.join(__dirname, 'resources', 'batch', 'beispiel.csv'), 'utf8');
const BASE = 'https://example.org/unrealheightmap/index.html?x=1#lat=1&lng=2';
const BASE_NO_HASH = 'https://example.org/unrealheightmap/index.html?x=1';

const withLat95 = beispiel.trimEnd() + '\nnordpol_kaputt;95;10;12;1009;1009;aws;png16;smart;;;0\n';

describe('batch plan from a validation', () => {
  test('beispiel.csv gives three jobs with names and editor URLs', () => {
    const v = validateCsvText(beispiel);
    const plan = buildBatchPlan(v, BASE);
    expect(plan.jobs.map(j => j.name)).toEqual(['grand_canyon_8k', 'harz_brocken_4k', 'alpen_zugspitze_2k']);
    expect(plan.jobs.map(j => j.line)).toEqual([2, 3, 4]);
    expect(plan.skippedRows).toEqual([]);
    plan.jobs.forEach((job, i) => {
      const row = v.rows[i];
      expect(job.values).toBe(row.values);
      expect(job.editorUrl).toBe(BASE_NO_HASH + row.editorHash);
      // The link opens exactly the settings the batch runs with
      const hash = job.editorUrl.slice(job.editorUrl.indexOf('#'));
      expect(fillDefaults(parseHash(hash))).toEqual(job.values);
    });
    expect(plan.rows.map(r => r.jobIndex)).toEqual([0, 1, 2]);
    expect(plan.rows.map(r => r.editorUrl)).toEqual(plan.jobs.map(j => j.editorUrl));
  });

  test('a row with lat=95 becomes a skipped row and no job', () => {
    const v = validateCsvText(withLat95);
    const plan = buildBatchPlan(v, BASE);
    expect(plan.jobs).toHaveLength(3);
    expect(plan.skippedRows).toHaveLength(1);
    const skipped = plan.skippedRows[0];
    expect(skipped.line).toBe(5);
    expect(skipped.name).toBe('nordpol_kaputt');
    expect(skipped.error).toMatch(/^lat:/);
    expect(skipped.editorUrl).toBeUndefined();
    expect(plan.rows[3]).toMatchObject({jobIndex: null, displayName: 'nordpol_kaputt', editorUrl: null});
  });

  test('rows with an unusable name get a fallback and keep all errors', () => {
    const v = validateCsvText('name;lat;lng;oz;w;h\n;95;10;12;1009;1009\n');
    const plan = buildBatchPlan(v, BASE);
    expect(plan.jobs).toEqual([]);
    expect(plan.skippedRows[0].name).toBe('zeile_2');
    expect(plan.skippedRows[0].error).toContain('name: Pflichtfeld ist leer');
    expect(plan.skippedRows[0].error).toContain('; lat:');
  });

  test('rows with a cleaned name run under the cleaned name', () => {
    const v = validateCsvText('name;lat;lng;oz;w;h\nHarz Brocken!;51.7991;10.6156;13;1009;1009\n');
    const plan = buildBatchPlan(v, BASE);
    expect(v.rows[0].status).toBe('warning');
    expect(plan.jobs.map(j => j.name)).toEqual(['Harz_Brocken_']);
  });
});

describe('file counts', () => {
  test('count heightmaps and, if wanted, georeferencing files', () => {
    const v = validateCsvText(beispiel);
    expect(rowFileCount(v.rows[0], false)).toBe(1);
    expect(rowFileCount(v.rows[0], true)).toBe(3);
    expect(totalFileCount(v, false)).toBe(3);
    expect(totalFileCount(v, true)).toBe(9);
  });

  test('rows with errors are not counted', () => {
    const v = validateCsvText(withLat95);
    expect(totalFileCount(v, false)).toBe(3);
  });
});

describe('German formats', () => {
  test('integers and decimals', () => {
    expect(formatInteger(0)).toBe('0');
    expect(formatInteger(999)).toBe('999');
    expect(formatInteger(1234567)).toBe('1.234.567');
    expect(formatInteger(-4321)).toBe('-4.321');
    expect(formatDecimal(1.25, 1)).toBe('1,3');
    expect(formatDecimal(12345.678, 2)).toBe('12.345,68');
    expect(formatDecimal(-0.01, 1)).toBe('0,0');
  });

  test('sizes', () => {
    expect(formatBytes(0)).toBe('0 Bytes');
    expect(formatBytes(1)).toBe('1 Byte');
    expect(formatBytes(1536)).toBe('1,5 KB');
    expect(formatBytes(132158882)).toBe('126 MB');
    expect(formatBytes(1.25 * 1024 ** 3)).toBe('1,3 GB');
    expect(formatBytes(1024 * 1024 - 1)).toBe('1,0 MB');
  });

  test('durations', () => {
    expect(formatDuration(0)).toBe('0,0 s');
    expect(formatDuration(1234)).toBe('1,2 s');
    expect(formatDuration(42000)).toBe('42 s');
    expect(formatDuration(185000)).toBe('3 min 05 s');
    expect(formatDuration(3720000)).toBe('1 h 02 min');
  });

  test('pixel size', () => {
    expect(formatPixelSize(8129, 8129)).toBe('8129 × 8129');
  });
});

describe('labels and texts', () => {
  test('validation and run status labels', () => {
    expect(validationLabel('ok')).toEqual({text: 'OK', tagClass: 'is-success'});
    expect(validationLabel('warning').text).toBe('Warnung');
    expect(validationLabel('error').tagClass).toBe('is-danger');
    expect(['pending', 'running', 'done', 'error', 'cancelled', 'skipped'].map(s => runStatusLabel(s as never).text))
      .toEqual(['wartet', 'läuft', 'fertig', 'Fehler', 'abgebrochen', 'übersprungen']);
  });

  test('summary lines', () => {
    const v = validateCsvText(withLat95);
    expect(summaryCounts(v.summary)).toBe('4 Zeilen: 3 OK, 0 mit Warnung, 1 mit Fehler');
    expect(summaryTotals(v, true)).toMatch(/^3 Zeilen werden erzeugt: 9 Dateien, ca\. \d+ MB, [\d.]+ Quellkacheln zu laden\.$/);
    const none = validateCsvText('name;lat;lng;oz;w;h\nx;95;10;12;1009;1009\n');
    expect(summaryTotals(none, true)).toBe('Keine Zeile kann laufen.');
  });

  test('start check', () => {
    const base = {hasFile: true, runnable: 2, running: false, otherExportRunning: false};
    expect(canStart(base)).toEqual({ok: true, reason: ''});
    expect(canStart({...base, hasFile: false}).ok).toBe(false);
    expect(canStart({...base, runnable: 0}).reason).toMatch(/Keine gültige Zeile/);
    expect(canStart({...base, otherExportRunning: true}).reason).toMatch(/anderer Heightmap-Export/);
    expect(canStart({...base, running: true}).ok).toBe(false);
  });

  test('progress texts', () => {
    expect(currentRowText(1, 3, 'harz_brocken_4k')).toBe('Zeile 2 von 3: harz_brocken_4k');
    expect(rowProgressText('Loading tiles', 40)).toBe('Berechnung: Loading tiles (40 %)');
    expect(rowProgressText('Stitching tiles (45%)', 45)).toBe('Berechnung: Stitching tiles (45%)');
    expect(rowProgressText('', 0)).toBe('Berechnung: …');
    expect(overallFraction(1, 4, 50)).toBeCloseTo(0.375);
    expect(overallFraction(0, 0, 0)).toBe(1);
    expect(overallFraction(4, 4, 100)).toBe(1);
    expect(rowRunDetail(185000, 3)).toBe('3 min 05 s · 3 Dateien');
    expect(rowRunDetail(500, 1)).toBe('0,5 s · 1 Datei');
  });

  test('encoding hint only for replacement characters', () => {
    expect(encodingWarning('name;lat\nmünchen;48')).toBeNull();
    expect(encodingWarning('name;lat\nm�nchen;48')).toMatch(/UTF-8/);
  });

  test('finish texts', () => {
    const result: BatchRunResult = {
      results: [
        {line: 2, name: 'a', status: 'done', durationMs: 1000, files: ['a.png'], bytes: 10, editorUrl: ''},
        {line: 3, name: 'b', status: 'error', durationMs: 1000, files: [], bytes: 0, error: 'x', editorUrl: ''},
        {line: 4, name: 'c', status: 'cancelled', durationMs: 0, files: [], bytes: 0, editorUrl: ''},
      ],
      cancelled: true, startedAt: new Date(0), durationMs: 2000,
      filesWritten: 1, bytesWritten: 2048, reportCsv: '',
    };
    const t = finishTexts(result, 1, 'directory');
    expect(t.title).toBe('Abgebrochen nach 2,0 s: 1 erfolgreich, 1 mit Fehler, 1 nicht gestartet, 1 übersprungen.');
    expect(t.level).toBe('warning');
    expect(t.lines[0]).toBe('1 Datei mit zusammen 2,0 KB geschrieben.');
    expect(t.lines[1]).toMatch(/gewählten Ordner/);

    const ok = finishTexts({...result, cancelled: false, results: [result.results[0]]}, 0, 'zip');
    expect(ok.level).toBe('success');
    expect(ok.title).toBe('Fertig nach 2,0 s: 1 erfolgreich, 0 mit Fehler.');

    const zipFailed = finishTexts({...result, cancelled: false, results: [result.results[0]], finishError: 'kaputt'}, 0, 'zip');
    expect(zipFailed.level).toBe('warning');
    expect(zipFailed.lines).toHaveLength(1);
  });
});
