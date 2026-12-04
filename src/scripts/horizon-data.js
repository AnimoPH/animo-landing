// Horizon traced from the reference photo (1280 x 720). All values are photo
// pixels: x runs left to right, y runs top to bottom, and the eye-level
// horizon sits at y = HORIZON. Shared by the WebGL scene and the static
// fallback so both draw the same mountains.

export const HORIZON = 433;

// Range the panorama layers cover, wider than the photo so wide screens and
// the lens shift never run out of land.
export const X0 = -720;
export const X1 = 2000;

// Skyline every 4 px from x = 0 to 1280, with the cement plant tower removed.
const SKY = [384.8,384,384,385.3,386,386,386,386.7,388,388,387,387,386,385.3,384.7,383.3,383.7,384,386,386,386,386,386,386.3,387,388.3,389.3,390.3,391,391,391,390.3,390,389,389.7,389.7,389,389.7,390,391.3,392,391.3,391,390,390.7,391.7,393,395.3,397.3,398.7,399,400.3,402.7,407,408,409,409.7,413.3,414,412.7,412,413.7,415.3,416,416,416,413.7,410.3,408.3,407.3,407,407,407,407,410,410,410,410.7,412.3,413,407.3,405.7,405,405.7,406,407.7,408.3,409,407.3,406,406,406,405,404,404,404.3,405,406,406,407,407,406,405.7,403.3,401.3,400,397.7,394.7,390.7,389,388,386.3,384.3,382.3,381,378.7,376,371.3,368.7,367,367,367,367,368,369,370,371,371,371,370,369,368,368,366.3,365,365.3,366,366,366,366,368,368,368,372,371.3,371,372,371,371,370,370,371,373,374,374,374,374,373,373,373,373,373,373.7,374,374.7,376.7,382.3,384.7,386.7,387,387,387.7,388,389,390.7,391,391,392,391,391.3,393,392,391.3,390,390,390,389,389,390.3,391,388.7,386.7,384.3,384,384,387,388,388,388,387,386,386,384.7,383.7,382.3,381.7,381,381,380.3,379,379,379,380,380,381.3,382,382.3,383,383,383,383,383,383,383,383.7,384,384,383,383,382,382,383.3,385,385.3,386,386,385.3,384.3,383,381.7,380,380,380,379.6,379.2,378.9,378.5,378.1,377.7,377.4,377,376.6,376.2,375.8,375.5,375.1,374.7,374.3,373.9,373.6,373.2,373,373,372.3,372,372,371.3,371,371,371,371.7,372,372,372,372,371.3,371,371,370.3,370,370,370,370,369.3,369,369.7,369,369,369,369,369,369,369,369,369.7,370,369,369,369,369,369,369,368.3,368,368,368,366.3,366,366,367,367,366.3,366,365.3,364,364,365,365,363.3,361,359.5];

// Lower edge of the quarry's bare rock face, every 4 px from x = 452 to 652.
const QUARRY = [382.7,381,379.3,377,375,377,379.1,380,380,380.7,381.7,382,382,382.6,383.3,383.9,384.6,385.4,385.6,384,385.9,387.3,388.7,390.1,391.5,392.9,393,392.4,392,392.1,392.9,393.7,394,394.4,394.4,393.6,392.6,394,395.7,396,396.4,398.4,399.9,400.3,401.4,402.9,403.6,403.3,403,402.7,402.5];

