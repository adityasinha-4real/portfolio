import {
  AmbientLight,
  DirectionalLight,
  InstancedMesh,
  Mesh,
  Scene,
  WebGLRenderer,
  type Material,
} from "three";
import { PLAYERS, type Action, type PlayerId } from "@/constants/tactics";
import { offsideLine, STEP_ARROWS, type Live, type Positions } from "../geometry";
import { createArrows } from "./arrows";
import { createBall } from "./ball";
import { CameraRig, type Preset } from "./camera";
import { createGoals } from "./goals";
import { createFocusRing, createOffsideWall } from "./overlays";
import { createPicking } from "./picking";
import { createPitch } from "./pitch";
import { INK, toPitchX, toPitchY } from "./space";
import { createTokens } from "./tokens";

const MAX_DPR = 1.75;
const MOST_ARROWS = Math.max(...STEP_ARROWS.map((a) => a.length));
const NO_ARROWS: readonly Action[] = [];

/** What React tells the scene. Positions come from `live` instead. */
export type View = {
  visible: boolean;
  reduced: boolean;
  /** Returning to 2D: tilt back overhead, then call `onOverhead`. */
  leaving: boolean;
  camera: { preset: Preset };
};

/** The parts of the board's React state that change what is drawn. */
export type Overlay = {
  step: number;
  origins: Positions;
  showOffside: boolean;
  showSpace: boolean;
  focused: PlayerId | null;
  labelled: PlayerId | null;
};

type Options = {
  host: HTMLElement;
  live: Live;
  view: View;
  overlay: Overlay;
  /** The label for the highlighted player, when there is one. */
  tooltip: () => HTMLElement | null;
  /** Share of the canvas width that the 2D pitch fills. */
  pitchShare: () => number;
  onReady: () => void;
  onOverhead: () => void;
  onLost: () => void;
};

/**
 * Draws the board into its own canvas, one frame at a time and only when
 * something asks for it. Plain Three.js rather than R3F, so that the WebGL
 * context is released the moment the view closes.
 */
export function createScene(options: Options) {
  const { host, live } = options;
  let { view, overlay } = options;

  const canvas = document.createElement("canvas");
  canvas.className = "absolute inset-0 h-full w-full";
  canvas.setAttribute("aria-hidden", "true");
  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.setClearColor(INK);

  const scene = new Scene();
  const rig = new CameraRig();
  const pitch = createPitch();
  const tokens = createTokens();
  const goals = createGoals();
  const ball = createBall();
  const arrows = createArrows(MOST_ARROWS);
  const wall = createOffsideWall();
  const ring = createFocusRing();
  const picking = createPicking(host, rig.camera, live, () => rig.rise);
  const key = new DirectionalLight("#ffffff", 2);
  key.position.set(-0.45, 1, 0.55);
  scene.add(pitch.mesh, tokens.group, goals, ball.group, arrows.group, wall.mesh, ring.mesh);
  scene.add(new AmbientLight("#ffffff", 1.5), key);

  let frame = 0;
  let last = 0;
  let ready = false;
  let disposed = false;

  const wake = () => {
    if (!frame && !disposed && view.visible) frame = requestAnimationFrame(tick);
  };

  function tick(now: number) {
    frame = 0;
    // The first frame after a rest has no meaningful delta.
    const dt = last ? Math.min((now - last) / 1000, 0.05) : 1 / 60;
    const cameraMoving = rig.update(dt, live, view.reduced);
    const fading = ball.update(live, dt, !view.reduced);
    const moving = cameraMoving || fading;
    const { rise } = rig;

    const { uniforms } = pitch;
    for (let i = 0; i < PLAYERS.length; i++) {
      const at = live.players[PLAYERS[i].id];
      uniforms.uPlayers.value[i].set(at.x, at.y);
    }
    const { x, y, z } = ball.position;
    uniforms.uBall.value.set(toPitchX(x), toPitchY(z), y);
    uniforms.uRise.value = rise;
    uniforms.uSpace.value = overlay.showSpace ? 1 : 0;
    const offside = overlay.showOffside ? offsideLine(live) : null;
    uniforms.uOffside.value = offside ?? -1;
    wall.update(offside, rise);
    ring.update(live, overlay.focused);
    arrows.update(
      overlay.step > 0 ? STEP_ARROWS[overlay.step - 1] : NO_ARROWS,
      live,
      overlay.origins
    );
    tokens.update(live, rise);
    goals.scale.y = 0.01 + 0.99 * rise;

    renderer.render(scene, rig.camera);
    const tooltip = options.tooltip();
    if (tooltip && overlay.labelled) picking.label(tooltip, overlay.labelled);

    if (!ready) {
      ready = true;
      options.onReady();
    }
    if (view.leaving && rig.overhead) {
      last = 0;
      options.onOverhead();
      return;
    }
    last = moving ? now : 0;
    if (moving) wake();
  }

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = host;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_DPR));
    renderer.setSize(w, h, false);
    rig.resize(w / h, options.pitchShare());
    // Resizing clears the canvas, so redraw before the browser paints.
    if (ready && view.visible) tick(performance.now());
    else wake();
  };

  const onLost = (e: Event) => {
    e.preventDefault();
    options.onLost();
  };

  host.append(canvas);
  canvas.addEventListener("webglcontextlost", onLost);
  rig.set("tactical");
  resize();
  rig.update(0, live, true);
  rig.set(view.camera.preset);
  const observer = new ResizeObserver(resize);
  observer.observe(host);

  if (process.env.NODE_ENV !== "production") {
    Object.assign(canvas, { __board: { renderer, rig, scene, live, uniforms: pitch.uniforms } });
  }

  return {
    wake,
    picking,
    orbit(dx: number, dy: number) {
      rig.orbit(dx, dy);
      wake();
    },
    setView(next: View) {
      const previous = view;
      view = next;
      if (next.leaving !== previous.leaving || next.camera !== previous.camera) {
        rig.set(next.leaving ? "tactical" : next.camera.preset);
      }
      if (next.visible) {
        wake();
      } else {
        cancelAnimationFrame(frame);
        frame = 0;
        last = 0;
        // Nobody can see the tilt back, so don't wait for it.
        if (next.leaving) options.onOverhead();
      }
    },
    setOverlay(next: Overlay) {
      overlay = next;
      wake();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      canvas.removeEventListener("webglcontextlost", onLost);
      scene.traverse((object) => {
        if (object instanceof InstancedMesh) object.dispose();
        const { geometry, material } = object as Mesh;
        geometry?.dispose();
        (material as Material | undefined)?.dispose();
      });
      tokens.atlas.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}

export type BoardScene = ReturnType<typeof createScene>;
