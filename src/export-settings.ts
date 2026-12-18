/**
 * Everything the heightmap export reads from the settings, parsed once.
 *
 * The app's getters (getRotation, getTileExportConfig, ...) return fields of
 * this object, whether it was built from the form or from a set of values
 * (a share link, a CSV batch row). So the Generate button and the batch read
 * every setting the same way.
 *
 * Pure: no DOM, no jQuery, no app import, so Jest can load it.
 */
import {SETTINGS, SettingKey, SettingValues} from './url-state';
import {NormaliseMode} from './helpers';
import type {NormRange} from './processor';
import {DerivedMapOptions, NormalMapConvention, parseHeightBands} from './derived-maps';
import {decodeShape, normaliseAngle} from './area';
import {SeamlessOptions} from './seamless';
import {CarveOptions} from './carve';
import {PaintSettings, decodePaint} from './painter';
import {ScatterSet, decodeScatter} from './scatter';
import {LeafType, TreeSettings, defaultTreeSettings} from './trees';
import {OSM_LAYERS} from './osm-layers';

export type TileExportMode = 'off' | 'dimensions' | 'count';

export type TileExportConfig = {
  enabled: boolean;
  mode: TileExportMode;
  tileWidth: number;
  tileHeight: number;
  tilesX: number;
  tilesY: number;
};

/** The tiling inputs as entered; tileExportConfig() turns them into a layout for a size. */
export type TileSettings = {
  mode: TileExportMode;
  /** Requested tile size (mode "dimensions"); 0 when empty or not a number. */
  width: number;
  height: number;
  /** Requested tile counts (mode "count"); 0 when empty or not a number. */
  countX: number;
  countY: number;
};

export type ExportSettings = {
  latitude: number;
  longitude: number;
  /** NaN when empty, like parseInt. */
  outputZoom: number;
  width: number;
  height: number;
  /** Elevation source id as set; the app falls back to AWS for unknown ids. */
  elevationSource: string;
  mapType: string;
  /** png16, exr16, exr32 or geotiff. */
  outputFormat: string;
  geoTiff: boolean;
  /** Off for GeoTIFF, which always holds metres. */
  normaliseMode: NormaliseMode;
  /** Both ends of a manual range given (never for GeoTIFF). */
  manualNormRange: boolean;
  normRange: NormRange;
  tiles: TileSettings;
  tileZip: boolean;
  tilePad: boolean;
  tileUnrealNaming: boolean;
  waterLevel: number;
  flattenWater: boolean;
  derivedMaps: DerivedMapOptions;
  /** OpenStreetMap mask layers, in the order the app lists them. */
  osmLayers: string[];
  osmWeights: boolean;
  importScripts: boolean;
  /** Degrees clockwise, 0 to <360. */
  rotation: number;
  shape: [number, number][];
  seamless: SeamlessOptions;
  seaLevel: number;
  carve: CarveOptions;
  paint: PaintSettings;
  scatter: ScatterSet[];
  splines: string[];
  sunMap: boolean;
  /** The treemap checkbox; the app only makes trees on Earth. */
  treeMap: boolean;
  trees: TreeSettings;
  buildings: boolean;
};

/** Value of a setting, its default when missing (like a share link), undefined when it has none. */
const valueOf = (values: SettingValues, key: SettingKey): string | undefined => {
  const value = values[key] ?? SETTINGS[key].default;
  return value === null ? undefined : value;
};

/** Checkboxes are '1' when ticked. */
const isOn = (values: SettingValues, key: SettingKey): boolean => valueOf(values, key) === '1';

/** parseFloat, with a fallback for anything that isn't a finite number. */
const finiteOr = (raw: string | undefined, fallback: number): number => {
  const v = parseFloat(raw ?? '');
  return Number.isFinite(v) ? v : fallback;
};

/** Like the app's numeric inputs: parseFloat, 0 when not a number. */
const numericValue = (raw: string | undefined): number => {
  const v = parseFloat(raw ?? '');
  return isNaN(v) ? 0 : v;
};

