import * as fs from 'fs';
import * as path from 'path';
import {SETTINGS, SettingKey, buildHash, parseHash} from '../src/url-state';
import {parseCsv} from '../src/batch/csv';
import {buildEditorHash, buildEditorUrl, buildTemplateCsv, fillDefaults, keyForParam, paramsToSettingValues} from '../src/batch/mapping';
import {FORCED_DEFAULTS, SCHEMA_COLUMNS} from '../src/batch/schema';
import {validateCsvText} from '../src/batch/validate';

const beispiel = fs.readFileSync(path.join(__dirname, 'resources', 'batch', 'beispiel.csv'), 'utf8');
const ALL_KEYS = Object.keys(SETTINGS) as SettingKey[];
const REQUIRED = {lat: '36.18112', lng: '-112.021', oz: '14', w: '8129', h: '8129'};

/** What the editor ends up with after opening a hash (insertValuesFromUrlHash fills defaults). */
const openInEditor = (hash: string) => fillDefaults(parseHash(hash));

describe('batch mapping CSV row -> SettingValues', () => {
  test('gives every setting a value: row values, else SETTINGS defaults', () => {
    const values = paramsToSettingValues(REQUIRED);
    expect(Object.keys(values).sort()).toEqual(ALL_KEYS.slice().sort());
    expect(values).toMatchObject({
      latitude: '36.18112', longitude: '-112.021', outputzoom: '14', width: '8129', height: '8129',
      elevsource: 'aws', outputformat: 'png16', normmode: '3', normfrom: '', normto: '',
      rotation: '0', shape: '', tilemode: 'off', tilewidth: '1024', maptype: 'topo', meshformat: 'stl',
    });
  });

  test('z is derived from oz', () => {
    expect(paramsToSettingValues({...REQUIRED, oz: '11'}).zoom).toBe('11');
  });

  test('norm goes through parseHash (URL words -> internal values)', () => {
    expect(paramsToSettingValues({...REQUIRED, norm: 'smart'}).normmode).toBe('3');
    expect(paramsToSettingValues({...REQUIRED, norm: 'regular'}).normmode).toBe('1');
    expect(paramsToSettingValues({...REQUIRED, norm: 'off'}).normmode).toBe('0');
  });

  test('forcedDefaults win over SETTINGS defaults and over the row', () => {
    // The row cannot carry these (unknown columns are dropped by the validator); even if it did, they are forced
    const values = paramsToSettingValues({...REQUIRED, slope: '1', nmap: 'directx', scripts: '1'});
    for (const param of Object.keys(FORCED_DEFAULTS)) {
      const key = keyForParam(param)!;
      expect([param, values[key]]).toEqual([param, parseHash(`#${param}=${encodeURIComponent(FORCED_DEFAULTS[param])}`)[key] ?? '']);
    }
    // scripts defaults to 1 in the app, the batch turns it off
    expect(SETTINGS.importscripts.default).toBe('1');
    expect(values).toMatchObject({importscripts: '0', tilezip: '0', normalmap: 'off', slopemap: '0', seammode: 'off', osmlayers: '', heightbands: ''});
  });

  test('coordinates are rounded like the editor link (5 decimals)', () => {
    const values = paramsToSettingValues({...REQUIRED, lat: '47.123456789', lng: '10.000001'});
    expect(values.latitude).toBe('47.12346');
    expect(values.longitude).toBe('10');
  });

  test('hash round trip: parseHash(buildHash(values)) plus defaults gives exactly the values', () => {
    const rows = [
      REQUIRED,
      {...REQUIRED, dem: 'mapterhorn', fmt: 'exr32', norm: 'off', nfrom: '-50.5', nto: '3000', rot: '-12.5'},
      {...REQUIRED, shape: '47.1,10.1;47.2,10.2;47.3,10.1', water: '2', flat: '1', sea: '-120'},
      {...REQUIRED, tiles: 'dimensions', tw: '1009', th: '505', pad: '1', ue: '1'},
      {...REQUIRED, tiles: 'count', tx: '3', ty: '4', fmt: 'geotiff', dem: 'landsea'},
    ];
    for (const params of rows) {
      const values = paramsToSettingValues(params);
      expect(openInEditor(buildHash(values))).toEqual(values);
      expect(buildEditorHash(values)).toBe(buildHash(values));
    }
  });

  test('every valid beispiel.csv row survives the editor round trip', () => {
    const v = validateCsvText(beispiel);
    for (const row of v.rows) {
      expect(openInEditor(row.editorHash!)).toEqual(row.values);
    }
    const zug = v.rows[2].values!;
    expect(zug).toMatchObject({elevsource: 'mapterhorn', normmode: '0', normfrom: '500', normto: '3000', rotation: '15', zoom: '13'});
  });

  test('buildEditorUrl appends the hash to a base without hash', () => {
    const values = paramsToSettingValues(REQUIRED);
    expect(buildEditorUrl(values, 'https://example.org/index.html#old=1')).toBe('https://example.org/index.html' + buildHash(values));
    expect(buildEditorUrl(values)).toBe(buildHash(values));
  });
});

describe('batch template CSV', () => {
  const template = buildTemplateCsv();

  test('has a BOM, ";" delimiter, CRLF and every schema column', () => {
    expect(template.charAt(0)).toBe('﻿');
    expect(template).toContain('\r\n');
    const parsed = parseCsv(template);
    expect(parsed.delimiter).toBe(';');
    expect(parsed.header).toEqual(SCHEMA_COLUMNS.map(c => c.column));
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0].cells).toMatchObject({name: 'grand_canyon_8k', lat: '36,18112', lng: '-112,021', oz: '14'});
  });

  test('parses and validates without errors or warnings', () => {
    const v = validateCsvText(template);
    expect(v.fileMessages).toEqual([]);
    expect(v.unknownColumns).toEqual([]);
    expect(v.rows.map(r => [r.safeName, r.status, r.messages])).toEqual([['grand_canyon_8k', 'ok', []]]);
  });

  test('its example row gives the same settings as the Grand Canyon row of beispiel.csv', () => {
    const fromTemplate = validateCsvText(buildTemplateCsv()).rows[0].values;
    const fromBeispiel = validateCsvText(beispiel).rows[0].values;
    expect(fromTemplate).toEqual(fromBeispiel);
  });
});
