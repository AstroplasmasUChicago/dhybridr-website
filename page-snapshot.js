const dhybridrSnapshot = (() => {
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');

  function scrollPorts(doc) {
    return [doc.scrollingElement, ...doc.querySelectorAll('.reader, .intro, pre')];
  }

  function capture() {
    const copy = document.documentElement.cloneNode(true);
    const head = copy.querySelector('head');
    const base = document.createElement('base');
    base.href = document.baseURI;
    head.replaceChildren(base);

    // Give the snapshot its own copy of the outgoing styles before the router swaps them.
    for (const sheet of document.styleSheets) {
      if (sheet.disabled || (sheet.media.length && !matchMedia(sheet.media.mediaText).matches)) continue;
      const style = document.createElement('style');
      const css = Array.from(sheet.cssRules, rule => rule.cssText).join('\n');
      style.textContent = sheet.href ? css.replace(/url\("([^"]+)"\)/g,
        (_, url) => 'url("' + new URL(url, sheet.href).href + '")') : css;
      head.append(style);
    }
    copy.querySelectorAll('script, noscript, iframe').forEach(node => node.remove());
    const controls = copy.querySelectorAll('input, option');
    document.querySelectorAll('input, option').forEach((control, i) => {
      if (control.tagName === 'INPUT') controls[i].toggleAttribute('checked', control.checked);
      else controls[i].toggleAttribute('selected', control.selected);
    });

    const videos = copy.querySelectorAll('.plate video');
    copy.querySelector('.plate')?.classList.remove('has-frame');
    document.querySelectorAll('.plate video').forEach((film, i) => {
      const style = getComputedStyle(film);
      if (!film.parentElement.classList.contains('has-frame') || !Number(style.opacity) ||
          film.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !film.videoWidth) {
        videos[i].remove();
        return;
      }
      const canvas = document.createElement('canvas');
      canvas.width = Math.min(film.videoWidth, innerWidth * devicePixelRatio);
      canvas.height = Math.round(canvas.width * film.videoHeight / film.videoWidth);
      canvas.getContext('2d').drawImage(film, 0, 0, canvas.width, canvas.height);
      const image = document.createElement('img');
      image.alt = '';
      image.src = canvas.toDataURL('image/jpeg', .9);
      image.style.opacity = style.opacity;
      image.style.zIndex = String(3 + (parseInt(style.zIndex, 10) || 0));
      videos[i].replaceWith(image);
    });
    return { html: copy.outerHTML, scroll: scrollPorts(document).map(el => [el.scrollLeft, el.scrollTop]) };
  }

  function create(previous, hidden) {
    const frame = document.createElement('iframe');
    frame.className = 'previous-page';
    frame.setAttribute('sandbox', 'allow-same-origin');
    frame.setAttribute('aria-hidden', 'true');
    frame.inert = true;
    frame.tabIndex = -1;
    if (hidden) frame.style.opacity = '0';
    document.documentElement.append(frame);
    const doc = frame.contentDocument;
    try {
      doc.open();
      doc.write('<!doctype html>' + previous.html);
      doc.close();
      // Firefox needs the outer frame sized before it can restore inner scroll offsets.
      frame.getBoundingClientRect();
      scrollPorts(doc).forEach((el, i) => el.scrollTo(...previous.scroll[i]));
    } catch (error) {
      frame.remove();
      throw error;
    }
    let finish;
    function remove() {
      frame.remove();
      finish?.();
    }
    function fade() {
      frame.classList.add('fading');
      const animation = frame.getAnimations()[0];
      if (!animation) {
        remove();
        return Promise.resolve();
      }
      return new Promise(resolve => {
        finish = resolve;
        animation.finished.then(remove, remove);
      });
    }
    return { doc, show: () => frame.style.removeProperty('opacity'), fade, remove };
  }

  async function prepare() {
    const view = create(capture(), true);
    const visible = Array.from(view.doc.images).filter(image => {
      const box = image.getBoundingClientRect();
      return box.width && box.height && box.bottom > 0 && box.top < innerHeight &&
        box.right > 0 && box.left < innerWidth;
    });
    const resources = visible.map(image => {
      if (image.loading === 'lazy') image.loading = 'eager';
      return image.decode();
    });
    resources.push(view.doc.fonts.ready);
    const painted = Promise.allSettled(resources).then(() =>
      new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    // The inline artwork previews also cover a slow or unavailable full-size resource.
    let timer;
    await Promise.race([painted, new Promise(resolve => { timer = setTimeout(resolve, 400); })]);
    clearTimeout(timer);
    return view;
  }

  // Firefox restricts pushState between file URLs. Local previews keep real document navigation.
  function fileNavigation() {
    const directory = new URL('.', document.currentScript.src);
    const prefix = 'dhybridr.file-fade.';
    const lifetime = 4000;
    let key;
    try {
      if (!window.name) window.name = prefix + crypto.randomUUID();
      if (window.name.startsWith(prefix)) key = window.name;
      else {
        const tab = sessionStorage.getItem(prefix + 'tab') || crypto.randomUUID();
        sessionStorage.setItem(prefix + 'tab', tab);
        key = prefix + window.name + '.' + tab;
      }
      for (const item of Object.keys(localStorage)) {
        if (item.startsWith(prefix) && Date.now() - JSON.parse(localStorage.getItem(item)).time > lifetime) {
          localStorage.removeItem(item);
        }
      }
    } catch { return; }

    function destination(href) {
      const url = new URL(href);
      if (new URL('.', url).href === directory.href) {
        if (url.pathname.endsWith('/homepage.html')) url.pathname = directory.pathname + 'index.html';
        if (url.pathname.endsWith('/index.html') && ['#model', '#model-title', '#density'].includes(url.hash)) {
          url.pathname = directory.pathname + 'model.html';
          url.search = '';
        }
        if (url.pathname.endsWith('/install.html') && url.hash === '#first-run') {
          url.pathname = directory.pathname + 'first-run.html';
        }
      }
      url.hash = '';
      return url.href;
    }
    if (destination(location.href) !== location.href.split('#')[0]) return;

    let overlay, queuedLink, target;
    function finish() {
      overlay?.remove();
      overlay = null;
      const link = queuedLink;
      queuedLink = null;
      if (link?.isConnected) link.click();
    }
    addEventListener('click', event => {
      if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target.closest?.('a[href]');
      if (!link || link.hasAttribute('download')) return;
      const context = link.getAttribute('target') ?? document.querySelector('base[target]')?.target;
      if (context && context.toLowerCase() !== '_self') return;
      target = null;
      queuedLink = null;
      const url = new URL(link.href);
      if (url.protocol !== 'file:' || url.host !== directory.host || !url.pathname.startsWith(directory.pathname) ||
          !/\.html?$/i.test(url.pathname) || destination(url) === location.href.split('#')[0]) return;
      target = destination(url);
      if (overlay) {
        event.preventDefault();
        queuedLink = link;
      }
    });
    addEventListener('popstate', () => { queuedLink = null; target = null; });
    addEventListener('pagehide', () => {
      queuedLink = null;
      finish();
      try {
        localStorage.removeItem(key);
        if (motion.matches && document.body) localStorage.setItem(key, JSON.stringify({
          ...capture(), url: location.href.split('#')[0], target, time: Date.now(), width: innerWidth, height: innerHeight
        }));
      } catch { /* Private or full storage still permits ordinary file navigation. */ }
      target = null;
    });
    function reveal(restored) {
      try {
        const previous = JSON.parse(localStorage.getItem(key));
        localStorage.removeItem(key);
        const url = location.href.split('#')[0];
        if (!motion.matches || !previous || previous.width !== innerWidth || previous.height !== innerHeight ||
            Date.now() - previous.time > lifetime || previous.url === url) return;
        const type = performance.getEntriesByType('navigation')[0]?.type;
        if (!restored && (type === 'reload' || (type !== 'back_forward' &&
            previous.target !== url && previous.url !== document.referrer))) return;
        const view = create(previous, false);
        overlay = view;
        const fade = () => {
          if (overlay === view) view.fade().then(() => { if (overlay === view) finish(); });
        };
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fade, { once: true });
        else fade();
      } catch { finish(); }
    }
    motion.addEventListener('change', finish);
    reveal(false);
    addEventListener('pageshow', event => { if (event.persisted) reveal(true); });
  }

  if (location.protocol === 'file:' && !('CSSViewTransitionRule' in window)) fileNavigation();
  return { prepare };
})();
