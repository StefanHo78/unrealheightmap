/**
 * CSV row -> SettingValues -> editor hash, and the template CSV.
 *
 * There is exactly one interpretation of the parameters: the row's URL
 * parameters are written into a hash and read back with parseHash() from
 * url-state.ts (which e.g. turns norm=smart into the internal '3'), missing
 * keys get SETTINGS defaults (like App.insertValuesFromUrlHash), the schema's
 * forcedDefaults go on top (also through parseHash), and z is copied from oz.
 * Finally the values pass once through buildHash/parseHash so they equal what
 * "Im Editor öffnen" loads (e.g. lat/lng rounded to 5 decimals).
 *
 * Pure module: no DOM, no app imports.
 */
import {SETTINGS, SettingKey, SettingValues, buildHash, parseHash} from '../url-state';
import {DERIVED_PARAMS, FORCED_DEFAULTS, SCHEMA_COLUMNS} from './schema';

const SETTING_KEYS = Object.keys(SETTINGS) as SettingKey[];

const PARAM_TO_KEY: Record<string, SettingKey> = (() => {
  const out: Record<string, SettingKey> = {};
  for (const key of SETTING_KEYS) out[SETTINGS[key].param] = key;
  return out;
})();

/** Setting key for a URL parameter (e.g. "oz" -> "outputzoom"), or undefined. */
export const keyForParam = (param: string): SettingKey | undefined => PARAM_TO_KEY[param];

/** Hash ("#a=1&b=2") for URL parameters, read by parseHash like a shared link. */
export const paramsToHash = (params: Record<string, string>): string => {
  const search = new URLSearchParams();
  for (const param of Object.keys(params)) search.set(param, params[param]);
  return '#' + search.toString();
};

/** Missing keys get their SETTINGS default, as App.insertValuesFromUrlHash does. */
export const fillDefaults = (values: SettingValues): SettingValues => {
  const out: SettingValues = {};
  for (const key of SETTING_KEYS) {
    const value = values[key] ?? SETTINGS[key].default;
    if (value !== null && value !== undefined) out[key] = value;
  }
  return out;
};

/** forcedDefaults of the schema as SettingValues (internal notation). */
export const forcedSettingValues = (): SettingValues => parseHash(paramsToHash(FORCED_DEFAULTS));

/**
 * Complete SettingValues (all keys) for one row.
 * `params` holds URL parameters of schema columns only, already validated and
 * normalised (empty cells left out so their default applies).
 */
export const paramsToSettingValues = (params: Record<string, string>): SettingValues => {
  const fromRow = parseHash(paramsToHash(params));
  const values: SettingValues = {...fillDefaults(fromRow), ...forcedSettingValues()};
  for (const target of Object.keys(DERIVED_PARAMS)) {
    const targetKey = keyForParam(target);
    const sourceKey = keyForParam(DERIVED_PARAMS[target]);
    if (targetKey && sourceKey && values[sourceKey] !== undefined) values[targetKey] = values[sourceKey];
  }
  // Canonical form: exactly what the editor reads from the hash of these values
  return fillDefaults(parseHash(buildHash(values)));
};

/** Hash (with "#") that opens these values in the normal editor. */
export const buildEditorHash = (values: SettingValues): string => buildHash(values);

/** Editor URL: base (e.g. "index.html" or location without hash) plus the hash. */
export const buildEditorUrl = (values: SettingValues, base = ''): string => base.replace(/#.*$/, '') + buildEditorHash(values);

/** Example row of the template (Grand Canyon from tests/resources/batch/beispiel.csv). */
const TEMPLATE_EXAMPLE: Record<string, string> = {
  name: 'grand_canyon_8k',
  lat: '36.18112',
  lng: '-112.021',
  oz: '14',
  w: '8129',
  h: '8129',
};

const quoteCell = (value: string, delimiter: string): string =>
  /["\r\n]/.test(value) || value.indexOf(delimiter) >= 0 ? `"${value.replace(/"/g, '""')}"` : value;

/**
 * Template CSV for download: every schema column, ';' as delimiter, one example
 * row with decimal commas (German Excel), optional columns filled with their
 * defaults, CRLF line ends and a UTF-8 BOM so Excel detects the encoding.
 */
export const buildTemplateCsv = (): string => {
  const delimiter = ';';
  const header = SCHEMA_COLUMNS.map(c => c.column);
  const example = SCHEMA_COLUMNS.map(c => {
    let value = TEMPLATE_EXAMPLE[c.column] ?? c.default ?? '';
    if (c.type === 'number') value = value.replace('.', ',');
    return quoteCell(value, delimiter);
  });
  return '﻿' + header.join(delimiter) + '\r\n' + example.join(delimiter) + '\r\n';
};
