/**
 * Folds a rectangle on the page into an origami bird that flies away.
 *
 * It follows a real crane: the sheet's four corners become the head, the tail
 * and the two wings, and its centre becomes the back. Each stage below says
 * where every point of the sheet is, and the frames move between stages.
 */

type Vec = readonly [x: number, y: number, z: number];

/** x is right, y is up, z is towards the viewer. */
const POINTS = [
  "back", // the centre of the sheet
  "head",
  "wingNear",
  "tail",
  "wingFar",
  "headNear", // the midpoints of the edges, named after the corners they join
  "tailNear",
  "tailFar",
  "headFar",
  "neck", // three points around the head corner, which fold down into a beak
  "neckNear",
  "neckFar",
] as const;
type Point = (typeof POINTS)[number];
type Shape = Record<Point, Vec>;

const FACES: readonly (readonly [Point, Point, Point])[] = [
  ["back", "headNear", "neckNear"],
  ["back", "neckNear", "neck"],
  ["back", "neck", "neckFar"],
  ["back", "neckFar", "headFar"],
  ["neck", "neckNear", "head"],
  ["neck", "head", "neckFar"],
  ["back", "wingNear", "headNear"],
  ["back", "tailNear", "wingNear"],
  ["back", "tail", "tailNear"],
  ["back", "tailFar", "tail"],
  ["back", "wingFar", "tailFar"],
  ["back", "headFar", "wingFar"],
];

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mixVec = (a: Vec, b: Vec, t: number): Vec => [
  mix(a[0], b[0], t),
  mix(a[1], b[1], t),
  mix(a[2], b[2], t),
];
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);

/** Fills in the neck, which lies along the sheet until the beak is folded. */
const withNeck = (s: Omit<Shape, "neck" | "neckNear" | "neckFar">): Shape => ({
  ...s,
  neck: mixVec(s.back, s.head, 0.74),
  neckNear: mixVec(s.headNear, s.head, 0.74),
  neckFar: mixVec(s.headFar, s.head, 0.74),
});

/** The untouched sheet, in units of the bird's size. */
const flat = (w: number, h: number): Shape =>
  withNeck({
    back: [0, 0, 0],
    head: [w, h, 0],
    wingNear: [w, -h, 0],
    tail: [-w, -h, 0],
    wingFar: [-w, h, 0],
    headNear: [w, 0, 0],
    tailNear: [0, -h, 0],
    tailFar: [-w, 0, 0],
    headFar: [0, h, 0],
  });

/** Corners lifting off the page as the creases take. */
const CUPPED = withNeck({
  back: [0, 0, -0.35],
  head: [0.75, 0.8, 0.5],
  wingNear: [0.75, -0.8, 0.5],
  tail: [-0.75, -0.8, 0.5],
  wingFar: [-0.75, 0.8, 0.5],
  headNear: [0.8, 0, -0.15],
  tailNear: [0, -0.85, -0.15],
  tailFar: [-0.8, 0, -0.15],
  headFar: [0, 0.85, -0.15],
});

/** The square base: all four corners together, the centre at the far end. */
const BASE = withNeck({
  back: [0, -0.75, 0],
  head: [0.05, 0.85, 0.05],
  wingNear: [0.02, 0.8, 0.16],
  tail: [-0.05, 0.85, -0.05],
  wingFar: [-0.02, 0.8, -0.16],
  headNear: [0.72, 0.02, 0.08],
  tailNear: [-0.72, 0.02, 0.08],
  tailFar: [-0.72, 0.02, -0.08],
  headFar: [0.72, 0.02, -0.08],
});

/** The bird base: long and narrow, with the flaps starting to part. */
const NARROW = withNeck({
  back: [0, -0.15, 0],
  head: [0.35, 1.15, 0],
  wingNear: [0, 1.15, 0.3],
  tail: [-0.35, 1.15, 0],
  wingFar: [0, 1.15, -0.3],
  headNear: [0.3, -0.4, 0.1],
  tailNear: [-0.3, -0.4, 0.1],
  tailFar: [-0.3, -0.4, -0.1],
  headFar: [0.3, -0.4, -0.1],
});

