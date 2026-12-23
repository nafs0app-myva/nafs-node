(function () {
  const KEY = 'nafs_site_lang';
  const originals = new WeakMap();

  function readLang() {
    const query = new URLSearchParams(location.search).get('lang');
    if (query === 'ar' || query === 'en') return query;
    try {
      return localStorage.getItem(KEY) === 'ar' ? 'ar' : 'en';
    } catch {
      return 'en';
    }
  }

  function saveLang(lang) {
    try {
      localStorage.setItem(KEY, lang);
    } catch {
      /* private mode */
    }
    const url = new URL(location.href);
    if (lang === 'ar') url.searchParams.set('lang', 'ar');
    else url.searchParams.delete('lang');
    history.replaceState({}, '', url.pathname + url.search + url.hash);
  }

  function dictFor(lang) {
    return (window.NAFS_I18N && window.NAFS_I18N[lang]) || {};
  }

  function remember(el, field, value) {
    const bag = originals.get(el) || {};
    if (!(field in bag)) bag[field] = value;
    originals.set(el, bag);
    return bag[field];
  }

  function apply(lang) {
    const dict = dictFor(lang);
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';

    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      const original = remember(el, 'text', el.textContent);
      el.textContent = lang === 'ar' && dict[key] != null ? dict[key] : original;
    });

    document.querySelectorAll('[data-i18n-html]').forEach((el) => {
      const key = el.getAttribute('data-i18n-html');
      const original = remember(el, 'html', el.innerHTML);
      el.innerHTML = lang === 'ar' && dict[key] != null ? dict[key] : original;
    });

    document.querySelectorAll('[data-i18n-alt]').forEach((el) => {
      const key = el.getAttribute('data-i18n-alt');
      const original = remember(el, 'alt', el.getAttribute('alt') || '');
      el.setAttribute('alt', lang === 'ar' && dict[key] != null ? dict[key] : original);
    });

    document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      const key = el.getAttribute('data-i18n-placeholder');
      const original = remember(el, 'placeholder', el.getAttribute('placeholder') || '');
      el.setAttribute('placeholder', lang === 'ar' && dict[key] != null ? dict[key] : original);
    });

    document.querySelectorAll('[data-i18n-aria]').forEach((el) => {
      const key = el.getAttribute('data-i18n-aria');
      const original = remember(el, 'aria', el.getAttribute('aria-label') || '');
      el.setAttribute('aria-label', lang === 'ar' && dict[key] != null ? dict[key] : original);
    });

    const originalTitle = remember(document, 'title', document.title);
    document.title = lang === 'ar' && dict._title ? dict._title : originalTitle;

    const meta = document.querySelector('meta[name="description"]');
    if (meta) {
      const original = remember(meta, 'content', meta.getAttribute('content') || '');
      meta.setAttribute('content', lang === 'ar' && dict._description ? dict._description : original);
    }

    document.querySelectorAll('[data-set-lang]').forEach((btn) => {
      btn.setAttribute('aria-pressed', btn.getAttribute('data-set-lang') === lang ? 'true' : 'false');
    });

    window.NafsLang.lang = lang;
    window.dispatchEvent(new CustomEvent('nafs:lang', { detail: { lang } }));
  }

  window.NafsLang = {
    lang: 'en',
    t(key, fallback) {
      const dict = dictFor(this.lang);
      return dict[key] != null ? dict[key] : fallback;
    },
    set(lang) {
      const next = lang === 'ar' ? 'ar' : 'en';
      saveLang(next);
      apply(next);
    },
  };

  function boot() {
    document.querySelectorAll('[data-set-lang]').forEach((btn) => {
      btn.addEventListener('click', () => window.NafsLang.set(btn.getAttribute('data-set-lang')));
    });
    const lang = readLang();
    if (lang === 'ar') saveLang('ar');
    apply(lang);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
