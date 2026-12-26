// Goals page: the circle around the big goal.
// It is worked out from the letters themselves, so it fits at every size and on any number of lines.
const goal = document.getElementById('big-goal'), circle = document.getElementById('goal-circle');
const ruler = document.createElement('canvas').getContext('2d'), range = document.createRange();

// One box per letter: left, top, right, bottom.
function letterBoxes(size, style) {
  const home = goal.getBoundingClientRect(), boxes = [];
  let text = goal;
  while (text.firstChild) text = text.firstChild;
  ruler.font = `${style.fontWeight} ${size}px ${style.fontFamily}`;
  for (let i = 0; i < text.length; i++) {
    const letter = text.data[i], m = ruler.measureText(letter);
    if (!letter.trim()) continue;
    range.setStart(text, i); range.setEnd(text, i + 1);
    const r = range.getBoundingClientRect(), x = r.left - home.left, base = r.top - home.top + m.fontBoundingBoxAscent;
    boxes.push([x, base - m.actualBoundingBoxAscent, x + r.width, base + m.actualBoundingBoxDescent]);
  }
  return boxes;
}

function drawCircle() {
  const style = getComputedStyle(goal), size = parseFloat(style.fontSize), boxes = letterBoxes(size, style);
  if (!boxes.length) return;
  const clear = size * 0.08 + 2; // from the letters to the middle of the pen line
  const left = Math.min(...boxes.map((b) => b[0])) - size * 0.5, right = Math.max(...boxes.map((b) => b[2])) + size * 0.75;
  const top = Math.min(...boxes.map((b) => b[1])), bottom = Math.max(...boxes.map((b) => b[3]));
  const cx = (left + right) / 2, cy = (top + bottom) / 2, a = (right - left) / 2;

  // How far up and down it must reach to go around every letter. A power of 2 is an ellipse, more is squarer.
  // Start with an ellipse and square it off only until it is no longer too tall.
  let power = 2, up = 0, down = 0;
  for (; power <= 6; power += 0.25) {
    up = down = 0;
    for (const [x1, y1, x2, y2] of boxes) {
      const x = Math.max(cx - x1, x2 - cx) + clear, reach = (1 - (x / a) ** power) ** (1 / power);
      up = Math.max(up, (cy - y1 + clear) / reach);
      down = Math.max(down, (y2 + clear - cy) / reach);
    }
    if (up + down < bottom - top + size * 1.1) break;
  }

  // One turn and a bit, starting at the top and going left. The pen only ever drifts outwards, never into the letters.
  const points = [];
  for (let i = 0; i <= 120; i++) {
    const u = i / 120, angle = -Math.PI / 2 + 0.15 - u * (2 * Math.PI + 0.7), c = Math.cos(angle), s = Math.sin(angle);
    const r = (Math.abs(c) ** power + Math.abs(s) ** power) ** (-1 / power), drift = 1 + 0.13 * Math.sin(Math.PI * u ** 2.2);
    points.push([cx + a * c * r, cy + (s < 0 ? up : down) * s * r * drift]);
  }
  circle.setAttribute('d', 'M' + points.map((p) => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L'));
  circle.classList.add('is-ready');
}

new ResizeObserver(drawCircle).observe(goal);
drawCircle();
document.fonts.ready.then(drawCircle);
