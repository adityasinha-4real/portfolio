import { animate } from "framer-motion";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BALL_START,
  PITCH,
  PLAYERS,
  STEPS,
  type PlayerId,
  type Point,
} from "@/constants/tactics";
import { EASE } from "@/utils/eases";
import { ballPosition, type Live, type Positions } from "./geometry";

const STEP_SECONDS = 1.2;
const HOLD_MS = 1500;
const START_DELAY_MS = 500;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, max: number) => Math.min(max, Math.max(0, v));

type Snapshot = Pick<Live, "players" | "holder" | "ball" | "ballOffset">;

const clonePositions = (from: Positions) =>
  Object.fromEntries(PLAYERS.map((p) => [p.id, { ...from[p.id] }])) as Positions;

function startSnapshot(): Snapshot {
  const players = Object.fromEntries(
    PLAYERS.map((p) => [p.id, { x: p.x, y: p.y }])
  ) as Positions;
  return { players, holder: BALL_START, ball: { ...players[BALL_START] }, ballOffset: 1 };
}

function copyInto(out: Snapshot, from: Snapshot) {
  for (const p of PLAYERS) {
    out.players[p.id].x = from.players[p.id].x;
    out.players[p.id].y = from.players[p.id].y;
  }
  out.holder = from.holder;
  out.ball.x = from.ball.x;
  out.ball.y = from.ball.y;
  out.ballOffset = from.ballOffset;
}

const STEP_MOVES = STEPS.map((s) => Object.entries(s.positions) as [PlayerId, Point][]);

/** Moves `out` to `t` of the way from `from` to the end of `step` (1-based). */
function advance(out: Snapshot, from: Snapshot, step: number, t: number) {
  const target = STEPS[step - 1].ball;
  for (const [id, to] of STEP_MOVES[step - 1]) {
    out.players[id].x = lerp(from.players[id].x, to.x, t);
    out.players[id].y = lerp(from.players[id].y, to.y, t);
  }
  const start = ballPosition(from);
  if (typeof target === "string") {
    // Aim at the receiver's live position, so the ball meets a moving player.
    const receiver = out.players[target];
    const arrived = from.holder === target || t >= 1;
    out.holder = arrived ? target : null;
    out.ball.x = arrived ? receiver.x : lerp(start.x, receiver.x, t);
    out.ball.y = arrived ? receiver.y : lerp(start.y, receiver.y, t);
    out.ballOffset = arrived ? 1 : lerp(from.ballOffset, 1, t);
    return;
  }
  out.holder = null;
  out.ball.x = lerp(start.x, target.x, t);
  out.ball.y = lerp(start.y, target.y, t);
  out.ballOffset = lerp(from.ballOffset, 0, t);
}

/** The state at the end of `step`, as scripted. 0 is the starting shape. */
function scripted(step: number): Snapshot {
  const from = startSnapshot();
  const out = startSnapshot();
  for (let i = 1; i <= step; i++) {
    advance(out, from, i, 1);
    copyInto(from, out);
  }
  return out;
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

/**
 * The board's single source of truth, shared by the 2D and 3D views. Anything
 * that moves lives in `live` and is announced through `subscribe`; React state
 * only holds what changes per step or per click.
 */
export function useTacticsBoard({ visible, reduced }: { visible: boolean; reduced: boolean }) {
  const [live] = useState<Live>(() => ({ ...startSnapshot(), step: 0, progress: 1, run: 0 }));
  const [cursor, setCursor] = useState<Cursor>(() => ({
    step: 0,
    done: true,
    origins: clonePositions(live.players),
    run: 0,
  }));
  const [playing, setPlaying] = useState(false);
  const [showOffside, setShowOffside] = useState(false);
  const [showSpace, setShowSpace] = useState(false);
  const [hovered, setHovered] = useState<PlayerId | null>(null);
  const [focused, setFocused] = useState<PlayerId | null>(null);
  const [dragged, setDragged] = useState<PlayerId | null>(null);
  // Once the visitor has taken over, never autoplay, and announce captions.
  const [engaged, setEngaged] = useState(false);

  /** Set when a step dot is used: play that step, then stop. */
  const single = useRef(false);
  const listeners = useRef(new Set<() => void>());

  const notify = useCallback(() => listeners.current.forEach((fn) => fn()), []);
  const subscribe = useCallback((fn: () => void) => {
    listeners.current.add(fn);
    return () => {
      listeners.current.delete(fn);
    };
  }, []);

  const begin = useCallback(
    (step: number) => {
      live.step = step;
      live.progress = step === 0 ? 1 : 0;
      const origins = clonePositions(live.players);
      setCursor((c) => ({ step, done: step === 0, origins, run: c.run + 1 }));
    },
    [live]
  );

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

    const from = startSnapshot();
    copyInto(from, live);
    const finish = () => {
      advance(live, from, step, 1);
      live.progress = 1;
      notify();
      setCursor((c) => ({ ...c, done: true }));
    };
    if (reduced) {
      finish();
      return;
    }
    // After a pause or drag, carry on from wherever everyone is now.
    const already = live.progress;
    const controls = animate(0, 1, {
      duration: Math.max(0.4, STEP_SECONDS * (1 - already)),
      ease: EASE.premium,
      onUpdate: (t) => {
        live.progress = lerp(already, 1, t);
        advance(live, from, step, t);
        notify();
      },
      onComplete: finish,
    });
    return () => controls.stop();
  }, [running, step, done, run, reduced, begin, live, notify]);

  const goTo = useCallback(
    (target: number) => {
      copyInto(live, scripted(Math.max(0, target - 1)));
      live.run++;
      begin(target);
      notify();
    },
    [begin, live, notify]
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

  const engage = useCallback(() => setEngaged(true), []);

  /** Moving anyone, by pointer or keyboard, hands control to the visitor. */
  const movePlayer = useCallback(
    (id: PlayerId, x: number, y: number) => {
      setEngaged(true);
      setPlaying(false);
      live.players[id].x = clamp(x, PITCH.width);
      live.players[id].y = clamp(y, PITCH.height);
      notify();
    },
    [live, notify]
  );

  const grab = useCallback((id: PlayerId) => {
    setDragged(id);
    setEngaged(true);
    setPlaying(false);
  }, []);

  const release = useCallback(() => setDragged(null), []);

  return useMemo(
    () => ({
      live,
      subscribe,
      cursor,
      playing,
      play,
      pause,
      playStep,
      reset,
      movePlayer,
      grab,
      release,
      engaged,
      engage,
      showOffside,
      setShowOffside,
      showSpace,
      setShowSpace,
      setHovered,
      focused,
      setFocused,
      dragged,
      labelled: dragged ?? hovered ?? focused,
    }),
    [
      live,
      subscribe,
      cursor,
      playing,
      play,
      pause,
      playStep,
      reset,
      movePlayer,
      grab,
      release,
      engaged,
      engage,
      showOffside,
      showSpace,
      hovered,
      focused,
      dragged,
    ]
  );
}

export type Board = ReturnType<typeof useTacticsBoard>;
