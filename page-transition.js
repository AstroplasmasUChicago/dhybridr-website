(() => {
  const root = document.documentElement;
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  let restoring = false;

  function fadeIn() {
    if (motion.matches) root.classList.add('page-enter');
  }

  function isPageSwitch() {
    const type = window.navigation?.activation?.navigationType ??
      performance.getEntriesByType('navigation')[0]?.type;
    return restoring || type === 'traverse' || type === 'back_forward' ||
      (type !== 'reload' && document.referrer.startsWith(location.origin + '/'));
  }

  motion.addEventListener('change', () => root.classList.remove('page-enter'));
  window.addEventListener('pagehide', () => {
    root.classList.remove('page-enter');
    restoring = true;
  });

  if ('onpagereveal' in window) {
    window.addEventListener('pagereveal', event => {
      if (!isPageSwitch()) return;
      if (event.viewTransition) event.viewTransition.ready.catch(fadeIn);
      else fadeIn();
    });
  } else {
    // Set the class before the first paint, including when images are still loading.
    if (isPageSwitch()) fadeIn();
    window.addEventListener('pageshow', event => { if (event.persisted) fadeIn(); });
  }
})();