const WING_SPAN = 1.45;
/** `flap` is the angle of the wings above level. */
const bird = (flap: number): Shape => ({
  back: [0, 0.2, 0],
  head: [1.42, 0.52, 0],
  neck: [1.12, 0.8, 0],
  neckNear: [1, 0.68, 0.04],
  neckFar: [1, 0.68, -0.04],
  tail: [-1.3, 0.62, 0],
  wingNear: [-0.15, 0.1 + Math.sin(flap) * WING_SPAN, Math.cos(flap) * WING_SPAN],
  wingFar: [-0.15, 0.1 + Math.sin(flap) * WING_SPAN, -Math.cos(flap) * WING_SPAN],
  headNear: [0.42, -0.22, 0.13],
  tailNear: [-0.42, -0.22, 0.13],
  tailFar: [-0.42, -0.22, -0.13],
  headFar: [0.42, -0.22, -0.13],
});

// Seconds. The sheet covers the card, creases, folds stage by stage, then flies.
const COVER = 0.3;
const CREASE = 0.45;
const FOLD = 0.5;
const FLY = 2.1;
const FOLDS_START = COVER + CREASE;
const FLY_START = FOLDS_START + FOLD * 4;

const RAISED = 1.15;
const REST = 0.35;

type Rgb = readonly [number, number, number];
const PAPER: Rgb = [11, 14, 12];
const GREEN: Rgb = [61, 255, 162];
const rgb = (c: Rgb) => `rgb(${c.map((v) => Math.round(Math.min(255, v))).join(",")})`;

const LIGHT: Vec = [-0.35, 0.8, 0.5];

/** How far the eye is from the page, in units of the bird's size. */
const EYE = 6;

type Options = {
  /** The box to fold. Measured every frame, so scrolling doesn't detach it. */
  target: HTMLElement;
  /** The sheet now hides the box, so the real one can go. */
  onCovered: () => void;
  /** The bird is leaving. */
  onTakeOff: () => void;
};

