"use client";

import dynamic from "next/dynamic";
import { useInView } from "framer-motion";
import { useRef } from "react";
import { FRAME } from "./frame";

function Placeholder() {
  return (
    <div aria-hidden>
      <div className={FRAME.pitchPad}>
        <div className={FRAME.pitch} />
      </div>
      <div className={FRAME.panel} />
    </div>
  );
}

const TacticsBoard = dynamic(
  () => import("./TacticsBoard").then((m) => m.TacticsBoard),
  { ssr: false, loading: Placeholder }
);

/** Fetches the board's code only once the section is getting close. */
export function LazyTacticsBoard() {
  const ref = useRef<HTMLDivElement>(null);
  const near = useInView(ref, { once: true, margin: "800px 0px" });

  return <div ref={ref}>{near ? <TacticsBoard /> : <Placeholder />}</div>;
}
