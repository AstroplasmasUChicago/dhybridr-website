dhybridrPage.mount(signal => {
  if (!['http:', 'https:'].includes(location.protocol)) return;
  const hinted = new Set();

  function prefetch(url) {
    if (hinted.has(url)) return;
    const hint = document.createElement('link');
    hint.rel = 'prefetch';
    hint.href = url;
    document.head.append(hint);
    signal.addEventListener('abort', () => hint.remove(), { once: true });
    hinted.add(url);
  }

  for (const link of document.querySelectorAll('a[data-prefetch]')) {
    let timer;
    signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
    function warm() {
      const network = navigator.connection;
      if (document.hidden || !navigator.onLine || link.origin !== location.origin ||
          network?.saveData || ['slow-2g', '2g', '3g'].includes(network?.effectiveType) ||
          (network?.downlink > 0 && network.downlink < 1)) return;
      prefetch(link.href);
      if (link.dataset.prefetch) prefetch(link.dataset.prefetch);
    }
    function hover() {
      clearTimeout(timer);
      timer = setTimeout(warm, 120);
    }
    link.addEventListener('pointerenter', event => {
      if (event.pointerType !== 'touch') hover();
    }, { signal });
    link.addEventListener('pointerleave', () => clearTimeout(timer), { signal });
    link.addEventListener('focus', () => { if (link.matches(':focus-visible')) warm(); }, { signal });
    if (link.matches(':focus-visible')) warm();
    else if (matchMedia('(any-hover: hover)').matches && link.matches(':hover')) hover();
  }
});
