/**
 * Small CSV reader for the batch mode.
 *
 * Why our own parser and not a library (e.g. Papa Parse): the format we need
 * is small and fixed (RFC 4180 quotes, ';' or ',' delimiter, '#' comment
 * lines, source line numbers for every row), the decimal comma has to be
 * handled per column by the validator anyway, and ~100 lines of tested code
 * keep the static app free of another runtime dependency and its bundle size.
 *
 * Pure module: no DOM, no app imports.
 */

export type CsvDelimiter = ';' | ',';

export interface CsvMessage {
  /** 1-based line in the file, or null for the whole file. */
  line: number | null;
  message: string;
}

export interface CsvRow {
  /** 1-based line in the file where the row starts. */
  line: number;
  /** Raw cells in column order (not trimmed). */
  values: string[];
  /** Cells by header name; the first column wins when a name repeats. Missing cells are "". */
  cells: Record<string, string>;
}

export interface CsvParseResult {
  delimiter: CsvDelimiter;
  /** Header names, trimmed and lower case, in file order (duplicates kept). */
  header: string[];
  /** Line of the header, or 0 when the file has no header. */
  headerLine: number;
  rows: CsvRow[];
  warnings: CsvMessage[];
}

type RawRecord = {line: number; cells: string[]};

const isNewline = (ch: string) => ch === '\n' || ch === '\r';

/** Split text into records. Comment lines ('#' at the start of a record) are skipped. */
const readRecords = (text: string, delimiter: string, warnings: CsvMessage[]): RawRecord[] => {
  const records: RawRecord[] = [];
  const n = text.length;
  let i = 0;
  let line = 1;
  // Consume one line break (\r\n, \n or \r) at i
  const skipNewline = () => {
    if (text[i] === '\r' && text[i + 1] === '\n') i++;
    i++;
    line++;
  };
  while (i < n) {
    const start = line;
    if (text[i] === '#') {
      while (i < n && !isNewline(text[i])) i++;
      if (i < n) skipNewline();
      continue;
    }
    const cells: string[] = [];
    let cell = '';
    let atCellStart = true;
    let ended = false;
    while (!ended) {
      if (atCellStart) {
        // Allow blanks before an opening quote
        let j = i;
        while (text[j] === ' ' || text[j] === '\t') j++;
        if (text[j] === '"') {
          i = j + 1;
          let closed = false;
          while (i < n) {
            const ch = text[i];
            if (ch === '"') {
              if (text[i + 1] === '"') { cell += '"'; i += 2; continue; }
              i++; closed = true; break;
            }
            if (isNewline(ch)) { cell += '\n'; skipNewline(); continue; }
            cell += ch; i++;
          }
          if (!closed) warnings.push({line: start, message: 'Anführungszeichen nicht geschlossen (bis zum Dateiende gelesen)'});
        }
        atCellStart = false;
      }
      if (i >= n) { cells.push(cell); ended = true; break; }
      const ch = text[i];
      if (ch === delimiter) { cells.push(cell); cell = ''; atCellStart = true; i++; continue; }
      if (isNewline(ch)) { cells.push(cell); skipNewline(); ended = true; break; }
      cell += ch; i++;
    }
    // Blank lines and lines of empty cells (";;;" from Excel) are skipped
    if (cells.some(c => c.trim() !== '')) records.push({line: start, cells});
  }
  return records;
};

/** Delimiter from the first non-comment, non-blank line: ';' or ',' outside quotes, whichever is more frequent. */
export const detectDelimiter = (text: string): CsvDelimiter => {
  const lines = text.split(/\r\n|\n|\r/);
  for (const l of lines) {
    if (l.trim() === '' || l.charAt(0) === '#') continue;
    let semi = 0, comma = 0, quoted = false;
    for (const ch of l) {
      if (ch === '"') quoted = !quoted;
      else if (!quoted && ch === ';') semi++;
      else if (!quoted && ch === ',') comma++;
    }
    return semi >= comma && semi > 0 ? ';' : ',';
  }
  return ';';
};

/** Parse CSV text (UTF-8 string, with or without BOM). */
export const parseCsv = (input: string): CsvParseResult => {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const warnings: CsvMessage[] = [];
  const delimiter = detectDelimiter(text);
  const records = readRecords(text, delimiter, warnings);
  if (!records.length) {
    return {delimiter, header: [], headerLine: 0, rows: [], warnings};
  }
  const [head, ...body] = records;
  const header = head.cells.map(h => h.trim().toLowerCase());
  const rows: CsvRow[] = body.map(rec => {
    if (rec.cells.length > header.length && rec.cells.slice(header.length).some(c => c.trim() !== '')) {
      warnings.push({line: rec.line, message: `Zeile hat ${rec.cells.length} Zellen, die Kopfzeile nur ${header.length}; überzählige Zellen werden ignoriert`});
    }
    const cells: Record<string, string> = {};
    header.forEach((name, idx) => {
      if (!Object.prototype.hasOwnProperty.call(cells, name)) cells[name] = rec.cells[idx] ?? '';
    });
    return {line: rec.line, values: rec.cells, cells};
  });
  warnings.sort((a, b) => (a.line ?? 0) - (b.line ?? 0));
  return {delimiter, header, headerLine: head.line, rows, warnings};
};
