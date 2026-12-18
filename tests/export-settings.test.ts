import {exportSettingsFrom, tileExportConfig, TileSettings} from '../src/export-settings';
import {SETTINGS, SettingKey, SettingValues, buildHash, parseHash} from '../src/url-state';
import {NormaliseMode} from '../src/helpers';
import {defaultPaint, encodePaint} from '../src/painter';
import {defaultTreeSettings} from '../src/trees';

/** Every setting at its default, as insertValuesFromUrlHash() fills a link without them. */
const defaults = (): SettingValues => {
  const out: SettingValues = {};
  for (const key of Object.keys(SETTINGS) as SettingKey[]) {
    const value = SETTINGS[key].default;
    if (value !== null) out[key] = value;
  }
  return out;
};

const area: SettingValues = {latitude: '46.5', longitude: '8.1', zoom: '12', outputzoom: '13', width: '1009', height: '505'};

describe('exportSettingsFrom', () => {
  test('missing keys mean their defaults, like a share link', () => {
    expect(exportSettingsFrom(area)).toEqual(exportSettingsFrom({...defaults(), ...area}));
  });

  test('defaults', () => {
    const s = exportSettingsFrom(area);
    expect(s.latitude).toBe(46.5);
    expect(s.longitude).toBe(8.1);
    expect(s.outputZoom).toBe(13);
    expect(s.width).toBe(1009);
    expect(s.height).toBe(505);
    expect(s.elevationSource).toBe('aws');
    expect(s.mapType).toBe('topo');
    expect(s.outputFormat).toBe('png16');
    expect(s.geoTiff).toBe(false);
    expect(s.normaliseMode).toBe(NormaliseMode.SmartWindow);
    expect(s.manualNormRange).toBe(false);
    expect(s.normRange).toEqual({from: null, to: null});
    expect(s.tiles).toEqual({mode: 'off', width: 1024, height: 1024, countX: 1, countY: 1});
    expect([s.tileZip, s.tilePad, s.tileUnrealNaming]).toEqual([false, false, false]);
    expect(s.waterLevel).toBe(0);
    expect(s.flattenWater).toBe(false);
    expect(s.derivedMaps).toEqual({normal: 'off', slope: false, curvature: false, ao: false, flow: false, aspect: false, waterMask: false, heightBands: []});
    expect(s.osmLayers).toEqual([]);
    expect(s.osmWeights).toBe(false);
    expect(s.importScripts).toBe(true);
    expect(s.rotation).toBe(0);
    expect(s.shape).toEqual([]);
    expect(s.seamless).toEqual({mode: 'off', period: 'texture', overlap: 0.12});
    expect(s.seaLevel).toBe(0);
    expect(s.carve).toEqual({roads: false, railways: false, rivers: false, lakes: false, shoulder: 8, riverDepth: 1});
    expect(s.paint.enabled).toBe(false);
    expect(s.scatter).toEqual([]);
    expect(s.splines).toEqual([]);
    expect([s.sunMap, s.treeMap, s.buildings]).toEqual([false, false, false]);
    expect(s.trees).toEqual(defaultTreeSettings);
  });

  test('numbers that do not parse fall back like the form getters', () => {
    const s = exportSettingsFrom({
      ...area,
      width: '', outputzoom: 'abc',
      rotation: 'x', sealevel: '', waterlevel: 'deep', seamoverlap: '',
      carveshoulder: '-3', carvedepth: 'x',
      treemin: '0', treedensity: '-5', treespacing: 'wide', treeleaf: 'palm',
      tilewidth: '', tileheight: 'x', tilecountx: 'two',
    });
    expect(s.width).toBeNaN();
    expect(s.outputZoom).toBeNaN();
    expect(s.rotation).toBe(0);
    expect(s.seaLevel).toBe(0);
    expect(s.waterLevel).toBe(0);
    expect(s.seamless.overlap).toBe(0.12);
    expect(s.carve.shoulder).toBe(0);
    expect(s.carve.riverDepth).toBe(1);
    expect(s.trees).toEqual({...defaultTreeSettings});
    expect(s.tiles.width).toBe(0);
    expect(s.tiles.height).toBe(0);
    expect(s.tiles.countX).toBe(0);
  });

  test('empty select values fall back where the getters used ||', () => {
    const s = exportSettingsFrom({...area, tilemode: '', normalmap: '', normmode: ''});
    expect(s.tiles.mode).toBe('off');
    expect(s.derivedMaps.normal).toBe('off');
    expect(s.normaliseMode).toBe(NormaliseMode.Off);
  });

  test('normalisation and manual range', () => {
    expect(exportSettingsFrom({...area, normmode: '1'}).normaliseMode).toBe(NormaliseMode.Regular);
    expect(exportSettingsFrom({...area, normmode: '0'}).normaliseMode).toBe(NormaliseMode.Off);
    const manual = exportSettingsFrom({...area, normfrom: '-10.5', normto: '4000'});
    expect(manual.manualNormRange).toBe(true);
    expect(manual.normRange).toEqual({from: -10.5, to: 4000});
    const half = exportSettingsFrom({...area, normfrom: '100'});
    expect(half.manualNormRange).toBe(false);
    expect(half.normRange).toEqual({from: 100, to: null});
  });

  test('GeoTIFF forces normalisation off and no range', () => {
    const s = exportSettingsFrom({...area, outputformat: 'geotiff', normmode: '1', normfrom: '0', normto: '1000'});
    expect(s.geoTiff).toBe(true);
    expect(s.normaliseMode).toBe(NormaliseMode.Off);
    expect(s.manualNormRange).toBe(false);
    expect(s.normRange).toEqual({from: null, to: null});
  });

  test('rotation is normalised to 0..360', () => {
    expect(exportSettingsFrom({...area, rotation: '-90'}).rotation).toBe(270);
    expect(exportSettingsFrom({...area, rotation: '450'}).rotation).toBe(90);
    expect(exportSettingsFrom({...area, rotation: '12.5'}).rotation).toBe(12.5);
  });

  test('checkboxes are on only for "1"', () => {
    const s = exportSettingsFrom({...area, tilezip: '1', tilepad: 'true', tileunrealname: '1', importscripts: '0', treeswiss: '0', flattenwater: '1'});
    expect(s.tileZip).toBe(true);
    expect(s.tilePad).toBe(false);
    expect(s.tileUnrealNaming).toBe(true);
    expect(s.importScripts).toBe(false);
    expect(s.trees.swiss).toBe(false);
    expect(s.flattenWater).toBe(true);
  });

  test('OSM layers keep the app order and drop unknown ids', () => {
    const s = exportSettingsFrom({...area, osmlayers: 'water,nonsense,roads,,water'});
    expect(s.osmLayers).toEqual(['roads', 'water']);
  });

  test('derived values parse lists', () => {
    const s = exportSettingsFrom({...area, heightbands: '1500,500,x', splines: 'roads,,rivers', shape: '46.1,8;46.2,8.1;46.2,8'});
    expect(s.derivedMaps.heightBands).toEqual([500, 1500]);
    expect(s.splines).toEqual(['roads', 'rivers']);
    expect(s.shape).toEqual([[46.1, 8], [46.2, 8.1], [46.2, 8]]);
  });

  test('a share link round trip reads the same', () => {
    const values: SettingValues = {
      ...area,
      elevsource: 'mapterhorn',
      outputformat: 'exr32',
      normmode: '0',
      normfrom: '-20',
      normto: '3000',
      tilemode: 'count',
      tilecountx: '4',
      tilecounty: '2',
      tilezip: '1',
      tilepad: '1',
      tileunrealname: '1',
      waterlevel: '2.5',
      flattenwater: '1',
      rotation: '-30',
      seammode: 'mirror',
      seamoverlap: '20',
      sealevel: '-4',
      carveroads: '1',
      osmlayers: 'forest,roads',
      paint: encodePaint({...defaultPaint(), enabled: true}),
      treemap: '1',
      treemin: '5',
    };
    expect(exportSettingsFrom(parseHash(buildHash(values)))).toEqual(exportSettingsFrom(values));
    expect(exportSettingsFrom(parseHash(buildHash(area)))).toEqual(exportSettingsFrom(area));
  });
});

