const CAR_IMAGES = new URL('../images/', document.currentScript.src);

// Home page: the wind tunnel and its car, the typing terminal and the timeline.
(() => {
  const $ = (id) => document.getElementById(id);
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  /* Wind tunnel: a small flow solver (a stream function on a grid) */

  function startTunnel() {
    const canvas = $('wind'), g = canvas.getContext('2d'), speed = $('wind-speed'), label = $('drag-me');
    const COLORS = { line: '#d7e5f0', slow: '#73787c', fast: '#c9ad93', black: '#000', tyre: '#554940', floor: '#879a77', gray: '#c5c6c7', spark: '#ffc46b' };
    const TRAIL_SECONDS = 0.24;
    // How fast a dropped car speeds up, in pixels per second each second. Downforce grows with the wind squared.
    const GRAVITY = 600, DOWNFORCE = 1400;
    const grip = $('car-grip');
    const car = { x: 0, y: 0, size: 1 };
    let width = 0, height = 0, cell = 8, cols = 0, rows = 0, ground = 0;
    let flow, solid, wall; // the air at every grid point, which points are solid, and the value there
    let lines = [], hand = null, drag = null, dirty = true;
    let spin = 0, frameTime = 1 / 60;
    let fall = 0; // how fast the car is falling
    let rolling = 1; // how fast the wheels turn: 0 stopped, 1 normal

    const restHeight = () => ground - 262 * car.size; // car.y when the wheels touch the ground
    const inTheAir = () => restHeight() - car.y > 1;
    const land = () => { car.y = restHeight(); fall = 0; dirty = true; };

    // Drawn 1000 units wide, nose to the left. The ground is at 262.
    // The car is two pictures: the body on its springs, and one wheel used twice.
    const BODY = [40, 59, 896, 186]; // x, y, width, height
    const WHEELS = [262, 834], HUB = 204.5, TYRE = 57.5;
    const TRAVEL = 0.75; // how much of the springs' movement the low floor has room for
    const body = new Image(), wheel = new Image();

    // Suspension: how far each end of the car sits below its resting height, in drawing units.
    const SPRING = 240, DAMPING = 10, MAX_FRONT = 22, MAX_REAR = 28;
    const front = { sag: 0, speed: 0 }, rear = { sag: 0, speed: 0 };
    let sparks = [], under = [], clock = 0, marked = 0;

    const windPower = () => (speed.value / 100) ** 2;
    const loadFront = () => Math.min(20, 5 * windPower());
    const loadRear = () => Math.min(24, 6.2 * windPower());
    // At very high speed the car starts to hop (porpoising).
    const hop = () => (inTheAir() || reducedMotion.matches ? 0 : Math.max(0, speed.value - 160) / 40 * 4 * Math.sin(clock * 28));
    const frontSag = () => Math.min(MAX_FRONT, front.sag + hop() * 0.5);
    const rearSag = () => Math.min(MAX_REAR, rear.sag + hop());
    const slope = () => (rearSag() - frontSag()) / (WHEELS[1] - WHEELS[0]);
    const sagAt = (x) => TRAVEL * (frontSag() + (x - WHEELS[0]) * slope());
    // Everything on the springs leans and sinks together. The wheels do not.
    const onSprings = (c) => c.transform(1, TRAVEL * slope(), 0, 1, 0, TRAVEL * (frontSag() - slope() * WHEELS[0]));

    function burst(x, count, power) {
      if (reducedMotion.matches) return;
      for (let i = 0; i < count && sparks.length < 260; i++) {
        sparks.push({
          x: car.x + (x + Math.random() * 40 - 20) * car.size,
          y: ground - 1,
          vx: (150 + Math.random() * 520) * car.size * power,
          vy: -(30 + Math.random() * 240) * car.size * power,
          age: 0,
          life: 0.3 + Math.random() * 0.55,
        });
      }
    }

    function suspend(dt) {
      clock += dt;
      const air = inTheAir();
      for (const [end, load, most, at] of [[front, loadFront, MAX_FRONT, 320], [rear, loadRear, MAX_REAR, 730]]) {
        const target = air ? -9 : load(); // in the air the wheels hang down
        end.speed += (SPRING * (target - end.sag) - DAMPING * end.speed) * dt;
        end.sag += end.speed * dt;
        if (end.sag > most) { // it hits the ground
          if (end.speed > 60 && !air) burst(at, Math.min(70, end.speed / 4), 1.2);
          end.sag = most;
          end.speed *= -0.3;
        }
      }
      // Scraping along the ground at speed.
      const gap = MAX_REAR - rearSag();
      if (!air && gap < 6 && speed.value > 150 && Math.random() < dt * (6 - gap) * 9) burst(740, 3 + (Math.random() * 7 | 0), 1);
      for (const p of sparks) {
        p.age += dt;
        p.vy += 900 * car.size * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.y > ground) { p.y = ground; p.vy *= -0.4; p.vx *= 0.8; }
      }
      sparks = sparks.filter((p) => p.age < p.life);
      if (Math.abs(front.sag + rear.sag - marked) > 4) dirty = true;
    }

    const settle = () => {
      front.sag = inTheAir() ? -9 : loadFront();
      rear.sag = inTheAir() ? -9 : loadRear();
      front.speed = rear.speed = 0;
    };

    // Air under the floor. It squeezes through the gap, speeds up, and leaves upwards at the back.
    const floorAt = (x) => {
      if (x < 300) return 236;
      if (x < 760) return 234;
      const t = Math.min(1, (x - 760) / 140);
      return 234 - 20 * t * t;
    };

    function moveUnder(dt) {
      const gap = Math.max(7, MAX_REAR - rearSag());
      const pace = speed.value / 100 * 520 * dt;
      for (const p of under) {
        const squeeze = p.x > 250 && p.x < 800 ? Math.min(2.2, (MAX_REAR / gap) ** 0.6) : 1;
        p.x += pace * squeeze;
        if (p.x > 1180) { p.x = -20 - Math.random() * 80; p.trail = []; continue; }
        const floor = floorAt(p.x) + sagAt(Math.min(p.x, 900));
        let y = floor + p.f * Math.max(1, 262 - floor);
        if (p.x > 900) y -= (p.x - 900) * 0.34 * (1.1 - p.f) + Math.sin(p.x / 26 + p.f * 9) * (p.x - 900) * 0.05;
        p.trail.push(car.x + p.x * car.size, car.y + y * car.size);
        if (p.trail.length > 14) p.trail.splice(0, p.trail.length - 14);
      }
    }

    function drawUnder() {
      const near = Math.max(0, 1 - (restHeight() - car.y) / 70); // only when the car is close to the ground
      if (!near) return;
      g.strokeStyle = COLORS.fast;
      g.lineWidth = 1.8;
      for (const { trail, x } of under) {
        if (trail.length < 4) continue;
        g.globalAlpha = near * 0.85 * Math.max(0, Math.min(1, (x - 20) / 120, (1180 - x) / 200));
        g.beginPath();
        g.moveTo(trail[0], trail[1]);
        for (let k = 2; k < trail.length; k += 2) g.lineTo(trail[k], trail[k + 1]);
        g.stroke();
      }
      g.globalAlpha = 1;
    }

    // Smoke lines that follow the shape of the car, and the swirls it leaves behind.
    // All in drawing units, so they move with the car.
    let skin = null; // for every x, a smooth line just touching the top of the car
    let smoke = [], swirls = [];
    const STREAMS = [[206, 6], [188, 17], [166, 31], [140, 48]]; // height far ahead, distance off the car
    const SWIRLS = [[912, 96, 0.2, 30], [918, 226, 0.34, 24]]; // where each starts, how fast it rises, widest radius

    function traceSkin() {
      if (!body.naturalWidth) return;
      const shape = document.createElement('canvas');
      shape.width = 1000;
      shape.height = 262;
      const c = shape.getContext('2d', { willReadFrequently: true });
      c.drawImage(body, ...BODY);
      for (const x of WHEELS) { c.beginPath(); c.arc(x, HUB, TYRE, 0, 7); c.fill(); }
      const alpha = c.getImageData(0, 0, 1000, 262).data;
      const top = Array.from({ length: 1000 }, (_, x) => {
        let y = 0;
        while (y < 250 && alpha[(y * 1000 + x) * 4 + 3] < 110) y++;
        return y;
      });
      const reach = (list, x, pick) => pick(list.slice(Math.max(0, x - 34), x + 35));
      const high = top.map((_, x) => reach(top, x, (part) => Math.min(...part)));
      skin = high.map((_, x) => reach(high, x, (part) => part.reduce((sum, y) => sum + y, 0) / part.length));
    }

    const streamY = (x, start, gap) => {
      const at = (v) => Math.min(start, skin[Math.round(Math.max(0, Math.min(920, v)))] - gap) + sagAt(Math.max(0, Math.min(900, v)));
      // Behind the rear wing the air is thrown upwards instead of dropping back down.
      return x <= 920 ? at(x) : at(920) - (x - 920) * 0.26;
    };

    function resetSmoke() {
      smoke = [];
      STREAMS.forEach(([start, gap], line) => {
        for (let i = 0; i < 5; i++) smoke.push({ x: -200 + i * 290 + line * 70, start, gap, trail: [] });
      });
      swirls = [];
      SWIRLS.forEach(([x, y, rise, wide]) => {
        for (let i = 0; i < 5; i++) swirls.push({ u: i * 66, x, y, rise, wide, phase: i * 1.4, trail: [] });
      });
    }

    const keep = (p, x, y, length) => {
      p.trail.push(car.x + x * car.size, car.y + y * car.size);
      if (p.trail.length > length) p.trail.splice(0, p.trail.length - length);
    };

    function moveSmoke(dt) {
      if (!skin) return;
      const pace = speed.value / 100 * 520 * dt;
      for (const p of smoke) {
        p.x += pace;
        if (p.x > 1250) { p.x -= 1450; p.trail = []; }
        keep(p, p.x, streamY(p.x, p.start, p.gap), 34);
      }
      for (const p of swirls) {
        p.u += pace * 0.55;
        if (p.u > 330) { p.u -= 330; p.trail = []; }
        const turn = p.u / 15 + p.phase, round = Math.min(p.wide, 4 + p.u * 0.13);
        keep(p, p.x + p.u + Math.cos(turn) * round * 0.75, p.y + sagAt(900) - p.u * p.rise + Math.sin(turn) * round, 40);
      }
    }

    function drawSmoke() {
      const draw = (p, alpha) => {
        const { trail } = p;
        if (trail.length < 4 || alpha <= 0) return;
        g.globalAlpha = alpha;
        g.beginPath();
        g.moveTo(trail[0], trail[1]);
        for (let k = 2; k < trail.length; k += 2) g.lineTo(trail[k], trail[k + 1]);
        g.stroke();
      };
      g.lineCap = g.lineJoin = 'round';
      g.lineWidth = 1.7;
      g.strokeStyle = COLORS.line;
      for (const p of smoke) draw(p, 0.9 * Math.min(1, (p.x + 200) / 160, (1250 - p.x) / 220));
      g.strokeStyle = COLORS.fast;
      for (const p of swirls) draw(p, Math.min(1, p.u / 30, (330 - p.u) / 150));
      g.globalAlpha = 1;
    }

    function drawSparks() {
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.lineCap = 'round';
      for (const p of sparks) {
        const left = 1 - p.age / p.life;
        g.globalAlpha = Math.min(1, left * 1.6);
        g.strokeStyle = left > 0.7 ? '#fff' : COLORS.spark;
        g.lineWidth = 1 + 1.8 * left;
        g.beginPath();
        g.moveTo(p.x, p.y);
        g.lineTo(p.x - p.vx * 0.028, p.y - p.vy * 0.028);
        g.stroke();
      }
      g.restore();
    }

    function placeCar() {
      const phone = width < 600;
      car.size = (phone ? width * 1.08 : width < 700 ? width * 0.96 : Math.min(width * 0.82, 900)) / 1000;
      car.x = (width - 1000 * car.size) / 2 + (width > 900 ? width * 0.06 : 0);
      // On the ground, below the text and above the slider.
      const text = $('tunnel-copy'), room = 230 * car.size + 62;
      const wanted = phone ? Math.max(height * 0.7, text.offsetTop + text.offsetHeight + room) : height - 96;
      ground = Math.min(wanted, $('tunnel-controls').offsetTop - 10);
      car.y = restHeight();
    }

    function markSolid() {
      label.style.transform = `translate(${car.x + 560 * car.size}px, ${car.y + 40 * car.size - 8}px) translate(-50%, -100%)`;
      // The part of the car you can take hold of.
      grip.style.transform = `translate(${car.x + 30 * car.size}px, ${car.y + 82 * car.size}px)`;
      grip.style.width = `${930 * car.size}px`;
      grip.style.height = `${186 * car.size}px`;
      const shape = document.createElement('canvas');
      shape.width = cols;
      shape.height = rows;
      const c = shape.getContext('2d');
      c.setTransform(car.size / cell, 0, 0, car.size / cell, car.x / cell, car.y / cell);
      c.save();
      onSprings(c);
      if (body.naturalWidth) c.drawImage(body, ...BODY);
      c.restore();
      c.beginPath();
      for (const x of WHEELS) { c.moveTo(x + TYRE, HUB); c.arc(x, HUB, TYRE, 0, 7); }
      c.fill();
      const pixels = c.getImageData(0, 0, cols, rows).data;
      // The air splits low on the car, so most of it goes over.
      const split = Math.max(0, ground - (car.y + (236 + sagAt(518)) * car.size)) * 0.92;
      solid.fill(0);
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        const k = j * cols + i;
        if (pixels[k * 4 + 3] > 110) { solid[k] = 1; wall[k] = split; }
        if (hand && !drag && (i * cell - hand.x) ** 2 + (j * cell - hand.y) ** 2 < 900) {
          solid[k] = 1;
          wall[k] = Math.max(0, ground - hand.y);
        }
      }
      marked = front.sag + rear.sag;
      dirty = false;
    }

    function solve(times) {
      for (let t = 0; t < times; t++) for (let j = 1; j < rows - 1; j++) {
        let k = j * cols + 1;
        for (let i = 1; i < cols - 1; i++, k++) {
          if (solid[k]) flow[k] = wall[k];
          else flow[k] += 1.82 * ((flow[k - 1] + flow[k + 1] + flow[k - cols] + flow[k + cols]) * 0.25 - flow[k]);
        }
      }
      for (let j = 1; j < rows - 1; j++) flow[j * cols + cols - 1] = flow[j * cols + cols - 2];
    }

    function reset() {
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      if (!width || !height) return;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      g.setTransform(ratio, 0, 0, ratio, 0, 0);
      cell = width < 700 ? 7 : 9;
      cols = Math.ceil(width / cell) + 1;
      rows = Math.ceil(height / cell) + 1;
      flow = new Float32Array(cols * rows);
      solid = new Uint8Array(cols * rows);
      wall = new Float32Array(cols * rows);
      hand = drag = null;
      fall = 0;
      rolling = 1;
      sparks = [];
      under = Array.from({ length: 26 }, (_, i) => ({ x: Math.random() * 1150, f: 0.12 + (i % 5) * 0.19, trail: [] }));
      placeCar();
      resetSmoke();
      settle();
      for (let j = 0; j < rows; j++) flow.fill(Math.max(0, ground - j * cell), j * cols, (j + 1) * cols);
      markSolid();
      solve(260);
      const small = width < 700, count = Math.round(ground / (small ? 17 : 19));
      lines = [];
      for (let row = 0; row < count; row++) for (let n = 0; n < (small ? 8 : 14); n++) {
        const x = Math.random() * width, y = (row + 0.5) * ground / count;
        lines.push({ x, y, startX: x, startY: y, trail: [] });
      }
    }

    function airAt(x, y) {
      const px = Math.max(0, Math.min(cols - 2, x / cell)), py = Math.max(0, Math.min(rows - 2, y / cell));
      const i = px | 0, j = py | 0, fx = px - i, fy = py - j;
      const across = (a, b) => (flow[Math.max(0, b - 1) * cols + a] - flow[Math.min(rows - 1, b + 1) * cols + a]) / (2 * cell);
      const down = (a, b) => (flow[b * cols + Math.min(cols - 1, a + 1)] - flow[b * cols + Math.max(0, a - 1)]) / (2 * cell);
      const mix = (f) => (f(i, j) * (1 - fx) + f(i + 1, j) * fx) * (1 - fy) + (f(i, j + 1) * (1 - fx) + f(i + 1, j + 1) * fx) * fy;
      return [mix(across), mix(down)];
    }

    const clampIndex = (value, count) => Math.min(count - 1, Math.max(0, Math.round(value / cell)));
    const isSolid = (x, y) => solid[clampIndex(y, rows) * cols + clampIndex(x, cols)];

    function moveAir(dt) {
      const pace = speed.value / 100 * (width < 700 ? 150 : 270) * dt;
      const longest = 2 * Math.max(6, Math.round(TRAIL_SECONDS / frameTime));
      for (const p of lines) {
        const [u, v] = airAt(p.x, p.y), x = p.x + u * pace, y = p.y + v * pace;
        p.force = Math.hypot(u, v);
        if (x > width || y < 0 || y > ground || p.force < 0.04 || isSolid(x, y)) {
          p.x = -Math.random() * 30;
          p.y = p.startY;
          p.trail = [];
          continue;
        }
        p.x = x;
        p.y = y;
        if (x >= 0) p.trail.push(x, y);
        if (p.trail.length > longest) p.trail.splice(0, p.trail.length - longest);
      }
      spin += dt * speed.value / 100 * 9 * rolling;
    }

    function drawAir() {
      const tails = [new Path2D(), new Path2D(), new Path2D()], heads = [new Path2D(), new Path2D(), new Path2D()];
      for (const { trail, force } of lines) {
        if (trail.length < 4) continue;
        const kind = force > 1.22 ? 2 : force > 0.8 ? 1 : 0, middle = (trail.length >> 2) * 2;
        tails[kind].moveTo(trail[0], trail[1]);
        for (let k = 2; k <= middle; k += 2) tails[kind].lineTo(trail[k], trail[k + 1]);
        heads[kind].moveTo(trail[middle], trail[middle + 1]);
        for (let k = middle + 2; k < trail.length; k += 2) heads[kind].lineTo(trail[k], trail[k + 1]);
      }
      g.lineCap = g.lineJoin = 'round';
      [COLORS.slow, COLORS.line, COLORS.fast].forEach((color, kind) => {
        g.strokeStyle = color;
        g.lineWidth = kind === 2 ? 2.2 : 1.6;
        g.globalAlpha = 0.3;
        g.stroke(tails[kind]);
        g.globalAlpha = 0.95;
        g.stroke(heads[kind]);
      });
      g.globalAlpha = 1;
    }

    function drawCar() {
      g.save();
      g.translate(car.x, car.y);
      g.scale(car.size, car.size);
      g.imageSmoothingQuality = 'high';
      g.lineCap = 'round';

      // Everything on the springs.
      g.save();
      onSprings(g);
      if (body.naturalWidth) g.drawImage(body, ...BODY);
      g.restore();

      // Wheels, with a flash of color that shows them turning.
      for (const x of WHEELS) {
        if (wheel.naturalWidth) {
          g.save();
          g.translate(x, HUB);
          g.rotate(-spin);
          g.drawImage(wheel, -59, -59, 118, 118);
          g.restore();
        }
        g.beginPath();
        g.arc(x, HUB, 45, -spin, -spin + 1.3);
        g.moveTo(x + Math.cos(Math.PI - spin) * 45, HUB + Math.sin(Math.PI - spin) * 45);
        g.arc(x, HUB, 45, Math.PI - spin, Math.PI - spin + 1.3);
        g.strokeStyle = COLORS.fast;
        g.lineWidth = 3;
        g.stroke();
      }
      g.restore();
      g.fillStyle = COLORS.tyre;
      g.fillRect(0, ground, width, 2);
    }

    function draw() {
      g.clearRect(0, 0, width, height);
      drawAir();
      drawUnder();
      drawSmoke();
      drawCar();
      drawSparks();
    }

    // Motion turned off: one still picture, drawn again only when something is changed.
    function drawStill() {
      settle();
      sparks = [];
      if (dirty) { markSolid(); solve(120); }
      frameTime = 1 / 60;
      for (const p of lines) { p.x = p.startX; p.y = p.startY; p.trail = []; }
      for (const p of [...under, ...smoke, ...swirls]) p.trail = [];
      for (let i = 0; i < 24; i++) { moveAir(frameTime); moveUnder(frameTime); moveSmoke(frameTime); }
      spin = 0;
      draw();
    }

    function dropCar(dt) {
      if (drag || !inTheAir()) return;
      fall += (GRAVITY + DOWNFORCE * (speed.value / 100) ** 2) * dt;
      car.y = Math.min(restHeight(), car.y + fall * dt);
      if (!inTheAir()) {
        // The springs take the hit. A hard landing bounces once.
        const hit = fall;
        if (hit > 0) {
          front.speed += hit / car.size * 0.45;
          rear.speed += hit / car.size * 0.55;
          if (hit > 500) burst(740, Math.min(60, hit / 18), 1.1);
        }
        land();
        if (hit > 750) { fall = -hit * 0.17; car.y -= 1.5; }
      }
      dirty = true; // the air flows around wherever the car is now
    }

    let visible = false, frame = 0, last = 0;
    const step = (now) => {
      frame = 0;
      if (reducedMotion.matches) { drawStill(); return; }
      const dt = last ? Math.min(0.033, (now - last) / 1000) : 1 / 60;
      last = now;
      frameTime += (dt - frameTime) * 0.05;
      dropCar(dt);
      suspend(dt);
      // Off the ground the wheels run down. Back on it they spin up again.
      rolling = inTheAir() ? Math.max(0, rolling - dt / 2) : Math.min(1, rolling + dt / 0.8);
      if (dirty) markSolid();
      solve(24);
      moveAir(dt);
      moveUnder(dt); moveSmoke(dt);
      draw();
      frame = requestAnimationFrame(step);
    };
    const refresh = () => {
      if (!visible || !width) { cancelAnimationFrame(frame); frame = last = 0; return; }
      if (!frame) frame = requestAnimationFrame(step);
    };
    const change = () => { dirty = true; refresh(); };

    const point = (e) => {
      const box = canvas.getBoundingClientRect();
      return { x: e.clientX - box.left, y: e.clientY - box.top };
    };
    const moveHand = (p) => { hand = p.y < ground ? p : null; };

    // The air: a finger or the mouse gets in its way.
    canvas.addEventListener('pointerdown', (e) => { if (!drag) { moveHand(point(e)); change(); } });
    canvas.addEventListener('pointermove', (e) => { if (!drag) { moveHand(point(e)); change(); } });
    const lift = (e) => { if (!drag && e.pointerType !== 'mouse') { hand = null; change(); } };
    canvas.addEventListener('pointerup', lift);
    canvas.addEventListener('pointercancel', lift);
    canvas.addEventListener('pointerleave', () => { if (!drag) { hand = null; change(); } });

    // The car: a drag that starts on it picks it up. It does not scroll the page.
    const drop = () => {
      drag = null;
      grip.classList.remove('is-grabbing');
      if (reducedMotion.matches) land();
      change();
    };
    const release = (e) => { if (drag && e.pointerId === drag.id) drop(); };

    grip.addEventListener('pointerdown', (e) => {
      if (e.button || drag) return;
      const p = point(e);
      drag = { x: p.x - car.x, y: p.y - car.y, id: e.pointerId };
      hand = null;
      fall = 0;
      grip.setPointerCapture(e.pointerId);
      grip.classList.add('is-grabbing');
      change();
    });
    grip.addEventListener('pointermove', (e) => {
      const p = point(e);
      if (!drag) { moveHand(p); change(); return; }
      if (e.pointerId !== drag.id) return;
      car.x = Math.max(-300 * car.size, Math.min(width - 700 * car.size, p.x - drag.x));
      car.y = Math.max(height * 0.12, Math.min(restHeight(), p.y - drag.y));
      label.classList.add('is-gone');
      change();
    });
    grip.addEventListener('pointerup', release);
    grip.addEventListener('pointercancel', release);
    grip.addEventListener('lostpointercapture', release);
    window.addEventListener('blur', () => { if (drag) drop(); });
    speed.addEventListener('input', refresh);
    body.addEventListener('load', () => { traceSkin(); change(); });
    wheel.addEventListener('load', change);
    body.src = new URL('car-body.webp', CAR_IMAGES);
    wheel.src = new URL('car-wheel.webp', CAR_IMAGES);
    reducedMotion.addEventListener('change', () => {
      if (reducedMotion.matches && !drag) land();
      change();
    });

    // Starts at once, and again when the window or the text changes size.
    new ResizeObserver(() => { reset(); change(); }).observe(canvas);
    new ResizeObserver(() => { if (width) { reset(); change(); } }).observe($('tunnel-copy'));
    new IntersectionObserver((entries) => { visible = entries[entries.length - 1].isIntersecting;
      // Nobody sees it fall off screen, so it is simply back on the ground.
      if (!visible && !drag && width && inTheAir()) { land(); rolling = 1; settle(); sparks = []; markSolid(); }
      refresh();
    }).observe(canvas);
  }

  /* Terminal: types itself once, when you get to it */

  function startTerminal() {
    const term = $('term'), text = $('term-text'), cursor = $('cursor');
    if (reducedMotion.matches) return;
    const lines = [...text.querySelectorAll('p:not(.rest)')], rest = cursor.parentElement;
    text.classList.add('is-typing');

    const moveCursor = (line, letters) => {
      cursor.style.transform = line ? `translate(${letters}ch, ${line.offsetTop - rest.offsetTop}px)` : '';
    };
    moveCursor(lines[0], 0);

    const finish = () => {
      text.classList.remove('is-typing');
      for (const line of lines) line.style.clipPath = '';
      moveCursor(null);
    };

    const type = (index, letters) => {
      const line = lines[index];
      if (!line || reducedMotion.matches) { finish(); return; }
      const isCommand = line.classList.contains('cmd'), length = line.textContent.length;
      line.classList.add('is-typed');
      if (isCommand && letters < length) {
        line.style.clipPath = `inset(0 calc(100% - ${letters + 1}ch) 0 0)`;
        moveCursor(line, letters + 1);
        setTimeout(type, 55, index, letters + 1);
        return;
      }
      line.style.clipPath = '';
      moveCursor(lines[index + 1], 0);
      setTimeout(type, isCommand ? 450 : 220, index + 1, 0);
    };

    new IntersectionObserver((entries, observer) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      observer.disconnect();
      type(0, 0);
    }, { threshold: 0.35 }).observe(term);

    // It turns a little towards the mouse.
    term.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || reducedMotion.matches) return;
      const box = term.getBoundingClientRect();
      term.style.setProperty('--turn', ((e.clientX - box.left) / box.width - 0.5) * 12 + 'deg');
      term.style.setProperty('--tip', (0.5 - (e.clientY - box.top) / box.height) * 9 + 'deg');
    });
  }

  /* Timeline: the first time, scrolling down the page moves it sideways. After that you drag or swipe it. */

  function startRoad() {
    const road = $('road'), pin = $('road-pin'), track = $('road-track'), root = document.documentElement;
    const HOLD = 120; // a little more scrolling on the last card before the page goes on
    let pinned = false, started = false, reachedEnd = false, done = false, distance = 0, settle = 0, from = null;

    const top = () => road.getBoundingClientRect().top + window.scrollY;

    // Changes the height of the section. If that happens above the window, the page stays where it was.
    const keepPlace = (change) => {
      const next = road.nextElementSibling;
      const passed = road.getBoundingClientRect().bottom <= 0;
      const before = next.getBoundingClientRect().top;
      root.style.overflowAnchor = 'none';
      change();
      const moved = next.getBoundingClientRect().top - before;
      if (passed && moved) window.scrollBy({ top: moved, behavior: 'instant' });
      requestAnimationFrame(() => requestAnimationFrame(() => { root.style.overflowAnchor = ''; }));
    };

    // Reads where the page is and moves the timeline to match.
    const follow = () => {
      if (!pinned) return;
      const box = road.getBoundingClientRect(), along = -box.top;
      track.scrollLeft = Math.max(0, Math.min(distance, along));
      // Seen means followed from its first half to the last card, however big the scroll steps are.
      if (along >= 0 && along < distance / 2 && box.bottom > 0) started = true;
      if (started && along >= distance - 1) reachedEnd = true;
    };

    const layout = () => keepPlace(() => {
      // Only pinned if all of it fits on the screen.
      pinned = !done && !reducedMotion.matches && pin.offsetHeight <= window.innerHeight + 1;
      road.classList.toggle('is-pinned', pinned);
      distance = track.scrollWidth - track.clientWidth;
      road.style.height = pinned ? `${pin.offsetHeight + distance + HOLD}px` : '';
      follow();
    });

    // Once the end has been seen, it turns into a normal section as soon as it is off the screen.
    const finish = () => {
      const box = road.getBoundingClientRect();
      if (box.bottom > 0 && box.top < window.innerHeight) return;
      done = true;
      layout();
      window.removeEventListener('scroll', scrolled);
    };
    const scrolled = () => {
      follow();
      clearTimeout(settle);
      if (reachedEnd && pinned) settle = setTimeout(finish, 160); // waits until the scrolling has stopped
    };

    window.addEventListener('scroll', scrolled, { passive: true });
    window.addEventListener('resize', layout);
    reducedMotion.addEventListener('change', layout);
    new ResizeObserver(layout).observe(pin);
    layout();

    track.addEventListener('pointerdown', (e) => {
      if (pinned || e.pointerType !== 'mouse' || e.button) return;
      from = { x: e.clientX, left: track.scrollLeft };
      track.setPointerCapture(e.pointerId);
      track.classList.add('is-dragging');
    });
    track.addEventListener('pointermove', (e) => {
      if (from) track.scrollLeft = from.left - (e.clientX - from.x) * 1.4;
    });
    const release = () => { from = null; track.classList.remove('is-dragging'); };
    track.addEventListener('pointerup', release);
    track.addEventListener('pointercancel', release);

    track.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
      const stop = track.querySelector('li').offsetWidth;
      // While pinned, the keys scroll the page, and the timeline follows.
      const now = pinned ? Math.max(0, Math.min(distance, window.scrollY - top())) : track.scrollLeft;
      const to = { ArrowRight: now + stop, ArrowLeft: now - stop, Home: 0, End: track.scrollWidth }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      const behavior = reducedMotion.matches ? 'auto' : 'smooth';
      if (pinned) window.scrollTo({ top: top() + Math.max(0, Math.min(distance, to)), behavior });
      else track.scrollTo({ left: to, behavior });
    });
  }

  startTunnel();
  startTerminal();
  startRoad();
})();
