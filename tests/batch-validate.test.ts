import * as fs from 'fs';
import * as path from 'path';
import {estimateExport, sanitizeName, validateCsvText, ValidatedRow} from '../src/batch/validate';

const beispiel = fs.readFileSync(path.join(__dirname, 'resources', 'batch', 'beispiel.csv'), 'utf8');

const HEADER = 'name;lat;lng;oz;w;h';
/** CSV with the required columns plus `extra` columns; each row lists the extra cells after the required ones. */
const csv = (extraHeader: string, ...rows: string[]) => [HEADER + (extraHeader ? ';' + extraHeader : ''), ...rows].join('\n') + '\n';
const one = (extraHeader: string, row: string): ValidatedRow => validateCsvText(csv(extraHeader, row)).rows[0];

describe('batch validation', () => {
  test('beispiel.csv gives three valid rows', () => {
    const v = validateCsvText(beispiel);
    expect(v.fileMessages).toEqual([]);
    expect(v.rows.map(r => [r.line, r.safeName, r.status])).toEqual([
      [2, 'grand_canyon_8k', 'ok'],
      [3, 'harz_brocken_4k', 'ok'],
      [4, 'alpen_zugspitze_2k', 'ok'],
    ]);
    expect(v.summary).toMatchObject({total: 3, ok: 3, error: 0, runnable: 3, outputFiles: 3});
    const gc = v.rows[0];
    expect(gc.extension).toBe('png');
    expect(gc.values?.latitude).toBe('36.18112');
    expect(gc.editorHash).toMatch(/^#lat=36\.18112&lng=-112\.021&z=14&oz=14&w=8129&h=8129/);
    expect(gc.estimate).toMatchObject({width: 8129, height: 8129, heightTrimmed: false, outputFiles: 1, approxBytes: 8129 * 8129 * 2});
    // 31.75 tiles wide: 32 or 33 columns and rows
    expect(gc.estimate!.sourceTiles).toBeGreaterThanOrEqual(32 * 32);
    expect(gc.estimate!.sourceTiles).toBeLessThanOrEqual(33 * 33);
    expect(v.rows[2].params).toMatchObject({dem: 'mapterhorn', norm: 'off', nfrom: '500', nto: '3000', rot: '15'});
  });

  test('limits: lat=95 is an error, the row gets no values', () => {
    const r = one('', 'x;95;10;10;100;100');
    expect(r.status).toBe('error');
    expect(r.errors).toEqual([expect.stringContaining('lat: 95 liegt außerhalb')]);
    expect(r.values).toBeNull();
    expect(r.editorHash).toBeNull();
  });

  test('limits of w, h, oz, rot, tw and tx', () => {
    const errorsFor = (extraHeader: string, row: string) => one(extraHeader, row).errors.join(' | ');
    expect(errorsFor('', 'x;1;1;0;100;100')).toContain('oz: 0 liegt außerhalb');
    expect(errorsFor('', 'x;1;1;19;100;100')).toContain('oz: 19 liegt außerhalb');
    expect(errorsFor('', 'x;1;1;10;8130;100')).toContain('w: 8130');
    expect(errorsFor('', 'x;1;1;10;100;0')).toContain('h: 0');
    expect(errorsFor('rot', 'x;1;1;10;100;100;361')).toContain('rot: 361');
    expect(errorsFor('tiles;tw', 'x;1;1;10;100;100;dimensions;9000')).toContain('tw: 9000');
    expect(errorsFor('tiles;tx', 'x;1;1;10;100;100;count;65')).toContain('tx: 65');
  });

  test('types: integers without decimals, numbers, booleans (true/false normalised to 1/0)', () => {
    expect(one('', 'x;1;1;10.5;100;100').errors).toEqual([expect.stringContaining('oz: „10.5“ ist keine ganze Zahl')]);
    expect(one('', 'x;abc;1;10;100;100').errors).toEqual([expect.stringContaining('lat: „abc“ ist keine Zahl')]);
    expect(one('flat', 'x;1;1;10;100;100;ja').errors).toEqual([expect.stringContaining('flat: „ja“ ist kein Wahrheitswert')]);
    const r = one('flat;pad;ue', 'x;1;1;10;100;100;TRUE;false;1');
    expect(r.status).toBe('ok');
    expect(r.params).toMatchObject({flat: '1', pad: '0', ue: '1'});
    expect(r.values).toMatchObject({flattenwater: '1', tilepad: '0', tileunrealname: '1'});
  });

  test('decimal comma in number columns with ";", but not with ","', () => {
    const r = one('water;rot', 'x;47,4211;10,9853;13;100;100;-1,5;12,5');
    expect(r.status).toBe('ok');
    expect(r.params).toMatchObject({lat: '47.4211', lng: '10.9853', water: '-1.5', rot: '12.5'});
    const c = validateCsvText('name,lat,lng,oz,w,h\nx,"47,4211",10,13,100,100\n').rows[0];
    expect(c.errors).toEqual([expect.stringContaining('Dezimalkomma ist nur bei Trennzeichen')]);
  });

  test('enums: unknown values are errors, case does not matter', () => {
    expect(one('dem', 'x;1;1;10;100;100;upload').errors).toEqual([expect.stringContaining('dem: „upload“ ist kein erlaubter Wert')]);
    expect(one('dem', 'x;1;1;10;100;100;mars').status).toBe('error');
    expect(one('fmt', 'x;1;1;10;100;100;tiff').status).toBe('error');
    expect(one('norm', 'x;1;1;10;100;100;auto').status).toBe('error');
    expect(one('tiles', 'x;1;1;10;100;100;grid').status).toBe('error');
    const r = one('dem;fmt;norm', 'x;1;1;10;100;100;MapTerhorn;EXR32;Regular');
    expect(r.status).toBe('ok');
    expect(r.params).toMatchObject({dem: 'mapterhorn', fmt: 'exr32', norm: 'regular'});
    expect(r.extension).toBe('exr');
    expect(one('fmt', 'x;1;1;10;100;100;geotiff').extension).toBe('tif');
  });

  test('oz must not exceed the maximum of the chosen source', () => {
    const cases: [string, number, boolean][] = [
      ['aws', 15, true], ['aws', 16, false], ['', 16, false],
      ['mapterhorn', 18, true], ['etopo', 12, true], ['etopo', 13, false], ['landsea', 18, true],
    ];
    for (const [dem, oz, ok] of cases) {
      const r = one('dem', `x;1;1;${oz};100;100;${dem}`);
      expect([dem, oz, r.status]).toEqual([dem, oz, ok ? 'ok' : 'error']);
      if (!ok) expect(r.errors[0]).toContain('zu hoch');
    }
  });

  test('required fields and columns', () => {
    expect(one('', 'x;;1;10;100;100').errors).toEqual(['lat: Pflichtfeld ist leer']);
    expect(one('', ';1;1;10;100;100').errors).toEqual(['name: Pflichtfeld ist leer']);
    const v = validateCsvText('name;lat;lng;oz;w\nx;1;1;10;100\ny;1;1;10;100\n');
    expect(v.fileMessages).toEqual([{level: 'error', line: 1, message: 'Pflichtspalte „h“ fehlt in der Kopfzeile.'}]);
    expect(v.rows.every(r => r.status === 'error' && r.errors[0].includes('„h“'))).toBe(true);
    expect(v.summary.runnable).toBe(0);
  });

  test('duplicate column names are an error for every row', () => {
    const v = validateCsvText('name;lat;lng;oz;w;h;lat\nx;1;1;10;100;100;2\n');
    expect(v.fileMessages).toEqual([{level: 'error', line: 1, message: 'Spalte „lat“ kommt in der Kopfzeile mehrfach vor.'}]);
    expect(v.rows[0].status).toBe('error');
  });

  test('unknown columns: file warning, values not taken over, rows still run', () => {
    const v = validateCsvText(csv('slope;foo', 'x;1;1;10;100;100;1;bar'));
    expect(v.unknownColumns).toEqual(['slope', 'foo']);
    expect(v.fileMessages.map(m => m.level)).toEqual(['warning', 'warning']);
    const r = v.rows[0];
    expect(r.status).toBe('ok');
    expect(r.values?.slopemap).toBe('0');
  });

  test('nfrom/nto: nto must be greater than nfrom; GeoTIFF ignores normalisation', () => {
    expect(one('nfrom;nto', 'x;1;1;10;100;100;500;500').errors).toEqual(['nto (500) muss größer als nfrom (500) sein']);
    expect(one('nfrom;nto', 'x;1;1;10;100;100;500;200').status).toBe('error');
    expect(one('nfrom;nto', 'x;1;1;10;100;100;-50;200').status).toBe('ok');
    expect(one('nfrom;nto', 'x;1;1;10;100;100;500;').status).toBe('ok');
    const g = one('fmt;norm;nfrom;nto', 'x;1;1;10;100;100;geotiff;regular;0;100');
    expect(g.status).toBe('warning');
    expect(g.warnings).toEqual(['norm, nfrom, nto wird bei GeoTIFF ignoriert (immer Meter)']);
    expect(one('fmt;norm', 'x;1;1;10;100;100;geotiff;smart').status).toBe('ok');
  });

  test('shape needs at least 3 points', () => {
    expect(one('shape', 'x;1;1;10;100;100;"47.1,10.1;47.2,10.2;47.3,10.1"').status).toBe('ok');
    expect(one('shape', 'x;1;1;10;100;100;"47.1,10.1;47.2,10.2"').errors[0]).toContain('mindestens 3');
    const partly = one('shape', 'x;1;1;10;100;100;"47.1,10.1;47.2,10.2;47.3,10.1;kaputt"');
    expect(partly.status).toBe('warning');
    expect(partly.warnings[0]).toContain('1 von 4 Punkten');
  });

  test('file names are sanitised, empty and reserved names are errors', () => {
    expect(sanitizeName('Zugspitze (Süd) 2k.v2')).toBe('Zugspitze__S_d__2k_v2');
    const r = one('', 'Mount Everest;27.98;86.92;10;100;100');
    expect(r.safeName).toBe('Mount_Everest');
    expect(r.status).toBe('warning');
    expect(r.warnings).toEqual(['Name bereinigt zu „Mount_Everest“']);
    expect(r.values).not.toBeNull();
    expect(one('', 'NUL;1;1;10;100;100').errors[0]).toContain('reserviert');
  });

  test('duplicate names after sanitising and ignoring case are errors for all affected rows', () => {
    const v = validateCsvText(csv('', 'Alpen;1;1;10;100;100', 'ok;1;1;10;100;100', 'alpen;1;1;10;100;100', 'ALPEN!;1;1;10;100;100', 'ALPEN_;1;1;10;100;100'));
    // Alpen/alpen collide, and "ALPEN!" becomes "ALPEN_" which collides with the last row
    expect(v.rows.map(r => r.status)).toEqual(['error', 'ok', 'error', 'error', 'error']);
    expect(v.rows[0].errors[0]).toBe('Name „Alpen“ kommt mehrfach vor (Zeilen 2, 4, ohne Beachtung der Groß-/Kleinschreibung)');
    expect(v.rows[3].errors[0]).toBe('Name „ALPEN_“ kommt mehrfach vor (Zeilen 5, 6, ohne Beachtung der Groß-/Kleinschreibung)');
    expect(v.rows[3].warnings).toEqual(['Name bereinigt zu „ALPEN_“']);
  });

  test('a bad row does not stop the others', () => {
    const v = validateCsvText(csv('', 'gut;1;1;10;100;100', 'schlecht;95;1;10;100;100', 'auch_gut;2;2;10;100;100'));
    expect(v.rows.map(r => r.status)).toEqual(['ok', 'error', 'ok']);
    expect(v.summary).toMatchObject({ok: 2, error: 1, runnable: 2});
  });

  test('tiles: file count from tw/th or tx/ty, warning above 256 files', () => {
    expect(one('tiles;tw;th', 'x;1;1;10;4033;2017;dimensions;1009;1009').estimate?.outputFiles).toBe(4 * 2);
    expect(one('tiles;tx;ty', 'x;1;1;10;4033;2017;count;3;2').estimate?.outputFiles).toBe(6);
    expect(one('tiles;tx;ty', 'x;1;1;10;4033;2017;off;3;2').estimate?.outputFiles).toBe(1);
    const many = one('tiles;tw;th', 'x;1;1;12;8129;8129;dimensions;256;256');
    expect(many.estimate?.outputFiles).toBe(32 * 32);
    expect(many.status).toBe('warning');
    expect(many.warnings[0]).toContain('Sehr viele Ausgabedateien (1024');
  });

  test('estimate: bytes per format, georef files, height trimmed near the poles', () => {
    expect(estimateExport({lat: 0, lng: 0, oz: 10, w: 1000, h: 500, fmt: 'exr32'})).toMatchObject({width: 1000, height: 500, approxBytes: 2000000, georefFiles: 2});
    expect(estimateExport({lat: 0, lng: 0, oz: 10, w: 1000, h: 500, fmt: 'geotiff'}).georefFiles).toBe(0);
    // Like getCurrentState, y is clamped to 0..floor(tileY(-85°)): at zoom 1 that is one tile row
    const polar = estimateExport({lat: 0, lng: 0, oz: 1, w: 512, h: 2000});
    expect(polar.heightTrimmed).toBe(true);
    expect(polar.height).toBe(256);
    // At zoom 10 near 0° nothing is trimmed
    expect(estimateExport({lat: 0, lng: 0, oz: 10, w: 512, h: 2000}).height).toBe(2000);
    const r = one('', 'arktis;84.9;0;8;1000;4000');
    expect(r.status).toBe('warning');
    expect(r.warnings[0]).toMatch(/^Höhe wird nahe dem Pol auf ca\. \d+ px gekürzt$/);
    expect(one('', 'pol;90;0;8;1000;1000').errors[0]).toContain('außerhalb der Karte');
  });

  test('estimate: 256 px source tiles, rotation widens the fetched box', () => {
    // Centre of tile (512, 512) at zoom 10, 256 px: the area spans one tile plus half tiles each side
    const plain = estimateExport({lat: 0, lng: 0, oz: 10, w: 256, h: 256});
    expect(plain.sourceTiles).toBe(4);
    const rotated = estimateExport({lat: 0, lng: 0, oz: 10, w: 1024, h: 1024, rot: 45});
    const straight = estimateExport({lat: 0, lng: 0, oz: 10, w: 1024, h: 1024});
    expect(rotated.sourceTiles).toBeGreaterThan(straight.sourceTiles);
    expect(estimateExport({lat: 0, lng: 0, oz: 10, w: 1024, h: 1024, rot: 360}).sourceTiles).toBe(straight.sourceTiles);
  });

  test('empty file and header without rows are file errors', () => {
    expect(validateCsvText('').fileMessages[0]).toMatchObject({level: 'error'});
    const v = validateCsvText(HEADER + '\n# nichts\n');
    expect(v.fileMessages).toEqual([{level: 'error', line: 1, message: 'Die Datei enthält keine Datenzeilen.'}]);
  });

  test('parser warnings land on their row', () => {
    const v = validateCsvText(csv('', 'x;1;1;10;100;100;zuviel'));
    expect(v.rows[0].status).toBe('warning');
    expect(v.rows[0].warnings[0]).toContain('überzählige');
  });
});
