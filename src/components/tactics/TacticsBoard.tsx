"use client";

import { Delaunay } from "d3-delaunay";
import { useInView, useReducedMotion } from "framer-motion";
import { Pause, Play, RotateCcw } from "lucide-react";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import {
  INTRO,
  PITCH,
  PLAYERS,
  STEPS,
  type Action,
  type Player,
  type PlayerId,
  type Point,
  type Team,
} from "@/constants/tactics";
import { cn } from "@/utils/eases";
import { FRAME } from "./frame";
import { PitchMarkings } from "./PitchMarkings";
import { ballPosition, usePlayback, type Frame } from "./usePlayback";

const TEAM_NAME: Record<Team, string> = { us: "Our team", them: "Opponent" };
const BY_ID = Object.fromEntries(PLAYERS.map((p) => [p.id, p])) as Record<PlayerId, Player>;

const NUDGE: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

/** Second-last opponent, but never behind the ball or the halfway line. */
function offsideLine(frame: Frame) {
  const xs = PLAYERS.filter((p) => p.team === "them")
    .map((p) => frame.players[p.id].x)
    .sort((a, b) => b - a);
  return Math.min(PITCH.width, Math.max(xs[1], ballPosition(frame).x, PITCH.width / 2));
}

function toPitch(svg: SVGSVGElement, clientX: number, clientY: number): Point | null {
  const ctm = svg.getScreenCTM();
  if (!ctm) return null;
  const { x, y } = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
  return { x, y };
}

