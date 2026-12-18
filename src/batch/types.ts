/**
 * Contract between the heightmap export pipeline (src/heightmap-export.ts,
 * used by both the Generate button and the CSV batch) and the batch code.
 *
 * Kept free of DOM and app imports so Jest can load it.
 */
import type {SettingValues} from '../url-state';

export type HeightmapFileKind = 'heightmap' | 'georef';

export interface HeightmapTileInfo {
  /** 1-based row and column of the tile, as in the app's TileSliceInfo. */
  row: number;
  column: number;
  totalRows: number;
  totalColumns: number;
}

/** One file produced by the pipeline, handed to the sink as soon as it is encoded. */
export interface HeightmapFile {
  /** Name the app uses for a manual export, e.g. "36_181_-112_021_14_8129_8129_16bit.png". */
  filename: string;
  /** Extension without the dot: png, exr, tif (heightmaps); pgw, wld, prj (georeferencing). */
  extension: string;
  kind: HeightmapFileKind;
  /** Tile suffix the app uses ("_tile_00_01", or "_x01_y00" with Unreal naming); "" for a single file. */
  tileSuffix: string;
  tile?: HeightmapTileInfo;
  /** For georef files: the heightmap file they describe. */
  heightmapFilename?: string;
  data: Blob;
}

export interface HeightmapRunSummary {
  /** Number of files handed to the sink. */
  files: number;
  /** Sum of their sizes in bytes. */
  bytes: number;
  /** Final pixel size of the whole export (before tiling). */
  width: number;
  height: number;
  /** Height range of the data in metres before normalisation. */
  minHeight: number;
  maxHeight: number;
}

/**
 * Receives each file once. The pipeline awaits it before going on, so a sink
 * that writes to disk keeps memory flat. The sink must not keep the Blob.
 */
export type HeightmapFileSink = (file: HeightmapFile) => Promise<void>;

/**
 * Runs one export from a complete set of settings (the same SettingValues the
 * URL hash and readSettings() use). Rejects on failure.
 */
export type HeightmapPipeline = (values: SettingValues, sink: HeightmapFileSink) => Promise<HeightmapRunSummary>;
