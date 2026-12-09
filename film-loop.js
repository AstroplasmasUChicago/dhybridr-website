dhybridrPage.mount(signal => {
  let current = document.getElementById('film');
  let next = document.getElementById('film-next');
  if (!current.canPlayType('video/mp4')) return;

  const plate = current.parentElement;
  const button = document.getElementById('playback');
  const captions = new Map(Array.from(document.querySelectorAll('.film-description'),
    caption => [caption.dataset.clip, caption]));
  const clips = [...captions.keys()];
  const palettes = ['periwinkle', 'sea-glass', 'apricot'];
  const openingPalette = document.documentElement.dataset.filmPalette;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const network = navigator.connection;
  const overlap = 3;
  const failed = new Set();
  let inView = false;
  let userChoice = history.state?.filmPaused ? false : null;
  let blending = false;
  let described = current;
  let tickRequest = 0;

  function wantsPlayback() {
    return !signal.aborted && inView && !document.hidden && failed.size < clips.length &&
      (userChoice ?? (!reduced.matches && !network?.saveData));
  }

  function rendition(clip) {
    // Completed same-origin transfers give browsers without connection hints a measured rate.
    // Use the most recently finished substantial transfer, ignoring browser cache hits.
    let sample;
    for (const entry of performance.getEntriesByType('resource')) {
      if (entry.transferSize > 8192 && entry.name.startsWith(location.origin + '/') &&
          entry.duration > 0 && (!sample || entry.responseEnd > sample.responseEnd)) sample = entry;
    }
    const mbps = sample ? 8 * sample.transferSize / (1000 * sample.duration) : (network?.downlink || 0);
    const constrained = network?.saveData || (network?.downlink > 0 && network.downlink < 2.5) ||
      mbps < 2.5;
    if (constrained) return clip === 'bell-45s-gentler' ? 'low' : 'compact';

    const shear = clip === 'shear';
    const density = Math.min(devicePixelRatio, 1.25);
    const fitsCompact = plate.clientWidth * density <= (shear ? 768 : 1032) &&
      plate.clientHeight * density <= (shear ? 768 : 720);
    // Desktop shear peaks below the other desktop movies, which can average over 10 Mbps.
    return fitsCompact || mbps < (shear ? 5 : 14) ? 'compact' : 'desktop';
  }

  function loadClip(video, clip, palette = palettes[Math.floor(Math.random() * palettes.length)]) {
    video.dataset.clip = clip;
    video.dataset.palette = palette;
    video.preload = 'auto';
    const size = rendition(clip);
    video.src = 'assets/home-film/playlist/' + clip + '-' + palette + '-' + size + '.mp4';
    if (video === current && !plate.classList.contains('has-frame')) {
      const source = video.src;
      const reveal = () => {
        if (!signal.aborted && video === current && video.currentSrc === source) plate.classList.add('has-frame');
      };
      if (video.requestVideoFrameCallback) {
        video.requestVideoFrameCallback(reveal);
      } else {
        video.addEventListener('playing', () => {
          requestAnimationFrame(() => requestAnimationFrame(reveal));
        }, { once: true, signal });
      }
    }
  }

  function clearClip(video) {
    video.pause();
    video.removeAttribute('src');
    video.load();
    delete video.dataset.clip;
    delete video.dataset.palette;
  }

  function following(id) {
    const index = clips.indexOf(id);
    for (let offset = 1; offset <= clips.length; offset++) {
      const clip = clips[(index + offset) % clips.length];
      if (!failed.has(clip)) return clip;
    }
  }

  function describe(video) {
    described = video;
    const visible = video?.dataset.clip ?? clips[0];
    for (const [id, caption] of captions) caption.setAttribute('aria-hidden', String(id !== visible));
    document.documentElement.dataset.filmPalette = video?.dataset.palette ?? openingPalette;
  }

  function play(video) {
    if (!video.paused || video.ended) return;
    const source = video.src;
    video.play().catch(error => {
      if (signal.aborted || video.src !== source || error.name !== 'NotAllowedError') return;
      userChoice = false;
      syncMotion();
    });
  }

  function scheduleTick() {
    if (wantsPlayback() && !tickRequest) tickRequest = requestAnimationFrame(tick);
  }

  function tick() {
    tickRequest = 0;
    if (!wantsPlayback()) return;
    const remaining = current.ended ? 0 : current.duration - current.currentTime;
    if (remaining <= 12 && !next.dataset.clip) loadClip(next, following(current.dataset.clip));
    if (remaining <= overlap && !blending) {
      blending = true;
      play(next);
    }
    if (blending && next.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      // Keep the outgoing frame opaque, even if the incoming decoder takes longer to start.
      const progress = Math.min(1, next.currentTime / overlap);
      next.style.opacity = progress;
      if (progress >= 0.5 && next !== described) describe(next);
      if (progress >= 1) {
        [current, next] = [next, current];
        current.style.zIndex = '0';
        next.style.zIndex = '1';
        next.style.opacity = '0';
        clearClip(next);
        blending = false;
      }
    }
    if (blending || (remaining <= overlap + 0.5 && remaining > overlap)) scheduleTick();
  }

  function syncMotion() {
    const playing = wantsPlayback();
    button.dataset.state = playing ? 'playing' : 'paused';
    button.setAttribute('aria-label', playing ? 'Pause animation' : 'Play animation');
    if (!playing) {
      current.pause();
      next.pause();
      cancelAnimationFrame(tickRequest);
      tickRequest = 0;
      return;
    }
    if (!current.dataset.clip) loadClip(current, clips[0], openingPalette);
    play(current);
    if (blending) play(next);
    scheduleTick();
  }

  function mediaError(event) {
    const video = event.currentTarget;
    if (!video.error || !video.dataset.clip) return;
    failed.add(video.dataset.clip);
    const replacement = following(video.dataset.clip);
    blending = false;
    next.style.opacity = '0';
    clearClip(next);
    if (video === current || !replacement) {
      clearClip(current);
      plate.classList.remove('has-frame');
      if (replacement) {
        loadClip(current, replacement);
      } else {
        button.hidden = true;
      }
    }
    describe(replacement ? current : null);
    syncMotion();
  }

  for (const video of [current, next]) {
    for (const type of ['timeupdate', 'loadeddata', 'ended']) video.addEventListener(type, scheduleTick, { signal });
    video.addEventListener('error', mediaError, { signal });
  }

  current.style.zIndex = '0';
  current.style.opacity = '1';
  next.style.zIndex = '1';
  next.style.opacity = '0';
  button.hidden = false;
  button.addEventListener('click', () => {
    userChoice = button.dataset.state === 'paused';
    // Only a deliberate pause follows this history entry through Back or a router remount.
    try { history.replaceState({ ...history.state, filmPaused: !userChoice }, ''); } catch {}
    syncMotion();
  }, { signal });
  reduced.addEventListener('change', () => {
    userChoice = history.state?.filmPaused ? false : null;
    syncMotion();
  }, { signal });
  network?.addEventListener('change', syncMotion, { signal });
  document.addEventListener('visibilitychange', syncMotion, { signal });
  const observer = new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    syncMotion();
  });
  observer.observe(plate);
  syncMotion();
  signal.addEventListener('abort', () => {
    observer.disconnect();
    cancelAnimationFrame(tickRequest);
    clearClip(current);
    clearClip(next);
  }, { once: true });
});
