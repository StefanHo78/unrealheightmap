import * as fs from 'fs';
import * as path from 'path';
import {footerNoticeHtml, navbarNoticeHtml, noticeLanguage, ORIGINAL_SITE, FORK_REPO} from '../src/fork-notice';

const root = path.join(__dirname, '..');
const PAGES = ['index', 'instructions', 'guides', 'guide-unreal', 'guide-blender', 'guide-godot', 'guide-unity',
  'guide-3d-printing', 'guide-other', 'guide-batch', 'examples', 'rights'];

describe('fork notice', () => {
  test('language follows <html lang>: German only for de', () => {
    expect(noticeLanguage('de')).toBe('de');
    expect(noticeLanguage('de-DE')).toBe('de');
    expect(noticeLanguage('en')).toBe('en');
    expect(noticeLanguage(null)).toBe('en');
    expect(noticeLanguage('')).toBe('en');
    expect(noticeLanguage('dev')).toBe('en');
  });

  test('English navbar text links to the original site', () => {
    const html = navbarNoticeHtml('en');
    expect(html).toContain('Unofficial fork of manticorp/unrealheightmap with a CSV batch mode.');
    expect(html).toContain(`href="${ORIGINAL_SITE}"`);
    expect(ORIGINAL_SITE).toBe('https://manticorp.github.io/unrealheightmap/');
  });

  test('German text on German pages', () => {
    expect(navbarNoticeHtml('de')).toContain('Inoffizieller Fork von manticorp/unrealheightmap mit CSV-Batch-Modus.');
    expect(footerNoticeHtml('de')).toContain('Quellcode des Forks');
    expect(footerNoticeHtml('de')).toContain(`href="${FORK_REPO}"`);
  });
});

describe('fork pages', () => {
  test('no page loads the original author\'s GoatCounter', () => {
    for (const page of PAGES) {
      const html = fs.readFileSync(path.join(root, `${page}.html`), 'utf8');
      expect({page, goatcounter: /goatcounter|gc\.zgo\.at/.test(html)}).toEqual({page, goatcounter: false});
    }
  });

  test('canonical URL is the fork\'s own address', () => {
    for (const page of PAGES) {
      const html = fs.readFileSync(path.join(root, `${page}.html`), 'utf8');
      const canonical = html.match(/<link rel="canonical" href="([^"]+)">/)?.[1] || '';
      expect(canonical.startsWith('https://stefanho78.github.io/unrealheightmap/')).toBe(true);
    }
  });
});
