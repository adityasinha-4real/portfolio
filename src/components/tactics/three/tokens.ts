import {
  CanvasTexture,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  LatheGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  MeshLambertMaterial,
  PlaneGeometry,
  ShaderMaterial,
  Vector2,
} from "three";
import { PLAYERS } from "@/constants/tactics";
import { DISC_R, type Live } from "../geometry";
import { BONE, INK, raw, RUST, toWorldX, toWorldZ } from "./space";

export const BODY_HEIGHT = 2.5;
export const BADGE_RADIUS = 1.5;
/** Centre of the number badge when the tokens stand at full height. */
export const BADGE_Y = BODY_HEIGHT + BADGE_RADIUS + 0.2;

/** Badges never get smaller than this on screen, so phones can read them. */
const MIN_BADGE_PX = 7;

const COLUMNS = 4;
const ROWS = 3;
const CELL = 128;

/** Numbers 1 to 11 as white glyphs on black, used as a mask. */
function numberAtlas() {
  const canvas = document.createElement("canvas");
  canvas.width = COLUMNS * CELL;
  canvas.height = ROWS * CELL;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#fff";
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.font = `600 ${CELL * 0.72}px ${getComputedStyle(document.body).fontFamily}`;
  for (let n = 1; n <= COLUMNS * ROWS; n++) {
    const text = String(n);
    const box = ctx.measureText(text);
    const x = (((n - 1) % COLUMNS) + 0.5) * CELL;
    const y = (Math.floor((n - 1) / COLUMNS) + 0.5) * CELL;
    ctx.fillText(text, x, y + (box.actualBoundingBoxAscent - box.actualBoundingBoxDescent) / 2);
  }
  const texture = new CanvasTexture(canvas);
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.anisotropy = 4;
  return texture;
}

const badgeVertex = /* glsl */ `
  attribute vec2 aPlayer; // number, 1 for our team
  uniform float uLift;
  uniform float uRise;
  uniform float uMinSize; // smallest radius, in metres per metre of depth
  varying vec2 vUv;
  varying vec2 vPlayer;
  void main() {
    vUv = uv;
    vPlayer = aPlayer;
    vec4 centre = modelViewMatrix * vec4(instanceMatrix[3].x, uLift, instanceMatrix[3].z, 1.0);
    float size = max(1.0, uMinSize * -centre.z / ${BADGE_RADIUS.toFixed(2)});
    // Grow upwards, so the base stays in sight.
    centre.y += (size - 1.0) * ${BADGE_RADIUS.toFixed(2)} * uRise;
    centre.xy += position.xy * size;
    gl_Position = projectionMatrix * centre;
  }
`;

const badgeFragment = /* glsl */ `
  uniform sampler2D uAtlas;
  uniform vec3 uInk;
  uniform vec3 uBone;
  uniform vec3 uRust;
  uniform float uRise;
  varying vec2 vUv;
  varying vec2 vPlayer;
  void main() {
    float d = length(vUv - 0.5) * 2.0;
    float px = fwidth(d);
    float alpha = 1.0 - smoothstep(1.0 - px, 1.0, d);
    if (alpha < 0.05) discard;
    float index = floor(vPlayer.x + 0.5) - 1.0;
    vec2 cell = vec2(mod(index, ${COLUMNS}.0), ${ROWS - 1}.0 - floor(index / ${COLUMNS}.0));
    float glyph = texture2D(uAtlas, (cell + vUv) / vec2(${COLUMNS}.0, ${ROWS}.0)).r;
    bool us = vPlayer.y > 0.5;
    vec3 col = mix(us ? uBone : uRust, us ? uInk : uBone, glyph);
    // A dark rim keeps overlapping badges apart.
    col = mix(col, uInk, uRise * smoothstep(0.86 - px, 0.86, d));
    gl_FragColor = vec4(col, alpha);
  }
`;

/**
 * Tokens stand up as the camera tilts: `rise` 0 lies flat and 1 is
 * full height.
 */
export function createTokens() {
  const group = new Group();

  const profile = [
    [0, BODY_HEIGHT],
    [0.3, BODY_HEIGHT - 0.04],
    [0.5, BODY_HEIGHT - 0.22],
    [0.56, BODY_HEIGHT - 0.5],
    [1.1, 0.42],
    [1.35, 0.3],
    [DISC_R - 0.08, 0.28],
    [DISC_R, 0.2],
    [DISC_R, 0],
  ].map(([r, y]) => new Vector2(r, y));
  // LatheGeometry winds outwards when the profile runs bottom to top.
  const body = new LatheGeometry(profile.reverse(), 28);

  const teams = (["us", "them"] as const).map((team) => {
    const ids = PLAYERS.filter((p) => p.team === team).map((p) => p.id);
    const mesh = new InstancedMesh(
      body,
      new MeshLambertMaterial({ color: team === "us" ? BONE : RUST }),
      ids.length
    );
    mesh.frustumCulled = false;
    group.add(mesh);
    return { ids, mesh };
  });

  const quad = new PlaneGeometry(BADGE_RADIUS * 2, BADGE_RADIUS * 2);
  quad.setAttribute(
    "aPlayer",
    new InstancedBufferAttribute(
      new Float32Array(PLAYERS.flatMap((p) => [p.number, p.team === "us" ? 1 : 0])),
      2
    )
  );
  const atlas = numberAtlas();
  const uniforms = {
    uAtlas: { value: atlas },
    uInk: { value: raw(INK) },
    uBone: { value: raw(BONE) },
    uRust: { value: raw(RUST) },
    uRise: { value: 0 },
    uLift: { value: 0 },
    uMinSize: { value: 0 },
  };
  const badges = new InstancedMesh(
    quad,
    new ShaderMaterial({
      vertexShader: badgeVertex,
      fragmentShader: badgeFragment,
      uniforms,
      alphaToCoverage: true,
    }),
    PLAYERS.length
  );
  badges.frustumCulled = false;
  group.add(badges);

  const identity = new Matrix4();
  for (const { mesh, ids } of teams) ids.forEach((_, i) => mesh.setMatrixAt(i, identity));
  PLAYERS.forEach((_, i) => badges.setMatrixAt(i, identity));

  const place = (mesh: InstancedMesh, i: number, x: number, z: number) => {
    const array = mesh.instanceMatrix.array as Float32Array;
    array[i * 16 + 12] = x;
    array[i * 16 + 14] = z;
  };

  return {
    group,
    atlas,
    /** `perPixel` is how many metres a pixel covers, one metre away. */
    resize(perPixel: number) {
      uniforms.uMinSize.value = MIN_BADGE_PX * perPixel;
    },
    update(live: Live, rise: number) {
      for (const { mesh, ids } of teams) {
        for (let i = 0; i < ids.length; i++) {
          const at = live.players[ids[i]];
          place(mesh, i, toWorldX(at.x), toWorldZ(at.y));
        }
        mesh.scale.y = 0.04 + 0.96 * rise;
        mesh.instanceMatrix.needsUpdate = true;
      }
      for (let i = 0; i < PLAYERS.length; i++) {
        const at = live.players[PLAYERS[i].id];
        place(badges, i, toWorldX(at.x), toWorldZ(at.y));
      }
      badges.instanceMatrix.needsUpdate = true;
      uniforms.uRise.value = rise;
      uniforms.uLift.value = 0.3 + (BADGE_Y - 0.3) * rise;
    },
  };
}
