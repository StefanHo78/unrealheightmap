import {buildReportCsv, buildReportBlob, csvCell, formatDurationSeconds, REPORT_FILENAME} from '../src/batch/report';
import type {BatchRowResult} from '../src/batch/runner';
import {BATCH_VERSION} from '../src/batch/version';

const row = (extra: Partial<BatchRowResult>): BatchRowResult => ({
  line: 2, name: 'a', status: 'done', durationMs: 1000, files: [], bytes: 0, editorUrl: 'https://x.test/#lat=1', ...extra,
});

const meta = {version: BATCH_VERSION, startedAt: new Date('2026-12-18T08:30:15.250Z'), outputKind: 'zip' as const};

describe('batch report', () => {
  test('file name', () => {
    expect(REPORT_FILENAME).toBe('batch-report.csv');
  });

  test('starts with a BOM and a comment line with version, ISO time and output', () => {
    const csv = buildReportCsv([], meta);
    expect(csv.charCodeAt(0)).toBe(0xFEFF);
    const lines = csv.slice(1).split('\r\n');
    expect(lines[0]).toBe(`# unrealheightmap batch v${BATCH_VERSION}, 2026-12-18T08:30:15.250Z, Ausgabe: zip`);
    expect(lines[1]).toBe('name;status;dauer_s;dateien;fehler;url');
    expect(lines.length).toBe(3);
    expect(lines[2]).toBe('');
  });

  test('cells: files joined with |, duration with one decimal and a dot', () => {
    const csv = buildReportCsv([row({files: ['a/a_tile_00_00.png', 'a/a_tile_00_01.png'], durationMs: 61049})], meta);
    expect(csv.split('\r\n')[2]).toBe('a;done;61.0;a/a_tile_00_00.png|a/a_tile_00_01.png;;https://x.test/#lat=1');
    expect(formatDurationSeconds(1250)).toBe('1.3');
    expect(formatDurationSeconds(0)).toBe('0.0');
    expect(formatDurationSeconds(-5)).toBe('0.0');
  });

  test('quoting of delimiter, quotes and line breaks', () => {
    expect(csvCell('plain')).toBe('plain');
    expect(csvCell('a;b')).toBe('"a;b"');
    expect(csvCell('sagt "Hallo"')).toBe('"sagt ""Hallo"""');
    expect(csvCell('zwei\nZeilen')).toBe('"zwei\nZeilen"');
    expect(csvCell('cr\rhier')).toBe('"cr\rhier"');
    expect(csvCell('a,b')).toBe('a,b');

    const csv = buildReportCsv([row({status: 'error', error: 'HTTP 503; "Service"\nUnavailable'})], meta);
    expect(csv).toContain('a;error;1.0;;"HTTP 503; ""Service""\nUnavailable";https://x.test/#lat=1\r\n');
  });

  test('keeps the given order and all statuses', () => {
    const csv = buildReportCsv([
      row({line: 2, name: 'x', status: 'done'}),
      row({line: 3, name: 'y', status: 'error', error: 'kaputt'}),
      row({line: 4, name: 'z', status: 'cancelled'}),
      row({line: 5, name: 'w', status: 'skipped', editorUrl: ''}),
    ], meta);
    const lines = csv.split('\r\n').slice(2, 6).map(l => l.split(';').slice(0, 2).join(';'));
    expect(lines).toEqual(['x;done', 'y;error', 'z;cancelled', 'w;skipped']);
  });

  test('blob is UTF-8 with BOM bytes', async () => {
    const blob = buildReportBlob([row({name: 'Höhe'})], meta);
    expect(blob.type).toBe('text/csv;charset=utf-8');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect(Array.from(bytes.slice(0, 3))).toEqual([0xEF, 0xBB, 0xBF]);
    expect(new TextDecoder().decode(bytes)).toContain('Höhe;done;');
  });
});