/** Starts the animation and returns a function that stops it. */
export function foldToBird({ target, onCovered, onTakeOff }: Options) {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    onCovered();
    onTakeOff();
    return () => {};
  }
  canvas.setAttribute("aria-hidden", "true");
  // Above the page, below the nav.
  canvas.className = "pointer-events-none fixed inset-0 z-50 h-full w-full";
  document.body.append(canvas);

  let frame = 0;
  let last = 0;
  let time = 0;
  let covered = false;
  let tookOff = false;
  const stop = () => {
    cancelAnimationFrame(frame);
    canvas.remove();
  };

  const draw = (now: number) => {
    // Capped, so a stutter slows the fold rather than skipping it.
    time += last ? Math.min((now - last) / 1000, 0.05) : 0;
    last = now;

    if (!covered && time >= COVER) {
      covered = true;
      onCovered();
    }
    if (!tookOff && time >= FLY_START) {
      tookOff = true;
      onTakeOff();
    }
    if (time >= FLY_START + FLY) {
      stop();
      return;
    }

    const vw = canvas.clientWidth;
    const vh = canvas.clientHeight;
    const dpr = Math.min(window.devicePixelRatio, 2);
    if (canvas.width !== Math.round(vw * dpr) || canvas.height !== Math.round(vh * dpr)) {
      canvas.width = Math.round(vw * dpr);
      canvas.height = Math.round(vh * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, vw, vh);

    const box = target.getBoundingClientRect();
    const size = Math.min(170, Math.max(80, box.width * 0.24));

    // Which fold we are in, and how far through it.
    const folding = Math.min(4, Math.max(0, (time - FOLDS_START) / FOLD));
    const stages = [
      flat(box.width / 2 / size, box.height / 2 / size),
      CUPPED,
      BASE,
      NARROW,
      bird(REST),
    ];
    const fly = clamp01((time - FLY_START) / FLY);
    const stage = Math.min(3, Math.floor(folding));
    const t = ease(folding - stage);
    let shape: Shape;
    if (fly > 0) {
      // Wings go up first, then beat, easing in from the resting pose.
      const beat = Math.sin(fly * FLY * Math.PI * 2 * 2.3);
      shape = bird(mix(REST, 0.25 + beat * (RAISED - 0.25), clamp01(fly * 6)));
    } else {
      const from = stages[stage];
      const to = stages[stage + 1];
      shape = Object.fromEntries(
        POINTS.map((p) => [p, mixVec(from[p], to[p], t)])
      ) as Shape;
    }

    // Turn from face-on to a three-quarter view as the bird takes shape.
    const turned = ease(clamp01((folding - 1.6) / 2.4));
    const climb = Math.sin(clamp01(fly * 1.4) * Math.PI * 0.5);
    const yaw = turned * 0.6;
    const tilt = turned * 0.42;
    const roll = climb * 0.38;

    // A dip, then up and off the top right.
    const startX = box.left + box.width / 2;
    const startY = box.top + box.height / 2;
    const u = fly ** 1.7;
    const curve = (a: number, b: number, c: number, d: number) =>
      (1 - u) ** 3 * a + 3 * (1 - u) ** 2 * u * b + 3 * (1 - u) * u ** 2 * c + u ** 3 * d;
    const originX = curve(startX, startX - vw * 0.06, startX + vw * 0.1, vw + size * 2);
    const originY = curve(startY, startY + vh * 0.1, startY - vh * 0.3, -size * 2);
    const scale = size * mix(1, 0.6, u);

    const place = ([x, y, z]: Vec): Vec => {
      const x1 = x * Math.cos(roll) - y * Math.sin(roll);
      const y1 = x * Math.sin(roll) + y * Math.cos(roll);
      const x2 = x1 * Math.cos(yaw) + z * Math.sin(yaw);
      const z2 = -x1 * Math.sin(yaw) + z * Math.cos(yaw);
      return [
        x2,
        y1 * Math.cos(tilt) - z2 * Math.sin(tilt),
        y1 * Math.sin(tilt) + z2 * Math.cos(tilt),
      ];
    };
    const placed = Object.fromEntries(POINTS.map((p) => [p, place(shape[p])])) as Shape;
    const toScreen = ([x, y, z]: Vec) => {
      const near = EYE / (EYE - z);
      return [originX + x * scale * near, originY - y * scale * near] as const;
    };

    // The page side starts as the card's own colour and warms up as it folds.
    const colour = clamp01(folding / 2.6);
    const creased = clamp01((time - COVER) / CREASE);
    ctx.globalAlpha = clamp01(time / COVER);
    ctx.lineJoin = "round";

    const faces = FACES.map((face) => {
      const [a, b, c] = face.map((p) => placed[p]);
      const e: Vec = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const f: Vec = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const n: Vec = [
        e[1] * f[2] - e[2] * f[1],
        e[2] * f[0] - e[0] * f[2],
        e[0] * f[1] - e[1] * f[0],
      ];
      const length = Math.hypot(...n) || 1;
      const lit = Math.abs(n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]) / length;
      return { corners: [a, b, c], lit, depth: a[2] + b[2] + c[2] };
    }).sort((p, q) => p.depth - q.depth);

    for (const { corners, lit } of faces) {
      const path = new Path2D();
      corners.map(toScreen).forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
      path.closePath();
      const shade = 0.16 + 0.74 * lit ** 1.3;
      const fill = rgb([0, 1, 2].map((i) => mix(PAPER[i], GREEN[i] * shade, colour)) as unknown as Rgb);
      ctx.fillStyle = fill;
      ctx.fill(path);
      // Covers the hairline gaps between neighbouring faces.
      ctx.strokeStyle = fill;
      ctx.lineWidth = 0.75;
      ctx.stroke(path);
      ctx.strokeStyle = `rgba(${GREEN.join(",")},${0.55 * creased})`;
      ctx.lineWidth = 1;
      ctx.stroke(path);
    }

    frame = requestAnimationFrame(draw);
  };
  frame = requestAnimationFrame(draw);
  return stop;
}
