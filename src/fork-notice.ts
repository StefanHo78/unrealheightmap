// Notice that this site is an unofficial fork, shown in the navbar and the footer of every page
// (app and docs). Own module of the fork, so upstream files only need one call in main.ts.
// Text follows <html lang>: German on German pages (guide-batch.html), English elsewhere.

export const ORIGINAL_SITE = 'https://manticorp.github.io/unrealheightmap/';
export const ORIGINAL_REPO = 'https://github.com/manticorp/unrealheightmap';
export const FORK_REPO = 'https://github.com/StefanHo78/unrealheightmap';

type NoticeText = {lead: string, original: string, footer: string, source: string};

const TEXT: Record<'en' | 'de', NoticeText> = {
  en: {
    lead: 'Unofficial fork of manticorp/unrealheightmap with a CSV batch mode.',
    original: 'Original',
    footer: 'This site is an unofficial fork with a CSV batch mode, not run by the original author. Please report problems with the batch mode to the fork:',
    source: 'Fork source',
  },
  de: {
    lead: 'Inoffizieller Fork von manticorp/unrealheightmap mit CSV-Batch-Modus.',
    original: 'Original',
    footer: 'Diese Seite ist ein inoffizieller Fork mit CSV-Batch-Modus und wird nicht vom ursprünglichen Autor betrieben. Fehler im Batch-Modus bitte an den Fork melden:',
    source: 'Quellcode des Forks',
  },
};

export const noticeLanguage = (lang: string | null | undefined): 'en' | 'de' =>
  /^de\b/i.test((lang || '').trim()) ? 'de' : 'en';

/** Navbar item: one short sentence plus a link to the original site. */
export const navbarNoticeHtml = (lang?: string | null): string => {
  const t = TEXT[noticeLanguage(lang)];
  return `<div class="navbar-item fork-notice" lang="${noticeLanguage(lang)}">`
    + `<span>${t.lead} ${t.original}: <a href="${ORIGINAL_SITE}" target="_blank" rel="noopener">manticorp.github.io/unrealheightmap</a></span>`
    + `</div>`;
};

/** Footer paragraph: says who runs the site and where the fork's source lives. */
export const footerNoticeHtml = (lang?: string | null): string => {
  const t = TEXT[noticeLanguage(lang)];
  return `<p class="fork-notice-footer" lang="${noticeLanguage(lang)}">${t.footer} `
    + `<a href="${FORK_REPO}">${t.source}</a> &bullet; `
    + `${t.original}: <a href="${ORIGINAL_SITE}">manticorp.github.io/unrealheightmap</a></p>`;
};

/** Insert the notice into the header and footer that main.ts has already injected. */
export const mountForkNotice = (doc: Document = document) => {
  const lang = doc.documentElement.getAttribute('lang');
  const menu = doc.querySelector('header .navbar-menu');
  if (menu && !menu.querySelector('.fork-notice')) {
    const end = doc.createElement('div');
    end.className = 'navbar-end';
    end.innerHTML = navbarNoticeHtml(lang);
    menu.appendChild(end);
  }
  const footer = doc.querySelector('footer.footer .content:last-child');
  if (footer && !footer.querySelector('.fork-notice-footer')) {
    footer.insertAdjacentHTML('afterbegin', footerNoticeHtml(lang));
  }
};
