"use client";

import { useEffect, useMemo, useRef, type PointerEvent } from "react";
import type { PlayerId, Point } from "@/constants/tactics";
import { BY_ID } from "./geometry";
import { Tooltip } from "./TacticsBoard2D";
import { createScene, type BoardScene, type Overlay, type View } from "./three/scene";
import type { Board } from "./useTacticsBoard";

type Props = {
  board: Board;
  view: View;
  onReady: () => void;
  onOverhead: () => void;
  onLost: () => void;
};

/** One pointer at a time either moves a player or orbits the camera. */
type Drag = { pointerId: number } & (
  | { id: PlayerId; grab: Point }
  | { id: null; x: number; y: number }
);

/**
 * The 3D view. Fills the board's frame, over the hidden 2D pitch, whose
 * players keep handling the keyboard and screen readers.
 */
export function TacticsBoard3D({ board, view, onReady, onOverhead, onLost }: Props) {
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
  const latest = useRef({ board, view, overlay, onReady, onOverhead, onLost });
  latest.current = { board, view, overlay, onReady, onOverhead, onLost };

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
        pitchShare: () => {
          const pitch = host.parentElement?.querySelector("svg")?.clientWidth;
          return pitch ? pitch / host.clientWidth : 0.93;
        },
        onReady: () => latest.current.onReady(),
        onOverhead: () => latest.current.onOverhead(),
        onLost: () => latest.current.onLost(),
      });
    } catch {
      latest.current.onLost();
      return;
    }
    sceneRef.current = scene;
    const unsubscribe = subscribe(scene.wake);

    // On touchscreen laptops, moving a player must not also scroll the page.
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
    const id = picking.player(clientX, clientY);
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

  return (
    <div
      ref={hostRef}
      data-board-3d
      className="absolute inset-0 cursor-grab touch-pan-y select-none overflow-hidden rounded-[inherit] active:cursor-grabbing"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onLostPointerCapture={endDrag}
      onPointerLeave={() => board.setHovered(null)}
    >
      {labelled && <Tooltip ref={tipRef} player={BY_ID[labelled]} />}
    </div>
  );
}
