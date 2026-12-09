dhybridrPage.mount(signal => {
  // Keep the navigation open in the desktop rail and fold it into the phone header.
  const narrowSection = matchMedia('(max-width: 720px) and (min-height: 481px), (max-width: 599px)');
  const sectionMenu = document.querySelector('.section-menu');
  const reader = document.querySelector('.reader');
  const header = sectionMenu.closest('header');
  const sections = Array.from(sectionMenu.querySelectorAll('.toc a'), link => ({
    link,
    heading: document.getElementById(link.hash.slice(1))
  }));
  let currentLink;
  let anchorPosition;
  let anchorScrollLimit;

  function scrollPort() {
    return narrowSection.matches ? document.scrollingElement : reader;
  }

  function highlight(link) {
    if (link === currentLink) return;
    currentLink?.removeAttribute('aria-current');
    link.setAttribute('aria-current', 'location');
    currentLink = link;
  }

  function followReadingPosition() {
    const port = scrollPort();
    const top = port.scrollTop;
    const maxScroll = port.scrollHeight - port.clientHeight;
    if (anchorPosition !== undefined && maxScroll !== anchorScrollLimit) {
      // Font loading or a resized header can move the end of a short article.
      followFragment();
      return;
    }
    if (top === anchorPosition) return;
    const readingTop = narrowSection.matches
      ? header.getBoundingClientRect().bottom
      : reader.getBoundingClientRect().top;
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
      if (narrowSection.matches && document.documentElement.dataset.guideDesign === 'rail') {
        reader.style.setProperty('--guide-header-height', header.offsetHeight + 'px');
      }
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

  function setMenuLayout() {
    sectionMenu.open = !narrowSection.matches;
    anchorPosition = undefined;
    followReadingPosition();
  }
  setMenuLayout();
  narrowSection.addEventListener('change', setMenuLayout, { signal });
  followFragment();
  sectionMenu.addEventListener('toggle', followReadingPosition, { signal });
  sectionMenu.addEventListener('click', event => {
    if (!event.target.closest('.toc a') || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (narrowSection.matches) sectionMenu.open = false;
    // A second click on the same fragment doesn't fire hashchange.
    requestAnimationFrame(() => { if (!signal.aborted) followFragment(); });
  }, { signal });
  window.addEventListener('hashchange', followFragment, { signal });
  window.addEventListener('pageshow', event => {
    if (event.persisted) followReadingPosition();
    else followFragment();
  }, { signal });
  reader.addEventListener('scroll', followReadingPosition, { passive: true, signal });
  window.addEventListener('scroll', followReadingPosition, { passive: true, signal });
  window.addEventListener('resize', followReadingPosition, { signal });
  const observer = new ResizeObserver(followReadingPosition);
  observer.observe(reader.querySelector('article'));
  signal.addEventListener('abort', () => observer.disconnect(), { once: true });
});
