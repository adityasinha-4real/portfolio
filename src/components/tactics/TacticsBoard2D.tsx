"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
} from "react";
import { PITCH, PLAYERS, type Action, type Player, type PlayerId, type Point } from "@/constants/tactics";
import { cn } from "@/utils/eases";
import {
  actor,
  arrowEnds,
  ballPosition,
  ballShift,
  BY_ID,
  DISC_R,
  emptyArrow,
  offsideLine,
  spaceCells,
  STEP_ARROWS,
  TEAM_NAME,
} from "./geometry";
import { PitchMarkings } from "./PitchMarkings";
import type { Board } from "./useTacticsBoard";

const NUDGE: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

const NO_ARROWS: readonly Action[] = [];

function toPitch(svg: SVGSVGElement, clientX: number, clientY: number): Point | null {
  const ctm = svg.getScreenCTM();
  if (!ctm) return null;
  const { x, y } = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
  return { x, y };
}

const set = (el: Element, attrs: Record<string, string | number>) => {
  for (const name in attrs) el.setAttribute(name, String(attrs[name]));
};

/**
 * React renders the structure; `paint` writes everything that moves straight
 * to the DOM, so playback never re-renders. When `hidden` (3D is showing) the
 * players stay focusable for keyboards and screen readers.
 */
