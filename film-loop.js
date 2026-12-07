(() => {
  const film = document.getElementById('film');
  const button = document.getElementById('playback');
  const plate = film.parentElement;

  const mime = 'video/mp4; codecs="avc1.64002a"';
  const Source = window.MediaSource || window.ManagedMediaSource;
  const canStream = location.protocol !== 'file:' && Source?.isTypeSupported(mime);
  if (!canStream && !film.canPlayType(mime)) return;

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let userChoice = null;
  let inView = false;
  let started = false;
  let failed = false;
  let restoringFile = false;
  let fillBuffer;
  let streamStem = filmStem;
  const intro = 5;
  const period = 3601 / 60;

  function wantsPlayback() {
    return inView && !document.hidden && !failed &&
      (userChoice ?? (!reduced.matches && !network?.saveData));
  }

  function reflectMotion() {
    const paused = restoringFile ? !wantsPlayback() : film.paused;
    button.dataset.state = paused ? 'paused' : 'playing';
    button.setAttribute('aria-label', paused ? 'Play animation' : 'Pause animation');
  }

  function setSource(url) {
    plate.classList.remove('has-frame');
    film.src = url;
    const source = film.src;
    function reveal() {
      if (!failed && film.currentSrc === source) plate.classList.add('has-frame');
    }
    if (film.requestVideoFrameCallback) {
      film.requestVideoFrameCallback(reveal);
    } else {
      film.addEventListener('playing', () => {
        requestAnimationFrame(() => requestAnimationFrame(reveal));
      }, { once: true });
    }
  }

  function useFile() {
    const elapsed = film.currentTime;
    const position = elapsed < intro ? elapsed : intro + (elapsed - intro) % period;
    const file = streamStem + '.mp4';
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
          const response = await fetch(file, { cache: 'force-cache' });
          if (!response.ok) throw Error('Film unavailable');
          const localFile = URL.createObjectURL(await response.blob());
          film.addEventListener('loadedmetadata', () => {
            restoringFile = false;
            film.currentTime = time;
            syncMotion();
          }, { once: true });
          film.preload = 'metadata';
          setSource(localFile);
          return;
        } catch {
          restoringFile = false;
        }
      }
      film.currentTime = time;
      syncMotion();
    }
    if (position > 0) film.addEventListener('loadedmetadata', () => playFrom(position), { once: true });
    film.addEventListener('ended', () => playFrom(intro));
    film.addEventListener('error', () => {
      failed = true;
      button.hidden = true;
      plate.classList.remove('has-frame');
      film.hidden = true;
    }, { once: true });
    setSource(file);
  }

  function startStream() {
    if (Source === window.ManagedMediaSource) film.disableRemotePlayback = true;
    const media = new Source();
    const url = URL.createObjectURL(media);
    const events = new AbortController();
    const options = { signal: events.signal };

    // The dissolve contains the first five seconds of the next pass.
    // Repeat from frame 300 and append without seeking the decoder.
    const chunks = [
      ['-intro.mp4', 60], ['-intro-tail.m4s', 240], ['-repeat-00.m4s', 300],
      ['-repeat-01.m4s', 900], ['-repeat-02.m4s', 1200], ['-repeat-03.m4s', 1201]
    ];
    const repeatBytes = new Map();
    let buffer, fetching = false, index = 0, cycle = 0, queuedFrames = 0;
    let downloadSecondsPerFilmSecond = 1;

    function fallback() {
      if (events.signal.aborted) return;
      events.abort();
      fillBuffer = null;
      repeatBytes.clear();
      useFile();
      URL.revokeObjectURL(url);
      syncMotion();
    }

    async function fill() {
      if (!wantsPlayback() || !buffer || buffer.updating || fetching || events.signal.aborted) return;
      try {
        if (buffer.buffered.length && film.currentTime - buffer.buffered.start(0) > 30) {
          buffer.remove(0, film.currentTime - 10);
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
          const response = await fetch(streamStem + suffix, options);
          if (!response.ok) throw Error('Film segment unavailable');
          bytes = await response.arrayBuffer();
          if (events.signal.aborted) return;
          const elapsedMs = performance.now() - start;
          // Some browsers do not report connection speed. Before showing any
          // frames, use the compact version if the actual opening fetch is slow.
          if (index === 0 && streamStem.endsWith('-desktop') && elapsedMs > 800 &&
              bytes.byteLength * 8 / elapsedMs < 3000) {
            streamStem = filmBase + '-compact';
            queueMicrotask(fill);
            return;
          }
          downloadSecondsPerFilmSecond = elapsedMs / 1000 / (frames / 60);
          if (index >= 2) repeatBytes.set(index, bytes);
        }
        if (index === 2) buffer.timestampOffset = cycle * period;
        buffer.appendBuffer(bytes);
        queuedFrames += frames;
        if (++index === chunks.length) {
          index = 2;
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
    if (film.paused) film.play().catch(reflectMotion);
  }

  reflectMotion();
  button.hidden = false;
  button.addEventListener('click', () => {
    userChoice = button.dataset.state === 'paused';
    syncMotion();
  });
  film.addEventListener('play', reflectMotion);
  film.addEventListener('pause', reflectMotion);
  reduced.addEventListener('change', () => { userChoice = null; syncMotion(); });
  network?.addEventListener('change', syncMotion);
  document.addEventListener('visibilitychange', syncMotion);
  new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    syncMotion();
  }).observe(film);
})();
