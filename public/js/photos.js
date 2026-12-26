// Photo carousels and the full-screen viewer.
// Every link with a data-gallery name opens in the viewer, together with the others of the same name.
// Without this script the carousels still swipe and the links still open the large photo.
(() => {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const sq = document.documentElement.lang === 'sq'; // the pages under /sq/
  const WORDS = sq
    ? { previous: 'Fotografia e mëparshme', next: 'Fotografia tjetër', close: 'Mbyll', viewer: 'Shikuesi i fotografive', of: 'nga' }
    : { previous: 'Previous photo', next: 'Next photo', close: 'Close', viewer: 'Photo viewer', of: 'of' };
  const GROW = { duration: 380, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' };
  const icon = (path) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"></path></svg>`;
  const button = (label, path) => `<button type="button" class="button photo-button" aria-label="${label}">${icon(path)}</button>`;

  // Previous, "2 of 7", next
  function makeControls(step) {
    const bar = document.createElement('div');
    bar.className = 'photo-controls';
    bar.innerHTML = button(WORDS.previous, 'M15 5 8 12l7 7') + '<span class="photo-count" aria-live="polite"></span>' + button(WORDS.next, 'm9 5 7 7-7 7');
    const [back, count, next] = bar.children;
    back.addEventListener('click', () => step(-1));
    next.addEventListener('click', () => step(1));
    const update = (index, total) => {
      bar.hidden = total < 2; // nothing to move to
      count.textContent = `${index + 1} ${WORDS.of} ${total}`;
      // Not "disabled", because that would drop the keyboard focus at the last photo.
      back.setAttribute('aria-disabled', index === 0);
      next.setAttribute('aria-disabled', index === total - 1);
    };
    return { bar, update };
  }

  // A row of slides that snaps. Used by the carousels and by the viewer.
  function makeSlider(track, changed) {
    let index = 0;
    let target = null; // the slide a button or key asked for, until the row gets there
    track.tabIndex = -1; // the photos and buttons take the focus, not the row

    const limit = (i) => Math.max(0, Math.min(track.children.length - 1, i));
    const position = (i) => track.children[i].offsetLeft - track.children[0].offsetLeft;
    const show = (i) => {
      index = i;
      [...track.children].forEach((slide, n) => { slide.inert = n !== i; });
      changed(i);
    };
    const go = (i, jump = calm.matches) => {
      target = limit(i);
      if (target !== index) show(target);
      track.scrollTo({ left: position(target), behavior: jump ? 'instant' : 'smooth' });
    };

    track.addEventListener('scroll', () => {
      if (track.children.length < 2 || !track.clientWidth) return;
      const i = limit(Math.round(track.scrollLeft / position(1)));
      if (target !== null && i !== target) return;
      target = null;
      if (i !== index) show(i);
    }, { passive: true });
    for (const type of ['pointerdown', 'touchstart', 'wheel']) {
      track.addEventListener(type, () => { target = null; }, { passive: true });
    }

    return { go, show, step: (by) => go(index + by), index: () => index };
  }

  function arrowKeys(element, slider) {
    element.addEventListener('keydown', (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      slider.step(e.key === 'ArrowLeft' ? -1 : 1);
    });
  }

  // Carousels
  const carousels = new Map(); // gallery name -> its slider

  for (const carousel of document.querySelectorAll('.carousel')) {
    const track = carousel.querySelector('.slides');
    const links = [...track.querySelectorAll('a')];
    let near = false;

    // Lazy photos beside the current one would only start loading once they slide in.
    const loadNeighbours = () => {
      if (near) links.slice(Math.max(0, slider.index() - 1), slider.index() + 2).forEach((link) => { link.firstElementChild.loading = 'eager'; });
    };
    const slider = makeSlider(track, (i) => {
      const focused = links.includes(document.activeElement);
      controls.update(i, links.length);
      loadNeighbours();
      if (focused) links[i].focus({ preventScroll: true });
    });
    const controls = makeControls(slider.step);

    slider.show(0);
    carousel.append(controls.bar);
    arrowKeys(carousel, slider);
    carousels.set(links[0].dataset.gallery, slider);
    new IntersectionObserver((entries, observer) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      near = true;
      observer.disconnect();
      loadNeighbours();
    }, { rootMargin: '300px' }).observe(carousel);
  }

  // Viewer
  const viewer = document.createElement('dialog');
  viewer.className = 'viewer';
  viewer.setAttribute('aria-label', WORDS.viewer);
  viewer.innerHTML = button(WORDS.close, 'M5 5l14 14M19 5 5 19') + '<ul class="viewer-slides"></ul><div class="viewer-bar"><p class="viewer-caption" aria-live="polite"></p></div>';
  const [closeButton, row, viewerBar] = viewer.children;
  const caption = viewerBar.firstElementChild;
  closeButton.classList.add('viewer-close');
  document.body.append(viewer);

  let photos = []; // { link, href, thumb, image, width, height }
  let opener = null, closing = false;

  const slider = makeSlider(row, (i) => {
    const { link } = photos[i];
    caption.textContent = link.dataset.caption || link.closest('figure').querySelector('figcaption').textContent;
    controls.update(i, photos.length);
    carousels.get(link.dataset.gallery)?.go(i, true); // the carousel behind follows along
    [i, i - 1, i + 1].forEach(loadLarge);
  });
  const controls = makeControls(slider.step);
  viewerBar.append(controls.bar);

  // The small photo is there straight away. The large one takes its place when it is ready.
  function loadLarge(i) {
    const photo = photos[i];
    if (!photo || photo.asked) return;
    photo.asked = true;
    const large = new Image();
    large.src = photo.href;
    large.decode().then(() => { photo.image.src = large.src; }, () => { photo.asked = false; });
  }

  function makeSlide(link) {
    const thumb = link.querySelector('img'), image = new Image(), slide = document.createElement('li');
    // Some photos have a phone version. The viewer opens the version the page is showing.
    const source = link.querySelector('source'), phone = source && matchMedia(source.media).matches;
    const shown = phone ? source : thumb, href = phone ? source.srcset : link.href;
    const [width, height] = (link.dataset.size || `${shown.getAttribute('width')}x${shown.getAttribute('height')}`).split('x').map(Number);
    image.src = phone ? href : thumb.src;
    image.alt = thumb.alt;
    image.draggable = false;
    slide.append(image);
    row.append(slide);
    return { link, href, thumb, image, width, height };
  }

  // As large as the screen allows, but never larger than the file.
  function fit() {
    const slide = row.firstElementChild, space = getComputedStyle(slide);
    const wide = slide.clientWidth - parseFloat(space.paddingLeft) - parseFloat(space.paddingRight);
    const tall = slide.clientHeight - parseFloat(space.paddingTop) - parseFloat(space.paddingBottom);
    for (const { image, width, height } of photos) {
      const scale = Math.min(1, wide / width, tall / height);
      image.width = Math.round(width * scale);
      image.height = Math.round(height * scale);
    }
  }

  // Where the photo itself is on the page, without the empty space of its frame.
  function placeOnPage({ thumb, width, height }) {
    const box = thumb.getBoundingClientRect();
    const scale = Math.min(box.width / width, box.height / height);
    return { left: box.left + (box.width - width * scale) / 2, top: box.top + (box.height - height * scale) / 2, width: width * scale, height: height * scale };
  }

  const shift = (from, to) => `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width})`;
  const fade = (from, to) => [viewer.animate({ backgroundColor: [from, to] }, GROW), ...[closeButton, viewerBar].map((part) => part.animate({ opacity: from === '#000' ? [1, 0] : [0, 1] }, GROW))];
  const lift = (photo) => photos.forEach(({ thumb }) => thumb.classList.toggle('is-lifted', photo?.thumb === thumb));

  function open(link) {
    const root = document.documentElement;
    opener = link;
    row.replaceChildren();
    photos = [...document.querySelectorAll(`[data-gallery="${link.dataset.gallery}"]`)].map(makeSlide);
    const start = photos.findIndex((photo) => photo.link === link);
    const from = placeOnPage(photos[start]);

    root.style.setProperty('--scrollbar', `${innerWidth - root.clientWidth}px`);
    root.classList.add('is-viewing');
    viewer.showModal();
    fit();
    slider.show(start);
    slider.go(start, true);
    if (calm.matches) return;

    const { image } = photos[start];
    lift(photos[start]);
    fade('transparent', '#000');
    image.animate({ transform: [shift(from, image.getBoundingClientRect()), 'none'] }, GROW)
      .finished.then(() => { if (!closing) lift(null); }, () => {});
  }

  function close() {
    if (closing || !viewer.open) return;
    if (calm.matches) { viewer.close(); return; }
    closing = true;

    const photo = photos[slider.index()], { image } = photo;
    slider.go(slider.index(), true);
    const now = image.getBoundingClientRect();
    image.getAnimations().forEach((animation) => animation.cancel());
    const full = image.getBoundingClientRect(), to = placeOnPage(photo);
    const onScreen = to.top < innerHeight && to.top + to.height > 0;
    const end = { ...GROW, duration: 300, fill: 'forwards' };
    const shrink = onScreen
      ? image.animate({ transform: [shift(now, full), shift(to, full)] }, end)
      : image.animate({ opacity: [1, 0], transform: ['none', 'scale(0.9)'] }, end);
    if (onScreen) lift(photo);
    const faded = fade('#000', 'transparent');
    faded.forEach((animation) => animation.effect.updateTiming({ duration: 300, fill: 'forwards' }));
    shrink.finished.then(() => {
      viewer.close();
      faded.forEach((animation) => animation.cancel());
    }, () => {});
  }

  // Runs however the viewer was closed.
  viewer.addEventListener('close', () => {
    const current = photos[slider.index()].link;
    closing = false;
    lift(null);
    document.documentElement.classList.remove('is-viewing');
    viewer.getAnimations({ subtree: true }).forEach((animation) => animation.cancel());
    // In a carousel the photo that was opened may have slid away, so the current one gets the focus.
    (opener.closest('[inert]') ? current : opener).focus({ preventScroll: true });
    row.replaceChildren();
  });
  viewer.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  viewer.addEventListener('click', (e) => {
    if (e.target === viewer || e.target === row || e.target.parentElement === row) close();
  });
  closeButton.addEventListener('click', close);
  arrowKeys(viewer, slider);
  addEventListener('resize', () => {
    if (!viewer.open || closing) return;
    fit();
    slider.go(slider.index(), true);
  });

  document.addEventListener('click', (e) => {
    const link = e.target.closest('a[data-gallery]');
    if (!link || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return; // a new tab still works
    e.preventDefault();
    open(link);
  });
})();
