import * as fs from 'fs';
import * as path from 'path';
import {detectDelimiter, parseCsv} from '../src/batch/csv';

const beispiel = fs.readFileSync(path.join(__dirname, 'resources', 'batch', 'beispiel.csv'), 'utf8');

describe('batch CSV parser', () => {
  test('reads beispiel.csv with ";" and keeps file line numbers', () => {
    const r = parseCsv(beispiel);
    expect(r.delimiter).toBe(';');
    expect(r.header).toEqual(['name', 'lat', 'lng', 'oz', 'w', 'h', 'dem', 'fmt', 'norm', 'nfrom', 'nto', 'rot']);
    expect(r.headerLine).toBe(1);
    expect(r.rows.map(row => row.line)).toEqual([2, 3, 4]);
    expect(r.rows[2].cells).toMatchObject({name: 'alpen_zugspitze_2k', lat: '47.4211', nfrom: '500', nto: '3000', rot: '15'});
    expect(r.rows[0].cells.nfrom).toBe('');
    expect(r.warnings).toEqual([]);
  });

  test('detects "," and ";" from the header, ignoring quoted delimiters', () => {
    expect(detectDelimiter('name,lat,lng\na,1,2')).toBe(',');
    expect(detectDelimiter('name;lat;lng\na;1,5;2,5')).toBe(';');
    expect(detectDelimiter('"a;b",lat,lng\n')).toBe(',');
    expect(detectDelimiter('# kommentar; mit; semikolons\nname,lat\n')).toBe(',');
    const r = parseCsv('name,lat,lng\nx,1.5,2\n');
    expect(r.delimiter).toBe(',');
    expect(r.rows[0].cells).toEqual({name: 'x', lat: '1.5', lng: '2'});
  });

  test('keeps decimal commas as written (conversion is per column in the validator)', () => {
    const r = parseCsv('name;lat;lng\nx;47,4211;10,9853\n');
    expect(r.rows[0].cells.lat).toBe('47,4211');
    expect(r.rows[0].cells.lng).toBe('10,9853');
  });

  test('strips a UTF-8 BOM and trims and lower-cases header names', () => {
    const r = parseCsv('﻿ Name ;LAT; Lng\nä;1;2');
    expect(r.header).toEqual(['name', 'lat', 'lng']);
    expect(r.rows[0].cells.name).toBe('ä');
  });

  test('skips comment lines and blank lines, before and after the header, with correct line numbers', () => {
    const text = '# Kommentar\n\nname;lat\n# noch einer;mit;Trennzeichen\na;1\n\n;;\n  \nb;2\n';
    const r = parseCsv(text);
    expect(r.headerLine).toBe(3);
    expect(r.rows.map(row => [row.line, row.cells.name])).toEqual([[5, 'a'], [9, 'b']]);
  });

  test('empty cells stay empty and missing trailing cells become ""', () => {
    const r = parseCsv('name;lat;lng;oz\na;;2\n');
    expect(r.rows[0].cells).toEqual({name: 'a', lat: '', lng: '2', oz: ''});
    expect(r.rows[0].values).toEqual(['a', '', '2']);
  });

  test('handles RFC 4180 quotes: doubled quotes, delimiters and line breaks inside cells', () => {
    const text = 'name;shape;note\n"a ""b""";"47.1,10.1;47.2,10.2;47.3,10.1";"zwei\r\nZeilen"\nc;;"x;y"\n';
    const r = parseCsv(text);
    expect(r.rows).toHaveLength(2);
    expect(r.rows[0].cells.name).toBe('a "b"');
    expect(r.rows[0].cells.shape).toBe('47.1,10.1;47.2,10.2;47.3,10.1');
    expect(r.rows[0].cells.note).toBe('zwei\nZeilen');
    // The second row starts after the line break inside the quoted cell
    expect(r.rows[1].line).toBe(4);
    expect(r.rows[1].cells.note).toBe('x;y');
  });

  test('accepts CRLF, LF and lone CR line ends alike', () => {
    for (const nl of ['\r\n', '\n', '\r']) {
      const r = parseCsv(['name;lat', 'a;1', '# c', 'b;2', ''].join(nl));
      expect(r.rows.map(row => [row.line, row.cells.name, row.cells.lat])).toEqual([[2, 'a', '1'], [4, 'b', '2']]);
    }
  });

  test('allows blanks before an opening quote', () => {
    const r = parseCsv('name;shape\na; "1,2;3,4"\n');
    expect(r.rows[0].cells.shape).toBe('1,2;3,4');
  });

  test('warns about extra cells and unclosed quotes, with their line', () => {
    const r = parseCsv('name;lat\na;1;zuviel\nb;"offen\n');
    expect(r.warnings).toEqual([
      {line: 2, message: expect.stringContaining('überzählige')},
      {line: 3, message: expect.stringContaining('Anführungszeichen')},
    ]);
    expect(r.rows[1].cells.lat).toBe('offen\n');
  });

  test('keeps duplicate header names (first column wins in cells)', () => {
    const r = parseCsv('name;lat;lat\na;1;2\n');
    expect(r.header).toEqual(['name', 'lat', 'lat']);
    expect(r.rows[0].cells.lat).toBe('1');
    expect(r.rows[0].values).toEqual(['a', '1', '2']);
  });

  test('an empty file gives no header and no rows', () => {
    expect(parseCsv('')).toMatchObject({header: [], rows: [], headerLine: 0});
    expect(parseCsv('﻿# nur Kommentar\n\n')).toMatchObject({header: [], rows: []});
  });
});
