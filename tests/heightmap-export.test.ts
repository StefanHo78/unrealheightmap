import {
  baseFilename, buildSegments, exportErrorFrom, fileExtension, heightmapFilename, padNumber,
  sliceTile, tileLayout, tileSliceInfos, tileSuffix,
} from '../src/heightmap-export';
import {TileExportConfig} from '../src/export-settings';
import {ConfigState} from '../src/helpers';

const state = (lat: number, lng: number, zoom: number, width: number, height: number) =>
  ({latitude: lat, longitude: lng, zoom, width, height} as unknown as ConfigState);

const config = (c: Partial<TileExportConfig>): TileExportConfig =>
  ({enabled: true, mode: 'dimensions', tileWidth: 2, tileHeight: 2, tilesX: 1, tilesY: 1, ...c});

describe('file names', () => {
  test('base name rounds coordinates to 3 places', () => {
    expect(baseFilename(state(36.1806, -112.0213, 14, 8129, 8129))).toBe('36_181_-112_021_14_8129_8129');
  });

  test('heightmap names per format', () => {
    const s = state(36.1806, -112.0213, 14, 8129, 8129);
    expect(heightmapFilename(s, 'png16', false, '')).toBe('36_181_-112_021_14_8129_8129_16bit.png');
    expect(heightmapFilename(s, 'png16', true, '')).toBe('36_181_-112_021_14_8129_8129.png');
    expect(heightmapFilename(s, 'exr16', true, '_x00_y01')).toBe('36_181_-112_021_14_8129_8129_16bit_x00_y01.exr');
    expect(heightmapFilename(s, 'exr32', false, '')).toBe('36_181_-112_021_14_8129_8129_32bit.exr');
    expect(heightmapFilename(s, 'geotiff', false, '_tile_00_01')).toBe('36_181_-112_021_14_8129_8129_metres_tile_00_01.tif');
  });

  test('extension', () => {
    expect(fileExtension('a_16bit.PNG')).toBe('png');
    expect(fileExtension('a.b.prj')).toBe('prj');
  });

  test('tile suffix, both naming schemes', () => {
    const tile = {width: 1, height: 1, startX: 0, startY: 0, row: 2, column: 1, totalRows: 3, totalColumns: 12};
    expect(tileSuffix(undefined, false)).toBe('');
    expect(tileSuffix(tile, false)).toBe('_tile_01_00');
    expect(tileSuffix(tile, true)).toBe('_x00_y01');
    expect(tileSuffix({...tile, totalColumns: 100, column: 7}, false)).toBe('_tile_01_006');
    expect(padNumber(-1, 2)).toBe('00');
  });
});

describe('tile layouts', () => {
  test('segments stop at the requested count', () => {
    expect(buildSegments(5, 2, 10)).toEqual([{start: 0, size: 2}, {start: 2, size: 2}, {start: 4, size: 1}]);
    expect(buildSegments(5, 2, 2)).toEqual([{start: 0, size: 2}, {start: 2, size: 2}]);
    expect(buildSegments(0, 2, 2)).toEqual([]);
  });

  test('streamed slices go row by row', () => {
    const slices = tileSliceInfos(3, 3, config({tilesX: 2, tilesY: 2}));
    expect(slices.map(s => [s.row, s.column, s.startX, s.startY, s.width, s.height])).toEqual([
      [1, 1, 0, 0, 2, 2], [1, 2, 2, 0, 1, 2],
      [2, 1, 0, 2, 2, 1], [2, 2, 2, 2, 1, 1],
    ]);
    expect(slices.every(s => s.totalRows === 2 && s.totalColumns === 2)).toBe(true);
  });

  test('layout of a stitched image skips tiles past the edge', () => {
    const layout = tileLayout(3, 2, config({tilesX: 3, tilesY: 2}));
    expect(layout.map(t => [t.row, t.column, t.width, t.height])).toEqual([[1, 1, 2, 2], [1, 2, 1, 2]]);
  });

  test('slicing copies rows and pads with zeros when asked', () => {
    const output = Float32Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9]); // 3 × 3
    const cfg = config({tilesX: 2, tilesY: 2});
    const [, edge] = tileLayout(3, 3, cfg);
    expect(Array.from(sliceTile(output, 3, edge, cfg, false).data)).toEqual([3, 6]);
    const padded = sliceTile(output, 3, edge, cfg, true);
    expect([padded.width, padded.height]).toEqual([2, 2]);
    expect(Array.from(padded.data)).toEqual([3, 0, 6, 0]);
  });
});

describe('exportErrorFrom', () => {
  test('keeps Errors', () => {
    const e = new Error('boom');
    expect(exportErrorFrom(e)).toBe(e);
  });

  test('explains a failed tile', () => {
    expect(exportErrorFrom({x: 3, y: 4, z: 12, width: 100}).message).toBe('Elevation tile x = 3 y = 4 (zoom 12) could not be loaded. Please try again.');
  });

  test('anything else becomes a readable Error', () => {
    expect(exportErrorFrom('nope').message).toBe('nope');
    expect(exportErrorFrom({message: 'worker died'}).message).toBe('worker died');
    expect(exportErrorFrom({type: 'abort'}).message).toBe('The heightmap export failed (abort).');
    expect(exportErrorFrom(undefined)).toBeInstanceOf(Error);
  });
});
