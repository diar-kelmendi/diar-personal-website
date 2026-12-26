const $ = (id) => document.getElementById(id);
const COLORS = { line: '#73787c', fast: '#554940', wing: '#000', dash: '#000', warn: '#000', metal: '#d7e5f0', mist: '#fff' };
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const sq = document.documentElement.lang === 'sq'; // the pages under /sq/
const wing = new Wing();
let on = !reducedMotion.matches;

// Draws a canvas only while it is on screen and the tab is open.
// While nothing is moving it draws a single frame, each time something changes.
function animate(canvas, draw, moving = () => on) {
  let visible = false, frame = 0, last = 0;
  const step = (now) => {
    draw(last ? Math.min((now - last) / 1000, 0.05) : 0);
    last = moving() ? now : 0;
    frame = last ? requestAnimationFrame(step) : 0;
  };
  const refresh = () => {
    cancelAnimationFrame(frame);
    if (!visible || document.hidden) { last = 0; frame = 0; return; }
    frame = requestAnimationFrame(step);
  };
  new IntersectionObserver((entries) => { visible = entries[entries.length - 1].isIntersecting; refresh(); }).observe(canvas);
  new ResizeObserver(refresh).observe(canvas);
  document.addEventListener('visibilitychange', refresh);
  return { refresh, isVisible: () => visible };
}

function showValue(input, text) {
  $(input.id + '-text').textContent = text;
  input.setAttribute('aria-valuetext', text);
}

// Home page: the wing
function startWing() {
  const slider = $('angle'), DRS_SECONDS = 1.2, FADE_SECONDS = 0.5, AIR_SPEED = 1.3;
  let angle = Number(slider.value), clock = 1, air;
  let drs = false; // what the button asked for
  let open = 0; // where the flap is now: 0 closed, 1 open
  let extra = 0; // how visible the extra lines above the wing are, 0 to 1
  let move = null; // the movement in progress: { from, to, time, seconds }

  const set = (id, values) => { for (const name in values) $(id).setAttribute(name, values[name]); };

  const show = () => {
    const moving = open > 0 && open < 1;
    air = wing.flow(angle, open);
    $('stage').classList.toggle('is-moving', moving); // the canvas draws the lines and wing while the flap moves
    if (!moving) {
      set('air-base', { d: air.base });
      set('air-quick', { d: air.quick });
      set('air-fast', { d: air.fastest });
      set('wing-main', { d: air.main });
      set('wing-flap', { d: air.flap });
    }

    const drawing = wing.actuator(angle, open);
    set('drs-mount', { d: drawing.mount });
    set('drs-bracket', { d: drawing.bracket });
    set('drs-rod', { d: drawing.rod });
    set('drs-pod', { d: drawing.pod });
    set('drs-joint', { cx: drawing.joint[0], cy: drawing.joint[1] });
    set('drs-pivot', { cx: drawing.pivot[0], cy: drawing.pivot[1] });

    const bad = air.sev > 0;
    $('air-warning').classList.toggle('is-shown', bad);
    if (bad) {
      $('air-warning').style.opacity = air.fade;
      set('air-arrow', { d: air.arrow });
      set('air-tag-1', { x: air.tagX, y: air.tagY });
      set('air-tag-2', { x: air.tagX, y: air.tagY + 28 });
    }

    $('force-text').textContent = air.force + '%';
    $('force-bar').style.width = Math.min(100, air.force) + '%';
    $('force-bar').classList.toggle('is-moving', moving);
    $('force-bar').classList.toggle('is-bad', bad);
    showMessage(bad);
  };

  const showMessage = (bad) => {
    let text = '';
    if (drs) text = sq ? 'DRS e hapur: më pak rezistencë, më pak forcë shtypëse' : 'DRS open: less drag, less downforce';
    else if (bad) text = sq ? 'Ajri po shkëputet nën flap, prandaj forca shtypëse bie.' : 'The air is breaking away under the flap, so downforce drops.';
    else if (angle > 15) return; // DRS is closing and the air is about to break away
    if ($('air-message').textContent !== text) $('air-message').textContent = text;
    $('air-message').classList.toggle('is-bad', bad && !drs);
  };

  // The extra lines show only while the air is breaking away.
  const extraTarget = () => (air.sev > 0 ? 1 : 0);

  const canvas = animate($('air'), (dt) => {
    if (move) {
      move.time += dt;
      const t = Math.min(1, move.time / move.seconds);
      open = t === 1 ? move.to : move.from + (move.to - move.from) * t * t * (3 - 2 * t);
      if (t === 1) move = null;
      show();
    }
    const step = reducedMotion.matches ? 1 : dt / FADE_SECONDS;
    extra = extraTarget() ? Math.min(1, extra + step) : Math.max(0, extra - step);
    if (on) clock += dt * AIR_SPEED * (1 + 0.25 * open);
    wing.drawAir($('air'), air, clock, COLORS, extra * extra * (3 - 2 * extra));
  }, () => on || move !== null || extra !== extraTarget());

  const setOn = (value) => {
    on = value;
    if (sq) $('air-toggle').textContent = on ? 'Ndale ajrin' : 'Ndize ajrin';
    else $('air-toggle').textContent = on ? 'Pause the air' : 'Start the air';
    canvas.refresh();
  };

  slider.addEventListener('input', () => {
    angle = Number(slider.value);
    showValue(slider, sq ? angle + ' gradë' : angle === 1 ? '1 degree' : angle + ' degrees');
    show();
    canvas.refresh();
  });
  $('air-toggle').addEventListener('click', () => setOn(!on));
  $('drs-toggle').addEventListener('click', () => {
    drs = !drs;
    if (sq) $('drs-toggle').textContent = drs ? 'Mbylle DRS-në' : 'Hap DRS-në';
    else $('drs-toggle').textContent = drs ? 'Close DRS' : 'Enable DRS';
    const to = drs ? 1 : 0;
    if (reducedMotion.matches || !canvas.isVisible()) { move = null; open = to; }
    // Pressed in the middle of a movement, it turns around from where the flap is. Shorter ways take less time.
    else move = { from: open, to, time: 0, seconds: DRS_SECONDS * Math.sqrt(Math.abs(to - open)) };
    show();
    canvas.refresh();
  });
  reducedMotion.addEventListener('change', (e) => {
    if (!e.matches) return;
    if (move) { open = move.to; move = null; show(); }
    setOn(false);
  });

  show();
  setOn(on);
}

// Projects page: the wind tunnel
function startTunnel() {
  const slider = $('fan'), mist = wing.makeMist();
  let fan = Number(slider.value), spin = 0.3;

  const canvas = animate($('tunnel-air'), (dt) => {
    if (!on) dt = 0;
    spin += dt * fan * 0.14;
    wing.drawTunnel($('tunnel-air'), mist, dt, fan / 100, spin, COLORS);
  }, () => on && fan > 0);

  slider.addEventListener('input', () => {
    fan = Number(slider.value);
    showValue(slider, fan + '%');
    canvas.refresh();
  });
  reducedMotion.addEventListener('change', (e) => { on = !e.matches; canvas.refresh(); });
}

if ($('air')) startWing();
if ($('tunnel-air')) startTunnel();
