import * as fs from 'fs';
import * as path from 'path';
import {SETTINGS, SettingKey, parseHash} from '../src/url-state';
import {PARAM_META} from '../src/url-params-meta';
import {AwsTerrainSource, MapterhornSource} from '../src/elevation';
import {EtopoSource, LandSeaSource} from '../src/extra-sources';
import {
  BATCH_SCHEMA, COLUMN_BY_NAME, DERIVED_PARAMS, FORCED_DEFAULTS, FORMAT_EXTENSIONS, MAX_ZOOM_BY_SOURCE,
  REQUIRED_COLUMNS, SCHEMA_COLUMNS,
} from '../src/batch/schema';
import {keyForParam} from '../src/batch/mapping';

const meta = (param: string) => PARAM_META[keyForParam(param)!];

/**
 * Settings that neither come from the CSV nor are forced, because they only
 * matter for the map preview, meshes, posters, contours or trees, or only take
 * effect when a forced-off switch is on. A new upstream setting fails the last
 * test until it is put in the schema, forcedDefaults or this list.
 */
const NOT_FOR_HEIGHTMAP: SettingKey[] = [
  'maptype', 'tintmode', 'tintpalette', 'tintcustom', 'tintmin', 'tintmax', 'tintinvert',
  'meshformat', 'meshres', 'meshsolid', 'basethickness', 'meshscale', 'printwidth', 'exaggeration',
  'meshsimplify', 'meshtexture', 'texturesize',
  'contourmode', 'contourformat', 'contourwidth', 'contoursmooth',
  'seamperiod', 'seamoverlap', 'carveshoulder', 'carvedepth',
  'treemin', 'treedensity', 'treespacing', 'treeleaf', 'treeswiss', 'buildingheight',
  'label', 'labeltext', 'colorbands', 'bandlevels', 'bandcolors', 'lithophane', 'lithomin', 'lithomax',
  'posterstyle', 'posterpaper', 'posterdpi', 'postertitle', 'postercontours', 'posterz',
  'posterwidth', 'posterheight', 'posterunit', 'postercredit', 'posterqr', 'viewheight',
];

describe('batch CSV schema', () => {
  test('is the JSON file in src/batch, version 0.1.0', () => {
    const onDisk = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', 'batch', 'csv-schema.json'), 'utf8'));
    expect(BATCH_SCHEMA).toEqual(onDisk);
    expect(BATCH_SCHEMA.version).toBe('0.1.0');
  });

  test('every column maps to a URL setting of the same type', () => {
    expect(COLUMN_BY_NAME.name.urlParam).toBeNull();
    for (const col of SCHEMA_COLUMNS.filter(c => c.urlParam)) {
      const key = keyForParam(col.urlParam!);
      expect([col.column, key]).toEqual([col.column, expect.any(String)]);
      expect([col.column, col.type]).toEqual([col.column, PARAM_META[key!].type]);
      expect(col.column).toBe(col.urlParam);
    }
  });

  test('required columns are exactly the settings without default (plus name)', () => {
    const noDefault = (Object.keys(SETTINGS) as SettingKey[]).filter(k => SETTINGS[k].default === null).map(k => SETTINGS[k].param);
    // z is derived from oz
    expect(REQUIRED_COLUMNS.slice().sort()).toEqual(['name', ...noDefault.filter(p => !DERIVED_PARAMS[p])].sort());
  });

  test('limits and enums only narrow PARAM_META', () => {
    for (const col of SCHEMA_COLUMNS.filter(c => c.urlParam)) {
      const m = meta(col.urlParam!);
      if (m.min !== undefined) expect([col.column, col.min! >= m.min]).toEqual([col.column, true]);
      if (m.max !== undefined) expect([col.column, col.max! <= m.max]).toEqual([col.column, true]);
      if (col.type === 'enum') {
        for (const v of col.values!) expect([col.column, m.values]).toEqual([col.column, expect.arrayContaining([v])]);
      }
    }
    expect(COLUMN_BY_NAME.fmt.values).toEqual(meta('fmt').values);
    expect(COLUMN_BY_NAME.dem.values).toEqual(['aws', 'mapterhorn', 'etopo', 'landsea']);
    expect(COLUMN_BY_NAME.oz).toMatchObject({min: 1, max: 18});
    expect(COLUMN_BY_NAME.tw).toMatchObject({min: 1, max: 8129});
  });

  test('defaults (URL notation) are the SETTINGS defaults after parseHash', () => {
    for (const col of SCHEMA_COLUMNS.filter(c => c.urlParam && !c.required)) {
      const key = keyForParam(col.urlParam!)!;
      const parsed = parseHash(`#${col.urlParam}=${encodeURIComponent(col.default!)}`)[key] ?? '';
      expect([col.column, parsed]).toEqual([col.column, SETTINGS[key].default]);
    }
  });

  test('oz maxima per source match the elevation source classes', () => {
    const mapterhorn = new MapterhornSource();
    const etopo = new EtopoSource();
    const actual = {
      aws: new AwsTerrainSource(async () => new Float32Array(0)).maxZoom,
      mapterhorn: mapterhorn.maxZoom,
      etopo: etopo.maxZoom,
      // as in App: Mapterhorn land with ETOPO sea floor
      landsea: new LandSeaSource(mapterhorn, etopo).maxZoom,
    };
    expect(MAX_ZOOM_BY_SOURCE).toEqual(actual);
    expect(Object.keys(MAX_ZOOM_BY_SOURCE)).toEqual(COLUMN_BY_NAME.dem.values);
    expect(Math.max(...Object.values(MAX_ZOOM_BY_SOURCE))).toBe(COLUMN_BY_NAME.oz.max);
  });

  test('every format has an extension', () => {
    expect(FORMAT_EXTENSIONS).toEqual({png16: 'png', exr16: 'exr', exr32: 'exr', geotiff: 'tif'});
  });

  test('forcedDefaults are valid settings, not CSV columns, and switch everything else off', () => {
    const columnParams = SCHEMA_COLUMNS.map(c => c.urlParam);
    for (const param of Object.keys(FORCED_DEFAULTS)) {
      const key = keyForParam(param);
      expect([param, key]).toEqual([param, expect.any(String)]);
      expect(columnParams).not.toContain(param);
      const m = PARAM_META[key!];
      const value = FORCED_DEFAULTS[param];
      if (m.type === 'boolean') expect([param, value]).toEqual([param, '0']);
      if (m.type === 'enum') expect(m.values).toContain(value);
    }
    expect(FORCED_DEFAULTS).toMatchObject({
      nmap: 'off', bands: '', osm: '', osmw: '0', croad: '0', crail: '0', criv: '0', clake: '0',
      paint: '', scat: '', spl: '', seam: 'off', ci: '', scripts: '0', zip: '0', tree: '0', bld: '0',
    });
    expect(DERIVED_PARAMS).toEqual({z: 'oz'});
  });

  test('every setting is a column, forced, derived or known not to affect the heightmap', () => {
    const covered = new Set<string>([
      ...SCHEMA_COLUMNS.map(c => c.urlParam).filter((p): p is string => !!p),
      ...Object.keys(FORCED_DEFAULTS),
      ...Object.keys(DERIVED_PARAMS),
    ].map(p => keyForParam(p)!));
    NOT_FOR_HEIGHTMAP.forEach(k => covered.add(k));
    const missing = (Object.keys(SETTINGS) as SettingKey[]).filter(k => !covered.has(k));
    expect(missing).toEqual([]);
  });
});