describe('tileExportConfig', () => {
  const tiles = (t: Partial<TileSettings>): TileSettings => ({mode: 'off', width: 1024, height: 1024, countX: 1, countY: 1, ...t});

  test('off: one tile of the whole size', () => {
    expect(tileExportConfig(tiles({}), 2017, 1009)).toEqual({enabled: false, mode: 'off', tileWidth: 2017, tileHeight: 1009, tilesX: 1, tilesY: 1});
  });

  test('dimensions: tile size given, count rounded up', () => {
    expect(tileExportConfig(tiles({mode: 'dimensions', width: 1009, height: 505}), 2017, 1009))
      .toEqual({enabled: true, mode: 'dimensions', tileWidth: 1009, tileHeight: 505, tilesX: 2, tilesY: 2});
    // Empty inputs count as 0, which becomes 1 px tiles
    expect(tileExportConfig(tiles({mode: 'dimensions', width: 0, height: 0}), 3, 2))
      .toEqual({enabled: true, mode: 'dimensions', tileWidth: 1, tileHeight: 1, tilesX: 3, tilesY: 2});
  });

  test('count: tile count given, size rounded up', () => {
    expect(tileExportConfig(tiles({mode: 'count', countX: 4, countY: 2}), 2017, 1009))
      .toEqual({enabled: true, mode: 'count', tileWidth: 505, tileHeight: 505, tilesX: 4, tilesY: 2});
  });

  test('a size that is not a number counts as 1 px', () => {
    expect(tileExportConfig(tiles({}), NaN, 10.7)).toEqual({enabled: false, mode: 'off', tileWidth: 1, tileHeight: 10, tilesX: 1, tilesY: 1});
  });

  test('unknown modes are off', () => {
    expect(tileExportConfig(tiles({mode: 'grid' as any}), 100, 100).enabled).toBe(false);
  });

  test('works from parsed settings', () => {
    const s = exportSettingsFrom({...area, tilemode: 'dimensions', tilewidth: '512', tileheight: '256'});
    expect(tileExportConfig(s.tiles, s.width, s.height)).toEqual({enabled: true, mode: 'dimensions', tileWidth: 512, tileHeight: 256, tilesX: 2, tilesY: 2});
  });
});
