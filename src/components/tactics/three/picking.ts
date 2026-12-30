import { Plane, Raycaster, Vector2, Vector3, type Camera } from "three";
import { PLAYERS, type PlayerId, type Point } from "@/constants/tactics";
import type { Live } from "../geometry";
import { toPitchX, toPitchY, toWorldX, toWorldZ } from "./space";
import { BADGE_Y } from "./tokens";

/** Generous, because tokens are small on screen from Broadcast. */
const MIN_REACH = 11;
const TOUCH_REACH = 22;

export function createPicking(host: HTMLElement, camera: Camera, live: Live, rise: () => number) {
  const ground = new Plane(new Vector3(0, 1, 0), 0);
  const raycaster = new Raycaster();
  const pointer = new Vector2();
  const hit = new Vector3();
  const foot = new Vector3();
  const head = new Vector3();
  const side = new Vector3();

  const toScreen = (v: Vector3, width: number, height: number) => {
    v.project(camera);
    v.x = ((v.x + 1) / 2) * width;
    v.y = ((1 - v.y) / 2) * height;
    return v;
  };

  return {
    /** Where on the pitch this points, or null above the horizon. */
    ground(clientX: number, clientY: number): Point | null {
      const rect = host.getBoundingClientRect();
      pointer.set(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        1 - ((clientY - rect.top) / rect.height) * 2
      );
      raycaster.setFromCamera(pointer, camera);
      if (!raycaster.ray.intersectPlane(ground, hit)) return null;
      return { x: toPitchX(hit.x), y: toPitchY(hit.z) };
    },

    /**
     * The token under the pointer, from its base up to its badge. A mouse gets
     * the one in front; a finger covers several, so it gets the closest.
     */
    player(clientX: number, clientY: number, touch = false): PlayerId | null {
      const rect = host.getBoundingClientRect();
      const px = clientX - rect.left;
      const py = clientY - rect.top;
      let best: PlayerId | null = null;
      let least = Infinity;
      for (const { id } of PLAYERS) {
        const x = toWorldX(live.players[id].x);
        const z = toWorldZ(live.players[id].y);
        foot.set(x, 0, z);
        // A disc-sized step to the camera's right gives the reach in pixels.
        side.setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(2).add(foot);
        head.set(x, BADGE_Y * rise(), z);
        toScreen(foot, rect.width, rect.height);
        toScreen(side, rect.width, rect.height);
        toScreen(head, rect.width, rect.height);
        if (foot.z > 1) continue;

        const reach = Math.max(touch ? TOUCH_REACH : MIN_REACH, Math.hypot(side.x - foot.x, side.y - foot.y));
        const dx = head.x - foot.x;
        const dy = head.y - foot.y;
        const along = ((px - foot.x) * dx + (py - foot.y) * dy) / (dx * dx + dy * dy || 1);
        const t = Math.min(1, Math.max(0, along));
        const distance = Math.hypot(px - foot.x - dx * t, py - foot.y - dy * t);
        const rank = touch ? distance : foot.z;
        if (distance > reach || rank >= least) continue;
        best = id;
        least = rank;
      }
      return best;
    },

    /** Puts a label above a token, or hides it when the token is off screen. */
    label(el: HTMLElement, id: PlayerId) {
      const { clientWidth: w, clientHeight: h } = host;
      const at = live.players[id];
      head.set(toWorldX(at.x), (BADGE_Y + 2) * rise(), toWorldZ(at.y));
      // From overhead there is no height to clear, so step up the screen.
      side.setFromMatrixColumn(camera.matrixWorld, 1).multiplyScalar(3.4 * (1 - rise()));
      toScreen(head.add(side), w, h);
      el.style.visibility = head.z > 1 ? "hidden" : "visible";
      const x = Math.min(w, Math.max(0, head.x));
      const y = Math.min(h, Math.max(26, head.y));
      // Shifting by the same share as its position keeps it inside the frame.
      el.style.left = "0";
      el.style.top = "0";
      el.style.transform = `translate(${x}px, ${y}px) translate(-${(x / w) * 100}%, -100%)`;
    },
  };
}
