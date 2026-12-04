// Paints the hero's distant layers off the main thread and hands back
// premultiplied RGBA pixels, ready to upload as WebGL textures.
import { paintHills, paintTreeline, paintPalm, makeNoise } from './hero-paint.js';

function pixels(cv) {
  const { data } = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height);
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a === 255) continue;
    const k = a / 255;
    data[i] *= k;
    data[i + 1] *= k;
    data[i + 2] *= k;
  }
  return { data, w: cv.width, h: cv.height };
}

self.onmessage = ({ data: { maxW, palms } }) => {
  try {
    const hills = paintHills(maxW);
    const far = pixels(hills.far);
    const near = pixels(hills.near);
    const trees = paintTreeline(maxW);
    const noise = makeNoise();
    const out = {
      ok: true,
      far,
      near,
      trees: pixels(trees.cv),
      palms: palms.map((o) => pixels(paintPalm(o))),
      noise: { data: noise.data, w: noise.size, h: noise.size },
      hills: { yTop: hills.yTop, yBottom: hills.yBottom },
      treeline: { yTop: trees.yTop, yBottom: trees.yBottom },
    };
    const moved = [out.far, out.near, out.trees, ...out.palms, out.noise].map((p) => p.data.buffer);
    self.postMessage(out, moved);
  } catch (e) {
    self.postMessage({ ok: false, error: String((e && e.message) || e) });
  }
};