export function TacticsBoard() {
  const rootRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const reduced = useReducedMotion() ?? false;
  const visible = useInView(rootRef);
  const halfVisible = useInView(rootRef, { amount: 0.5 });

  const { frame, frameRef, cursor, playing, play, pause, playStep, reset, movePlayer } =
    usePlayback({ visible, reduced });

  const [showOffside, setShowOffside] = useState(false);
  const [showSpace, setShowSpace] = useState(false);
  const [hovered, setHovered] = useState<PlayerId | null>(null);
  const [focused, setFocused] = useState<PlayerId | null>(null);
  const [dragged, setDragged] = useState<PlayerId | null>(null);
  // Once the visitor has taken over, never autoplay, and announce captions.
  const [engaged, setEngaged] = useState(false);
  const autoplayed = useRef(false);
  const drag = useRef<{ id: PlayerId; pointerId: number; grab: Point } | null>(null);

  const { pxPerMetre, coarse } = useScreenMetrics(svgRef);
  // Discs and strokes are in metres, with a floor so they stay legible on phones.
  const discR = Math.max(2.1, 7.5 / pxPerMetre);
  const ballR = Math.max(0.85, 3 / pxPerMetre);
  const hitR = coarse ? Math.max(discR, 22 / pxPerMetre) : discR + 0.5;

  useEffect(() => {
    if (!halfVisible || reduced || engaged || autoplayed.current) return;
    autoplayed.current = true;
    play();
  }, [halfVisible, reduced, engaged, play]);

  // Older iOS Safari ignores touch-action on SVG children.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const hold = (e: TouchEvent) => {
      if (drag.current && e.cancelable) e.preventDefault();
    };
    svg.addEventListener("touchmove", hold, { passive: false });
    return () => svg.removeEventListener("touchmove", hold);
  }, []);

  /** Touch areas overlap when players are close, so the nearest disc wins. */
  const playerAt = (e: PointerEvent<SVGSVGElement>) => {
    if (!(e.target as Element).closest("[data-player]")) return null;
    const at = toPitch(e.currentTarget, e.clientX, e.clientY);
    if (!at) return null;
    let id = PLAYERS[0].id;
    let best = Infinity;
    for (const p of PLAYERS) {
      const pos = frameRef.current.players[p.id];
      const distance = Math.hypot(pos.x - at.x, pos.y - at.y);
      if (distance < best) {
        best = distance;
        id = p.id;
      }
    }
    return { id, at };
  };

  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    if (drag.current || e.button !== 0) return;
    const hit = playerAt(e);
    if (!hit) return;
    const pos = frameRef.current.players[hit.id];
    drag.current = {
      id: hit.id,
      pointerId: e.pointerId,
      grab: { x: pos.x - hit.at.x, y: pos.y - hit.at.y },
    };
    // Capture on the disc, not the svg, so the custom cursor stays expanded.
    e.currentTarget.querySelector(`[data-player="${hit.id}"]`)?.setPointerCapture(e.pointerId);
    setDragged(hit.id);
    setEngaged(true);
    pause();
  };

  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    const active = drag.current;
    if (!active) {
      if (e.pointerType === "mouse") setHovered(playerAt(e)?.id ?? null);
      return;
    }
    if (e.pointerId !== active.pointerId) return;
    const at = toPitch(e.currentTarget, e.clientX, e.clientY);
    if (at) movePlayer(active.id, { x: at.x + active.grab.x, y: at.y + active.grab.y });
  };

  const endDrag = (e: PointerEvent<SVGSVGElement>) => {
    if (drag.current?.pointerId !== e.pointerId) return;
    drag.current = null;
    setDragged(null);
  };

  const onKeyDown = (e: KeyboardEvent, id: PlayerId) => {
    const nudge = NUDGE[e.key];
    if (!nudge || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    const metres = e.shiftKey ? 5 : 1;
    const pos = frameRef.current.players[id];
    setEngaged(true);
    movePlayer(id, { x: pos.x + nudge.x * metres, y: pos.y + nudge.y * metres });
  };

  /** Wraps a control so using it counts as the visitor taking over. */
  const take = (fn: () => void) => () => {
    setEngaged(true);
    fn();
  };

  const step = cursor.step > 0 ? STEPS[cursor.step - 1] : null;
  const ball = ballPosition(frame);
  const ballShift = frame.ballOffset * discR * 0.8;
  const labelled = dragged ?? hovered ?? focused;

  return (
    <div ref={rootRef}>
      <div className={FRAME.pitchPad}>
        <div className={FRAME.pitch}>
          <svg
            ref={svgRef}
            viewBox={`0 0 ${PITCH.width} ${PITCH.height}`}
            className="absolute inset-0 h-full w-full select-none overflow-visible"
            role="group"
            aria-label="Interactive tactics board. Focus a player and use the arrow keys to move them."
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onLostPointerCapture={endDrag}
            onPointerLeave={() => setHovered(null)}
          >
            {showSpace && <Space frame={frame} />}
            <PitchMarkings />
            {showOffside && <OffsideLine x={offsideLine(frame)} />}

            {step && (
              <g className="pointer-events-none" aria-hidden>
                {step.runs?.map((id) => (
                  <ActionArrow
                    key={id}
                    action={{ type: "run", player: id }}
                    frame={frame}
                    origins={cursor.origins}
                    discR={discR}
                    pxPerMetre={pxPerMetre}
                  />
                ))}
                <ActionArrow
                  action={step.action}
                  frame={frame}
                  origins={cursor.origins}
                  discR={discR}
                  pxPerMetre={pxPerMetre}
                />
              </g>
            )}

            {PLAYERS.map((p) => (
              <Disc
                key={p.id}
                player={p}
                at={frame.players[p.id]}
                r={discR}
                hitR={hitR}
                onKeyDown={onKeyDown}
                onFocusChange={setFocused}
              />
            ))}

            <circle
              data-ball
              cx={ball.x + ballShift}
              cy={ball.y + ballShift}
              r={ballR}
              className="pointer-events-none fill-bone stroke-ink [vector-effect:non-scaling-stroke]"
              strokeWidth={1.5}
            />
          </svg>

          {labelled && <Tooltip player={BY_ID[labelled]} at={frame.players[labelled]} r={discR} />}
        </div>
      </div>

      <div className={cn(FRAME.panel, "flex flex-col justify-between px-2 pb-1 pt-4")}>
        <div aria-live={engaged ? "polite" : "off"}>
          <p className="font-mono text-micro uppercase text-bone/60">
            {step ? `Step ${cursor.step} / ${STEPS.length}` : "False 9"}
          </p>
          <p className="mt-2 text-sm leading-snug text-bone/75">{step?.caption ?? INTRO}</p>
        </div>

        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between xl:gap-4">
          <div className="flex items-center">
            <IconButton label={playing ? "Pause" : "Play"} onClick={take(playing ? pause : play)}>
              {playing ? <Pause size={16} /> : <Play size={16} />}
            </IconButton>
            <div className="flex flex-1 xl:flex-none" role="group" aria-label="Steps">
              {STEPS.map((s, i) => (
                <button
                  key={i}
                  type="button"
                  data-cursor=""
                  onClick={take(() => playStep(i + 1))}
                  aria-label={`Step ${i + 1}: ${s.caption}`}
                  aria-current={cursor.step === i + 1 ? "step" : undefined}
                  className="group flex h-11 min-w-0 flex-1 items-center justify-center rounded-full outline-none focus-visible:ring-1 focus-visible:ring-bone xl:w-7 xl:flex-none"
                >
                  <span
                    className={cn(
                      "h-2 w-2 rounded-full border border-bone/50 transition-colors group-hover:border-bone",
                      cursor.step === i + 1 ? "bg-bone" : cursor.step > i + 1 && "bg-bone/40"
                    )}
                  />
                </button>
              ))}
            </div>
            <IconButton label="Reset" onClick={take(reset)}>
              <RotateCcw size={16} />
            </IconButton>
          </div>
          <div className="flex gap-2">
            <Toggle on={showOffside} onChange={setShowOffside}>
              Offside
            </Toggle>
            <Toggle on={showSpace} onChange={setShowSpace}>
              Space
            </Toggle>
          </div>
        </div>
      </div>
    </div>
  );
}

