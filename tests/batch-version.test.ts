import * as fs from 'fs';
import * as path from 'path';
import {BATCH_VERSION} from '../src/batch/version';

describe('batch version', () => {
  test('BATCH_VERSION matches VERSION.txt', () => {
    const onDisk = fs.readFileSync(path.join(__dirname, '..', 'VERSION.txt'), 'utf8').trim();
    expect(BATCH_VERSION).toBe(onDisk);
  });

  test('CHANGELOG.md has an entry for the current version', () => {
    const changelog = fs.readFileSync(path.join(__dirname, '..', 'CHANGELOG.md'), 'utf8');
    expect(changelog).toContain(`## ${BATCH_VERSION}`);
  });
});