export function TacticsBoard2D({ board, hidden = false }: { board: Board; hidden?: boolean }) {
  const { live, subscribe, cursor, movePlayer, showOffside, showSpace, labelled } = board;
  const svgRef = useRef<SVGSVGElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: PlayerId; pointerId: number; grab: Point } | null>(null);
  const arrow = useRef(emptyArrow());

  const { pxPerMetre, coarse } = useScreenMetrics(svgRef);
  // Discs and strokes are in metres, with a floor so they stay legible on phones.
  const discR = Math.max(DISC_R, 7.5 / pxPerMetre);
  const ballR = Math.max(0.85, 3 / pxPerMetre);
  const hitR = coarse ? Math.max(discR, 22 / pxPerMetre) : discR + 0.5;
  const px = 1 / pxPerMetre;

  const arrows = cursor.step > 0 ? STEP_ARROWS[cursor.step - 1] : NO_ARROWS;
  const { origins } = cursor;

  const paint = useCallback(() => {
    const svg = svgRef.current;
    if (!svg) return;

    svg.querySelectorAll("[data-player]").forEach((el, i) => {
      const at = live.players[PLAYERS[i].id];
      el.setAttribute("transform", `translate(${at.x} ${at.y})`);
    });

    const ball = ballPosition(live);
    const shift = ballShift(live, discR);
    set(svg.querySelector("[data-ball]")!, { cx: ball.x + shift, cy: ball.y + shift });

    svg.querySelectorAll<SVGGElement>("[data-arrow]").forEach((el, i) => {
      const action = arrows[i];
      const head = Math.max(1.5, 6 * px) * (action.type === "shot" ? 1.3 : 1);
      const a = arrow.current;
      arrowEnds(action, live, origins, discR, head, a);
      el.style.display = a.visible ? "" : "none";
      if (!a.visible) return;
      const { start, tip, dir } = a;
      const neck = { x: tip.x - dir.x * head, y: tip.y - dir.y * head };
      const half = head * 0.42;
      set(el.children[0], { x1: start.x, y1: start.y, x2: neck.x, y2: neck.y });
      set(el.children[1], {
        d: `M${tip.x} ${tip.y} L${neck.x - dir.y * half} ${neck.y + dir.x * half} L${neck.x + dir.y * half} ${neck.y - dir.x * half} Z`,
      });
    });

    if (showOffside) {
      const x = offsideLine(live);
      set(svg.querySelector("[data-offside]")!, { x1: x, x2: x });
    }

    if (showSpace) {
      const cells = spaceCells(live.players);
      svg.querySelectorAll("[data-space] path").forEach((el, i) => el.setAttribute("d", cells[i]));
    }

    const tip = tipRef.current;
    if (tip && labelled) {
      const at = live.players[labelled];
      const left = (at.x / PITCH.width) * 100;
      const below = at.y < 14;
      const edge = ((at.y + (below ? discR + 1.5 : -discR - 1.5)) / PITCH.height) * 100;
      tip.style.left = `${left}%`;
      tip.style.top = `${edge}%`;
      // Shifting by the same share as `left` keeps it inside the pitch.
      tip.style.transform = `translate(-${left}%, ${below ? "0" : "-100%"})`;
    }
  }, [live, arrows, origins, discR, px, showOffside, showSpace, labelled]);

  useLayoutEffect(() => {
    if (hidden) return;
    paint();
    return subscribe(paint);
  }, [hidden, paint, subscribe]);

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
      const pos = live.players[p.id];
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
    const pos = live.players[hit.id];
    drag.current = {
      id: hit.id,
      pointerId: e.pointerId,
      grab: { x: pos.x - hit.at.x, y: pos.y - hit.at.y },
    };
    // Capture on the disc, not the svg, so the custom cursor stays expanded.
    e.currentTarget.querySelector(`[data-player="${hit.id}"]`)?.setPointerCapture(e.pointerId);
    board.grab(hit.id);
  };

  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    const active = drag.current;
    if (!active) {
      if (e.pointerType === "mouse") board.setHovered(playerAt(e)?.id ?? null);
      return;
    }
    if (e.pointerId !== active.pointerId) return;
    const at = toPitch(e.currentTarget, e.clientX, e.clientY);
    if (at) movePlayer(active.id, at.x + active.grab.x, at.y + active.grab.y);
  };

  const endDrag = (e: PointerEvent<SVGSVGElement>) => {
    if (drag.current?.pointerId !== e.pointerId) return;
    drag.current = null;
    board.release();
  };

  const onKeyDown = (e: KeyboardEvent, id: PlayerId) => {
    const nudge = NUDGE[e.key];
    if (!nudge || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    const metres = e.shiftKey ? 5 : 1;
    const pos = live.players[id];
    movePlayer(id, pos.x + nudge.x * metres, pos.y + nudge.y * metres);
  };

  return (
    <>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${PITCH.width} ${PITCH.height}`}
        className={cn(
          "absolute inset-0 h-full w-full select-none overflow-visible",
          hidden && "pointer-events-none opacity-0"
        )}
        role="group"
        aria-label="Interactive tactics board. Focus a player and use the arrow keys to move them."
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
        onPointerLeave={() => board.setHovered(null)}
      >
        {showSpace && <Space />}
        <PitchMarkings />
        {showOffside && <OffsideLine />}

        {arrows.length > 0 && (
          <g className="pointer-events-none" aria-hidden>
            {arrows.map((action) => (
              <ActionArrow key={`${action.type}-${actor(action)}`} action={action} px={px} />
            ))}
          </g>
        )}

        {PLAYERS.map((p) => (
          <Disc
            key={p.id}
            player={p}
            r={discR}
            hitR={hitR}
            onKeyDown={onKeyDown}
            onFocusChange={board.setFocused}
          />
        ))}

        <circle
          data-ball
          r={ballR}
          className="pointer-events-none fill-bone stroke-ink [vector-effect:non-scaling-stroke]"
          strokeWidth={1.5}
        />
      </svg>

      {labelled && !hidden && <Tooltip ref={tipRef} player={BY_ID[labelled]} />}
    </>
  );
}

function useScreenMetrics(ref: RefObject<SVGSVGElement | null>) {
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
  r,
  hitR,
  onKeyDown,
  onFocusChange,
}: {
  player: Player;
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

function ActionArrow({ action, px }: { action: Action; px: number }) {
  return (
    <g
      data-arrow={action.type}
      className={
        BY_ID[actor(action)].team === "us" ? "fill-bone stroke-bone" : "fill-rust stroke-rust"
      }
    >
      <line
        strokeWidth={(action.type === "shot" ? 3.5 : 1.5) * px}
        strokeDasharray={action.type === "run" ? `${5 * px} ${4 * px}` : undefined}
      />
      <path stroke="none" />
    </g>
  );
}

function OffsideLine() {
  return (
    <line
      data-offside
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
function Space() {
  return (
    <g className="pointer-events-none stroke-ink" aria-hidden data-space>
      {PLAYERS.map((p) => (
        <path
          key={p.id}
          strokeWidth={1}
          className={cn(
            "[vector-effect:non-scaling-stroke]",
            p.team === "us" ? "fill-bone/15" : "fill-rust/25"
          )}
        />
      ))}
    </g>
  );
}

export function Tooltip({
  ref,
  player,
}: {
  ref: RefObject<HTMLDivElement>;
  player: Player;
}) {
  return (
    <div
      ref={ref}
      role="tooltip"
      className="pointer-events-none absolute z-10 whitespace-nowrap rounded-md border border-bone/15 bg-smoke px-2 py-1 font-mono text-[10px] uppercase tracking-wider text-bone"
    >
      {player.role}
    </div>
  );
}