function useScreenMetrics(ref: React.RefObject<SVGSVGElement | null>) {
  const [pxPerMetre, setPxPerMetre] = useState(5);
  const [coarse, setCoarse] = useState(false);

  useEffect(() => {
    const svg = ref.current;
    if (!svg) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0) setPxPerMetre(entry.contentRect.width / PITCH.width);
    });
    observer.observe(svg);

    // any-pointer, so touchscreen laptops get the larger targets too.
    const query = window.matchMedia("(any-pointer: coarse)");
    const update = () => setCoarse(query.matches);
    update();
    query.addEventListener("change", update);
    return () => {
      observer.disconnect();
      query.removeEventListener("change", update);
    };
  }, [ref]);

  return { pxPerMetre, coarse };
}

function Disc({
  player,
  at,
  r,
  hitR,
  onKeyDown,
  onFocusChange,
}: {
  player: Player;
  at: Point;
  r: number;
  hitR: number;
  onKeyDown: (e: KeyboardEvent, id: PlayerId) => void;
  onFocusChange: (id: PlayerId | null) => void;
}) {
  const us = player.team === "us";
  return (
    <g
      data-player={player.id}
      data-cursor=""
      transform={`translate(${at.x} ${at.y})`}
      tabIndex={0}
      role="button"
      aria-roledescription="movable player"
      aria-label={`${TEAM_NAME[player.team]}, number ${player.number}, ${player.role}`}
      onKeyDown={(e) => onKeyDown(e, player.id)}
      onFocus={() => onFocusChange(player.id)}
      onBlur={() => onFocusChange(null)}
      className="group cursor-grab touch-none outline-none active:cursor-grabbing"
    >
      <circle r={hitR} className="touch-none fill-transparent" />
      <circle
        r={r + 0.9}
        className="fill-none stroke-bone opacity-0 [vector-effect:non-scaling-stroke] group-focus-visible:opacity-100"
        strokeWidth={2}
      />
      <circle r={r} className={us ? "fill-bone" : "fill-rust"} />
      <text
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={r * 1.15}
        className={cn("font-sans font-semibold", us ? "fill-ink" : "fill-bone")}
      >
        {player.number}
      </text>
    </g>
  );
}

