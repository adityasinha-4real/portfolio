import {
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  RingGeometry,
  ShaderMaterial,
} from "three";
import { PITCH, type PlayerId } from "@/constants/tactics";
import { DISC_R, type Live } from "../geometry";
import { BONE, raw, toWorldX, toWorldZ } from "./space";

const WALL_HEIGHT = 2;

/** The offside line as a see-through wall, fading towards the top. */
export function createOffsideWall() {
  const geometry = new PlaneGeometry(PITCH.height, WALL_HEIGHT)
    .rotateY(Math.PI / 2)
    .translate(0, WALL_HEIGHT / 2, 0);
  const material = new ShaderMaterial({
    vertexShader: /* glsl */ `
      varying float vHeight;
      void main() {
        vHeight = uv.y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vHeight;
      void main() {
        gl_FragColor = vec4(uColor, mix(0.34, 0.12, vHeight));
      }
    `,
    uniforms: { uColor: { value: raw(BONE) } },
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  });
  const mesh = new Mesh(geometry, material);
  mesh.renderOrder = 3;
  return {
    mesh,
    update(x: number | null, rise: number) {
      mesh.visible = x !== null && rise > 0.01;
      if (x === null) return;
      mesh.position.x = toWorldX(x);
      mesh.scale.y = Math.max(rise, 0.01);
    },
  };
}

/** Marks the token that has keyboard focus. */
export function createFocusRing() {
  const mesh = new Mesh(
    new RingGeometry(DISC_R + 0.65, DISC_R + 1.1, 40).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ color: BONE })
  );
  mesh.position.y = 0.08;
  return {
    mesh,
    update(live: Live, id: PlayerId | null) {
      mesh.visible = id !== null;
      if (id === null) return;
      mesh.position.x = toWorldX(live.players[id].x);
      mesh.position.z = toWorldZ(live.players[id].y);
    },
  };
}
