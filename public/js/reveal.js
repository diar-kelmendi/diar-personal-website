// Fades things in as you scroll to them. Skipped for people who turned motion off.
(() => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return;
  const groups = [
    ['h1:not(.wind-tunnel h1, .page-top h1), main h2, main .when, .frc-top p, .competitions section > p:not(.when), .site-footer > *', ''],
    ['.software > div > p, .two p, .wrap > p, .photo-credit, .rank, .parts li, .timeline li, .todo li, .contact p, .contact-list li', ''],
    ['.small-projects p, .small-projects section > a', ''],
    ['.medals li', 'fx-medal'],
    ['.olympiad > figure, .olympiad > .carousel, .competitions .carousel, .frc-carousel, .codefest-photos figure', 'fx-photo'],
    ['.car-photos figure, .renders figure, .photo-pair .carousel, .phone-version, .small-projects figure, .contact figure', 'fx-photo'],
  ];
  const all = groups.map(([selector]) => selector).join();
  const items = [];
  for (const [selector, kind] of groups) {
    for (const el of document.querySelectorAll(selector)) {
      if (el.parentElement.closest(all)) continue; // it fades with the row it is in
      el.classList.add('fx');
      if (kind) el.classList.add(kind);
      items.push(el);
    }
  }
  // Things that sit together arrive one after another.
  for (const el of items) {
    const order = [...el.parentElement.children].filter((c) => c.classList.contains('fx')).indexOf(el);
    el.style.transitionDelay = el.style.animationDelay = `${Math.min(order, 5) * 0.13}s`;
  }
  document.documentElement.classList.add('reveal-on');

  const enter = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) e.target.classList.add('seen');
  }, { threshold: 0.12 });
  // Hide again only once it has fully left below the screen, so scrolling down replays it.
  const leave = new IntersectionObserver((entries) => {
    for (const e of entries) if (!e.isIntersecting && e.boundingClientRect.top > 0) e.target.classList.remove('seen');
  });
  for (const el of items) { enter.observe(el); leave.observe(el); }
})();