// Nearer, darker hills on the right, every 4 px from x = 660 to 1280.
const FRONT = [399.3,397.4,395.4,393.9,392.7,392.5,395.1,398.1,401.3,404.6,407.4,407.9,407.7,407.5,407.3,405.1,402.1,399.2,396.4,395,395,395,398.4,401.2,401.9,400.8,397.8,393.2,389,391.1,397.7,399.1,399.7,400.2,398.2,391.3,391,390,389.4,389.8,390,390.4,390.9,391.6,392.3,393.2,394.8,396.6,398.2,399.1,398.8,397.4,395.2,394.2,394.4,396.4,398.9,401.8,403.7,403.6,402.6,401.4,399.9,398.4,397.6,397.2,397.2,397.4,397.5,397.3,397.1,396.8,396.4,396.1,396,395.5,394.9,394.3,394,393.8,394.2,395,395.8,396.8,397.5,398.2,398.8,399.4,399.5,399.5,399.5,399.6,399.8,400,399.7,399.1,398.8,398.6,398.3,397.5,396.2,394,391.3,388.9,387.7,388.1,389.3,389.9,389.8,389,387.1,385.4,384.7,385.5,387.5,389.9,392.2,394.3,396.5,398.3,400.2,402.3,404.1,404.2,403,401.3,399.2,396.9,395.4,394.2,393,391.7,390.3,389.2,388.3,387.3,386.3,385.4,384.6,383.6,382.5,381.3,379.8,378.3,376.9,375.9,375.3,375,375,374.7,373.6,371.7,370,368.1,366.5];

const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
function sample(arr, start, x) {
  const f = (x - start) / 4;
  const i = Math.floor(f);
  if (i < 0) return arr[0];
  if (i >= arr.length - 1) return arr[arr.length - 1];
  return lerp(arr[i], arr[i + 1], f - i);
}

// Gentle continuations past the photo's edges.
const extLeft = (x) => 383 - 9 * Math.sin(-x * 0.0047) + 3.5 * Math.sin(-x * 0.021 + 0.7) + 1.6 * Math.sin(-x * 0.067 + 2.1);
const extRight = (x) => 367 + 5 * Math.sin(x * 0.0041 + 1.3) + 2.6 * Math.sin(x * 0.019 + 0.4) + 1.2 * Math.sin(x * 0.061);

export function skyline(x) {
  if (x < 0) return lerp(extLeft(x), SKY[0], smooth(-90, 0, x));
  const s = sample(SKY, 0, Math.min(x, 1280));
  if (x > 1180) return lerp(s, extRight(x), smooth(1180, 1300, x));
  return s;
}

function front(x) {
  const f = sample(FRONT, 660, Math.min(x, 1280));
  if (x > 1200) return lerp(f, extRight(x) + 24, smooth(1200, 1300, x));
  return f;
}

// Far hazy ridge: only the right-hand range, sunk out of sight on the left.
export function farTop(x) {
  if (x < 600) return 460;
  return lerp(460, skyline(x), smooth(600, 660, x));
}

// Left hills, the quarry mountain, then the darker hills on the right.
export function nearTop(x) {
  if (x <= 676) return skyline(x);
  const f = front(x);
  if (x < 712) return lerp(skyline(x), f, smooth(676, 712, x));
  return f;
}

// Bare quarry face spans x = 456..652: top follows the skyline.
export const QUARRY_X0 = 456;
export const QUARRY_X1 = 652;
export const quarryBottom = (x) => {
  const b = sample(QUARRY, 452, x);
  // The cliff on the right steps down rather than ending in a straight wall.
  const t = Math.min(1, Math.max(0, (x - 636) / 16));
  return Math.max(skyline(x), b - (b - skyline(x)) * t * t * 0.55);
};

// Tree line in front of the hills; the big trees on the far right are in the photo too.
const BUMPS = [
  [-560, 10, 60], [-300, 6, 40], [-120, 8, 50], [40, 4, 40], [160, 5, 30], [300, 7, 22], [345, 4, 15], [430, 6, 18],
  [520, 3, 30], [640, 6, 22], [700, 4, 20], [842, 6, 26], [930, 4, 30], [1020, 5, 25], [1105, 20, 24], [1170, 15, 30],
  [1245, 42, 40], [1320, 38, 55], [1480, 14, 60], [1700, 9, 70], [1880, 12, 60],
];
export function treeTop(x) {
  let y = 409 + 1.6 * Math.sin(x * 0.09) + 1.2 * Math.sin(x * 0.23 + 1.1);
  for (const [bx, h, w] of BUMPS) y -= h * Math.exp(-(((x - bx) / w) ** 2));
  return y;
}
