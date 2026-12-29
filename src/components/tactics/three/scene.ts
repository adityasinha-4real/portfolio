import {
  AmbientLight,
  DirectionalLight,
  InstancedMesh,
  Mesh,
  Scene,
  WebGLRenderer,
  type Material,
} from "three";
import { PLAYERS } from "@/constants/tactics";
import type { Live } from "../geometry";
import { CameraRig, type Preset } from "./camera";
import { createGoals } from "./goals";
import { createPitch } from "./pitch";
import { INK } from "./space";
import { createTokens } from "./tokens";

const MAX_DPR = 1.75;

/** What React tells the scene. Positions come from `live` instead. */
export type View = {
  visible: boolean;
  reduced: boolean;
  /** Returning to 2D: tilt back overhead, then call `onOverhead`. */
  leaving: boolean;
  camera: { preset: Preset };
};

type Options = {
  host: HTMLElement;
  live: Live;
  view: View;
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
  let view = options.view;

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
  const key = new DirectionalLight("#ffffff", 2);
  key.position.set(-0.45, 1, 0.55);
  scene.add(pitch.mesh, tokens.group, goals, new AmbientLight("#ffffff", 1.5), key);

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
    const moving = rig.update(dt, live, view.reduced);
    const { rise } = rig;

    const { uniforms } = pitch;
    for (let i = 0; i < PLAYERS.length; i++) {
      const at = live.players[PLAYERS[i].id];
      uniforms.uPlayers.value[i].set(at.x, at.y);
    }
    uniforms.uRise.value = rise;
    tokens.update(live, rise);
    goals.scale.y = 0.01 + 0.99 * rise;

    renderer.render(scene, rig.camera);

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
    Object.assign(canvas, { __board: { renderer, rig, scene } });
  }

  return {
    wake,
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
