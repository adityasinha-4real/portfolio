import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  ShaderMaterial,
  SphereGeometry,
} from "three";
import { STEPS } from "@/constants/tactics";
import { ballPosition, ballShift, DISC_R, type Live } from "../geometry";
import { BONE, INK, raw, toWorldX, toWorldZ } from "./space";

const RADIUS = 0.75;
const SAMPLES = 28;
/** How long a point on the trail takes to fade, in seconds. */
const FADE = 0.45;

const isShot = STEPS.map((s) => s.action.type === "shot");
/** The through ball is the only pass that leaves the ground. */
const isLofted = STEPS.map((s, i) => s.action.type === "pass" && isShot[i + 1] === true);

/** Height is for show only; the shared state stays flat. */
function ballHeight(live: Live) {
  const i = live.step - 1;
  if (i < 0) return 0;
  if (isShot[i]) return 0.85 * Math.sin((live.progress * Math.PI) / 2);
  if (isLofted[i] && !live.holder) return 1.8 * Math.sin(live.progress * Math.PI);
  return 0;
}

export function createBall() {
  const group = new Group();
  const sphere = new SphereGeometry(RADIUS, 20, 14);
  const ball = new Mesh(sphere, new MeshLambertMaterial({ color: BONE }));
  // A dark rim, like the 2D ball's, so it shows up against our own discs.
  const rim = new Mesh(sphere, new MeshBasicMaterial({ color: INK, side: BackSide }));
  rim.scale.setScalar(1.28);
  ball.add(rim);

  // The trail is a ribbon two vertices wide, rebuilt in place, newest first.
  const x = new Float32Array(SAMPLES);
  const y = new Float32Array(SAMPLES);
  const z = new Float32Array(SAMPLES);
  const age = new Float32Array(SAMPLES);
  let count = 0;
  let run = -1;

  const positions = new BufferAttribute(new Float32Array(SAMPLES * 6), 3);
  const alphas = new BufferAttribute(new Float32Array(SAMPLES * 2), 1);
  positions.setUsage(DynamicDrawUsage);
  alphas.setUsage(DynamicDrawUsage);
  const index: number[] = [];
  for (let i = 0; i < SAMPLES - 1; i++) {
    const a = i * 2;
    index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", positions);
  geometry.setAttribute("aAlpha", alphas);
  geometry.setIndex(index);
  const trail = new Mesh(
    geometry,
    new ShaderMaterial({
      vertexShader: /* glsl */ `
        attribute float aAlpha;
        varying float vAlpha;
        void main() {
          vAlpha = aAlpha;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying float vAlpha;
        void main() {
          gl_FragColor = vec4(uColor, vAlpha);
        }
      `,
      uniforms: { uColor: { value: raw(BONE) } },
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    })
  );
  trail.frustumCulled = false;
  trail.visible = false;
  trail.renderOrder = 2;
  group.add(ball, trail);

  const push = () => {
    x.copyWithin(1, 0);
    y.copyWithin(1, 0);
    z.copyWithin(1, 0);
    age.copyWithin(1, 0);
    x[0] = ball.position.x;
    y[0] = ball.position.y;
    z[0] = ball.position.z;
    age[0] = 0;
    count = Math.min(count + 1, SAMPLES);
  };

  const drawTrail = () => {
    trail.visible = count > 1;
    if (!trail.visible) return;
    for (let i = 0; i < count; i++) {
      const a = Math.max(i - 1, 0);
      const b = Math.min(i + 1, count - 1);
      const dx = x[a] - x[b];
      const dz = z[a] - z[b];
      const length = Math.hypot(dx, dz) || 1;
      const life = 1 - age[i] / FADE;
      const w = RADIUS * 0.7 * life;
      positions.setXYZ(i * 2, x[i] - (dz / length) * w, y[i], z[i] + (dx / length) * w);
      positions.setXYZ(i * 2 + 1, x[i] + (dz / length) * w, y[i], z[i] - (dx / length) * w);
      alphas.setX(i * 2, life * 0.5);
      alphas.setX(i * 2 + 1, life * 0.5);
    }
    positions.needsUpdate = true;
    alphas.needsUpdate = true;
    geometry.setDrawRange(0, (count - 1) * 6);
  };

  return {
    group,
    position: ball.position,
    /** Returns whether the trail still has fading to do. */
    update(live: Live, dt: number, withTrail: boolean) {
      const at = ballPosition(live);
      const shift = ballShift(live, DISC_R);
      ball.position.set(
        toWorldX(at.x + shift),
        RADIUS + ballHeight(live),
        toWorldZ(at.y + shift)
      );

      // Jumping to another step teleports the ball; it leaves no trail.
      if (live.run !== run || !withTrail) count = 0;
      run = live.run;
      for (let i = 0; i < count; i++) age[i] += dt;
      while (count && age[count - 1] >= FADE) count--;
      if (withTrail && !live.holder && live.progress < 1) {
        const dx = ball.position.x - x[0];
        const dz = ball.position.z - z[0];
        if (!count || dx * dx + dz * dz > 0.01) push();
      }
      drawTrail();
      return count > 0;
    },
  };
}
