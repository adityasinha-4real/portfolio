"use client";

import { useEffect, useMemo, useRef } from "react";
import { createScene, type BoardScene, type Overlay, type View } from "./three/scene";
import type { Board } from "./useTacticsBoard";

type Props = {
  board: Board;
  view: View;
  onReady: () => void;
  onOverhead: () => void;
  onLost: () => void;
};

/** The 3D view. Fills the board's frame, over the hidden 2D pitch. */
export function TacticsBoard3D({ board, view, onReady, onOverhead, onLost }: Props) {
  const { live, subscribe, cursor } = board;
  const { step, origins } = cursor;
  const overlay = useMemo<Overlay>(() => ({ step, origins }), [step, origins]);
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<BoardScene | null>(null);
  const latest = useRef({ view, overlay, onReady, onOverhead, onLost });
  latest.current = { view, overlay, onReady, onOverhead, onLost };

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
    return () => {
      unsubscribe();
      scene.dispose();
      sceneRef.current = null;
    };
  }, [live, subscribe]);

  useEffect(() => sceneRef.current?.setView(view), [view]);
  useEffect(() => sceneRef.current?.setOverlay(overlay), [overlay]);

  return <div ref={hostRef} className="absolute inset-0 overflow-hidden rounded-[inherit]" />;
}
