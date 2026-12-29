import { Vector3 } from "three";
import { PITCH } from "@/constants/tactics";

/** Pitch metres to world metres and back: world = (x - 52.5, 0, y - 34), Y up. */
export const toWorldX = (x: number) => x - PITCH.width / 2;
export const toWorldZ = (y: number) => y - PITCH.height / 2;
export const toPitchX = (x: number) => x + PITCH.width / 2;
export const toPitchY = (z: number) => z + PITCH.height / 2;

/** The site's colours, matching tailwind.config.ts. */
export const INK = "#0a0908";
export const BONE = "#f4f1ea";
export const RUST = "#b8492a";

/** A colour for shaders that write straight to the screen, unconverted. */
export const raw = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return new Vector3((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};
