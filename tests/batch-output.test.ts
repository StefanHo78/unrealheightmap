import JSZip from 'jszip';
import {
  BatchDirectoryHandle, BatchFileHandle, BatchWritableStream, DirectoryOutput, DownloadEnv, DownloadsOutput,
  DOWNLOADS_HINT, GIB, ZipOutput, downloadBlob, estimateHeightmapBytes, pickOutputDirectory, splitOutputPath,
  supportsDirectoryPicker, zipFilenameFor, zipSizeWarning,
} from '../src/batch/output';

/* ---------------- fake File System Access API ---------------- */

class FakeWritable implements BatchWritableStream {
  chunks: Blob[] = [];
  aborted = false;
  constructor(private file: FakeFile) {}
  async write(data: Blob) {
    if (this.file.failWrites) {
      throw new Error('QuotaExceededError');
    }
    this.chunks.push(data);
  }
  async close() {
    this.file.content = await new Blob(this.chunks).text();
    this.file.closed++;
  }
  async abort() {
    this.aborted = true;
  }
}

class FakeFile implements BatchFileHandle {
  content: string | null = null;
  closed = 0;
  failWrites = false;
  last?: FakeWritable;
  async createWritable() {
    this.last = new FakeWritable(this);
    return this.last;
  }
}

class FakeDir implements BatchDirectoryHandle {
  dirs = new Map<string, FakeDir>();
  files = new Map<string, FakeFile>();
  getDirCalls = 0;
  constructor(public name: string) {}
  async getDirectoryHandle(name: string, options?: {create?: boolean}) {
    this.getDirCalls++;
    let dir = this.dirs.get(name);
    if (!dir) {
      if (!options?.create) throw new Error('NotFoundError');
      dir = new FakeDir(name);
      this.dirs.set(name, dir);
    }
    return dir;
  }
  async getFileHandle(name: string, options?: {create?: boolean}) {
    let file = this.files.get(name);
    if (!file) {
      if (!options?.create) throw new Error('NotFoundError');
      file = new FakeFile();
      this.files.set(name, file);
    }
    return file;
  }
}

describe('splitOutputPath', () => {
  test('splits and rejects unsafe segments', () => {
    expect(splitOutputPath('a/b.png')).toEqual(['a', 'b.png']);
    for (const bad of ['', '/a.png', 'a//b.png', '../a.png', 'a/./b.png', 'a\\b.png']) {
      expect(() => splitOutputPath(bad)).toThrow('Ungültiger Dateipfad');
    }
  });
});

describe('directory output', () => {
  test('writes files and creates subfolders once', async () => {
    const root = new FakeDir('ziel');
    const out = new DirectoryOutput(root);
    expect(out.kind).toBe('directory');
    await out.write('single.png', new Blob(['eins']));
    await out.write('Alpen/Alpen_tile_00_00.png', new Blob(['k1']));
    await out.write('Alpen/Alpen_tile_00_01.png', new Blob(['k2']));
    await out.write('Alpen/Alpen_tile_00_01.pgw', new Blob(['g']));
    await out.finish();

    expect(root.files.get('single.png')!.content).toBe('eins');
    const alpen = root.dirs.get('Alpen')!;
    expect(Array.from(alpen.files.keys())).toEqual(['Alpen_tile_00_00.png', 'Alpen_tile_00_01.png', 'Alpen_tile_00_01.pgw']);
    expect(alpen.files.get('Alpen_tile_00_01.png')!.content).toBe('k2');
    expect(alpen.files.get('Alpen_tile_00_01.png')!.closed).toBe(1);
    expect(root.getDirCalls).toBe(1);
    expect(out.filesWritten).toBe(4);
    expect(out.bytesWritten).toBe(4 + 2 + 2 + 1);
  });

  test('nested folders', async () => {
    const root = new FakeDir('ziel');
    await new DirectoryOutput(root).write('a/b/c.tif', new Blob(['x']));
    expect(root.dirs.get('a')!.dirs.get('b')!.files.get('c.tif')!.content).toBe('x');
  });

  test('overwrites an existing file', async () => {
    const root = new FakeDir('ziel');
    const out = new DirectoryOutput(root);
    await out.write('x.png', new Blob(['alt']));
    await out.write('x.png', new Blob(['neu']));
    expect(root.files.get('x.png')!.content).toBe('neu');
  });

  test('a failing write aborts the stream and rejects', async () => {
    const root = new FakeDir('ziel');
    const file = new FakeFile();
    file.failWrites = true;
    root.files.set('x.png', file);
    const out = new DirectoryOutput(root);
    await expect(out.write('x.png', new Blob(['x']))).rejects.toThrow('QuotaExceededError');
    expect(file.last!.aborted).toBe(true);
    expect(out.filesWritten).toBe(0);
  });

  test('a failed folder is retried on the next write', async () => {
    const root = new FakeDir('ziel');
    const original = root.getDirectoryHandle.bind(root);
    let fail = true;
    root.getDirectoryHandle = async (name, options) => {
      if (fail) { fail = false; throw new Error('kurz weg'); }
      return original(name, options);
    };
    const out = new DirectoryOutput(root);
    await expect(out.write('a/x.png', new Blob(['1']))).rejects.toThrow('kurz weg');
    await out.write('a/x.png', new Blob(['2']));
    expect(root.dirs.get('a')!.files.get('x.png')!.content).toBe('2');
  });
});

