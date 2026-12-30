"use client";

import { useInView, useReducedMotion } from "framer-motion";
import { Pause, Play, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { INTRO, STEPS } from "@/constants/tactics";
import { cn } from "@/utils/eases";
import { setHeroPaused } from "@/utils/heroPause";
import { FRAME } from "./frame";
import { TacticsBoard3D } from "./TacticsBoard3D";
import type { Preset } from "./three/camera";
import { useTacticsBoard } from "./useTacticsBoard";

const CAMERAS: readonly { preset: Preset; label: string }[] = [
  { preset: "broadcast", label: "Broadcast" },
  { preset: "tactical", label: "Tactical" },
  { preset: "false9", label: "False 9" },
];

/** The board's frame: the 3D pitch, captions and controls. */
export function TacticsBoard() {
  const rootRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion() ?? false;
  const visible = useInView(rootRef);
  const halfVisible = useInView(rootRef, { amount: 0.5 });

  const board = useTacticsBoard({ visible, reduced });
  const { cursor, playing, play, pause, playStep, reset, engaged, engage } = board;
  const { showOffside, setShowOffside, showSpace, setShowSpace } = board;
  const [camera, setCamera] = useState<{ preset: Preset }>({ preset: "broadcast" });
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const ready = status === "ready";
  const view = useMemo(() => ({ visible, reduced, camera }), [visible, reduced, camera]);
  const onReady = useCallback(() => setStatus("ready"), []);
  const onLost = useCallback(() => setStatus("failed"), []);
  const autoplayed = useRef(false);

  useEffect(() => {
    if (!ready || !halfVisible || reduced || engaged || autoplayed.current) return;
    autoplayed.current = true;
    play();
  }, [ready, halfVisible, reduced, engaged, play]);

  // While the board's opaque card hides most of the screen, the hero
  // canvas behind it can rest.
  useEffect(() => {
    const cover = rootRef.current?.closest("[data-covers-hero]");
    if (!ready || !cover) return;
    const observer = new IntersectionObserver(
      ([{ intersectionRect: seen }]) => {
        const share = (seen.width * seen.height) / (window.innerWidth * window.innerHeight);
        setHeroPaused(share > 0.5);
      },
      { threshold: Array.from({ length: 21 }, (_, i) => i / 20) }
    );
    observer.observe(cover);
    return () => {
      observer.disconnect();
      setHeroPaused(false);
    };
  }, [ready]);

  /** Wraps a control so using it counts as the visitor taking over. */
  const take = (fn: () => void) => () => {
    engage();
    fn();
  };

  const step = cursor.step > 0 ? STEPS[cursor.step - 1] : null;

  return (
    <div ref={rootRef}>
      <div className={cn(FRAME.pitchPad, "relative")}>
        <div className={FRAME.pitch} />
        {status === "failed" ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center">
            <p className="text-sm text-bone/60">The 3D board couldn&apos;t be drawn. It needs WebGL.</p>
            <button
              type="button"
              data-cursor=""
              onClick={() => setStatus("loading")}
              className="h-9 rounded-full border border-bone/20 px-4 font-mono text-micro uppercase text-bone/75 outline-none transition-colors hover:border-bone/50 hover:text-bone focus-visible:ring-1 focus-visible:ring-bone"
            >
              Try again
            </button>
          </div>
        ) : (
          <TacticsBoard3D board={board} view={view} onReady={onReady} onLost={onLost} />
        )}
        {ready && (
          <Cameras
            preset={camera.preset}
            onChange={(preset) => setCamera({ preset })}
            className="absolute left-2 top-2 hidden bg-ink/85 lg:flex"
          />
        )}
      </div>

      <div className={cn(FRAME.panel, "flex flex-col justify-between px-2 pb-1 pt-4")}>
        <div aria-live={engaged ? "polite" : "off"}>
          <p className="font-mono text-micro uppercase text-bone/60">
            {step ? `Step ${cursor.step} / ${STEPS.length}` : "False 9"}
          </p>
          <p className="mt-2 text-sm leading-snug text-bone/75">{step?.caption ?? INTRO}</p>
        </div>

        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between xl:gap-4">
          {/* Small pitches have no room to spare, so the cameras sit down here. */}
          {ready && (
            <Cameras
              preset={camera.preset}
              onChange={(preset) => setCamera({ preset })}
              className="flex lg:hidden"
            />
          )}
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

function Cameras({
  preset: current,
  onChange,
  className,
}: {
  preset: Preset;
  onChange: (preset: Preset) => void;
  className: string;
}) {
  return (
    <div
      role="group"
      aria-label="Camera"
      className={cn("rounded-full border border-bone/15", className)}
    >
      {CAMERAS.map(({ preset, label }) => (
        <button
          key={preset}
          type="button"
          data-cursor=""
          aria-pressed={current === preset}
          onClick={() => onChange(preset)}
          className={cn(
            "h-10 flex-1 rounded-full px-2.5 font-mono text-[10px] uppercase tracking-wider outline-none transition-colors focus-visible:ring-1 focus-visible:ring-bone lg:h-7",
            current === preset ? "bg-bone/15 text-bone" : "text-bone/60 hover:text-bone"
          )}
        >
          {label}
        </button>
      ))}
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
