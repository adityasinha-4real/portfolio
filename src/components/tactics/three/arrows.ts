import { Group, Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from "three";
import type { Action } from "@/constants/tactics";
import {
  actor,
  arrowEnds,
  BY_ID,
  DISC_R,
  emptyArrow,
  type Live,
  type Positions,
} from "../geometry";
import { BONE, raw, RUST, toWorldX, toWorldZ } from "./space";

const HEAD = 1.7;
const SHAFT = 0.34;
const SHOT_SHAFT = 0.75;

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform float uLength;
  uniform float uHead;
  uniform float uShaft;
  uniform float uDashed;
  uniform vec3 uColor;
  varying vec2 vUv;
  void main() {
    float along = vUv.x * uLength;
    float across = abs(vUv.y - 0.5) * uHead;
    float px = fwidth(vUv.y) * uHead;
    float neck = uLength - uHead;
    float width = along > neck ? (uLength - along) * 0.42 : uShaft * 0.5;
    float alpha = 1.0 - smoothstep(width - px * 0.5, width + px * 0.5, across);
    if (uDashed > 0.5 && along < neck) alpha *= step(mod(along, 1.9), 1.05);
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

/** Flat ribbons just above the pitch; the shader draws shaft, dashes and head. */
export function createArrows(most: number) {
  const group = new Group();
  const quad = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0.5, 0, 0);
  const colors = { us: raw(BONE), them: raw(RUST) };
  const ends = emptyArrow();

  const ribbons = Array.from({ length: most }, () => {
    const uniforms = {
      uLength: { value: 1 },
      uHead: { value: HEAD },
      uShaft: { value: SHAFT },
      uDashed: { value: 0 },
      uColor: { value: new Vector3() },
    };
    const material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms,
      transparent: true,
      depthWrite: false,
    });
    const mesh = new Mesh(quad, material);
    mesh.position.y = 0.05;
    mesh.renderOrder = 1;
    group.add(mesh);
    return { mesh, uniforms };
  });

  return {
    group,
    update(actions: readonly Action[], live: Live, origins: Positions) {
      for (let i = 0; i < ribbons.length; i++) {
        const { mesh, uniforms } = ribbons[i];
        const action = actions[i];
        mesh.visible = false;
        if (!action) continue;
        const shot = action.type === "shot";
        const head = shot ? HEAD * 1.4 : HEAD;
        arrowEnds(action, live, origins, DISC_R, head, ends);
        if (!ends.visible) continue;
        const { start, tip, dir } = ends;
        const length = Math.hypot(tip.x - start.x, tip.y - start.y);
        mesh.visible = true;
        mesh.position.x = toWorldX(start.x);
        mesh.position.z = toWorldZ(start.y);
        mesh.rotation.y = -Math.atan2(dir.y, dir.x);
        mesh.scale.set(length, 1, head);
        uniforms.uLength.value = length;
        uniforms.uHead.value = head;
        uniforms.uShaft.value = shot ? SHOT_SHAFT : SHAFT;
        uniforms.uDashed.value = action.type === "run" ? 1 : 0;
        uniforms.uColor.value.copy(colors[BY_ID[actor(action)].team]);
      }
    },
  };
}
