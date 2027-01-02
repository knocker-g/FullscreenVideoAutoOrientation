// Draws assets/icon.svg without any dependency. It understands only what that file uses and
// fails on anything else: rect with rx, absolute M L Q A Z paths, circular arcs, round-capped
// strokes, and rotated groups.
const SIZE = 128;
const SAMPLES = 8; // per pixel and axis
const STEPS = 32; // straight pieces per curve
const OFF_COLORS = { "#FF4138": "#A39299", "#FFFFFF": "#BEC5D0" };

/** The same drawing for one icon: thicker arrows at 16 px, muted colours when off. */
export function variant(svg, size, isOff) {
  let result = size === 16 ? svg.replaceAll('stroke-width="9"', 'stroke-width="11"') : svg;
  if (isOff) for (const [on, off] of Object.entries(OFF_COLORS)) result = result.replaceAll(on, off);
  return result;
}

const rotate = ([x, y], [angle, cx, cy]) => {
  const [sin, cos] = [Math.sin((angle * Math.PI) / 180), Math.cos((angle * Math.PI) / 180)];
  return [cx + (x - cx) * cos - (y - cy) * sin, cy + (x - cx) * sin + (y - cy) * cos];
};

function arcPoints([x1, y1], [rx, ry, , isLarge, isClockwise, x2, y2]) {
  const [dx, dy] = [x2 - x1, y2 - y1];
  const half = Math.hypot(dx, dy) / 2;
  if (rx !== ry || half > rx) throw new Error("unsupported arc");
  const side = (isLarge === isClockwise ? -1 : 1) * (Math.sqrt(rx ** 2 - half ** 2) / (2 * half));
  const [cx, cy] = [(x1 + x2) / 2 - dy * side, (y1 + y2) / 2 + dx * side];
  const start = Math.atan2(y1 - cy, x1 - cx);
  let sweep = Math.atan2(y2 - cy, x2 - cx) - start;
  if (isClockwise && sweep < 0) sweep += 2 * Math.PI;
  if (!isClockwise && sweep > 0) sweep -= 2 * Math.PI;
  return Array.from({ length: STEPS }, (_, index) => {
    const angle = start + (sweep * (index + 1)) / STEPS;
    return [cx + rx * Math.cos(angle), cy + rx * Math.sin(angle)];
  });
}

function pathPoints(d) {
  const points = [];
  for (const [, command, rest] of d.matchAll(/([A-Za-z])([^A-Za-z]*)/g)) {
    const values = rest.match(/-?[\d.]+/g)?.map(Number) ?? [];
    const last = points.at(-1);
    if ((command === "M" || command === "L") && values.length === 2) points.push(values);
    else if (command === "A" && values.length === 7) points.push(...arcPoints(last, values));
    else if (command === "Q" && values.length === 4) {
      const [cx, cy, x, y] = values;
      for (let step = 1; step <= STEPS; step++) {
        const t = step / STEPS;
        const mix = (from, control, to) => (1 - t) ** 2 * from + 2 * t * (1 - t) * control + t ** 2 * to;
        points.push([mix(last[0], cx, x), mix(last[1], cy, y)]);
      }
    } else if (command !== "Z" || values.length > 0) throw new Error(`unsupported path: ${d}`);
  }
  return points;
}

function isInPolygon(x, y, points) {
  let inside = false;
  let [x2, y2] = points.at(-1);
  for (const [x1, y1] of points) {
    if (y1 > y !== y2 > y && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) inside = !inside;
    [x2, y2] = [x1, y1];
  }
  return inside;
}

function isNearLine(x, y, points, distance) {
  for (let index = 1; index < points.length; index++) {
    const [x1, y1] = points[index - 1];
    const [dx, dy] = [points[index][0] - x1, points[index][1] - y1];
    const along = Math.min(1, Math.max(0, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy)));
    if ((x - x1 - along * dx) ** 2 + (y - y1 - along * dy) ** 2 <= distance ** 2) return true;
  }
  return false;
}

/** Skips the exact test outside the box around the points, which is most of the drawing. */
function within(points, margin, contains) {
  const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)];
  const [left, right] = [Math.min(...xs) - margin, Math.max(...xs) + margin];
  const [top, bottom] = [Math.min(...ys) - margin, Math.max(...ys) + margin];
  return (x, y) => x >= left && x <= right && y >= top && y <= bottom && contains(x, y);
}

/** Returns the shapes from back to front as { color, contains(x, y) }. */
function parse(svg) {
  const shapes = [];
  const groups = [];
  for (const [, close, name, text] of svg.matchAll(/<(\/?)(\w+)([^>]*)>/g)) {
    const { fill, stroke, transform, ...at } = Object.fromEntries(
      [...text.matchAll(/([\w-]+)="([^"]*)"/g)].map((match) => match.slice(1)),
    );
    if (name === "svg") {
      if (!close && at.viewBox !== `0 0 ${SIZE} ${SIZE}`) throw new Error("unexpected viewBox");
    } else if (name === "g") {
      if (close) groups.pop();
      else if (!transform) groups.push([0, 0, 0]);
      else if (/^rotate\([\d. ]+\)$/.test(transform)) groups.push(transform.match(/[\d.]+/g).map(Number));
      else throw new Error(`unsupported transform: ${transform}`);
    } else if (name === "rect") {
      const [width, height, radius] = [at.width, at.height, at.rx].map(Number);
      const beyond = (value, length) => Math.max(radius - value, value - (length - radius), 0);
      shapes.push({ color: fill, contains: (x, y) => Math.hypot(beyond(x, width), beyond(y, height)) <= radius });
    } else if (name === "path") {
      const points = pathPoints(at.d).map((point) => groups.reduceRight(rotate, point));
      if (!stroke) shapes.push({ color: fill, contains: within(points, 0, (x, y) => isInPolygon(x, y, points)) });
      else if (fill === "none" && at["stroke-linecap"] === "round") {
        const reach = at["stroke-width"] / 2;
        shapes.push({ color: stroke, contains: within(points, reach, (x, y) => isNearLine(x, y, points, reach)) });
      } else throw new Error("unsupported stroke");
    } else throw new Error(`unsupported element: ${name}`);
  }
  return shapes.map(({ color, contains }) => {
    if (!/^#[\dA-F]{6}$/.test(color)) throw new Error(`unsupported colour: ${color}`);
    return { rgb: [1, 3, 5].map((start) => Number.parseInt(color.slice(start, start + 2), 16)), contains };
  });
}

/** Returns size × size RGBA pixels, smoothed at the edges, with straight alpha. */
export function renderIcon(svg, size) {
  const shapes = parse(svg).reverse();
  const pixels = Buffer.alloc(size * size * 4);
  const toUnit = (pixel, sample) => ((pixel + (sample + 0.5) / SAMPLES) * SIZE) / size;
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const sum = [0, 0, 0];
      let covered = 0;
      for (let sample = 0; sample < SAMPLES ** 2; sample++) {
        const [x, y] = [toUnit(px, sample % SAMPLES), toUnit(py, Math.floor(sample / SAMPLES))];
        const top = shapes.find(({ contains }) => contains(x, y));
        if (!top) continue;
        covered++;
        top.rgb.forEach((value, index) => (sum[index] += value));
      }
      if (covered === 0) continue;
      const alpha = (covered / SAMPLES ** 2) * 255;
      pixels.set([...sum.map((value) => Math.round(value / covered)), Math.round(alpha)], (py * size + px) * 4);
    }
  }
  return pixels;
}
