dhybridrPage.mount(signal => {
  // Keep the navigation open in the desktop rail and fold it into the phone header.
  const narrowSection = matchMedia('(max-width: 720px) and (min-height: 481px), (max-width: 599px)');
  const sectionMenu = document.querySelector('.section-menu');
  const reader = document.querySelector('.reader');
  const header = document.querySelector('.section-page .intro');
  const sections = Array.from(sectionMenu?.querySelectorAll('.toc a') || [], link => ({
    link,
    heading: document.getElementById(link.hash.slice(1))
  }));
  let narrowLayout = narrowSection.matches;
  let passage;
  let passageOffset;
  let currentLink;
  let anchorPosition;
  let anchorScrollLimit;

  function scrollPort() {
    return narrowLayout ? document.scrollingElement : reader;
  }

  function readingEdge() {
    return narrowLayout ? header.getBoundingClientRect().bottom : reader.getBoundingClientRect().top;
  }

  // The two layouts scroll different elements. Bookmark content, since a line
  // can wrap differently after rotation and raw scroll offsets do not transfer.
  const blocks = reader.querySelectorAll('.section-heading, h2, h3, p, pre, li, tr, summary, .model-equation, .code-equation-list > div, .guide-list a');
  function rememberPassage() {
    if (!scrollPort().scrollTop) {
      passage = null;
      return;
    }
    const edge = readingEdge();
    // Use the first block crossing the reading edge or immediately below it.
    for (const block of blocks) {
      const rect = block.getBoundingClientRect();
      if (rect.height && rect.bottom > edge) {
        passage = block;
        passageOffset = rect.top - edge;
        return;
      }
    }
  }

  function highlight(link) {
    if (link === currentLink) return;
    currentLink?.removeAttribute('aria-current');
    link.setAttribute('aria-current', 'location');
    currentLink = link;
  }

  function followReadingPosition() {
    // Firefox can dispatch scroll/resize before the media query's change
    // event. Ignore the old port's reset once the new layout has taken effect.
    if (narrowLayout !== (getComputedStyle(reader).overflowY === 'visible')) return;
    rememberPassage();
    if (!sections.length) return;
    const port = scrollPort();
    const top = port.scrollTop;
    const maxScroll = port.scrollHeight - port.clientHeight;
    if (anchorPosition !== undefined && maxScroll !== anchorScrollLimit) {
      // Font loading or a resized header can move the end of a short article.
      followFragment();
      return;
    }
    if (top === anchorPosition) return;
    const readingTop = readingEdge();
    if (anchorPosition !== undefined) {
      // Native fragment scrolling can finish after pageshow, including a jump
      // clamped to the bottom when the selected heading is close to the end.
      const heading = document.getElementById(currentLink.hash.slice(1));
      const headingTop = heading.getBoundingClientRect().top;
      const margin = parseFloat(getComputedStyle(heading).scrollMarginTop);
      const target = Math.min(maxScroll, Math.max(0, top + headingTop - margin));
      if (Math.abs(top - target) <= 1) {
        anchorPosition = top;
        return;
      }
      // A clicked heading lands with a scroll margin. Keep it active as it moves up to the edge.
      if (top > anchorPosition && headingTop > readingTop) return;
      anchorPosition = undefined;
    }
    let readingLine = readingTop;
    if (top > 0 && maxScroll > 0) {
      // In the last screenful, let the marker reach headings that can't scroll to the top.
      const remaining = Math.max(0, maxScroll - Math.ceil(top));
      const endProgress = Math.max(0, 1 - remaining / Math.min(maxScroll, port.clientHeight));
      const lastHeading = sections[sections.length - 1].heading;
      const lastTopAtEnd = lastHeading.getBoundingClientRect().top - remaining;
      readingLine += endProgress * Math.max(0, lastTopAtEnd - readingTop);
    }
    let active = sections[0];
    for (const section of sections) {
      if (section.heading.getBoundingClientRect().top > readingLine) break;
      active = section;
    }
    highlight(active.link);
  }

  function followFragment() {
    const section = sections.find(({ link }) => link.hash === location.hash);
    if (section) {
      measureHeader();
      // Back/Forward can restore the URL without moving the desktop reading pane.
      section.heading.scrollIntoView({ block: 'start' });
      // Several anchors can land at the same scroll offset near the end.
      const port = scrollPort();
      anchorPosition = port.scrollTop;
      anchorScrollLimit = port.scrollHeight - port.clientHeight;
      highlight(section.link);
    } else {
      anchorPosition = undefined;
      followReadingPosition();
    }
  }

  function measureHeader() {
    reader.style.setProperty('--reader-header-height', header.offsetHeight + 'px');
  }
  function setMenuLayout() {
    narrowLayout = narrowSection.matches;
    if (sectionMenu) sectionMenu.open = !narrowLayout;
    measureHeader();
  }
  setMenuLayout();
  narrowSection.addEventListener('change', () => {
    setMenuLayout();
    const port = scrollPort();
    if (passage) port.scrollTop += passage.getBoundingClientRect().top - readingEdge() - passageOffset;
    if (anchorPosition !== undefined) {
      anchorPosition = port.scrollTop;
      anchorScrollLimit = port.scrollHeight - port.clientHeight;
    }
    followReadingPosition();
  }, { signal });
  followFragment();
  sectionMenu?.addEventListener('toggle', followReadingPosition, { signal });
  sectionMenu?.addEventListener('click', event => {
    if (!event.target.closest('.toc a') || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (narrowSection.matches) sectionMenu.open = false;
    // A second click on the same fragment doesn't fire hashchange.
    requestAnimationFrame(() => { if (!signal.aborted) followFragment(); });
  }, { signal });
  document.addEventListener('keydown', event => {
    if (!narrowLayout || event.key !== 'Tab') return;
    requestAnimationFrame(() => {
      const target = document.activeElement;
      if (signal.aborted || !narrowLayout || target === reader || !reader.contains(target)) return;
      // Native Tab scrolling can leave a control partially covered by the
      // sticky header. For a table taller than the viewport, expose its start.
      const bounds = target.getBoundingClientRect();
      const top = readingEdge() + 8;
      const bottom = document.documentElement.clientHeight - 8;
      if (bounds.top < top || bounds.height > bottom - top) window.scrollBy(0, bounds.top - top);
      else if (bounds.bottom > bottom) window.scrollBy(0, bounds.bottom - bottom);
    });
  }, { signal });
  window.addEventListener('hashchange', followFragment, { signal });
  window.addEventListener('pageshow', event => {
    if (event.persisted) followReadingPosition();
    else followFragment();
  }, { signal });
  reader.addEventListener('scroll', followReadingPosition, { passive: true, signal });
  window.addEventListener('scroll', followReadingPosition, { passive: true, signal });
  window.addEventListener('resize', followReadingPosition, { signal });
  const observer = new ResizeObserver(() => {
    measureHeader();
    followReadingPosition();
  });
  observer.observe(header);
  observer.observe(reader.querySelector('article') || reader);
  signal.addEventListener('abort', () => observer.disconnect(), { once: true });
});
