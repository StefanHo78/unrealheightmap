/**
 * Typed access to the CSV batch schema (src/batch/csv-schema.json).
 *
 * The JSON file is the single source: it is imported directly
 * (tsconfig "resolveJsonModule"; webpack and ts-jest read JSON natively) and
 * only given types here. tests/batch-schema.test.ts checks it against SETTINGS
 * and PARAM_META, which stay authoritative for parameters, limits and enums.
 */
import schemaJson from './csv-schema.json';

export type ColumnType = 'string' | 'number' | 'integer' | 'boolean' | 'enum';

export interface SchemaColumn {
  /** CSV header name (lower case). */
  column: string;
  /** URL parameter the column maps to; null for columns used only by the batch (name). */
  urlParam: string | null;
  type: ColumnType;
  required?: boolean;
  /** Default in URL notation (e.g. norm "smart"); used when the cell is empty. */
  default?: string;
  values?: string[];
  min?: number;
  max?: number;
  /** oz only: highest output zoom per elevation source. */
  maxBySource?: Record<string, number>;
  /** fmt only: file extension per format. */
  extensions?: Record<string, string>;
  description: string;
}

export interface BatchSchema {
  version: string;
  csv: Record<string, string | boolean>;
  columns: SchemaColumn[];
  /** URL parameter -> value, forced for every row. Keys starting with "$" are comments. */
  forcedDefaults: Record<string, string>;
  /** URL parameter -> URL parameter it is copied from (z <- oz). Keys starting with "$" are comments. */
  derived: Record<string, string>;
}

export const BATCH_SCHEMA = schemaJson as unknown as BatchSchema;

const withoutComments = (obj: Record<string, string>): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const key of Object.keys(obj)) {
    if (key.charAt(0) !== '$') out[key] = obj[key];
  }
  return out;
};

export const SCHEMA_COLUMNS: SchemaColumn[] = BATCH_SCHEMA.columns;

export const COLUMN_BY_NAME: Record<string, SchemaColumn> = (() => {
  const out: Record<string, SchemaColumn> = {};
  for (const col of SCHEMA_COLUMNS) out[col.column] = col;
  return out;
})();

export const REQUIRED_COLUMNS: string[] = SCHEMA_COLUMNS.filter(c => c.required).map(c => c.column);

/** Forced URL parameters, without "$comment". */
export const FORCED_DEFAULTS: Record<string, string> = withoutComments(BATCH_SCHEMA.forcedDefaults);

/** Derived URL parameters (target -> source), without "$comment". */
export const DERIVED_PARAMS: Record<string, string> = withoutComments(BATCH_SCHEMA.derived);

/** Highest output zoom per elevation source allowed in the batch. */
export const MAX_ZOOM_BY_SOURCE: Record<string, number> = COLUMN_BY_NAME.oz.maxBySource || {};

/** File extension (without dot) per output format. */
export const FORMAT_EXTENSIONS: Record<string, string> = COLUMN_BY_NAME.fmt.extensions || {};

export const SCHEMA_VERSION: string = BATCH_SCHEMA.version;
