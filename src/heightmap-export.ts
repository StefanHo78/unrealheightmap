/**
 * Pure parts of the heightmap export: file names, tile layouts and slicing.
 *
 * The pipeline itself (App.runHeightmapExport in app.ts) needs the worker,
 * the elevation sources and the OSM cache, so it stays in the app. What it
 * decides without them lives here, so the Generate button, the CSV batch and
 * the tests all use the same rules.
 *
 * No DOM, no app import.
 */
import {ConfigState, format} from './helpers';
import type {TileExportConfig} from './export-settings';

export type TileSliceInfo = {
  width: number;
  height: number;
  startX: number;
  startY: number;
  row: number;
  column: number;
  totalRows: number;
  totalColumns: number;
};

export type TileSlice = TileSliceInfo & {
  data: Float32Array;
};

export const padNumber = (value: number, digits: number): string => {
  let str = Math.max(0, Math.floor(value)).toString();
  while (str.length < digits) {
    str = '0' + str;
  }
  return str;
};

/** "_tile_<row>_<col>", or "_x<col>_y<row>" with Unreal naming; "" for a single file. */
export const tileSuffix = (tileInfo: TileSliceInfo | undefined, unrealNaming: boolean): string => {
  if (!tileInfo) {
    return '';
  }
  const rowDigits = Math.max(2, tileInfo.totalRows.toString().length);
  const colDigits = Math.max(2, tileInfo.totalColumns.toString().length);
  const col0 = tileInfo.column - 1;
  const row0 = tileInfo.row - 1;
  if (unrealNaming) {
    return `_x${padNumber(col0, colDigits)}_y${padNumber(row0, rowDigits)}`;
  }
  return `_tile_${padNumber(row0, rowDigits)}_${padNumber(col0, colDigits)}`;
};

export const filenameArgs = (state: ConfigState) => ({
  lat: state.latitude.toFixed(3).toString().replace(".", '_'),
  lng: state.longitude.toFixed(3).toString().replace(".", '_'),
  zoom: state.zoom,
  w: state.width,
  h: state.height,
});

/** "<lat>_<lng>_<zoom>_<w>_<h>", the start of every file name of an export. */
export const baseFilename = (state: ConfigState): string => format('{lat}_{lng}_{zoom}_{w}_{h}', filenameArgs(state));

/** Name of a heightmap file for an output format (png16, exr16, exr32, geotiff). */
export const heightmapFilename = (state: ConfigState, outputFormat: string, unrealNaming: boolean, suffix: string): string => {
  const base = baseFilename(state);
  if (outputFormat === 'geotiff') {
    return `${base}_metres${suffix}.tif`;
  }
  if (outputFormat === 'exr16' || outputFormat === 'exr32') {
    return `${base}_${outputFormat === 'exr16' ? '16bit' : '32bit'}${suffix}.exr`;
  }
  return `${base}${unrealNaming ? '' : '_16bit'}${suffix}.png`;
};

/** Extension of a file name, lower case, without the dot. */
export const fileExtension = (filename: string): string => filename.split('.').pop()?.toLowerCase() ?? '';

/** Split `total` pixels into at most maxSegments runs of requestedStep (the last one shorter). */
export const buildSegments = (total: number, requestedStep: number, maxSegments: number) => {
  const segments: {start: number, size: number}[] = [];
  const step = Math.max(1, Math.floor(requestedStep));
  if (step <= 0 || total <= 0) {
    return segments;
  }
  let consumed = 0;
  let index = 0;
  while (consumed < total && index < Math.max(1, maxSegments)) {
    const remaining = total - consumed;
    const size = Math.min(step, remaining);
    segments.push({start: consumed, size});
    consumed += size;
    index++;
  }
  if (!segments.length) {
    segments.push({start: 0, size: total});
  }
  return segments;
};

/** Tiles of a streamed export (each fetched and processed on its own), row by row. */
export const tileSliceInfos = (width: number, height: number, config: TileExportConfig): TileSliceInfo[] => {
  const columnSegments = buildSegments(width, config.tileWidth, config.tilesX);
  const rowSegments = buildSegments(height, config.tileHeight, config.tilesY);
  const totalColumns = columnSegments.length || 1;
  const totalRows = rowSegments.length || 1;
  const slices: TileSliceInfo[] = [];
  rowSegments.forEach((rowSeg, rowIdx) => {
    columnSegments.forEach((colSeg, colIdx) => {
      slices.push({
        width: colSeg.size,
        height: rowSeg.size,
        startX: colSeg.start,
        startY: rowSeg.start,
        row: rowIdx + 1,
        column: colIdx + 1,
        totalRows,
        totalColumns
      });
    });
  });
  return slices;
};

/** Where each tile sits in the full image. Width/height are the unpadded sizes. */
export const tileLayout = (totalWidth: number, totalHeight: number, config: TileExportConfig): TileSliceInfo[] => {
  const layout: TileSliceInfo[] = [];
  const stepX = Math.max(1, Math.floor(config.tileWidth));
  const stepY = Math.max(1, Math.floor(config.tileHeight));
  for (let row = 0; row < config.tilesY; row++) {
    const startY = row * stepY;
    if (startY >= totalHeight) {
      break;
    }
    for (let column = 0; column < config.tilesX; column++) {
      const startX = column * stepX;
      if (startX >= totalWidth) {
        break;
      }
      layout.push({
        width: Math.min(stepX, totalWidth - startX),
        height: Math.min(stepY, totalHeight - startY),
        startX,
        startY,
        row: row + 1,
        column: column + 1,
        totalRows: config.tilesY,
        totalColumns: config.tilesX
      });
    }
  }
  return layout;
};

/** Copy one tile out of the full image, padded with zeros to the full tile size if asked. */
export const sliceTile = (output: Float32Array, totalWidth: number, tile: TileSliceInfo, config: TileExportConfig, pad: boolean): TileSlice => {
  const stepX = Math.max(1, Math.floor(config.tileWidth));
  const stepY = Math.max(1, Math.floor(config.tileHeight));
  const tileWidth = pad ? stepX : tile.width;
  const tileHeight = pad ? stepY : tile.height;
  const tileData = new Float32Array(tileWidth * tileHeight);
  for (let y = 0; y < tile.height; y++) {
    const srcStart = (tile.startY + y) * totalWidth + tile.startX;
    tileData.set(output.subarray(srcStart, srcStart + tile.width), y * tileWidth);
  }
  return {...tile, data: tileData, width: tileWidth, height: tileHeight};
};

/**
 * An export failure as an Error with a readable message. Tile loaders reject
 * with the tile ({x, y, z, ...}) rather than an Error.
 */
export const exportErrorFrom = (e: unknown): Error => {
  if (e instanceof Error) {
    return e;
  }
  const t = (e ?? {}) as {x?: unknown, y?: unknown, z?: unknown, message?: unknown, type?: unknown};
  if (typeof t.x === 'number' && typeof t.y === 'number' && typeof t.z === 'number') {
    return new Error(`Elevation tile x = ${t.x} y = ${t.y} (zoom ${t.z}) could not be loaded. Please try again.`);
  }
  if (typeof t.message === 'string' && t.message) {
    return new Error(t.message);
  }
  if (typeof e === 'string' && e) {
    return new Error(e);
  }
  return new Error(`The heightmap export failed${typeof t.type === 'string' ? ` (${t.type})` : ''}.`);
};
