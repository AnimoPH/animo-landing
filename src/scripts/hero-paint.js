// Paints the hero's distant layers (hills, quarry, tree line, palms) and the
// shared noise texture onto canvases that the WebGL scene uploads as textures.
import { X0, X1, farTop, nearTop, skyline, quarryBottom, QUARRY_X0, QUARRY_X1, treeTop } from './horizon-data.js';

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const lerp = (a, b, t) => a + (b - a) * t;
const pick = (r, list) => list[Math.floor(r() * list.length)];

// A page canvas, or an OffscreenCanvas when painting inside the worker.
function canvas(w, h) {
  if (typeof document === 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// Panorama canvases: photo x in [X0, X1] and photo y in [yTop, yBottom].
function panorama(maxW, yTop, yBottom) {
  const w = Math.min(8192, maxW);
  const k = w / (X1 - X0);
  const h = Math.ceil((yBottom - yTop) * k);
  const cv = canvas(w, h);
  return { cv, ctx: cv.getContext('2d'), k, tx: (x) => (x - X0) * k, ty: (y) => (y - yTop) * k, yTop, yBottom };
}

function profilePath(p, top, xa, xb, bottom) {
  const { ctx, tx, ty } = p;
  ctx.beginPath();
  ctx.moveTo(tx(xa), ty(bottom));
  for (let x = xa; x <= xb; x += 2) ctx.lineTo(tx(x), ty(top(x)));
  ctx.lineTo(tx(xb), ty(bottom));
  ctx.closePath();
}

// Scatter small crowns under a profile so hillsides read as forest.
function forest(p, r, top, xa, xb, colors, size, alpha, count) {
  const { ctx, tx, ty, k, yBottom } = p;
  ctx.globalAlpha = alpha;
  for (let i = 0; i < count; i++) {
    const x = lerp(xa, xb, r());
    const t = top(x);
    const y = t + Math.pow(r(), 1.6) * (yBottom - t);
    const rad = (0.8 + r() * size) * k;
    ctx.fillStyle = pick(r, colors);
    ctx.beginPath();
    ctx.arc(tx(x), ty(y), rad, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

export function paintHills(maxW) {
  const r = rng(11);

  // Far ridge: hazy blue-green. Texture is laid on with source-atop rather than a
  // clip path, which is far cheaper for thousands of small shapes.
  const far = panorama(maxW, 338, 452);
  let { ctx } = far;
  profilePath(far, farTop, 600, X1, 452);
  let g = ctx.createLinearGradient(0, far.ty(358), 0, far.ty(420));
  g.addColorStop(0, '#6c8a7d');
  g.addColorStop(1, '#839c8d');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.globalCompositeOperation = 'source-atop';
  forest(far, r, farTop, 600, X1, ['#62806f', '#78937f', '#86a090'], 1.8, 0.4, 9000);
  ctx.globalCompositeOperation = 'source-over';

  // Near range: left hills, the quarry mountain and the darker right hills.
  const near = panorama(maxW, 338, 452);
  ctx = near.ctx;
  profilePath(near, nearTop, X0, X1, 452);
  g = ctx.createLinearGradient(0, near.ty(362), 0, near.ty(420));
  g.addColorStop(0, '#46663d');
  g.addColorStop(1, '#2f4a2a');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.globalCompositeOperation = 'source-atop';
  forest(near, r, nearTop, X0, X1, ['#2d4729', '#3a5833', '#46663a', '#52723f'], 2.2, 0.55, 26000);
  // Sun from the upper right: lighter crowns along the tops.
  ctx.globalAlpha = 0.35;
  for (let i = 0; i < 9000; i++) {
    const x = lerp(X0, X1, r());
    const y = nearTop(x) + Math.pow(r(), 2.4) * 30;
    ctx.fillStyle = pick(r, ['#5f7f45', '#6c8a4c']);
    ctx.beginPath();
    ctx.arc(near.tx(x), near.ty(y), (0.6 + r() * 1.4) * near.k, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Pale scar under the quarry's right shoulder, as in the photo.
  ctx.fillStyle = 'rgba(196,186,160,.45)';
  ctx.beginPath();
  ctx.ellipse(near.tx(706), near.ty(401), 22 * near.k, 5 * near.k, -0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';

  // Quarry face, painted on its own small canvas and dropped onto the range.
  const qx0 = Math.floor(near.tx(QUARRY_X0)) - 2;
  const qw = Math.ceil(near.tx(QUARRY_X1)) + 2 - qx0;
  const qcv = canvas(qw, near.cv.height);
  const q = qcv.getContext('2d');
  const qx = (x) => near.tx(x) - qx0;
  const qy = near.ty;
  q.beginPath();
  q.moveTo(qx(QUARRY_X0), qy(skyline(QUARRY_X0)));
  for (let x = QUARRY_X0; x <= QUARRY_X1; x += 1) q.lineTo(qx(x), qy(skyline(x)));
  for (let x = QUARRY_X1; x >= QUARRY_X0; x -= 1) q.lineTo(qx(x), qy(quarryBottom(x)));
  q.closePath();
  g = q.createLinearGradient(0, qy(366), 0, qy(402));
  g.addColorStop(0, '#d8cbaf');
  g.addColorStop(1, '#b6a483');
  q.fillStyle = g;
  q.fill();
  q.globalCompositeOperation = 'source-atop';
  // Shade the left of the face, away from the sun.
  g = q.createLinearGradient(qx(QUARRY_X0), 0, qx(QUARRY_X1), 0);
  g.addColorStop(0, 'rgba(110,96,74,.38)');
  g.addColorStop(0.5, 'rgba(110,96,74,0)');
  q.fillStyle = g;
  q.fillRect(0, 0, qw, qcv.height);
  // Rough rock: mottled patches, a few faint benches, scrub along the foot.
  for (let i = 0; i < 1400; i++) {
    const x = lerp(QUARRY_X0, QUARRY_X1, r());
    const y = lerp(skyline(x), quarryBottom(x), r());
    q.fillStyle = pick(r, ['rgba(226,216,194,.45)', 'rgba(196,182,152,.45)', 'rgba(170,154,124,.35)', 'rgba(236,228,210,.4)']);
    q.beginPath();
    q.ellipse(qx(x), qy(y), (0.6 + r() * 1.8) * near.k, (0.3 + r() * 0.7) * near.k, 0, 0, Math.PI * 2);
    q.fill();
  }
  q.strokeStyle = 'rgba(132,114,88,.22)';
  q.lineWidth = 0.5 * near.k;
  for (let j = 1; j < 4; j++) {
    q.beginPath();
    for (let x = QUARRY_X0; x <= QUARRY_X1; x += 2) {
      const t = skyline(x);
      const y = t + (quarryBottom(x) - t) * (j / 4) + Math.sin(x * 0.05 + j * 1.7) * 1.2 + Math.sin(x * 0.19 + j) * 0.5;
      if (x === QUARRY_X0) q.moveTo(qx(x), qy(y));
      else q.lineTo(qx(x), qy(y));
    }
    q.stroke();
  }
  for (let i = 0; i < 320; i++) {
    const x = lerp(QUARRY_X0, QUARRY_X1, r());
    const atTop = r() < 0.12;
    const y = atTop ? skyline(x) + 0.8 + Math.pow(r(), 2) * 3 : quarryBottom(x) - Math.pow(r(), 3) * 7;
    q.fillStyle = pick(r, ['rgba(62,90,50,.75)', 'rgba(82,110,60,.65)', 'rgba(48,72,42,.7)']);
    q.beginPath();
    q.arc(qx(x), qy(y), (0.35 + r() * 0.9) * near.k, 0, Math.PI * 2);
    q.fill();
  }
  ctx.drawImage(qcv, qx0, 0);

  // Soft light along the ridge line.
  ctx.strokeStyle = 'rgba(214,222,196,.28)';
  ctx.lineWidth = 0.9 * near.k;
  ctx.beginPath();
  for (let x = X0; x <= X1; x += 2) {
    if (x === X0) ctx.moveTo(near.tx(x), near.ty(nearTop(x) + 0.5));
    else ctx.lineTo(near.tx(x), near.ty(nearTop(x) + 0.5));
  }
  ctx.stroke();

  return { far: far.cv, near: near.cv, yTop: 338, yBottom: 452 };
}

function palmSilhouette(ctx, x, y, h, k, r, color) {
  const lean = (r() - 0.5) * 0.35 * h;
  const topX = x + lean;
  const topY = y - h;
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.55 * k;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x + lean * 0.2, y - h * 0.5, topX, topY);
  ctx.stroke();
  ctx.lineWidth = 0.7 * k;
  const n = 7 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    const a = -Math.PI + (i + 0.5) * (Math.PI / n) + (r() - 0.5) * 0.3;
    const len = (4 + r() * 2.5) * k;
    ctx.beginPath();
    ctx.moveTo(topX, topY);
    ctx.quadraticCurveTo(topX + Math.cos(a) * len * 0.6, topY + Math.sin(a) * len * 0.6 - k, topX + Math.cos(a) * len, topY + Math.sin(a) * len * 0.4 + 2.5 * k);
    ctx.stroke();
  }
}

// A tree crown built from overlapping leafy clumps, so the canopy edge is ragged.
function crown(ctx, cx, cy, R, r, shades, lights) {
  const n = 5 + Math.floor(r() * 5);
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * R * 0.7;
    ctx.fillStyle = pick(r, shades);
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * d * 1.15, cy + Math.sin(a) * d * 0.85, R * (0.3 + r() * 0.35), 0, Math.PI * 2);
    ctx.fill();
  }
  if (!lights) return;
  for (let i = 0; i < 3; i++) {
    const a = -Math.PI / 3 + (r() - 0.5) * 1.2;
    const d = R * (0.35 + r() * 0.35);
    ctx.fillStyle = lights[i % lights.length];
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, R * (0.16 + r() * 0.16), 0, Math.PI * 2);
    ctx.fill();
  }
}

export function paintTreeline(maxW) {
  const r = rng(23);
  const p = panorama(maxW, 340, 452);
  const { ctx, tx, ty, k } = p;
  const base = (x) => treeTop(x) + 5;
  profilePath(p, base, X0, X1, 452);
  ctx.fillStyle = '#172915';
  ctx.fill();
  // Back row: hazier crowns that give the tree line some depth.
  for (let x = X0; x <= X1; x += 2 + r() * 3) {
    const R = 2.5 + r() * 3.5;
    const top = treeTop(x) - 1.5 + (r() - 0.5) * 4;
    crown(ctx, tx(x), ty(top + R), R * k, r, ['#2c4529', '#33502f', '#3a5733'], null);
  }
  // Body: rows of foliage down to the field, darker toward the ground.
  const body = [['#2a4426', '#30492b', '#26401f'], ['#243c21', '#2a4426', '#203820'], ['#1f351d', '#243b21', '#1b301a'], ['#1b2f19', '#1f341c', '#172a16']];
  for (let j = 7; j >= 0; j--) {
    const shades = body[Math.min(3, Math.floor(j / 2))];
    for (let x = X0; x <= X1; x += 2.5 + r() * 3) {
      const R = 1.8 + r() * 2.4;
      const y = treeTop(x) + 5 + j * 4.2 + (r() - 0.5) * 3;
      if (y > 446) continue;
      crown(ctx, tx(x), ty(y), R * k, r, shades, j < 3 && r() < 0.35 ? ['rgba(70,102,52,.4)'] : null);
    }
  }
  // Front row: each tree is a cluster of leafy clumps, lit from the upper right.
  for (let x = X0; x <= X1; x += 2.5 + r() * 3.5) {
    const tall = r() < 0.12 ? 3 + r() * 6 : 0;
    const R = 2.2 + r() * 3.6 + tall * 0.3;
    const top = treeTop(x) + 1 + (r() - 0.5) * 3.5 - tall;
    crown(ctx, tx(x), ty(top + R), R * k, r, ['#1a2e19', '#203720', '#263f24', '#2b4627'], ['rgba(70,102,52,.55)', 'rgba(96,128,64,.4)']);
  }
  // A few coconut palms above the canopy.
  for (let i = 0; i < 18; i++) {
    const x = lerp(X0, X1, r());
    const y = treeTop(x) + 4;
    palmSilhouette(ctx, tx(x), ty(y), (7 + r() * 8) * k, k, r, '#22391f');
  }
  // Low mist where the trees meet the field.
  ctx.globalCompositeOperation = 'source-atop';
  const g = ctx.createLinearGradient(0, ty(430), 0, ty(446));
  g.addColorStop(0, 'rgba(220,222,204,0)');
  g.addColorStop(1, 'rgba(220,222,204,.14)');
  ctx.fillStyle = g;
  ctx.fillRect(0, ty(424), p.cv.width, ty(452) - ty(424));
  ctx.globalCompositeOperation = 'source-over';
  return { cv: p.cv, yTop: 340, yBottom: 452 };
}

// A coconut palm on a 512 x 640 canvas, trunk base at the bottom centre.
export function paintPalm(o) {
  const W = 512;
  const H = 640;
  const cv = canvas(W, H);
  const ctx = cv.getContext('2d');
  const r = rng(o.seed);
  const bx = W / 2;
  const by = H;
  const cx = bx + o.lean * W;
  const cy = H * (1 - o.trunk);
  const mx = bx + o.bow * W;
  const my = (by + cy) / 2;
  const q = (a, b, c, t) => (1 - t) * (1 - t) * a + 2 * (1 - t) * t * b + t * t * c;

  // Trunk.
  const left = [];
  const right = [];
  for (let i = 0; i <= 30; i++) {
    const t = i / 30;
    const x = q(bx, mx, cx, t);
    const y = q(by, my, cy, t);
    const w = lerp(o.base, o.top, t) / 2;
    left.push([x - w, y]);
    right.push([x + w, y]);
  }
  ctx.beginPath();
  left.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  right.reverse().forEach(([x, y]) => ctx.lineTo(x, y));
  ctx.closePath();
  const tg = ctx.createLinearGradient(bx - o.base, 0, bx + o.base, 0);
  tg.addColorStop(0, '#4c4437');
  tg.addColorStop(1, '#7d705a');
  ctx.fillStyle = tg;
  ctx.fill();
  ctx.strokeStyle = 'rgba(40,34,26,.35)';
  ctx.lineWidth = 1.5;
  for (let i = 1; i < 26; i++) {
    const t = i / 26;
    const x = q(bx, mx, cx, t);
    const y = q(by, my, cy, t);
    const w = lerp(o.base, o.top, t) / 2;
    ctx.beginPath();
    ctx.moveTo(x - w, y);
    ctx.lineTo(x + w, y + 1);
    ctx.stroke();
  }

  // Coconuts.
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = pick(r, ['#5b5a24', '#6e6a2a', '#4d4c1e']);
    ctx.beginPath();
    ctx.arc(cx + (r() - 0.5) * 22, cy + 6 + r() * 12, 7 + r() * 3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fronds: integrate a rachis that droops under gravity, then add leaflets.
  const fronds = [];
  for (let i = 0; i < o.fronds; i++) {
    const f = (i + 0.3 + r() * 0.4) / o.fronds;
    fronds.push({ a: lerp(-Math.PI + o.spread, -o.spread, f), back: r() < 0.4 });
  }
  fronds.sort((a, b) => Number(b.back) - Number(a.back));
  for (const fr of fronds) {
    const len = (o.len + r() * 0.12) * H;
    const droop = o.droop * (0.6 + r() * 0.8);
    let a = fr.a;
    let x = cx;
    let y = cy;
    const pts = [];
    const steps = 44;
    const out = fr.a < -Math.PI / 2 ? -0.3 : 0.3;
    for (let i = 0; i <= steps; i++) {
      pts.push([x, y, a]);
      const ds = len / steps;
      x += Math.cos(a) * ds;
      y += Math.sin(a) * ds;
      a += droop * (Math.cos(a) + out) * (ds / len) * 2.2;
    }
    const dark = fr.back ? 0.78 : 1;
    ctx.strokeStyle = fr.back ? '#3e5626' : '#5a7433';
    ctx.lineWidth = 3;
    ctx.beginPath();
    pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
    ctx.stroke();
    for (let i = 4; i <= steps; i++) {
      const [px, py, pa] = pts[i];
      const t = i / steps;
      for (const side of [-1, 1]) {
        let la = pa + side * (0.85 + r() * 0.25);
        // Leaflets hang toward the ground.
        la += 0.45 * Math.cos(la);
        const ll = o.leaf * H * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.1)), 0.7) * (0.75 + r() * 0.35);
        const ex = px + Math.cos(la) * ll;
        const ey = py + Math.sin(la) * ll;
        const col = pick(r, ['#2c4f22', '#3a6128', '#4d7431', '#5f8338', '#6f8f3c']);
        ctx.strokeStyle = col;
        ctx.globalAlpha = dark;
        ctx.lineWidth = 2.2 + r() * 1.4;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.quadraticCurveTo((px + ex) / 2 + Math.cos(pa) * ll * 0.15, (py + ey) / 2 - ll * 0.08, ex, ey + ll * 0.12);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }
  return cv;
}

// 256 x 256 tileable value-noise fBm, one octave set per channel.
export function makeNoise(size = 256) {
  const data = new Uint8Array(size * size * 4);
  const r = rng(5);
  const chans = [[4, 5], [8, 4], [16, 3], [32, 2]];
  const acc = new Float32Array(size * size);
  chans.forEach(([basePeriod, octaves], c) => {
    acc.fill(0);
    let amp = 0.5;
    let total = 0;
    for (let o = 0; o < octaves; o++) {
      const P = basePeriod << o;
      const lat = new Float32Array(P * P);
      for (let i = 0; i < lat.length; i++) lat[i] = r();
      for (let y = 0; y < size; y++) {
        const fy = (y / size) * P;
        const iy = Math.floor(fy);
        let ty = fy - iy;
        ty = ty * ty * (3 - 2 * ty);
        const y0 = (iy % P) * P;
        const y1 = ((iy + 1) % P) * P;
        for (let x = 0; x < size; x++) {
          const fx = (x / size) * P;
          const ix = Math.floor(fx);
          let t = fx - ix;
          t = t * t * (3 - 2 * t);
          const x0 = ix % P;
          const x1 = (ix + 1) % P;
          const a = lat[y0 + x0] + (lat[y0 + x1] - lat[y0 + x0]) * t;
          const b = lat[y1 + x0] + (lat[y1 + x1] - lat[y1 + x0]) * t;
          acc[y * size + x] += amp * (a + (b - a) * ty);
        }
      }
      total += amp;
      amp *= 0.5;
    }
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < acc.length; i++) {
      if (acc[i] < lo) lo = acc[i];
      if (acc[i] > hi) hi = acc[i];
    }
    for (let i = 0; i < acc.length; i++) data[i * 4 + c] = Math.round(((acc[i] - lo) / (hi - lo)) * 255);
  });
  return { data, size };
}
