import { animate } from "framer-motion";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  BALL_START,
  PITCH,
  PLAYERS,
  STEPS,
  type PlayerId,
  type Point,
} from "@/constants/tactics";
import { EASE } from "@/utils/eases";

type Positions = Record<PlayerId, Point>;

export type Frame = {
  players: Positions;
  /** Who has the ball, or null while it is travelling or in the net. */
  holder: PlayerId | null;
  /** Ball position when nobody holds it. */
  ball: Point;
  /** 1 = drawn beside a player's disc, 0 = drawn exactly on `ball`. */
  ballOffset: number;
};

const STEP_SECONDS = 1.2;
const HOLD_MS = 1500;
const START_DELAY_MS = 500;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerpPoint = (a: Point, b: Point, t: number): Point => ({
  x: lerp(a.x, b.x, t),
  y: lerp(a.y, b.y, t),
});
const clamp = (v: number, max: number) => Math.min(max, Math.max(0, v));

export const ballPosition = (f: Frame): Point => (f.holder ? f.players[f.holder] : f.ball);

/** The frame `t` of the way from `from` to the end of `step` (1-based). */
function advance(from: Frame, step: number, t: number): Frame {
  const { positions, ball } = STEPS[step - 1];
  const players = { ...from.players };
  for (const [id, target] of Object.entries(positions) as [PlayerId, Point][]) {
    players[id] = lerpPoint(from.players[id], target, t);
  }
  if (typeof ball === "string") {
    if (from.holder === ball || t >= 1) {
      return { players, holder: ball, ball: players[ball], ballOffset: 1 };
    }
    // Aim at the receiver's live position, so the ball meets a moving player.
    return {
      players,
      holder: null,
      ball: lerpPoint(ballPosition(from), players[ball], t),
      ballOffset: lerp(from.ballOffset, 1, t),
    };
  }
  return {
    players,
    holder: null,
    ball: lerpPoint(ballPosition(from), ball, t),
    ballOffset: lerp(from.ballOffset, 0, t),
  };
}

function startFrame(): Frame {
  const players = Object.fromEntries(
    PLAYERS.map((p) => [p.id, { x: p.x, y: p.y }])
  ) as Positions;
  return { players, holder: BALL_START, ball: players[BALL_START], ballOffset: 1 };
}

/** The frame at the end of `step`, as scripted. 0 is the starting shape. */
export function scriptedFrame(step: number): Frame {
  let frame = startFrame();
  for (let i = 1; i <= step; i++) frame = advance(frame, i, 1);
  return frame;
}

type Cursor = {
  /** 0 before the move starts, then 1..STEPS.length. */
  step: number;
  done: boolean;
  /** Where everyone stood when this step began: the tail of run arrows. */
  origins: Positions;
  /** Changes on every jump, so replaying the current step restarts it. */
  run: number;
};

export function usePlayback({ visible, reduced }: { visible: boolean; reduced: boolean }) {
  const [frame, setFrameState] = useState<Frame>(startFrame);
  const [cursor, setCursor] = useState<Cursor>(() => ({
    step: 0,
    done: true,
    origins: frame.players,
    run: 0,
  }));
  const [playing, setPlaying] = useState(false);
  const frameRef = useRef(frame);
  const progress = useRef(0);
  /** Set when a step dot is used: play that step, then stop. */
  const single = useRef(false);

  const setFrame = useCallback((next: Frame) => {
    frameRef.current = next;
    setFrameState(next);
  }, []);

  const begin = useCallback((step: number) => {
    progress.current = 0;
    setCursor((c) => ({
      step,
      done: step === 0,
      origins: frameRef.current.players,
      run: c.run + 1,
    }));
  }, []);

  const running = playing && visible;
  const { step, done, run } = cursor;

  useEffect(() => {
    if (!running) return;

    if (done) {
      if (single.current || step === STEPS.length) {
        setPlaying(false);
        return;
      }
      const timer = setTimeout(() => begin(step + 1), step === 0 ? START_DELAY_MS : HOLD_MS);
      return () => clearTimeout(timer);
    }

    const finish = () => {
      progress.current = 1;
      setCursor((c) => ({ ...c, done: true }));
    };
    const from = frameRef.current;
    if (reduced) {
      setFrame(advance(from, step, 1));
      finish();
      return;
    }
    // After a pause or drag, carry on from wherever everyone is now.
    const already = progress.current;
    const controls = animate(0, 1, {
      duration: Math.max(0.4, STEP_SECONDS * (1 - already)),
      ease: EASE.premium,
      onUpdate: (t) => {
        progress.current = lerp(already, 1, t);
        setFrame(advance(from, step, t));
      },
      onComplete: () => {
        setFrame(advance(from, step, 1));
        finish();
      },
    });
    return () => controls.stop();
  }, [running, step, done, run, reduced, begin, setFrame]);

  const goTo = useCallback(
    (target: number) => {
      setFrame(scriptedFrame(Math.max(0, target - 1)));
      begin(target);
    },
    [begin, setFrame]
  );

  const play = useCallback(() => {
    single.current = false;
    if (step === STEPS.length && done) goTo(0);
    setPlaying(true);
  }, [step, done, goTo]);

  const pause = useCallback(() => setPlaying(false), []);

  const playStep = useCallback(
    (target: number) => {
      single.current = true;
      goTo(target);
      setPlaying(true);
    },
    [goTo]
  );

  const reset = useCallback(() => {
    setPlaying(false);
    goTo(0);
  }, [goTo]);

  const movePlayer = useCallback(
    (id: PlayerId, to: Point) => {
      setPlaying(false);
      const current = frameRef.current;
      setFrame({
        ...current,
        players: {
          ...current.players,
          [id]: { x: clamp(to.x, PITCH.width), y: clamp(to.y, PITCH.height) },
        },
      });
    },
    [setFrame]
  );

  return { frame, frameRef, cursor, playing, play, pause, playStep, reset, movePlayer };
}
