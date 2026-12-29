import {
  BoxGeometry,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { PITCH } from "@/constants/tactics";
import { BONE, toWorldX } from "./space";

const WIDTH = 7.32;
const HEIGHT = 2.44;
const DEPTH = 2;
const POST = 0.2;
const MESH = 0.61;

/** Both goals: one mesh for the frames, one set of lines for the nets. */
export function createGoals() {
  const frames: BufferGeometry[] = [];
  const net: number[] = [];

  for (const side of [-1, 1]) {
    const x = toWorldX(side < 0 ? 0 : PITCH.width);
    const back = x + side * DEPTH;
    for (const z of [-WIDTH / 2, WIDTH / 2]) {
      frames.push(new BoxGeometry(POST, HEIGHT, POST).translate(x, HEIGHT / 2, z));
    }
    frames.push(new BoxGeometry(POST, POST, WIDTH + POST).translate(x, HEIGHT, 0));

    const columns = Math.round(WIDTH / MESH);
    for (let i = 0; i <= columns; i++) {
      const z = -WIDTH / 2 + (WIDTH * i) / columns;
      net.push(x, HEIGHT, z, back, HEIGHT, z, back, HEIGHT, z, back, 0, z);
    }
    const rows = Math.round(HEIGHT / MESH);
    for (let i = 0; i <= rows; i++) {
      const y = (HEIGHT * i) / rows;
      net.push(back, y, -WIDTH / 2, back, y, WIDTH / 2);
      for (const z of [-WIDTH / 2, WIDTH / 2]) net.push(x, y, z, back, y, z);
    }
    const deep = Math.round(DEPTH / MESH);
    for (let i = 1; i < deep; i++) {
      const at = x + (side * DEPTH * i) / deep;
      net.push(at, HEIGHT, -WIDTH / 2, at, HEIGHT, WIDTH / 2);
      for (const z of [-WIDTH / 2, WIDTH / 2]) net.push(at, 0, z, at, HEIGHT, z);
    }
  }

  const frame = mergeGeometries(frames);
  frames.forEach((g) => g.dispose());
  const lines = new BufferGeometry();
  lines.setAttribute("position", new Float32BufferAttribute(net, 3));

  const group = new Group();
  group.add(
    new Mesh(frame, new MeshBasicMaterial({ color: BONE })),
    new LineSegments(
      lines,
      new LineBasicMaterial({ color: BONE, transparent: true, opacity: 0.16, depthWrite: false })
    )
  );
  return group;
}
