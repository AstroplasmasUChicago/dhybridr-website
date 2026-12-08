dhybridrPage.mount(signal => {
  const rosterFigure = document.querySelector('.developer-print');

  for (const frame of rosterFigure.querySelectorAll('.portrait-frame')) {
    const photo = frame.querySelector('img');
    function showContour() {
      frame.classList.add('no-photo');
      if (photo) photo.hidden = true;
    }
    if (photo) photo.addEventListener('error', showContour, { once: true, signal });
    if (!photo || (photo.complete && !photo.naturalWidth)) showContour();
  }
});