export const exportSettingsFrom = (values: SettingValues): ExportSettings => {
  const get = (key: SettingKey) => valueOf(values, key);
  const outputFormat = get('outputformat') ?? 'png16';
  const geoTiff = outputFormat === 'geotiff';
  const normFrom = get('normfrom') ?? '';
  const normTo = get('normto') ?? '';
  const normRange: NormRange = {from: null, to: null};
  if (!geoTiff) {
    if (normFrom !== '') normRange.from = parseFloat(normFrom);
    if (normTo !== '') normRange.to = parseFloat(normTo);
  }
  const osmIds = (get('osmlayers') ?? '').split(',').filter(Boolean);
  const treeNum = (key: SettingKey, def: number) => {
    const v = parseFloat(get(key) ?? '');
    return Number.isFinite(v) && v > 0 ? v : def;
  };
  const leaf = (get('treeleaf') ?? defaultTreeSettings.leaf) as LeafType;
  return {
    latitude: parseFloat(get('latitude') ?? ''),
    longitude: parseFloat(get('longitude') ?? ''),
    outputZoom: parseInt(get('outputzoom') ?? ''),
    width: parseInt(get('width') ?? ''),
    height: parseInt(get('height') ?? ''),
    elevationSource: get('elevsource') ?? 'aws',
    mapType: get('maptype') ?? 'topo',
    outputFormat,
    geoTiff,
    // GeoTIFFs always hold real heights in metres
    normaliseMode: geoTiff ? NormaliseMode.Off : parseInt(get('normmode') || '0', 10) as NormaliseMode,
    manualNormRange: !geoTiff && normFrom !== '' && normTo !== '',
    normRange,
    tiles: {
      mode: (get('tilemode') || 'off') as TileExportMode,
      width: numericValue(get('tilewidth')),
      height: numericValue(get('tileheight')),
      countX: numericValue(get('tilecountx')),
      countY: numericValue(get('tilecounty')),
    },
    tileZip: isOn(values, 'tilezip'),
    tilePad: isOn(values, 'tilepad'),
    tileUnrealNaming: isOn(values, 'tileunrealname'),
    waterLevel: finiteOr(get('waterlevel'), 0),
    flattenWater: isOn(values, 'flattenwater'),
    derivedMaps: {
      normal: (get('normalmap') || 'off') as NormalMapConvention,
      slope: isOn(values, 'slopemap'),
      curvature: isOn(values, 'curvaturemap'),
      ao: isOn(values, 'aomap'),
      flow: isOn(values, 'flowmap'),
      aspect: isOn(values, 'aspectmap'),
      waterMask: isOn(values, 'watermask'),
      heightBands: parseHeightBands(get('heightbands') ?? ''),
    },
    osmLayers: OSM_LAYERS.map(layer => layer.id).filter(id => osmIds.includes(id)),
    osmWeights: isOn(values, 'osmweights'),
    importScripts: isOn(values, 'importscripts'),
    rotation: normaliseAngle(finiteOr(get('rotation'), 0)),
    shape: decodeShape(get('shape') ?? ''),
    seamless: {
      mode: (get('seammode') ?? 'off') as SeamlessOptions['mode'],
      period: (get('seamperiod') ?? 'texture') as SeamlessOptions['period'],
      overlap: finiteOr(get('seamoverlap'), 12) / 100,
    },
    seaLevel: finiteOr(get('sealevel'), 0),
    carve: {
      roads: isOn(values, 'carveroads'),
      railways: isOn(values, 'carverail'),
      rivers: isOn(values, 'carverivers'),
      lakes: isOn(values, 'carvelakes'),
      shoulder: Math.max(0, finiteOr(get('carveshoulder'), 8)),
      riverDepth: Math.max(0, finiteOr(get('carvedepth'), 1)),
    },
    paint: decodePaint(get('paint') ?? ''),
    scatter: decodeScatter(get('scatter') ?? ''),
    splines: (get('splines') ?? '').split(',').filter(Boolean),
    sunMap: isOn(values, 'sunmap'),
    treeMap: isOn(values, 'treemap'),
    trees: {
      minHeight: treeNum('treemin', defaultTreeSettings.minHeight),
      density: treeNum('treedensity', defaultTreeSettings.density),
      spacing: treeNum('treespacing', defaultTreeSettings.spacing),
      leaf: ['conifer', 'broadleaf', 'mixed'].includes(leaf) ? leaf : defaultTreeSettings.leaf,
      swiss: isOn(values, 'treeswiss'),
    },
    buildings: isOn(values, 'buildings'),
  };
};

/** How an export of totalWidth × totalHeight pixels is split into tiles. */
export const tileExportConfig = (tiles: TileSettings, totalWidth: number, totalHeight: number): TileExportConfig => {
  const mode = tiles.mode;
  const safeWidth = Math.max(1, Math.floor(isNaN(totalWidth) ? 0 : totalWidth));
  const safeHeight = Math.max(1, Math.floor(isNaN(totalHeight) ? 0 : totalHeight));
  const baseConfig: TileExportConfig = {
    enabled: false,
    mode,
    tileWidth: safeWidth,
    tileHeight: safeHeight,
    tilesX: 1,
    tilesY: 1,
  };
  if (mode === 'off') {
    return baseConfig;
  }
  if (mode === 'dimensions') {
    const requestedWidth = Math.max(1, tiles.width);
    const requestedHeight = Math.max(1, tiles.height);
    if (!requestedWidth || !requestedHeight) {
      return baseConfig;
    }
    const tilesX = Math.max(1, Math.ceil(safeWidth / requestedWidth));
    const tilesY = Math.max(1, Math.ceil(safeHeight / requestedHeight));
    return {
      enabled: true,
      mode,
      tileWidth: requestedWidth,
      tileHeight: requestedHeight,
      tilesX,
      tilesY,
    };
  }
  if (mode === 'count') {
    const countX = Math.max(1, tiles.countX);
    const countY = Math.max(1, tiles.countY);
    if (!countX || !countY) {
      return baseConfig;
    }
    const tileWidth = Math.max(1, Math.ceil(safeWidth / countX));
    const tileHeight = Math.max(1, Math.ceil(safeHeight / countY));
    return {
      enabled: true,
      mode,
      tileWidth,
      tileHeight,
      tilesX: countX,
      tilesY: countY,
    };
  }
  return baseConfig;
};