function ActionArrow({
  action,
  frame,
  origins,
  discR,
  pxPerMetre,
}: {
  action: Action;
  frame: Frame;
  origins: Record<PlayerId, Point>;
  discR: number;
  pxPerMetre: number;
}) {
  const id = action.type === "run" ? action.player : action.from;
  const from = action.type === "run" ? origins[id] : frame.players[id];
  const to =
    action.type === "run"
      ? frame.players[id]
      : action.type === "pass"
        ? frame.players[action.to]
        : action.to;

  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const startGap = action.type === "run" ? 0 : discR + 0.5;
  const endGap = action.type === "shot" ? 0 : discR + 0.5;
  const px = 1 / pxPerMetre;
  const head = Math.max(1.5, 6 * px) * (action.type === "shot" ? 1.3 : 1);
  if (length < startGap + endGap + head) return null;

  const ux = (to.x - from.x) / length;
  const uy = (to.y - from.y) / length;
  const tip = { x: to.x - ux * endGap, y: to.y - uy * endGap };
  const neck = { x: tip.x - ux * head, y: tip.y - uy * head };
  const half = head * 0.42;

  return (
    <g
      data-arrow={action.type}
      className={
        BY_ID[id].team === "us" ? "fill-bone stroke-bone" : "fill-rust stroke-rust"
      }
    >
      <line
        x1={from.x + ux * startGap}
        y1={from.y + uy * startGap}
        x2={neck.x}
        y2={neck.y}
        strokeWidth={(action.type === "shot" ? 3.5 : 1.5) * px}
        strokeDasharray={action.type === "run" ? `${5 * px} ${4 * px}` : undefined}
      />
      <path
        stroke="none"
        d={`M${tip.x} ${tip.y} L${neck.x - uy * half} ${neck.y + ux * half} L${neck.x + uy * half} ${neck.y - ux * half} Z`}
      />
    </g>
  );
}

function OffsideLine({ x }: { x: number }) {
  return (
    <line
      data-offside
      x1={x}
      x2={x}
      y1={0}
      y2={PITCH.height}
      strokeWidth={1.5}
      strokeDasharray="2 3"
      className="pointer-events-none stroke-bone [vector-effect:non-scaling-stroke]"
      aria-hidden
    />
  );
}

/** Which team is closest to each part of the pitch. */
function Space({ frame }: { frame: Frame }) {
  const cells = useMemo(() => {
    const voronoi = Delaunay.from(
      PLAYERS,
      (p) => frame.players[p.id].x,
      (p) => frame.players[p.id].y
    ).voronoi([0, 0, PITCH.width, PITCH.height]);
    // A player exactly on top of another has no cell.
    return PLAYERS.map((p, i) => ({ ...p, d: voronoi.renderCell(i) ?? "" }));
  }, [frame.players]);

  return (
    <g className="pointer-events-none stroke-ink" aria-hidden data-space>
      {cells.map((c) => (
        <path
          key={c.id}
          d={c.d}
          strokeWidth={1}
          className={cn(
            "[vector-effect:non-scaling-stroke]",
            c.team === "us" ? "fill-bone/15" : "fill-rust/25"
          )}
        />
      ))}
    </g>
  );
}

function Tooltip({ player, at, r }: { player: Player; at: Point; r: number }) {
  const left = (at.x / PITCH.width) * 100;
  const below = at.y < 14;
  const edge = ((at.y + (below ? r + 1.5 : -r - 1.5)) / PITCH.height) * 100;
  return (
    <div
      role="tooltip"
      className="pointer-events-none absolute z-10 whitespace-nowrap rounded-md border border-bone/15 bg-smoke px-2 py-1 font-mono text-[10px] uppercase tracking-wider text-bone"
      style={{
        left: `${left}%`,
        top: `${edge}%`,
        // Shifting by the same share as `left` keeps it inside the pitch.
        transform: `translate(-${left}%, ${below ? "0" : "-100%"})`,
      }}
    >
      {player.role}
    </div>
  );
}

function IconButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      data-cursor=""
      onClick={onClick}
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-bone/75 outline-none transition-colors hover:text-bone focus-visible:ring-1 focus-visible:ring-bone"
    >
      {children}
    </button>
  );
}

function Toggle({
  on,
  onChange,
  children,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      data-cursor=""
      onClick={() => onChange(!on)}
      className={cn(
        "h-11 flex-1 rounded-full border px-4 font-mono text-micro uppercase outline-none transition-colors focus-visible:ring-1 focus-visible:ring-bone xl:h-9 xl:flex-none",
        on
          ? "border-bone bg-bone text-ink"
          : "border-bone/20 text-bone/60 hover:border-bone/50 hover:text-bone"
      )}
    >
      {children}
    </button>
  );
}
