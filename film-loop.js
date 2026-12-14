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
    const mbps = network?.downlink;
    if (network?.saveData || (mbps > 0 && mbps < 2.5)) {
      return clip === 'bell-45s-gentler' ? 'low' : 'compact';
    }
    if (mbps > 0 && mbps < 5) return 'compact';

    const shear = clip === 'shear';
    const fitsCompact = plate.clientWidth * devicePixelRatio <= (shear ? 768 : 1032) &&
      plate.clientHeight * devicePixelRatio <= (shear ? 768 : 720);
    return fitsCompact ? 'compact' : 'desktop';
  }

  function loadClip(video, clip, palette = palettes[Math.floor(Math.random() * palettes.length)], size = rendition(clip)) {
    video.dataset.clip = clip;
    video.dataset.palette = palette;
    video.dataset.rendition = size;
    video.preload = 'auto';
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

  function refreshRendition(video) {
    const { clip, palette } = video.dataset;
    const size = rendition(clip);
    if (size === video.dataset.rendition) return;
    const position = video.currentTime;
    loadClip(video, clip, palette, size);
    video.load();
    video.currentTime = position;
  }

  function clearClip(video) {
    video.pause();
    video.removeAttribute('src');
    video.load();
    delete video.dataset.clip;
    delete video.dataset.palette;
    delete video.dataset.rendition;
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
        syncMotion();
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
    if (!current.dataset.clip) {
      loadClip(current, clips[0], openingPalette);
    } else if (!blending) {
      // Once the next film is queued, apply size changes there to preserve the crossfade.
      refreshRendition(next.dataset.clip ? next : current);
    }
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
  window.addEventListener('resize', syncMotion, { signal });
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
