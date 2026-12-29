import { MathUtils, PerspectiveCamera } from "three";
import { PITCH } from "@/constants/tactics";
import type { Live } from "../geometry";
import { toWorldX, toWorldZ } from "./space";
import { BADGE_RADIUS, BADGE_Y } from "./tokens";

export type Preset = "broadcast" | "tactical" | "false9";

const FOV = 35;
const TAN = Math.tan(MathUtils.degToRad(FOV / 2));
const BROADCAST_POLAR = 0.8;
const MAX_POLAR = 1.4;
/** Damping rates: presets settle in about 900ms, dragging feels direct. */
const GLIDE = 5;
const ORBIT = 16;

type Pose = { azimuth: number; polar: number; distance: number; x: number; z: number };
const KEYS = ["azimuth", "polar", "distance", "x", "z"] as const;
const SETTLED = { azimuth: 0.001, polar: 0.001, distance: 0.05, x: 0.02, z: 0.02 };

const pose = (): Pose => ({ azimuth: 0, polar: 0, distance: 120, x: 0, z: 0 });

/**
 * Orbits a point on the pitch. The rotation is built from the two angles
 * rather than lookAt, so looking straight down has no gimbal flip.
 */
export class CameraRig {
  readonly camera = new PerspectiveCamera(FOV, 1.5, 1, 500);
  private now = pose();
  private goal = pose();
  private preset: Preset = "tactical";
  private rate = GLIDE;
  /** Set once the visitor orbits: resizing must not undo it. */
  private orbited = false;
  private tacticalDistance = 120;
  private broadcast = { distance: 140, z: 0 };

  /** How upright the tokens stand: flat from above, full height at an angle. */
  get rise() {
    return MathUtils.smoothstep(this.now.polar, 0.05, 0.6);
  }

  /** `pitchShare` is how much of the canvas width the 2D pitch fills. */
  resize(aspect: number, pitchShare: number) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.tacticalDistance = PITCH.width / pitchShare / aspect / 2 / TAN;
    this.fitBroadcast(aspect);
    if (!this.orbited) this.aim();
  }

  /** The closest distance that keeps the whole pitch in frame, centred. */
  private fitBroadcast(aspect: number) {
    const sin = Math.sin(BROADCAST_POLAR);
    const cos = Math.cos(BROADCAST_POLAR);
    const halfW = PITCH.width / 2 + 2;
    const halfH = PITCH.height / 2;
    const top = BADGE_Y + BADGE_RADIUS;
    const tanY = TAN * 0.95;
    const tanX = TAN * aspect * 0.97;
    let lo = -20;
    let hi = 20;
    for (let i = 0; i < 24; i++) {
      const z = (lo + hi) / 2;
      const nearZ = halfH - z;
      const farZ = -halfH - z;
      const farV = top * sin - farZ * cos;
      const nearV = -nearZ * cos;
      const distance = Math.max(
        halfW / tanX + nearZ * sin,
        -nearV / tanY + nearZ * sin,
        farV / tanY + farZ * sin + top * cos
      );
      this.broadcast.distance = distance;
      this.broadcast.z = z;
      const above = farV / (distance - farZ * sin - top * cos);
      const below = -nearV / (distance - nearZ * sin);
      // More room needed at the top: look further up the pitch.
      if (above > below) hi = z;
      else lo = z;
    }
  }

  private aim() {
    const { goal } = this;
    goal.x = 0;
    goal.z = 0;
    let azimuth = 0;
    if (this.preset === "tactical") {
      goal.polar = 0;
      goal.distance = this.tacticalDistance;
    } else if (this.preset === "broadcast") {
      goal.polar = BROADCAST_POLAR;
      goal.distance = this.broadcast.distance;
      goal.z = this.broadcast.z;
    } else {
      azimuth = -Math.PI / 2;
      goal.polar = 1.08;
      goal.distance = 40;
    }
    // Take the short way round.
    const turns = Math.round((this.now.azimuth - azimuth) / (Math.PI * 2));
    goal.azimuth = azimuth + turns * Math.PI * 2;
  }

  set(preset: Preset) {
    this.preset = preset;
    this.orbited = false;
    this.rate = GLIDE;
    this.aim();
  }

  orbit(dx: number, dy: number) {
    this.orbited = true;
    this.rate = ORBIT;
    this.goal.azimuth -= dx * 0.007;
    this.goal.polar = MathUtils.clamp(this.goal.polar - dy * 0.006, 0, MAX_POLAR);
  }

  /** Moves towards the goal and returns whether there is further to go. */
  update(dt: number, live: Live, cut: boolean) {
    const { now, goal, camera } = this;
    if (this.preset === "false9") {
      const nine = live.players["us-9"];
      // Look past him, towards the space he leaves behind the defence.
      goal.x = toWorldX(nine.x) + 13;
      goal.z = toWorldZ(nine.y) * 0.8 - 3;
    }

    const k = cut ? 1 : 1 - Math.exp(-this.rate * dt);
    let moving = false;
    for (const key of KEYS) {
      const gap = goal[key] - now[key];
      if (Math.abs(gap) <= SETTLED[key] || cut) {
        now[key] = goal[key];
      } else {
        now[key] += gap * k;
        moving = true;
      }
    }

    const flat = Math.sin(now.polar) * now.distance;
    camera.position.set(
      now.x + Math.sin(now.azimuth) * flat,
      Math.cos(now.polar) * now.distance,
      now.z + Math.cos(now.azimuth) * flat
    );
    camera.rotation.set(now.polar - Math.PI / 2, now.azimuth, 0, "YXZ");
    camera.updateMatrixWorld();
    return moving;
  }

  /** Close enough to the 2D framing to swap views without a visible jump. */
  get overhead() {
    const { now } = this;
    return (
      now.polar < 0.012 &&
      Math.abs(Math.sin(now.azimuth)) < 0.012 &&
      Math.abs(now.distance - this.tacticalDistance) < 0.8 &&
      Math.hypot(now.x, now.z) < 0.4
    );
  }
}
