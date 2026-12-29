"use client";

import { useInView, useReducedMotion } from "framer-motion";
import { Pause, Play, RotateCcw } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { INTRO, STEPS } from "@/constants/tactics";
import { cn } from "@/utils/eases";
import { FRAME } from "./frame";
import { TacticsBoard2D } from "./TacticsBoard2D";
import { useTacticsBoard } from "./useTacticsBoard";

/** The board's frame: captions, controls and whichever view is showing. */
export function TacticsBoard() {
  const rootRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion() ?? false;
  const visible = useInView(rootRef);
  const halfVisible = useInView(rootRef, { amount: 0.5 });

  const board = useTacticsBoard({ visible, reduced });
  const { cursor, playing, play, pause, playStep, reset, engaged, engage } = board;
  const { showOffside, setShowOffside, showSpace, setShowSpace } = board;
  const autoplayed = useRef(false);

  useEffect(() => {
    if (!halfVisible || reduced || engaged || autoplayed.current) return;
    autoplayed.current = true;
    play();
  }, [halfVisible, reduced, engaged, play]);

  /** Wraps a control so using it counts as the visitor taking over. */
  const take = (fn: () => void) => () => {
    engage();
    fn();
  };

  const step = cursor.step > 0 ? STEPS[cursor.step - 1] : null;

  return (
    <div ref={rootRef}>
      <div className={FRAME.pitchPad}>
        <div className={FRAME.pitch}>
          <TacticsBoard2D board={board} />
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
