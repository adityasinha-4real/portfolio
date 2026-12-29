import { Delaunay } from "d3-delaunay";
import {
  PITCH,
  PLAYERS,
  STEPS,
  type Action,
  type Player,
  type PlayerId,
  type Point,
  type Team,
} from "@/constants/tactics";

/** Tactical maths shared by both views. Nothing here knows how it is drawn. */

export type Positions = Record<PlayerId, Point>;

/** Everything that changes frame by frame. One object, updated in place. */
export type Live = {
  players: Positions;
  /** Who has the ball, or null while it is travelling or in the net. */
  holder: PlayerId | null;
  /** Ball position when nobody holds it. */
  ball: Point;
  /** 1 = drawn beside a player's disc, 0 = drawn exactly on `ball`. */
  ballOffset: number;
  /** The step being played (0 before the move) and how far through it we are. */
  step: number;
  progress: number;
  /** Changes on every jump, so views know the ball did not travel there. */
  run: number;
};

export const TEAM_NAME: Record<Team, string> = { us: "Our team", them: "Opponent" };
export const BY_ID = Object.fromEntries(PLAYERS.map((p) => [p.id, p])) as Record<PlayerId, Player>;

/** Disc radius in metres at desktop sizes. */
export const DISC_R = 2.1;

/** Where the ball is on the pitch, ignoring the offset beside a disc. */
export const ballPosition = (live: Pick<Live, "holder" | "players" | "ball">): Point =>
  live.holder ? live.players[live.holder] : live.ball;

/** How far the ball sits to the side of its position, on both axes. */
export const ballShift = (live: Live, discR: number) => live.ballOffset * discR * 0.8;

/** Second-last opponent, but never behind the ball or the halfway line. */
export function offsideLine(live: Live) {
  let last = -Infinity;
  let second = -Infinity;
  for (const p of PLAYERS) {
    if (p.team !== "them") continue;
    const { x } = live.players[p.id];
    if (x > last) {
      second = last;
      last = x;
    } else if (x > second) {
      second = x;
    }
  }
  return Math.min(PITCH.width, Math.max(second, ballPosition(live).x, PITCH.width / 2));
}

/** The area closest to each player, as SVG paths in PLAYERS order. */
export function spaceCells(players: Positions): string[] {
  const voronoi = Delaunay.from(
    PLAYERS,
    (p) => players[p.id].x,
    (p) => players[p.id].y
  ).voronoi([0, 0, PITCH.width, PITCH.height]);
  // A player exactly on top of another has no cell.
  return PLAYERS.map((_, i) => voronoi.renderCell(i) ?? "");
}

/** The arrows drawn during each step, with the main action on top. */
export const STEP_ARROWS: readonly (readonly Action[])[] = STEPS.map((s) => [
  ...(s.runs ?? []).map((player): Action => ({ type: "run", player })),
  s.action,
]);

export const actor = (action: Action): PlayerId =>
  action.type === "run" ? action.player : action.from;

export type Arrow = {
  start: Point;
  tip: Point;
  /** Unit direction of travel. */
  dir: Point;
  /** False when the two ends are too close to draw anything. */
  visible: boolean;
};

export const emptyArrow = (): Arrow => ({
  start: { x: 0, y: 0 },
  tip: { x: 0, y: 0 },
  dir: { x: 1, y: 0 },
  visible: false,
});

/** Writes the ends of an action's arrow into `out`, clear of the discs. */
export function arrowEnds(
  action: Action,
  live: Live,
  origins: Positions,
  discR: number,
  head: number,
  out: Arrow
) {
  const id = actor(action);
  const from = action.type === "run" ? origins[id] : live.players[id];
  const to =
    action.type === "run"
      ? live.players[id]
      : action.type === "pass"
        ? live.players[action.to]
        : action.to;

  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const startGap = action.type === "run" ? 0 : discR + 0.5;
  const endGap = action.type === "shot" ? 0 : discR + 0.5;
  out.visible = length >= startGap + endGap + head;
  if (!out.visible) return;

  const ux = (to.x - from.x) / length;
  const uy = (to.y - from.y) / length;
  out.dir.x = ux;
  out.dir.y = uy;
  out.start.x = from.x + ux * startGap;
  out.start.y = from.y + uy * startGap;
  out.tip.x = to.x - ux * endGap;
  out.tip.y = to.y - uy * endGap;
}