describe('directory picker', () => {
  test('supportsDirectoryPicker looks for the function', () => {
    expect(supportsDirectoryPicker({})).toBe(false);
    expect(supportsDirectoryPicker({showDirectoryPicker: async () => new FakeDir('x')})).toBe(true);
    // Node has no window: no picker.
    expect(supportsDirectoryPicker()).toBe(false);
  });

  test('pickOutputDirectory asks for readwrite and returns null on cancel', async () => {
    const dir = new FakeDir('x');
    const picker = jest.fn(async () => dir);
    expect(await pickOutputDirectory({showDirectoryPicker: picker})).toBe(dir);
    expect(picker).toHaveBeenCalledWith(expect.objectContaining({mode: 'readwrite'}));

    const abort = Object.assign(new Error('The user aborted a request.'), {name: 'AbortError'});
    expect(await pickOutputDirectory({showDirectoryPicker: async () => { throw abort; }})).toBeNull();
    await expect(pickOutputDirectory({showDirectoryPicker: async () => { throw new Error('SecurityError'); }})).rejects.toThrow('SecurityError');
    await expect(pickOutputDirectory({})).rejects.toThrow('ZIP oder einzelne Downloads');
  });
});

/* ---------------- ZIP ---------------- */

describe('zip output', () => {
  test('file name from the start time (local time)', () => {
    expect(zipFilenameFor(new Date(2026, 11, 18, 9, 5))).toBe('heightmaps-batch-2026-12-18_09-05.zip');
    expect(zipFilenameFor(new Date(2027, 0, 2, 23, 59))).toBe('heightmaps-batch-2027-01-02_23-59.zip');
  });

  test('collects files with folders and downloads one stored ZIP', async () => {
    const downloads: {blob: Blob, name: string}[] = [];
    const out = new ZipOutput({startedAt: new Date(2026, 11, 18, 14, 7), download: (blob, name) => downloads.push({blob, name})});
    expect(out.kind).toBe('zip');
    const big = 'a'.repeat(5000);
    await out.write('einzeln.png', new Blob([big]));
    await out.write('Alpen/Alpen_tile_00_00.png', new Blob(['k1']));
    await out.write('Alpen/Alpen_tile_00_00.pgw', new Blob(['g1']));
    await out.write('batch-report.csv', new Blob(['﻿name;status']));
    expect(downloads).toEqual([]);
    await out.finish();

    expect(downloads.length).toBe(1);
    expect(downloads[0].name).toBe('heightmaps-batch-2026-12-18_14-07.zip');
    // STORE: the archive is not smaller than its (very compressible) content.
    expect(downloads[0].blob.size).toBeGreaterThan(5000);

    const zip = await JSZip.loadAsync(await downloads[0].blob.arrayBuffer());
    const names = Object.keys(zip.files).filter(n => !zip.files[n].dir).sort();
    expect(names).toEqual(['Alpen/Alpen_tile_00_00.pgw', 'Alpen/Alpen_tile_00_00.png', 'batch-report.csv', 'einzeln.png']);
    expect(await zip.file('Alpen/Alpen_tile_00_00.png')!.async('string')).toBe('k1');
    expect(await zip.file('einzeln.png')!.async('string')).toBe(big);
    expect(out.filesWritten).toBe(4);
  });

  test('finish is idempotent and later writes are refused', async () => {
    const download = jest.fn();
    const out = new ZipOutput({download});
    await out.write('a.png', new Blob(['x']));
    await out.finish();
    await out.finish();
    expect(download).toHaveBeenCalledTimes(1);
    await expect(out.write('b.png', new Blob(['y']))).rejects.toThrow('bereits abgeschlossen');
  });

  test('DEFLATE can be chosen', async () => {
    const out = new ZipOutput({compression: 'DEFLATE', download: () => undefined});
    await out.write('a.exr', new Blob(['a'.repeat(5000)]));
    expect((await out.generate()).size).toBeLessThan(1000);
  });

  test('size warning thresholds', () => {
    expect(zipSizeWarning(0)).toEqual({level: 'none', message: ''});
    expect(zipSizeWarning(GIB - 1).level).toBe('none');
    const warn = zipSizeWarning(1.5 * GIB);
    expect(warn.level).toBe('warn');
    expect(warn.message).toContain('Die ZIP-Datei wird sehr groß (etwa 1,5 GB)');
    const critical = zipSizeWarning(2 * GIB);
    expect(critical.level).toBe('critical');
    expect(critical.message).toContain('2,0 GB');
    expect(critical.message).toContain('Ordner-Modus');
  });

  test('size estimate per format', () => {
    expect(estimateHeightmapBytes(100, 100, 'png16')).toBe(100 * 100 * 2 + 4096);
    expect(estimateHeightmapBytes(100, 100, 'exr16')).toBe(100 * 100 * 2 + 4096);
    expect(estimateHeightmapBytes(100, 100, 'exr32')).toBe(100 * 100 * 4 + 4096);
    expect(estimateHeightmapBytes(100, 100, 'geotiff')).toBe(100 * 100 * 4 + 4096);
    // 8129 x 8129 32-bit is about 252 MiB: nine of them pass the 2 GiB line, eight do not.
    expect(zipSizeWarning(8 * estimateHeightmapBytes(8129, 8129, 'exr32')).level).toBe('warn');
    expect(zipSizeWarning(9 * estimateHeightmapBytes(8129, 8129, 'exr32')).level).toBe('critical');
  });
});

