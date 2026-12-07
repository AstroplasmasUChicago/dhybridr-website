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
  if (anchorPosition !== undefined) {
    // Native fragment scrolling can finish after pageshow, including a jump
    // clamped to the bottom when the selected heading is close to the end.
    const heading = document.getElementById(currentLink.hash.slice(1));
    const margin = parseFloat(getComputedStyle(heading).scrollMarginTop);
    const target = Math.min(maxScroll, Math.max(0, top + heading.getBoundingClientRect().top - margin));
    if (Math.abs(top - target) <= 1) {
      anchorPosition = top;
      return;
    }
    anchorPosition = undefined;
  }
  let active = sections[0];
  if (top > 0 && maxScroll > 0) {
    const inset = narrowSection.matches ? header.offsetHeight : 0;
    const height = port.clientHeight - inset;
    // A short article can reach the bottom before its later headings reach the top.
    const progress = maxScroll < height ? top / maxScroll : .25;
    const readingLine = inset + height * progress;
    for (const section of sections) {
      if (section.heading.getBoundingClientRect().top > readingLine) break;
      active = section;
    }
    if (maxScroll - top < 1) active = sections[sections.length - 1];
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
narrowSection.addEventListener('change', setMenuLayout);
followFragment();
sectionMenu.addEventListener('toggle', followReadingPosition);
sectionMenu.addEventListener('click', event => {
  if (!event.target.closest('.toc a') || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  if (narrowSection.matches) sectionMenu.open = false;
  // A second click on the same fragment doesn't fire hashchange.
  requestAnimationFrame(followFragment);
});
window.addEventListener('hashchange', followFragment);
window.addEventListener('pageshow', event => {
  if (event.persisted) followReadingPosition();
  else followFragment();
});
reader.addEventListener('scroll', followReadingPosition, { passive: true });
window.addEventListener('scroll', followReadingPosition, { passive: true });
window.addEventListener('resize', followReadingPosition);
new ResizeObserver(followReadingPosition).observe(reader.querySelector('article'));
