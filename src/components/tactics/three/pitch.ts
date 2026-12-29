import { Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector3 } from "three";
import { PLAYERS } from "@/constants/tactics";
import { BONE, INK, raw, RUST } from "./space";

const vertexShader = /* glsl */ `
  varying vec2 vPitch;
  void main() {
    vPitch = position.xz + vec2(52.5, 34.0);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  #define COUNT ${PLAYERS.length}
  #define US ${PLAYERS.filter((p) => p.team === "us").length}
  varying vec2 vPitch;
  uniform vec2 uPlayers[COUNT];
  uniform vec3 uBall; // pitch x, pitch y, height
  uniform vec3 uInk;
  uniform vec3 uBone;
  uniform vec3 uRust;
  uniform float uSpace;
  uniform float uOffside; // pitch x, or negative when off
  uniform float uRise;

  // A line of this half-width in metres, never thinner than a pixel. Takes a
  // signed distance: fwidth is only reliable where it runs smoothly through 0.
  float line(float signedDistance, float halfWidth) {
    float px = fwidth(signedDistance) + 1e-5;
    float w = max(halfWidth, px * 0.5);
    return 1.0 - smoothstep(w - px * 0.5, w + px * 0.5, abs(signedDistance));
  }

  float box(vec2 p, vec2 a, vec2 b) {
    vec2 d = abs(p - (a + b) * 0.5) - (b - a) * 0.5;
    return line(length(max(d, 0.0)) + min(max(d.x, d.y), 0.0), 0.06);
  }

  float ring(vec2 p, vec2 centre, float radius) {
    return line(distance(p, centre) - radius, 0.06);
  }

  float spot(vec2 p, vec2 centre) {
    float d = distance(p, centre);
    float px = fwidth(d) + 1e-5;
    return 1.0 - smoothstep(0.3 - px * 0.5, 0.3 + px * 0.5, d);
  }

  // Every marking, folded so one end describes both.
  float markings(vec2 p) {
    vec2 q = vec2(min(p.x, 105.0 - p.x), p.y);
    vec2 corner = vec2(q.x, min(p.y, 68.0 - p.y));
    float inside = step(0.0, corner.x) * step(0.0, corner.y);
    float m = box(p, vec2(0.0), vec2(105.0, 68.0));
    m = max(m, line(p.x - 52.5, 0.06) * inside);
    m = max(m, ring(p, vec2(52.5, 34.0), 9.15));
    m = max(m, spot(p, vec2(52.5, 34.0)));
    m = max(m, box(q, vec2(0.0, 13.84), vec2(16.5, 54.16)));
    m = max(m, box(q, vec2(0.0, 24.84), vec2(5.5, 43.16)));
    m = max(m, box(q, vec2(-2.0, 30.34), vec2(0.0, 37.66)));
    m = max(m, ring(q, vec2(11.0, 34.0), 9.15) * step(16.5, q.x));
    m = max(m, spot(q, vec2(11.0, 34.0)));
    m = max(m, ring(corner, vec2(0.0), 1.0) * inside);
    return m;
  }

  void main() {
    vec2 p = vPitch;
    vec2 dx = dFdx(p);
    vec2 dy = dFdy(p);
    float inside = step(0.0, p.x) * step(p.x, 105.0) * step(0.0, p.y) * step(p.y, 68.0);
    vec3 col = uInk + inside * 0.018 * uRise;

    float near = 1e6;
    float next = 1e6;
    vec2 nearAt = vec2(0.0);
    vec2 nextAt = vec2(0.0);
    float us = 0.0;
    for (int i = 0; i < COUNT; i++) {
      float d = distance(p, uPlayers[i]);
      if (d < near) {
        next = near;
        nextAt = nearAt;
        near = d;
        nearAt = uPlayers[i];
        us = i < US ? 1.0 : 0.0;
      } else if (d < next) {
        next = d;
        nextAt = uPlayers[i];
      }
    }

    if (uSpace > 0.5) {
      vec3 tint = us > 0.5 ? mix(col, uBone, 0.15) : mix(col, uRust, 0.25);
      // The gap folds at each edge, where fwidth fails, so find its slope
      // from the two players instead.
      vec2 slope = (p - nextAt) / max(next, 1e-3) - (p - nearAt) / max(near, 1e-3);
      float px = abs(dot(slope, dx)) + abs(dot(slope, dy)) + 1e-5;
      float edge = 1.0 - smoothstep(0.25, 1.0, (next - near) / px);
      col = mix(col, mix(tint, uInk, edge), inside);
    }

    col = mix(col, uBone, 0.35 * markings(p));

    if (uOffside >= 0.0) {
      float dash = step(mod(p.y, 1.1), 0.6) * step(0.0, p.y) * step(p.y, 68.0);
      col = mix(col, uBone, dash * line(p.x - uOffside, 0.12));
    }

    // Blob shadows, only once the tokens have some height to cast them.
    float shadow = 1.0 - smoothstep(1.9, 3.6, near);
    float ball = (1.0 - smoothstep(0.4, 1.3 + uBall.z * 0.4, distance(p, uBall.xy)));
    col *= 1.0 - uRise * max(shadow * 0.75, ball * 0.6);

    gl_FragColor = vec4(col, 1.0);
  }
`;

/** The pitch, its markings, contact shadows, Space and the offside ground line. */
export function createPitch() {
  const geometry = new PlaneGeometry(400, 400).rotateX(-Math.PI / 2);
  const uniforms = {
    uPlayers: { value: PLAYERS.map((p) => new Vector2(p.x, p.y)) },
    uBall: { value: new Vector3() },
    uInk: { value: raw(INK) },
    uBone: { value: raw(BONE) },
    uRust: { value: raw(RUST) },
    uSpace: { value: 0 },
    uOffside: { value: -1 },
    uRise: { value: 0 },
  };
  const material = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 4,
  });
  return { mesh: new Mesh(geometry, material), uniforms };
}