/* ---------------- single downloads ---------------- */

const fakeEnv = () => {
  const timers: {fn: () => void, ms: number}[] = [];
  const links: {href: string, download: string, events: unknown[]}[] = [];
  const body: unknown[] = [];
  const revoked: string[] = [];
  let counter = 0;
  const env: DownloadEnv = {
    document: {
      createElement: () => {
        const link = {href: '', download: '', events: [] as unknown[], dispatchEvent(e: unknown) { this.events.push(e); return true; }};
        links.push(link);
        return link;
      },
      body: {
        appendChild: node => { body.push(node); return node; },
        removeChild: node => { body.splice(body.indexOf(node), 1); return node; },
      },
    },
    createObjectURL: () => `blob:fake/${++counter}`,
    revokeObjectURL: url => { revoked.push(url); },
    setTimeout: (fn, ms) => { timers.push({fn, ms}); return timers.length; },
    createClickEvent: () => ({type: 'click'}),
  };
  return {env, timers, links, body, revoked};
};

describe('download helper', () => {
  test('clicks a temporary link and revokes the URL later', () => {
    const {env, timers, links, body, revoked} = fakeEnv();
    downloadBlob(new Blob(['x']), 'a.png', env, 1234);
    expect(links).toHaveLength(1);
    expect(links[0]).toMatchObject({href: 'blob:fake/1', download: 'a.png'});
    expect(links[0].events).toEqual([{type: 'click'}]);
    expect(body).toEqual([]);
    expect(revoked).toEqual([]);
    expect(timers.map(t => t.ms)).toEqual([1234]);
    timers[0].fn();
    expect(revoked).toEqual(['blob:fake/1']);
  });

  test('default revoke delay is 30 s', () => {
    const {env, timers} = fakeEnv();
    downloadBlob(new Blob(['x']), 'a.png', env);
    expect(timers[0].ms).toBe(30000);
  });
});

describe('downloads output', () => {
  test('one download per file, flat names, pause between files', async () => {
    const {env, links, timers} = fakeEnv();
    const log: string[] = [];
    const out = new DownloadsOutput({
      download: (blob, name) => { log.push(`download ${name}`); downloadBlob(blob, name, env); },
      sleep: async ms => { log.push(`sleep ${ms}`); },
    });
    expect(out.kind).toBe('downloads');
    await out.write('a.png', new Blob(['1']));
    await out.write('Alpen/Alpen_tile_00_00.png', new Blob(['22']));
    await out.write('batch-report.csv', new Blob(['333']));
    await out.finish();
    expect(log).toEqual(['download a.png', 'sleep 400', 'download Alpen_tile_00_00.png', 'sleep 400', 'download batch-report.csv']);
    expect(links.map(l => l.download)).toEqual(['a.png', 'Alpen_tile_00_00.png', 'batch-report.csv']);
    expect(timers).toHaveLength(3);
    expect(out.filesWritten).toBe(3);
    expect(out.bytesWritten).toBe(6);
  });

  test('pause is configurable and can be switched off', async () => {
    const sleeps: number[] = [];
    const out = new DownloadsOutput({download: () => undefined, pauseMs: 1000, sleep: async ms => { sleeps.push(ms); }});
    await out.write('a.png', new Blob(['1']));
    await out.write('b.png', new Blob(['1']));
    expect(sleeps).toEqual([1000]);
    const none = new DownloadsOutput({download: () => undefined, pauseMs: 0, sleep: async ms => { sleeps.push(ms); }});
    await none.write('a.png', new Blob(['1']));
    await none.write('b.png', new Blob(['1']));
    expect(sleeps).toEqual([1000]);
  });

  test('the real pause waits (fake timers)', async () => {
    jest.useFakeTimers();
    try {
      const download = jest.fn();
      const out = new DownloadsOutput({download});
      await out.write('a.png', new Blob(['1']));
      const second = out.write('b.png', new Blob(['1']));
      await Promise.resolve();
      expect(download).toHaveBeenCalledTimes(1);
      await jest.advanceTimersByTimeAsync(399);
      expect(download).toHaveBeenCalledTimes(1);
      await jest.advanceTimersByTimeAsync(1);
      await second;
      expect(download).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });

  test('hint text tells the user to allow multiple downloads', () => {
    expect(DOWNLOADS_HINT).toContain('mehrere Dateien');
  });
});
