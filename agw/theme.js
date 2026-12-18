/* AGW theme 20261219b · synchronous head bootstrap, no network APIs. */
(() => {
  'use strict';
  const area = document.currentScript?.dataset.agwArea || 'home';
  const root = document.documentElement;
  if (root.dataset.agwTheme) return;
  const key = 'antgwy-theme';
  const valid = value => value === 'dark' || value === 'light';
  const system = matchMedia('(prefers-color-scheme: dark)');
  const palettes = {
    home: ['#F8F7F4', '#16191D'], projects: ['#F8F7F4', '#16191D'],
    blog: ['#FFFFF0', '#16191D'], note: ['#F8F5EC', '#16191D'],
    wiki: ['#FFFFFF', '#1E2129'], gallery: ['#F8F7F4', '#16191D'],
    'seed-radio': ['#F3F2EB', '#0D1A1A'], 'drawdown-arcade': ['#EFF4F3', '#0A1017'],
    'glimmer-isles': ['#F5F5EA', '#111D19'], 'snowlight-christmas': ['#F0F4FA', '#061219'],
    'clawd-snowboard': ['#F1FAFF', '#10223B'], 'bahia-city-heat': ['#FFF4DF', '#131A38']
  };
  const nativeRoot = new Set(['home','gallery','seed-radio']);
  const button = '.agw-theme-toggle';
  function read() {
    try {
      const value = localStorage.getItem(key);
      return valid(value) ? value : null;
    } catch { return undefined; }
  }
  let manual = read();
  root.dataset.agwArea = area;
  const bar = document.createElement('meta');
  bar.name = 'theme-color';
  bar.dataset.agwThemeColor = '';
  document.head.prepend(bar);

  function wikiPalette() {
    const body = document.body;
    if (area !== 'wiki' || !body) return;
    const scheme = root.dataset.agwTheme === 'dark' ? 'slate' : 'default';
    if (body.dataset.mdColorScheme !== scheme) body.dataset.mdColorScheme = scheme;
  }

  function render() {
    const theme = manual || (system.matches ? 'dark' : 'light');
    const changed = root.dataset.agwTheme !== theme;
    root.dataset.agwTheme = theme;
    root.style.colorScheme = theme;
    if (nativeRoot.has(area)) root.dataset.theme = theme;
    const color = (palettes[area] || palettes.home)[theme === 'dark' ? 1 : 0];
    for (const meta of document.querySelectorAll('meta[name="theme-color"]')) meta.content = color;
    wikiPalette();
    for (const el of document.querySelectorAll(button)) el.setAttribute('aria-pressed', String(theme === 'dark'));
    if (changed) document.dispatchEvent(new CustomEvent('antgwy:theme-change', { detail: theme }));
  }

  // Material's generated bundle can restore its own palette after the body
  // appears or after a native media change. The shared preference wins.
  if (area === 'wiki' && window.MutationObserver) {
    const paletteObserver = new MutationObserver(wikiPalette);
    const bodyObserver = new MutationObserver(watchWiki);
    function watchWiki() {
      if (!document.body) return;
      bodyObserver.disconnect();
      paletteObserver.observe(document.body, { attributes: true, attributeFilter: ['data-md-color-scheme'] });
      wikiPalette();
    }
    bodyObserver.observe(root, { childList: true });
    watchWiki();
  }

  render();
  document.addEventListener('DOMContentLoaded', render, { once:true });
  document.addEventListener('click', event => {
    const el = event.target.closest?.(button);
    if (!el) return;
    manual = root.dataset.agwTheme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem(key, manual); } catch {}
    render();
  });
  const follow = () => { if (!manual) render(); };
  if (system.addEventListener) system.addEventListener('change', follow);
  else system.addListener?.(follow);
  function restore() {
    const value = read();
    if (value !== undefined) manual = value;
    render();
  }
  window.addEventListener('storage', event => {
    if (event.key !== key && event.key !== null) return;
    try { if (event.storageArea !== localStorage) return; } catch { return; }
    restore();
  });
  window.addEventListener('pageshow', event => { if (event.persisted) restore(); });
})();
