"use client";

import { useInView, useReducedMotion } from "framer-motion";
import { Pause, Play, RotateCcw } from "lucide-react";
import dynamic from "next/dynamic";
import { Component, useEffect, useRef, type ReactNode } from "react";
import { INTRO, STEPS } from "@/constants/tactics";
import { cn } from "@/utils/eases";
import { setHeroPaused } from "@/utils/heroPause";
import { FRAME } from "./frame";
import { TacticsBoard2D } from "./TacticsBoard2D";
import type { Preset } from "./three/camera";
import { use3DView } from "./use3DView";
import { useTacticsBoard } from "./useTacticsBoard";

const load3D = () => import("./TacticsBoard3D");
const TacticsBoard3D = dynamic(() => load3D().then((m) => m.TacticsBoard3D), { ssr: false });

const CAMERAS: readonly { preset: Preset; label: string }[] = [
  { preset: "broadcast", label: "Broadcast" },
  { preset: "tactical", label: "Tactical" },
  { preset: "false9", label: "False 9" },
];

/** Fetches 3D early. A failure here is retried, and handled, on click. */
const prefetch3D = () => void load3D().catch(() => {});

/** The board's frame: captions, controls and whichever view is showing. */
export function TacticsBoard() {
  const rootRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion() ?? false;
  const visible = useInView(rootRef);
  const halfVisible = useInView(rootRef, { amount: 0.5 });

  const board = useTacticsBoard({ visible, reduced });
  const { cursor, playing, play, pause, playStep, reset, engaged, engage } = board;
  const { showOffside, setShowOffside, showSpace, setShowSpace } = board;
  const three = use3DView({ visible, reduced });
  const autoplayed = useRef(false);

  useEffect(() => {
    if (!halfVisible || reduced || engaged || autoplayed.current) return;
    autoplayed.current = true;
    play();
  }, [halfVisible, reduced, engaged, play]);

  // While 3D is up and its opaque card hides most of the screen, the hero
  // canvas behind it can rest.
  useEffect(() => {
    const cover = rootRef.current?.closest("[data-covers-hero]");
    if (!three.showing || !cover) return;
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
  }, [three.showing]);

  /** Wraps a control so using it counts as the visitor taking over. */
  const take = (fn: () => void) => () => {
    engage();
    fn();
  };

  const step = cursor.step > 0 ? STEPS[cursor.step - 1] : null;

  return (
    <div ref={rootRef}>
      <div className={cn(FRAME.pitchPad, "relative")}>
        <div className={FRAME.pitch}>
          <TacticsBoard2D board={board} hidden={three.showing} />
        </div>
        {three.mounted && (
          <Fallback onError={three.fail}>
            <TacticsBoard3D
              board={board}
              view={three.view}
              onReady={three.ready}
              onOverhead={three.close}
              onLost={three.fail}
            />
          </Fallback>
        )}
        {three.showing && three.wanted && (
          <div
            role="group"
            aria-label="Camera"
            className="absolute left-2 top-2 flex rounded-full border border-bone/15 bg-ink/85"
          >
            {CAMERAS.map(({ preset, label }) => (
              <button
                key={preset}
                type="button"
                data-cursor=""
                aria-pressed={three.view.camera.preset === preset}
                onClick={() => three.setCamera({ preset })}
                className={cn(
                  "h-7 rounded-full px-2.5 font-mono text-[10px] uppercase tracking-wider outline-none transition-colors focus-visible:ring-1 focus-visible:ring-bone",
                  three.view.camera.preset === preset
                    ? "bg-bone/15 text-bone"
                    : "text-bone/60 hover:text-bone"
                )}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className={cn(FRAME.panel, "flex flex-col justify-between px-2 pb-1 pt-4")}>
        <div aria-live={engaged ? "polite" : "off"}>
          <p className="font-mono text-micro uppercase text-bone/60">
            {step ? `Step ${cursor.step} / ${STEPS.length}` : "False 9"}
          </p>
          <p className="mt-2 text-sm leading-snug text-bone/75">{step?.caption ?? INTRO}</p>
        </div>

        {/* With the view switch on the same line, everything sits a little closer. */}
        <div
          data-tight={three.offered ? "" : undefined}
          className="group/controls flex flex-col xl:flex-row xl:items-center xl:justify-between xl:gap-4 xl:data-[tight]:gap-2"
        >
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
                  className="group flex h-11 min-w-0 flex-1 items-center justify-center rounded-full outline-none focus-visible:ring-1 focus-visible:ring-bone xl:w-7 xl:flex-none xl:group-data-[tight]/controls:w-6"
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
            {three.offered && (
              <div
                role="group"
                aria-label="View"
                className="flex h-11 shrink-0 rounded-full border border-bone/20 xl:h-9"
              >
                <Segment on={!three.wanted} onClick={three.leave}>
                  2D
                </Segment>
                <Segment on={three.wanted} onClick={three.open} onIntent={prefetch3D}>
                  3D
                </Segment>
              </div>
            )}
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

/** Any error in the 3D view, including failing to load it, returns to 2D. */
class Fallback extends Component<{ onError: () => void; children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function Segment({
  on,
  onClick,
  onIntent,
  children,
}: {
  on: boolean;
  onClick: () => void;
  onIntent?: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      data-cursor=""
      onClick={onClick}
      onPointerEnter={onIntent}
      onFocus={onIntent}
      className={cn(
        "rounded-full px-2.5 font-mono text-micro uppercase outline-none transition-colors focus-visible:ring-1 focus-visible:ring-bone",
        on ? "bg-bone text-ink" : "text-bone/60 hover:text-bone"
      )}
    >
      {children}
    </button>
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
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-bone/75 outline-none transition-colors hover:text-bone focus-visible:ring-1 focus-visible:ring-bone xl:group-data-[tight]/controls:w-9"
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
        "h-11 flex-1 rounded-full border px-4 font-mono text-micro uppercase outline-none transition-colors focus-visible:ring-1 focus-visible:ring-bone xl:h-9 xl:flex-none xl:group-data-[tight]/controls:px-3",
        on
          ? "border-bone bg-bone text-ink"
          : "border-bone/20 text-bone/60 hover:border-bone/50 hover:text-bone"
      )}
    >
      {children}
    </button>
  );
}
