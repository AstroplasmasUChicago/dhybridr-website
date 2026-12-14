dhybridrPage.mount(signal => {
  for (const frame of document.querySelectorAll('.contributor-print .portrait-frame')) {
    const photo = frame.querySelector('img');
    function showContour() {
      frame.classList.add('no-photo');
      if (photo) photo.hidden = true;
    }
    if (photo) photo.addEventListener('error', showContour, { once: true, signal });
    if (!photo || (photo.complete && !photo.naturalWidth)) showContour();
  }
});
