"use client";

import {
  useEffect,
  useMemo,
  useRef,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
} from "react";
import { PLAYERS, type Player, type PlayerId, type Point } from "@/constants/tactics";
import { BY_ID, TEAM_NAME } from "./geometry";
import { createScene, type BoardScene, type Overlay, type View } from "./three/scene";
import type { Board } from "./useTacticsBoard";

type Props = {
  board: Board;
  view: View;
  onReady: () => void;
  onLost: () => void;
};

const NUDGE: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

/** One pointer at a time either moves a player or orbits the camera. */
type Drag = { pointerId: number } & (
  | { id: PlayerId; grab: Point }
  | { id: null; x: number; y: number }
);

/** The pitch: a canvas for the eyes and pointer, buttons for everyone else. */
export function TacticsBoard3D({ board, view, onReady, onLost }: Props) {
  const { live, subscribe, cursor, showOffside, showSpace, focused, labelled } = board;
  const { step, origins } = cursor;
  const overlay = useMemo<Overlay>(
    () => ({ step, origins, showOffside, showSpace, focused, labelled }),
    [step, origins, showOffside, showSpace, focused, labelled]
  );
  const hostRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<BoardScene | null>(null);
  const drag = useRef<Drag | null>(null);
  const latest = useRef({ board, view, overlay, onReady, onLost });
  latest.current = { board, view, overlay, onReady, onLost };

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let scene: BoardScene;
    try {
      scene = createScene({
        host,
        live,
        view: latest.current.view,
        overlay: latest.current.overlay,
        tooltip: () => tipRef.current,
        onReady: () => latest.current.onReady(),
        onLost: () => latest.current.onLost(),
      });
    } catch {
      latest.current.onLost();
      return;
    }
    sceneRef.current = scene;
    const unsubscribe = subscribe(scene.wake);

    // On touchscreens, moving a player must not also scroll the page.
    const hold = (e: TouchEvent) => {
      if (drag.current?.id && e.cancelable) e.preventDefault();
    };
    host.addEventListener("touchmove", hold, { passive: false });
    return () => {
      host.removeEventListener("touchmove", hold);
      unsubscribe();
      scene.dispose();
      sceneRef.current = null;
      // Closing mid-drag must not leave a player held or highlighted.
      drag.current = null;
      latest.current.board.release();
      latest.current.board.setHovered(null);
    };
  }, [live, subscribe]);

  useEffect(() => sceneRef.current?.setView(view), [view]);
  useEffect(() => sceneRef.current?.setOverlay(overlay), [overlay]);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    const picking = sceneRef.current?.picking;
    if (!picking || drag.current || e.button !== 0) return;
    const { pointerId, clientX, clientY } = e;
    const id = picking.player(clientX, clientY, e.pointerType === "touch");
    const at = id && picking.ground(clientX, clientY);
    if (id && at) {
      const pos = live.players[id];
      drag.current = { pointerId, id, grab: { x: pos.x - at.x, y: pos.y - at.y } };
      board.grab(id);
    } else {
      drag.current = { pointerId, id: null, x: clientX, y: clientY };
    }
    e.currentTarget.setPointerCapture(pointerId);
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const scene = sceneRef.current;
    if (!scene) return;
    const active = drag.current;
    if (!active) {
      if (e.pointerType === "mouse") {
        board.setHovered(scene.picking.player(e.clientX, e.clientY));
      }
      return;
    }
    if (e.pointerId !== active.pointerId) return;
    if (active.id) {
      const at = scene.picking.ground(e.clientX, e.clientY);
      if (at) board.movePlayer(active.id, at.x + active.grab.x, at.y + active.grab.y);
      return;
    }
    scene.orbit(e.clientX - active.x, e.clientY - active.y);
    active.x = e.clientX;
    active.y = e.clientY;
  };

  const endDrag = (e: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointerId !== e.pointerId) return;
    if (drag.current.id) board.release();
    drag.current = null;
  };

  const onKeyDown = (e: KeyboardEvent, id: PlayerId) => {
    const nudge = NUDGE[e.key];
    if (!nudge || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    const metres = e.shiftKey ? 5 : 1;
    const pos = live.players[id];
    board.movePlayer(id, pos.x + nudge.x * metres, pos.y + nudge.y * metres);
  };

  return (
    <div
      ref={hostRef}
      className="absolute inset-0 cursor-grab touch-pan-y select-none overflow-hidden rounded-[inherit] active:cursor-grabbing"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onLostPointerCapture={endDrag}
      onPointerLeave={() => board.setHovered(null)}
    >
      <div
        role="group"
        aria-label="Interactive tactics board. Focus a player and use the arrow keys to move them."
        className="sr-only"
      >
        {PLAYERS.map((p) => (
          <button
            key={p.id}
            type="button"
            aria-roledescription="movable player"
            aria-label={`${TEAM_NAME[p.team]}, number ${p.number}, ${p.role}`}
            onKeyDown={(e) => onKeyDown(e, p.id)}
            onFocus={() => board.setFocused(p.id)}
            onBlur={() => board.setFocused(null)}
          />
        ))}
      </div>
      {labelled && <Tooltip ref={tipRef} player={BY_ID[labelled]} />}
    </div>
  );
}

function Tooltip({ ref, player }: { ref: RefObject<HTMLDivElement>; player: Player }) {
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
