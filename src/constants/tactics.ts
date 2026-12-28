/**
 * The move shown on the tactics board. All coordinates are metres on a
 * 105 x 68 pitch, origin top-left. "us" attacks left to right, so our left is
 * the top of the board and the opponent's left is the bottom.
 */

export const PITCH = { width: 105, height: 68 } as const;

export type Team = "us" | "them";
export type PlayerId = `${Team}-${number}`;
export type Point = { x: number; y: number };

export type Player = Point & {
  id: PlayerId;
  team: Team;
  number: number;
  role: string;
};

export type Action =
  | { type: "pass"; from: PlayerId; to: PlayerId }
  | { type: "run"; player: PlayerId }
  | { type: "shot"; from: PlayerId; to: Point };

export type Step = {
  action: Action;
  /** Where players finish the step. Anyone not listed holds their position. */
  positions: Partial<Record<PlayerId, Point>>;
  /** Where the ball finishes: with a player, or at a point on the pitch. */
  ball: PlayerId | Point;
  /** Players whose movement is drawn as a run alongside the main action. */
  runs?: PlayerId[];
  caption: string;
};

const player = (team: Team, number: number, role: string, x: number, y: number): Player => ({
  id: `${team}-${number}`,
  team,
  number,
  role,
  x,
  y,
});

export const PLAYERS: readonly Player[] = [
  player("us", 1, "Goalkeeper", 9, 34),
  player("us", 2, "Right-back", 38, 60),
  player("us", 4, "Centre-back", 30, 43),
  player("us", 5, "Centre-back", 30, 24),
  player("us", 3, "Left-back", 38, 8),
  player("us", 6, "Defensive midfielder", 43, 34),
  player("us", 8, "Central midfielder", 51, 48),
  player("us", 10, "Central midfielder", 50, 21),
  player("us", 7, "Right winger", 66, 60),
  player("us", 9, "False 9", 68, 34),
  player("us", 11, "Left winger", 65, 8),

  player("them", 1, "Goalkeeper", 98, 34),
  player("them", 2, "Right-back", 73, 10),
  player("them", 4, "Centre-back", 75, 27),
  player("them", 5, "Centre-back", 75, 42),
  player("them", 3, "Left-back", 73, 57),
  player("them", 6, "Defensive midfielder", 60, 41),
  player("them", 8, "Central midfielder", 58, 20),
  player("them", 10, "Central midfielder", 59, 51),
  player("them", 7, "Right winger", 46, 13),
  player("them", 9, "Striker", 37, 28),
  player("them", 11, "Left winger", 45, 55),
];

export const BALL_START: PlayerId = "us-4";

export const INTRO = "Two 4-3-3s. Press play, or drag anyone to change the picture.";

export const STEPS: readonly Step[] = [
  {
    action: { type: "pass", from: "us-4", to: "us-6" },
    positions: { "them-9": { x: 36, y: 31 } },
    ball: "us-6",
    caption: "The centre-back breaks the first line and finds the holding midfielder.",
  },
  {
    action: { type: "run", player: "us-9" },
    positions: { "us-9": { x: 57, y: 33 }, "them-6": { x: 54, y: 41 } },
    ball: "us-6",
    caption: "The False 9 drops off the front line and into midfield.",
  },
  {
    action: { type: "run", player: "them-4" },
    positions: { "them-4": { x: 62, y: 37 } },
    ball: "us-6",
    caption: "A centre-back follows, leaving a hole in the back four.",
  },
  {
    action: { type: "pass", from: "us-6", to: "us-9" },
    positions: { "us-11": { x: 72, y: 17 } },
    ball: "us-9",
    runs: ["us-11"],
    caption: "The 9 gets the ball to feet as the left winger darts inside.",
  },
  {
    action: { type: "pass", from: "us-9", to: "us-11" },
    positions: {
      "us-11": { x: 88, y: 25 },
      "them-1": { x: 97.5, y: 27 },
      "them-2": { x: 81, y: 18 },
      "them-4": { x: 68, y: 37 },
      "them-5": { x: 83, y: 35 },
    },
    ball: "us-11",
    runs: ["us-11"],
    caption: "Through ball into the gap, released while the winger is still onside.",
  },
  {
    action: { type: "shot", from: "us-11", to: { x: 106, y: 37 } },
    positions: { "them-5": { x: 86, y: 34 } },
    ball: { x: 106, y: 37 },
    caption: "One touch, far corner.",
  },
];
