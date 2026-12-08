dhybridrPage.mount(signal => {
  const film = document.getElementById('film');
  const button = document.getElementById('playback');
  const plate = film.parentElement;
  const poster = document.querySelector('link[data-film-stem]');
  const filmRevision = new URL(poster.href).search;
  const network = navigator.connection;

  const streamStem = poster.dataset.filmStem;
  const codec = streamStem.endsWith('-desktop') ? 'avc1.640033' : 'avc1.64002a';
  const mime = `video/mp4; codecs="${codec}"`;
  const Source = window.MediaSource || window.ManagedMediaSource;
  const canStream = location.protocol !== 'file:' && Source?.isTypeSupported(mime);
  if (!canStream && !film.canPlayType(mime)) return;

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let userChoice = null;
  let inView = false;
  let started = false;
  let failed = false;
  let restoringFile = false;
  let startupFrames = 0;
  let fillBuffer;
  let frameRequest, paintRequest;
  const intro = 5;
  const period = 3601 / 60;

  function wantsPlayback() {
    return inView && !document.hidden && !failed &&
      (userChoice ?? (!reduced.matches && !network?.saveData));
  }

  function reflectMotion() {
    if (signal.aborted) return;
    const paused = restoringFile || startupFrames ? !wantsPlayback() : film.paused;
    button.dataset.state = paused ? 'paused' : 'playing';
    button.setAttribute('aria-label', paused ? 'Play animation' : 'Pause animation');
  }

  function releaseSource() {
    if (frameRequest !== undefined) film.cancelVideoFrameCallback(frameRequest);
    if (paintRequest !== undefined) cancelAnimationFrame(paintRequest);
    if (film.src.startsWith('blob:')) URL.revokeObjectURL(film.src);
  }

  function setSource(url) {
    releaseSource();
    plate.classList.remove('has-frame');
    film.src = url;
    const source = film.src;
    function reveal() {
      if (!signal.aborted && !failed && film.currentSrc === source) plate.classList.add('has-frame');
    }
    if (film.requestVideoFrameCallback) {
      frameRequest = film.requestVideoFrameCallback(reveal);
    } else {
      film.addEventListener('playing', () => {
        paintRequest = requestAnimationFrame(() => { paintRequest = requestAnimationFrame(reveal); });
      }, { once: true, signal });
    }
  }

  function useFile() {
    const elapsed = film.currentTime;
    const position = elapsed < intro ? elapsed : intro + (elapsed - intro) % period;
    const file = streamStem + '.mp4' + filmRevision;
    let triedBlob = false;

    async function playFrom(time) {
      // Static servers without byte ranges can play progressively but cannot
      // seek, even after buffering. Make the fallback seekable only if needed.
      const ranges = film.seekable;
      if (!triedBlob && location.protocol !== 'file:' &&
          (!ranges.length || ranges.end(ranges.length - 1) < time)) {
        triedBlob = true;
        restoringFile = true;
        film.pause();
        reflectMotion();
        try {
          const response = await fetch(file, { cache: 'force-cache', signal });
          if (!response.ok) throw Error('Film unavailable');
          const blob = await response.blob();
          if (signal.aborted) return;
          film.addEventListener('loadedmetadata', () => {
            restoringFile = false;
            film.currentTime = time;
            syncMotion();
          }, { once: true, signal });
          film.preload = 'metadata';
          setSource(URL.createObjectURL(blob));
          return;
        } catch {
          if (signal.aborted) return;
          restoringFile = false;
        }
      }
      film.currentTime = time;
      syncMotion();
    }
    if (position > 0) film.addEventListener('loadedmetadata', () => playFrom(position), { once: true, signal });
    film.addEventListener('ended', () => playFrom(intro), { signal });
    film.addEventListener('error', () => {
      failed = true;
      button.hidden = true;
      plate.classList.remove('has-frame');
      film.hidden = true;
    }, { once: true, signal });
    setSource(file);
  }

  function startStream() {
    startupFrames = 30;
    reflectMotion();
    if (Source === window.ManagedMediaSource) film.disableRemotePlayback = true;
    const media = new Source();
    const url = URL.createObjectURL(media);
    const events = new AbortController();
    const options = { signal: events.signal };
    signal.addEventListener('abort', () => events.abort(), { once: true, signal: events.signal });

    // The dissolve contains the first five seconds of the next pass.
    // Repeat from frame 300 and append without seeking the decoder.
    // Short segments let the film start promptly while building a playback buffer.
    const opening = [
      ['-intro.mp4', 30], ['-intro-rest.m4s', 30], ['-intro-tail.m4s', 60],
      ['-intro-02.m4s', 60], ['-intro-03.m4s', 60], ['-intro-04.m4s', 60]
    ];
    const repeatStart = opening.length;
    const chunks = [
      ...opening, ['-repeat-00.m4s', 60],
      ...Array.from({ length: 4 }, (_, part) => ['-repeat-00-' + (part + 1) + '.m4s', 60]),
      ...Array.from({ length: 11 }, (_, part) => [
        '-repeat-' + String(part + 1).padStart(2, '0') + '.m4s', part === 10 ? 301 : 300
      ])
    ];
    const repeatBytes = new Map();
    let buffer, fetching = false, index = 0, cycle = 0, queuedFrames = 0;
    let downloadSecondsPerFilmSecond = 1;

    function fallback() {
      if (events.signal.aborted) return;
      events.abort();
      fillBuffer = null;
      startupFrames = 0;
      repeatBytes.clear();
      useFile();
      syncMotion();
    }

    async function fill() {
      if (!wantsPlayback() || !buffer || buffer.updating || fetching || events.signal.aborted) return;
      try {
        if (buffer.buffered.length && film.currentTime - buffer.buffered.start(0) > 15) {
          buffer.remove(0, film.currentTime - 5);
          return;
        }
        const [suffix, frames] = chunks[index];
        let bytes = repeatBytes.get(index);
        // Leave enough lead for the next chunk at the observed download speed.
        const lead = bytes ? 3 : Math.max(3, 2 + frames / 60 * downloadSecondsPerFilmSecond * 1.5);
        if (queuedFrames / 60 - film.currentTime >= lead) return;
        fetching = true;
        if (!bytes) {
          const start = performance.now();
          const response = await fetch(streamStem + suffix + filmRevision, { ...options, cache: 'force-cache' });
          if (!response.ok) throw Error('Film segment unavailable');
          bytes = await response.arrayBuffer();
          if (events.signal.aborted) return;
          const elapsedMs = performance.now() - start;
          // On a slower first fetch, buffer both half-second pieces before moving.
          if (index === 0 && elapsedMs > 250) startupFrames = 60;
          downloadSecondsPerFilmSecond = elapsedMs / 1000 / (frames / 60);
          // Let the HTTP cache hold the larger desktop segments between passes.
          if (index >= repeatStart && streamStem.endsWith('-compact')) repeatBytes.set(index, bytes);
        }
        if (index === repeatStart) buffer.timestampOffset = cycle * period;
        buffer.appendBuffer(bytes);
        queuedFrames += frames;
        if (startupFrames && queuedFrames >= startupFrames) {
          startupFrames = 0;
          syncMotion();
        }
        if (++index === chunks.length) {
          index = repeatStart;
          cycle++;
        }
      } catch {
        if (!events.signal.aborted) fallback();
      } finally {
        fetching = false;
      }
    }
    fillBuffer = fill;
    media.addEventListener('sourceopen', () => {
      try {
        buffer = media.addSourceBuffer(mime);
        media.duration = Infinity;
        buffer.addEventListener('updateend', fill, options);
        buffer.addEventListener('error', fallback, options);
        fill();
      } catch {
        fallback();
      }
    }, { ...options, once: true });
    film.addEventListener('timeupdate', fill, options);
    film.addEventListener('error', fallback, options);
    setSource(url);
  }

  function syncMotion() {
    if (signal.aborted) return;
    if (!wantsPlayback() || restoringFile) {
      film.pause();
      reflectMotion();
      return;
    }
    if (!started) {
      started = true;
      if (canStream) startStream();
      else useFile();
    }
    fillBuffer?.();
    if (!startupFrames && film.paused) film.play().catch(reflectMotion);
  }

  reflectMotion();
  button.hidden = false;
  button.addEventListener('click', () => {
    userChoice = button.dataset.state === 'paused';
    syncMotion();
  }, { signal });
  film.addEventListener('play', reflectMotion, { signal });
  film.addEventListener('pause', reflectMotion, { signal });
  reduced.addEventListener('change', () => { userChoice = null; syncMotion(); }, { signal });
  network?.addEventListener('change', syncMotion, { signal });
  document.addEventListener('visibilitychange', syncMotion, { signal });
  const observer = new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    syncMotion();
  });
  observer.observe(film);
  signal.addEventListener('abort', () => {
    observer.disconnect();
    film.pause();
    releaseSource();
    film.removeAttribute('src');
    film.load();
  }, { once: true });
});
