const dhybridrPage = (() => {
  const initializers = new Map();
  let lifetime = new AbortController();
  let mounted = new Set();
  let displayed = location.pathname + location.search;
  function activate(src) {
    if (initializers.has(src) && !mounted.has(src)) {
      mounted.add(src);
      initializers.get(src)(lifetime.signal);
    }
  }
  const api = {
    replaceURL(url) {
      history.replaceState(history.state, '', url);
      displayed = location.pathname + location.search;
    },
    mount(init) {
      const script = document.currentScript;
      initializers.set(script.src, init);
      if (script.isConnected && !script.hasAttribute('data-stage')) activate(script.src);
    }
  };
  if ('CSSViewTransitionRule' in window && window === window.top) {
    let incoming;
    addEventListener('pageswap', event => {
      document.documentElement.classList.toggle('outgoing-page', Boolean(event.viewTransition));
    });
    addEventListener('pagereveal', event => {
      // A back/forward cache restore can retain the outgoing class from pageswap.
      document.documentElement.classList.remove('outgoing-page');
      incoming = event.viewTransition;
    });
    const finish = () => incoming?.skipTransition();
    addEventListener('pointerdown', finish, { capture: true });
    addEventListener('keydown', finish, { capture: true });
    matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', event => {
      if (event.matches) finish();
    });
    return api;
  }
  if (!['http:', 'https:'].includes(location.protocol)) return api;

  const router = new URL(document.currentScript.src);
  const directory = new URL('.', router);
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  const assets = new Map();
  const scrollHistory = new Map();
  let sequence = Date.now();
  let entry = history.state?.dhybridrEntry ?? ++sequence;
  let pending;
  let finished = Promise.resolve();
  let stopFade;

  function markEntry(id) {
    history.replaceState({ ...history.state, dhybridrEntry: id }, '');
    return id;
  }
  try { markEntry(entry); } catch { return api; }
  const parsed = document.readyState === 'loading'
    ? new Promise(resolve => document.addEventListener('DOMContentLoaded', resolve, { once: true }))
    : Promise.resolve();

  function sitePage(url) {
    return url.protocol === directory.protocol && url.origin === directory.origin &&
      url.pathname.startsWith(directory.pathname) && (url.pathname.endsWith('/') || /\.html?$/i.test(url.pathname));
  }

  function canonical(url) {
    const page = url.pathname.slice(directory.pathname.length);
    if ((!page || page === 'index.html' || page === 'homepage.html') &&
        ['#model', '#model-title', '#density'].includes(url.hash)) {
      return new URL('model.html' + url.hash, directory);
    }
    if (page === 'homepage.html') return new URL('index.html' + url.search + url.hash, directory);
    if (page === 'install.html' && url.hash === '#first-run') return new URL('first-run.html' + url.search, directory);
    return url;
  }

  function scrollPorts() {
    return [document.scrollingElement, ...document.querySelectorAll('.reader, .intro, pre')];
  }
  function focusable() {
    return Array.from(document.body.querySelectorAll('a[href], input, select, button, summary, [tabindex]'));
  }
  function remember() {
    scrollHistory.set(entry, {
      scroll: scrollPorts().map(el => [el.scrollLeft, el.scrollTop]),
      details: Array.from(document.querySelectorAll('details'), el => el.open),
      focus: focusable().indexOf(document.activeElement)
    });
  }
  function restorePosition(saved) {
    document.querySelectorAll('details').forEach((el, i) => { el.open = saved.details[i]; });
    scrollPorts().forEach((el, i) => { if (saved.scroll[i]) el.scrollTo(...saved.scroll[i]); });
    const focus = focusable()[saved.focus];
    focus?.focus({ preventScroll: true });
    return Boolean(focus);
  }

  function loadAsset(node, base) {
    const css = node.tagName === 'LINK';
    const url = new URL(node.getAttribute(css ? 'href' : 'src'), base).href;
    if (assets.has(url)) return assets.get(url);
    const existing = css && Array.from(document.querySelectorAll('link[rel="stylesheet"]'))
      .find(link => link.href === url && !link.hasAttribute('data-page-style'));
    if (existing || (!css && initializers.has(url))) return Promise.resolve(existing || url);

    const el = document.createElement(css ? 'link' : 'script');
    const loaded = new Promise((resolve, reject) => {
      el.onload = () => resolve(css ? el : url);
      el.onerror = () => { el.remove(); assets.delete(url); reject(new Error('Could not load ' + url)); };
    });
    assets.set(url, loaded);
    if (css) { el.rel = 'stylesheet'; el.media = 'not all'; el.href = url; }
    else { el.setAttribute('data-stage', ''); el.src = url; }
    document.head.append(el);
    return loaded;
  }

  async function prepare(url, signal) {
    const response = await fetch(url, { signal });
    if (!response.ok || !sitePage(new URL(response.url)) ||
        /^\s*attachment\b/i.test(response.headers.get('content-disposition') || '') ||
        response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'text/html') {
      throw new Error('Page unavailable');
    }
    const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
    const base = new URL(doc.querySelector('base[href]')?.getAttribute('href') ?? response.url, response.url);
    // A standalone HTML document may live beside the site. Only swap pages using this router.
    const sharesRouter = Array.from(doc.head.querySelectorAll('script[src]')).some(script => {
      const src = new URL(script.getAttribute('src'), base);
      return src.origin === router.origin && src.pathname === router.pathname;
    });
    if (!sharesRouter) throw new Error('Standalone document');
    // A fetched document has no preload scanner. Start its font and stylesheet
    // requests before installing the new body, just as a full navigation would.
    const preloads = new Set(Array.from(document.head.querySelectorAll('link[rel="preload"]'), link => link.href));
    for (const hint of doc.head.querySelectorAll('link[rel="preload"][as="font"], link[rel="preload"][as="style"]')) {
      const href = new URL(hint.getAttribute('href'), base).href;
      if (preloads.has(href)) continue;
      const link = document.importNode(hint, true);
      link.href = href;
      document.head.append(link);
      preloads.add(href);
    }
    const [styles, scripts] = await Promise.all([
      Promise.all(Array.from(doc.querySelectorAll('link[rel="stylesheet"]'), async node =>
        [await loadAsset(node, base), node.media])),
      Promise.all(Array.from(doc.querySelectorAll('script[data-page][src]'), node => loadAsset(node, base)))
    ]);
    doc.body.querySelectorAll('script, noscript').forEach(node => node.remove());
    const destination = new URL(response.url);
    destination.hash = url.hash;
    return { doc, styles: new Map(styles), scripts, base, destination };
  }

  function install(page, traversing, savedEntry) {
    const { doc, styles, scripts, base, destination: url } = page;
    lifetime.abort();
    lifetime = new AbortController();
    mounted = new Set();
    // Keep cached sheets bound to their source when pushState changes the document directory.
    for (const link of document.head.querySelectorAll('link[rel="stylesheet"]')) {
      const href = link.href;
      if (link.getAttribute('href') !== href) link.href = href;
    }
    if (!traversing) {
      savedEntry = ++sequence;
      history.pushState({ dhybridrEntry: savedEntry }, '', url);
    } else if (location.href !== url.href) history.replaceState(history.state, '', url);
    entry = savedEntry;
    displayed = url.pathname + url.search;
    const root = document.documentElement;
    for (const attr of Array.from(root.attributes)) root.removeAttribute(attr.name);
    for (const attr of doc.documentElement.attributes) root.setAttribute(attr.name, attr.value);

    document.head.querySelectorAll('base, style, [data-page-style], meta[name="description"], meta[name="theme-color"]')
      .forEach(node => node.remove());
    for (const node of doc.head.querySelectorAll('base')) {
      const copy = document.importNode(node, true);
      if (copy.hasAttribute('href')) copy.href = base.href;
      document.head.append(copy);
    }
    document.querySelectorAll('link[rel="stylesheet"]').forEach(link => {
      link.media = styles.get(link) ?? 'not all';
    });
    for (const node of doc.head.querySelectorAll('style, meta[name="description"], meta[name="theme-color"]')) {
      document.head.append(document.importNode(node, true));
    }
    document.title = doc.title;
    document.body.replaceWith(document.adoptNode(doc.body));
    for (const setup of doc.head.querySelectorAll('script[data-page-setup]')) {
      const script = document.createElement('script');
      script.textContent = setup.textContent;
      document.head.append(script);
      script.remove();
    }
    for (const src of scripts) activate(src);
    const saved = traversing && scrollHistory.get(entry);
    let restoredFocus = false;
    if (saved) {
      restoredFocus = restorePosition(saved);
    } else {
      window.scrollTo(0, 0);
      const target = document.getElementById(url.hash.slice(1));
      target?.scrollIntoView();
    }
    if (!restoredFocus) {
      document.body.tabIndex = -1;
      document.body.focus({ preventScroll: true });
      document.body.removeAttribute('tabindex');
    }
  }

  async function navigate(url, traversing = false, id) {
    // Keep the outgoing body at its own scroll position until the incoming view is installed.
    history.scrollRestoration = 'manual';
    pending?.abort();
    stopFade?.();
    const request = new AbortController();
    pending = request;
    let snapshot;
    let committed = false;
    try {
      const destination = prepare(url, request.signal);
      // On older browsers prepare the still in parallel, without delaying the destination.
      if (!document.startViewTransition && motion.matches && !document.hidden && document.body &&
          !document.querySelector('.plate.has-frame')) {
        try { snapshot = dhybridrSnapshot.prepare(); } catch { /* The live page can open without a snapshot. */ }
      }
      const [page] = await Promise.all([destination, parsed, finished]);
      if (request.signal.aborted) { snapshot?.remove(); return; }
      const animate = motion.matches && !document.hidden;
      if (snapshot && !(animate && snapshot.ready)) { snapshot.remove(); snapshot = null; }
      if (!traversing) remember();
      const swap = () => {
        if (request.signal.aborted) return;
        committed = true;
        install(page, traversing, id);
      };
      if (animate && document.startViewTransition) {
        document.documentElement.classList.add('outgoing-page');
        const transition = document.startViewTransition(() => {
          document.documentElement.classList.remove('outgoing-page');
          swap();
        });
        stopFade = () => transition.skipTransition();
        finished = transition.finished.catch(() => {});
        await transition.updateCallbackDone;
      } else {
        snapshot?.show();
        swap();
        stopFade = () => snapshot?.remove();
        finished = snapshot ? snapshot.fade() : Promise.resolve();
      }
      await finished;
    } catch {
      snapshot?.remove();
      if (!request.signal.aborted) {
        if (traversing || committed) location.reload();
        else location.assign(url);
      }
    } finally {
      if (pending === request) { pending = null; stopFade = null; }
    }
  }

  addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
        event.shiftKey || event.altKey) return;
    const link = event.target.closest?.('a[href]');
    if (!link || link.hasAttribute('download')) return;
    const target = link.getAttribute('target') ?? document.querySelector('base[target]')?.target;
    if (target && target.toLowerCase() !== '_self') return;
    const url = new URL(link.href);
    if (!sitePage(url)) return;
    if (url.pathname === location.pathname && url.search === location.search && url.hash) {
      pending?.abort();
      history.scrollRestoration = 'manual';
      remember();
      return;
    }
    if (url.href === location.href) return;
    event.preventDefault();
    navigate(canonical(url));
  });

  addEventListener('pointerdown', () => stopFade?.(), { capture: true });
  addEventListener('keydown', () => stopFade?.(), { capture: true });
  addEventListener('popstate', () => {
    stopFade?.();
    const id = history.state?.dhybridrEntry;
    if (id != null) remember();
    if (location.pathname + location.search === displayed) {
      pending?.abort();
      entry = id ?? markEntry(++sequence);
      const saved = id != null && scrollHistory.get(id);
      if (saved) requestAnimationFrame(() => { if (entry === id) restorePosition(saved); });
      return;
    }
    navigate(canonical(new URL(location.href)), true, id ?? markEntry(++sequence));
  });
  addEventListener('hashchange', () => {
    if (location.pathname + location.search === displayed && history.state?.dhybridrEntry == null) {
      entry = markEntry(++sequence);
    }
  });
  addEventListener('pagehide', () => {
    pending?.abort();
    stopFade?.();
    history.scrollRestoration = 'auto';
  });
  addEventListener('pageshow', event => {
    if (event.persisted) history.scrollRestoration = 'manual';
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopFade?.(); });
  motion.addEventListener('change', () => { if (!motion.matches) stopFade?.(); });
  return api;
})();
