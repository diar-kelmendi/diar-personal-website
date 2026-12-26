// Two-element wing. Attached flow: 2D vortex panel method (stream function form, Kutta on each element).
// Above 15 on the slider the breakaway is a simplified illustration, not a solution.
class Wing {
  static section(chord, m, t, le, deg, n) {
    const pts = [], p = 0.4;
    for (let i = 0; i <= n; i++) {
      const lower = i <= n / 2, u = lower ? 1 - i / (n / 2) : i / (n / 2) - 1;
      const x = (1 - Math.cos(Math.PI * u)) / 2;
      const yt = 5 * t * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4);
      const yc = -(x < p ? m / (p * p) * (2 * p * x - x * x) : m / ((1 - p) ** 2) * (1 - 2 * p + 2 * p * x - x * x));
      const y = yc + (lower ? -yt : yt), a = deg * Math.PI / 180;
      pts.push([le[0] + chord * (x * Math.cos(a) - y * Math.sin(a)), le[1] + chord * (x * Math.sin(a) + y * Math.cos(a))]);
    }
    return pts;
  }
  // open goes from 0 (DRS closed) to 1 (DRS open). The flap turns around its trailing edge,
  // so its front lifts and the gap gets bigger.
  shape(a, open = 0) {
    const n = 40, tm = a * 0.5, tf = 16 + a * 1.35, r = tm * Math.PI / 180;
    const rot = (x, y) => [-0.55 + x * Math.cos(r) - y * Math.sin(r), -0.02 + x * Math.sin(r) + y * Math.cos(r)];
    let le = rot(0.915, 0.075), deg = tf;
    if (open) {
      const rad = Math.PI / 180, te = [le[0] + 0.46 * Math.cos(tf * rad), le[1] + 0.46 * Math.sin(tf * rad)];
      deg = tf + (3 - tf) * open;
      le = [te[0] - 0.46 * Math.cos(deg * rad), te[1] - 0.46 * Math.sin(deg * rad)];
    }
    return { n, tf: deg, els: [Wing.section(0.95, 0.055, 0.12, [-0.55, -0.02], tm, n), Wing.section(0.46, 0.075, 0.11, le, deg, n)] };
  }
  solve(a, open = 0) {
    const { n, tf, els } = this.shape(a, open);
    const P = [];
    els.forEach((e, k) => { for (let i = 0; i < n; i++) { const [ax, ay] = e[i], [bx, by] = e[i + 1], L = Math.hypot(bx - ax, by - ay); P.push({ ax, ay, c: (bx - ax) / L, s: (by - ay) / L, L, k, mx: (ax + bx) / 2, my: (ay + by) / 2 }); } });
    const N = P.length, M = N + 2, A = [];
    for (let i = 0; i < N; i++) {
      const row = new Float64Array(M + 1), q = P[i];
      for (let j = 0; j < N; j++) {
        const p = P[j], dx = q.mx - p.ax, dy = q.my - p.ay, x = dx * p.c + dy * p.s, y = -dx * p.s + dy * p.c;
        const F = (u) => { const d = u * u + y * y; return d < 1e-18 ? 0 : u * 0.5 * Math.log(d) - u + (Math.abs(y) < 1e-12 ? 0 : y * Math.atan(u / y)); };
        row[j] = -(F(x) - F(x - p.L)) / (2 * Math.PI);
      }
      row[N + q.k] = -1; row[M] = -q.my; A.push(row);
    }
    for (let k = 0; k < 2; k++) { const row = new Float64Array(M + 1); row[k * n] = 1; row[k * n + n - 1] = 1; A.push(row); }
    for (let c = 0; c < M; c++) {
      let b = c; for (let i = c + 1; i < M; i++) if (Math.abs(A[i][c]) > Math.abs(A[b][c])) b = i;
      [A[c], A[b]] = [A[b], A[c]];
      for (let i = c + 1; i < M; i++) { const f = A[i][c] / A[c][c]; if (f) for (let j = c; j <= M; j++) A[i][j] -= f * A[c][j]; }
    }
    const g = new Float64Array(M);
    for (let i = M - 1; i >= 0; i--) { let v = A[i][M]; for (let j = i + 1; j < M; j++) v -= A[i][j] * g[j]; g[i] = v / A[i][i]; }
    P.forEach((p, i) => { p.g = g[i] / (2 * Math.PI); });
    return { els, P, tf, open, body: [g[N], g[N + 1]], circ: P.reduce((s, p, i) => s + g[i] * p.L, 0) };
  }
  vel(P, X, Y) {
    let u = 1, v = 0;
    for (const p of P) {
      const dx = X - p.ax, dy = Y - p.ay, x = dx * p.c + dy * p.s, y = -dx * p.s + dy * p.c;
      const ul = -p.g * (Math.atan2(y, x - p.L) - Math.atan2(y, x));
      const vl = p.g * 0.5 * Math.log((x * x + y * y + 1e-9) / ((x - p.L) ** 2 + y * y + 1e-9));
      u += ul * p.c - vl * p.s; v += ul * p.s + vl * p.c;
    }
    return [u, v];
  }
  // The same sum, but panels more than three lengths away count as a single vortex at their middle.
  // Much quicker, so the flap can swing smoothly. Only used while DRS is open or moving.
  quickVel(P, X, Y) {
    let u = 1, v = 0; const near = [];
    for (const p of P) {
      const dx = X - p.mx, dy = Y - p.my, d = dx * dx + dy * dy;
      if (d < 9 * p.L * p.L) { near.push(p); continue; }
      const k = p.g * p.L / d; u -= k * dy; v += k * dx;
    }
    if (near.length) { const [un, vn] = this.vel(near, X, Y); u += un - 1; v += vn; }
    return [u, v];
  }
  static inside(e, x, y) {
    let c = false;
    for (let i = 0, j = e.length - 1; i < e.length; j = i++) if ((e[i][1] > y) !== (e[j][1] > y) && x < (e[j][0] - e[i][0]) * (y - e[i][1]) / (e[j][1] - e[i][1]) + e[i][0]) c = !c;
    return c;
  }
  trace(S, x, y, dir, stop, step = 1) {
    const out = [], vel = S.open ? this.quickVel : this.vel;
    for (let i = 0; i < 420; i++) {
      const near = x > -0.75 && x < 1.0 && y > -0.35 && y < 0.6;
      const h = (near ? 0.014 : 0.06) * step * dir;
      let [u, v] = vel.call(this, S.P, x, y), s = Math.hypot(u, v) || 1;
      [u, v] = vel.call(this, S.P, x + u / s * h / 2, y + v / s * h / 2); s = Math.hypot(u, v) || 1;
      let nx = x + u / s * h, ny = y + v / s * h;
      for (const e of S.els) if (Wing.inside(e, nx, ny)) { nx = x + h; ny = y; let k = 0; while (Wing.inside(e, nx, ny) && k++ < 40) ny += y > e[0][1] - 0.1 ? 0.004 : -0.004; }
      x = nx; y = ny; out.push([x, y, s]);
      if (x > stop || x < -2.8) break;
    }
    return out;
  }
  // The stream value of a point. It stays the same all along an air line.
  stream(S, x, y) {
    let psi = y;
    for (const p of S.P) psi -= p.g * p.L * 0.5 * Math.log((x - p.mx) ** 2 + (y - p.my) ** 2);
    return psi;
  }
  // While the flap swings, an air line sometimes has to change from passing under a wing part to passing over it.
  // It does that when its stream value equals the wing part's own. Near that moment the line fades out and back in,
  // so it never jumps. 1 is fully visible, 0 is hidden.
  visible(S, x, y) {
    const psi = this.stream(S, x, y);
    const u = Math.max(0, Math.min(1, (Math.min(...S.body.map((b) => Math.abs(psi - b))) - 0.014) / 0.04));
    const ends = Math.min(1, S.open / 0.01, (1 - S.open) / 0.01);
    return 1 - ends * (1 - u * u * (3 - 2 * u));
  }
  // The breakaway depends on the flap's own angle, so opening DRS makes the air attach again.
  // Frames of the swing use bigger steps to stay quick, and are not kept.
  flow(a, open = 0) {
    this.cache = this.cache || {};
    const key = open === 1 ? 'open' + a : open ? null : a;
    if (this.cache[key]) return this.cache[key];
    const S = this.solve(a, open), flap = S.els[1], swinging = open > 0 && open < 1, step = swinging ? 2 : 1;
    const sev = Math.max(0, Math.min(1, ((open ? (S.tf - 16) / 1.35 : a) - 15) / 9));
    // While the flap swings, the breakaway fades from its full closed shape (1) to none (0).
    const sevClosed = Math.max(0, Math.min(1, (a - 15) / 9)), left = sev / (sevClosed || 1);
    const fade = swinging ? left * left * (3 - 2 * left) : 1;
    let sep = null;
    if (sev > 0) {
      const index = (v) => { const f = 0.86 - 0.7 * v; return 20 * (1 - Math.acos(1 - 2 * f) / Math.PI); };
      const point = (i) => { const p = flap[i], q = flap[i - 1]; return [p[0], p[1], (q[1] - p[1]) / (q[0] - p[0])]; };
      let [x, y, slope] = point(Math.round(index(sev)));
      if (swinging) {
        const i = index(sev) + (Math.round(index(sevClosed)) - index(sevClosed)) * left, u = i - Math.floor(i);
        const p = point(Math.floor(i)), q = point(Math.floor(i) + 1);
        [x, y, slope] = p.map((v, k) => v + (q[k] - v) * u);
      }
      sep = { x, y, m: slope * (0.62 - 0.4 * sev), te: flap[0] };
    }
    const shear = (x) => sep.y - 0.01 + sep.m * 0.45 * (1 - Math.exp(-(x - sep.x) / 0.45));
    const lines = [];
    for (let n = 0; n < 27; n++) lines.push([[-2.7, -0.82 + n * 0.066 + (n % 2) * 0.004, 1], ...this.trace(S, -2.7, -0.82 + n * 0.066, 1, 2.6, step)]);
    const alpha = swinging ? lines.map((l) => this.visible(S, -2.7, l[0][1])) : null;
    if (swinging) alpha.push(1, 1);
    const cut = (l) => {
      if (!swinging || l.length < 2 || l[0][0] > -2.8) return l;
      const u = (-2.8 - l[0][0]) / (l[1][0] - l[0][0]);
      l[0] = l[0].map((v, i) => v + (l[1][i] - v) * u);
      return l;
    };
    const te = S.els[0][0], le = flap[20], gx = (te[0] + le[0]) / 2, gy = (te[1] + le[1]) / 2;
    for (const off of [-0.008, 0.012]) lines.push(cut([...this.trace(S, gx, gy + off, -1, 2.6, step).reverse(), [gx, gy + off, 1.6], ...this.trace(S, gx, gy + off, 1, 2.6, step)]));
    const bend = (l, n) => {
      const at = l.find((p) => p[0] >= sep.x);
      if (!at || at[1] > sep.y + 0.015) return;
      for (const p of l) {
        if (p[0] <= sep.x) continue;
        const d = p[0] - sep.x, lim = shear(p[0]), soft = 0.09 + 0.14 * sev, y = p[1], v = p[2];
        if (p[1] > lim - soft) { p[1] = lim - soft * Math.exp(-(p[1] - (lim - soft)) / soft); p[2] = Math.min(p[2], 1.1); }
        p[1] += sev * 0.03 * Math.min(1, d * 2) * Math.exp(-Math.max(0, lim - p[1]) / 0.22) * Math.sin(d * 11 + n * 1.7);
        // The push grows over the first 0.3 after the breakaway point, so the line curves away and has no corner.
        const u = Math.min(1, d / 0.3), push = u * u * (3 - 2 * u) * fade;
        p[1] = y + (p[1] - y) * push; p[2] = v + (p[2] - v) * push;
      }
    };
    if (sep) lines.forEach(bend);
    const K = 290, map = (x, y) => [640 + K * x, 250 - K * y];
    const f = (p) => p[0].toFixed(1) + ' ' + p[1].toFixed(1);
    let base = '', quick = '', fastest = '';
    const tracks = lines.map((l) => {
      let t = 0, prev = null, on1 = false, on2 = false;
      return l.map(([x, y, s]) => {
        const p = map(x, y);
        if (prev) {
          t += Math.hypot(p[0] - prev[0], p[1] - prev[1]) / Math.max(s, 0.25);
          if (swinging) { prev = p; return [p[0], p[1], t, s]; }
          base += 'L' + f(p);
          const c = s * (1 - 0.18 * sev);
          if (c > 1.28) { quick += (on1 ? '' : 'M' + f(prev)) + 'L' + f(p); on1 = true; } else on1 = false;
          if (c > 1.65) { fastest += (on2 ? '' : 'M' + f(prev)) + 'L' + f(p); on2 = true; } else on2 = false;
        } else base += 'M' + f(p);
        prev = p;
        return [p[0], p[1], t, s];
      });
    });
    const poly = (e) => 'M' + e.map((p) => f(map(p[0], p[1]))).join('L') + 'Z';
    const eddies = [];
    let arrow = '', tag = [0, 0];
    if (sep) {
      const span = sep.te[0] + 0.28 - sep.x, count = 2 + Math.round((swinging ? sevClosed : sev) * 2);
      for (let i = 0; i < count; i++) {
        const x = sep.x + span * (i + 0.8) / (count + 0.3);
        let top = sep.te[1];
        for (let j = 1; j <= 20; j++) { const q = flap[j - 1], p = flap[j]; if (x <= q[0] && x >= p[0]) { top = p[1] + (q[1] - p[1]) * (x - p[0]) / (q[0] - p[0]); break; } }
        const gap = Math.max(0.03, top - shear(x)), c = map(x, shear(x) + gap * 0.5);
        eddies.push([c[0], c[1], Math.min(26, gap * K * 0.4) * fade]);
      }
      // The arrow ends below the lines that come through the gap, and to the right of the main wing's tail.
      const s = map(sep.x, sep.y - 0.03), tip = [s[0] + 18, s[1] + 20], a0 = [tip[0] + 32, s[1] + 108];
      arrow = 'M' + f(a0) + 'Q' + f([tip[0] - 4, tip[1] + 64]) + ' ' + f([tip[0], tip[1] + 2]) + 'M' + f([tip[0] - 11, tip[1] + 18]) + 'L' + f(tip) + 'L' + f([tip[0] + 13, tip[1] + 16]);
      tag = [Math.min(a0[0], 770), a0[1] + 30];
    }
    if (this.ref === undefined) { this.ref = 1; this.ref = Math.abs(this.solve(15).circ); }
    const force = Math.round(100 * Math.abs(S.circ) / this.ref * (1 - 0.55 * sev));
    const result = { base, quick, fastest, main: poly(S.els[0]), flap: poly(flap), tracks, alpha, eddies, arrow, tagX: tag[0], tagY: tag[1], sev, fade: sev > 0 ? fade : 0, force, S, lines, bend: sep ? bend : undefined };
    if (!swinging) this.cache[key] = result;
    return result;
  }
  // The DRS actuator, seen from the side. Drawing only: the airflow does not know about it.
  // The mount and pod sit on the main wing and tilt with it. The rod always ends at the bracket on the flap.
  actuator(a, open = 0) {
    const flap = this.shape(a, open).els[1], tilt = a * 0.5 * Math.PI / 180;
    const at = (x, y) => [640 + 290 * x, 250 - 290 * y], f = (p) => p[0].toFixed(1) + ' ' + p[1].toFixed(1);
    const path = (parts, place) => parts.map((q) => (typeof q === 'string' ? q : f(place(q[0], q[1])))).join(' ');
    const onMain = (x, y) => at(-0.55 + x * Math.cos(tilt) - y * Math.sin(tilt), -0.02 + x * Math.sin(tilt) + y * Math.cos(tilt));
    const mount = path(['M', [0.35, -0.01], 'C', [0.37, 0.05], [0.285, 0.19], [0.32, 0.34], 'C', [0.35, 0.465], [0.46, 0.54], [0.64, 0.536],
      'L', [0.64, 0.511], 'C', [0.48, 0.51], [0.39, 0.44], [0.36, 0.33], 'C', [0.335, 0.21], [0.39, 0.06], [0.46, -0.01], 'Z'], onMain);
    // Bracket: on top of the flap, a quarter of the way back from its front (between points 26 and 27).
    const mix = (p, q, u) => [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u];
    const foot = mix(flap[26], flap[27], 0.66), te = flap[0], le = flap[20], chord = Math.hypot(te[0] - le[0], te[1] - le[1]);
    const cx = (te[0] - le[0]) / chord, cy = (te[1] - le[1]) / chord;
    const onFlap = (x, y) => at(foot[0] + x * cx - y * cy, foot[1] + x * cy + y * cx);
    const joint = onFlap(0, 0.045);
    const bracket = path(['M', [-0.035, -0.012], 'L', [-0.012, 0.045], [0.012, 0.045], [0.035, -0.012], 'Z'], onFlap);
    // The pod turns on its mount to keep pointing at the bracket, so the rod slides straight in and out.
    const pod = onMain(0.645, 0.522), length = Math.hypot(joint[0] - pod[0], joint[1] - pod[1]);
    const dx = (joint[0] - pod[0]) / length, dy = (joint[1] - pod[1]) / length;
    const onPod = (x, y) => [pod[0] + x * dx - y * dy, pod[1] + x * dy + y * dx];
    const shell = path(['M', [-38, 0], 'C', [-37, -7], [-20, -10], [-6, -9], 'C', [8, -8], [20, -6], [32, -4.5], 'L', [32, 4.5],
      'C', [20, 6], [8, 8], [-6, 9], 'C', [-20, 10], [-37, 7], [-38, 0], 'Z', 'M', [23, -5.5], 'L', [23, 5.5]], onPod);
    return { mount, bracket, pod: shell, rod: 'M' + f(onPod(20, 0)) + 'L' + f(joint), joint, pivot: at(te[0], te[1]), length };
  }
  // Extra lines above the top one, for when the air is breaking away. Same airflow, same spacing, same breakaway shape.
  above(fl) {
    if (fl.extra) return fl.extra;
    const { S, sev } = fl, quick = { P: S.P, els: S.els, open: 1 }, lines = []; // open: 1 picks the quicker sum in trace()
    for (let n = 27; n < 35; n++) {
      const y = -0.82 + n * 0.066, l = [[-2.7, y + (n % 2) * 0.004, 1], ...this.trace(quick, -2.7, y, 1, 2.6, 2)];
      if (fl.bend) fl.bend(l, n);
      lines.push(l);
    }
    // An extra line is hidden while it runs almost on top of one of the two lines through the gap,
    // or while it is about to change from passing under a wing part to passing over it.
    const avoid = [...S.body, ...fl.lines.slice(27).map((l) => this.stream(S, l[0][0], l[0][1]))];
    const clear = lines.map((l) => {
      const psi = this.stream(S, -2.7, l[0][1]), u = Math.max(0, Math.min(1, (Math.min(...avoid.map((g) => Math.abs(psi - g))) - 0.012) / 0.02));
      return u * u * (3 - 2 * u);
    });
    const tracks = lines.map((l) => {
      let t = 0, prev = null;
      return l.map(([x, y, s]) => {
        const p = [640 + 290 * x, 250 - 290 * y];
        if (prev) t += Math.hypot(p[0] - prev[0], p[1] - prev[1]) / Math.max(s, 0.25);
        prev = p;
        return [p[0], p[1], t, s];
      });
    });
    return (fl.extra = { lines, tracks, alpha: clear.map(() => 1), clear, sev });
  }
  fit(cv) {
    const r = Math.min(window.devicePixelRatio || 1, 2), w = cv.clientWidth, h = cv.clientHeight;
    if (cv.width !== Math.round(w * r) || cv.height !== Math.round(h * r)) { cv.width = Math.round(w * r); cv.height = Math.round(h * r); }
    const c = cv.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height);
    return [c, w, h, r];
  }
  // extra (0 to 1) is how visible the extra lines above the wing are.
  drawAir(cv, fl, clock, col, extra = 0) {
    const [c, w, h, r] = this.fit(cv), k = Math.max(w / 1280, h / 440);
    c.setTransform(k * r, 0, 0, k * r, (w - 1280 * k) / 2 * r, (h - 440 * k) / 2 * r);
    const more = extra > 0 ? this.above(fl) : null, strength = more && more.clear.map((v) => v * extra);
    if (fl.alpha) this.drawLines(c, fl.tracks, fl.alpha, fl.sev, col);
    if (more) this.drawLines(c, more.tracks, more.alpha, more.sev, col, strength);
    if (fl.alpha || more) this.drawWing(c, fl.S.els, col);
    c.lineCap = 'round';
    (more ? [...fl.tracks, ...more.tracks] : fl.tracks).forEach((tr, n) => {
      const m = n - fl.tracks.length;
      c.globalAlpha = m >= 0 ? more.alpha[m] * strength[m] : fl.alpha ? fl.alpha[n] : 1;
      if (!c.globalAlpha) return;
      const T = tr[tr.length - 1][2], gap = 340;
      for (let t = (clock * 220 + n * 137) % gap; t < T; t += gap) {
        let a = 0, b = tr.length - 1;
        while (b - a > 1) { const m = (a + b) >> 1; if (tr[m][2] < t) a = m; else b = m; }
        const s = tr[a][3], from = t - 36;
        c.strokeStyle = s > 1.28 ? col.fast : col.dash; c.lineWidth = s > 1.65 ? 6 : s > 1.28 ? 4.5 : 3;
        c.beginPath(); c.moveTo(tr[a][0], tr[a][1]);
        for (let i = a - 1; i >= 0 && tr[i][2] > from; i--) c.lineTo(tr[i][0], tr[i][1]);
        c.stroke();
      }
    });
    c.globalAlpha = 1; c.strokeStyle = col.warn; c.lineWidth = 3.5;
    fl.eddies.forEach(([x, y, rad], i) => {
      for (let j = 0; j < 3; j++) { const a = clock * (5 + i) + j * 2.09; c.beginPath(); c.arc(x, y, rad * (1 - j * 0.22), a, a + 1.5); c.stroke(); }
    });
  }
  // While the flap swings, the lines and the wing are drawn here instead of in the SVG, which is much quicker.
  // Same colours and widths as .air-base, .air-quick and .air-fast in style.css.
  // alpha fades a line only where it passes the wing. strength fades the whole line.
  drawLines(c, tracks, alpha, sev, col, strengths) {
    const slow = 1 - 0.18 * sev;
    c.lineCap = 'butt'; c.lineJoin = 'round';
    for (const [min, color, width, strength] of [[0, col.line, 1.1, 0.6], [1.28, col.fast, 1.6, 0.65], [1.65, col.fast, 3, 0.75]]) {
      c.lineWidth = width;
      tracks.forEach((tr, n) => {
        c.globalAlpha = strength * (strengths ? strengths[n] : 1);
        if (!c.globalAlpha) return;
        c.strokeStyle = color;
        if (alpha[n] < 1) {
          const g = c.createLinearGradient(240, 0, 1100, 0), faded = color + Math.round(alpha[n] * 255).toString(16).padStart(2, '0');
          g.addColorStop(0, color); g.addColorStop(0.25, faded); g.addColorStop(0.75, faded); g.addColorStop(1, color);
          c.strokeStyle = g;
        }
        c.beginPath();
        let drawing = false;
        for (let i = 1; i < tr.length; i++) {
          const p = tr[i - 1], q = tr[i], a = p[3] * slow, b = q[3] * slow;
          if (a < min && b < min) { drawing = false; continue; }
          const u = a < min ? (min - a) / (b - a) : 0, v = b < min ? (min - a) / (b - a) : 1;
          if (!drawing) c.moveTo(p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u);
          c.lineTo(p[0] + (q[0] - p[0]) * v, p[1] + (q[1] - p[1]) * v);
          drawing = v === 1;
        }
        c.stroke();
      });
    }
  }
  drawWing(c, els, col) {
    c.globalAlpha = 1; c.fillStyle = col.wing;
    for (const e of els) { c.beginPath(); for (const p of e) c.lineTo(640 + 290 * p[0], 250 - 290 * p[1]); c.fill(); }
  }
  half(x) {
    if (x < 240) return 105;
    if (x < 440) { const u = (x - 240) / 200; return 105 - 58 * u * u * (3 - 2 * u); }
    return x < 720 ? 47 : x < 1040 ? 47 + 38 * (x - 720) / 320 : 85;
  }
  // Height of the Home car above the tunnel floor, every 10 units from x = 380. It is smoothed, so the
  // air starts to rise before it reaches the car and stays up behind the rear wing.
  lift(x) {
    const CAR = [0, 0, 0, 0, 0.1, 0.5, 1.9, 5.5, 12, 18.4, 22.2, 25.1, 28.2, 32, 34.4, 34.6, 35.9, 38.6, 41.9, 43.3, 44.2,
      47.1, 50.2, 48.6, 46.1, 44, 41.8, 40.2, 40, 42.4, 46.1, 46.7, 46.3, 45.7, 43.4, 40.6, 37.7, 34.9, 32.1, 29.3, 26.7,
      24.3, 22, 19.8, 17.8, 16, 14.3, 12.8, 11.4, 10.1, 8.9, 7.9, 7, 6.2, 5.4, 4.8, 4.2, 3.6, 3.2, 2.8, 2.4, 2.2, 2];
    const i = (x - 380) / 10, n = Math.floor(i);
    return n < 0 || n >= CAR.length - 1 ? 0 : CAR[n] + (CAR[n + 1] - CAR[n]) * (i - n);
  }
  drawTunnel(cv, mist, dt, fan, spin, col) {
    const [c, w, h, r] = this.fit(cv), k = w / 1200;
    c.setTransform(k * r, 0, 0, k * r, 0, 0);
    // Air can use the room between the roof and whatever is under it: the floor, or the car standing on it.
    const roof = (x) => 128 - this.half(x), room = (x) => 124 + this.half(x) - this.lift(x) - roof(x);
    // A streamline keeps the same share t of that room all the way, so lines never cross or enter the car,
    // and they bunch up where the air has to speed up. Behind the car they break into a wake.
    const y = (x, t) => {
      const wake = Math.max(0, Math.min(1, (x - 700) / 130)) * 6 * t;
      return roof(x) + t * room(x) + wake * Math.sin(x * 0.075 - spin * 1.3 + t * 9);
    };
    const speed = (x) => 9000 * fan / room(x);
    c.lineCap = 'round'; c.strokeStyle = col.mist;
    // Faint specks show the clean air around the smoke.
    c.globalAlpha = 0.45;
    for (const m of mist) {
      const v = speed(m.x); m.x += v * dt; if (m.x > 1088) m.x = 12;
      const x0 = Math.max(12, m.x - 4 - v * 0.08);
      // No specks across the three mist pipes.
      if (x0 < 344 && [90, 125, 160].some(py => Math.abs(y(x0, m.t) - py) < 9)) continue;
      c.lineWidth = m.s * 0.8; c.beginPath(); c.moveTo(x0, y(x0, m.t)); c.lineTo((x0 + m.x) / 2, y((x0 + m.x) / 2, m.t)); c.lineTo(m.x, y(m.x, m.t)); c.stroke();
    }
    // One smoke line from the tip of each pipe, thinning out as it spreads behind the car.
    const tips = [90, 125, 160].map(py => (py - roof(343)) / room(343));
    const smoke = c.createLinearGradient(343, 0, 1095, 0);
    for (const [at, a] of [[0, 'e6'], [0.48, 'cc'], [0.66, '66'], [1, '14']]) smoke.addColorStop(at, col.mist + col.mist.slice(1) + a);
    c.globalAlpha = Math.min(1, fan * 10); c.strokeStyle = smoke; c.lineJoin = 'round';
    for (const t of tips) {
      c.lineWidth = 3; c.beginPath(); c.moveTo(343, y(343, t));
      for (let x = 349; x <= 1095; x += 6) c.lineTo(x, y(x, t));
      c.stroke();
    }
    c.globalAlpha = 1;
    c.strokeStyle = col.metal; c.lineWidth = 13;
    for (let i = 0; i < 5; i++) { const q = spin + i * Math.PI * 0.4; c.beginPath(); c.moveTo(1122, 125); c.lineTo(1122 + 8 * Math.sin(q), 125 + 78 * Math.cos(q)); c.stroke(); }
    // A guard mesh over the fan.
    c.strokeStyle = '#73787c'; c.lineWidth = 2.5; c.beginPath();
    for (let gx = 1100; gx <= 1148; gx += 16) { c.moveTo(gx, 44); c.lineTo(gx, 206); }
    for (let gy = 44; gy <= 206; gy += 27) { c.moveTo(1100, gy); c.lineTo(1148, gy); }
    c.stroke();
    // Vapour puffing out of each pipe and riding its own smoke line, faster when the fan is.
    c.fillStyle = col.mist;
    for (const [pipe, t] of tips.entries()) for (let i = 0; i < 7; i++) {
      const p = (spin * 0.11 + i / 7 + pipe * 0.11) % 1, x = 343 + p * 92;
      c.globalAlpha = 0.6 * (1 - p) * Math.min(1, fan * 10);
      c.beginPath(); c.arc(x, y(x, t) + Math.sin(p * 9 + i * 2) * 3 * p, 3 + p * 6, 0, 7); c.fill();
    }
    c.globalAlpha = 1;
  }
  makeMist() {
    return Array.from({ length: 84 }, (_, i) => ({ x: 12 + (i * 397) % 1076, t: 0.04 + 0.92 * ((i * 0.618034) % 1), s: 2 + (i % 3) }));
  }
}
