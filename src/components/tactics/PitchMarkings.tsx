import { PITCH } from "@/constants/tactics";

const { width: W, height: H } = PITCH;
const MID = H / 2;
const GOAL = 7.32;
// Half-height of the D: where the 9.15m circle meets the edge of the box.
const D = Math.sqrt(9.15 ** 2 - 5.5 ** 2);

/** One end of the pitch, drawn for the left goal. */
function End() {
  return (
    <>
      <rect x={0} y={MID - 20.16} width={16.5} height={40.32} />
      <rect x={0} y={MID - 9.16} width={5.5} height={18.32} />
      <rect x={-2} y={MID - GOAL / 2} width={2} height={GOAL} />
      <path d={`M16.5 ${MID - D} A9.15 9.15 0 0 1 16.5 ${MID + D}`} />
      <circle cx={11} cy={MID} r={0.3} className="fill-bone" />
      <path d={`M1 0 A1 1 0 0 1 0 1 M0 ${H - 1} A1 1 0 0 1 1 ${H}`} />
    </>
  );
}

export function PitchMarkings() {
  return (
    <g
      className="pointer-events-none fill-none stroke-bone [&_*]:[vector-effect:non-scaling-stroke]"
      strokeWidth={1}
      opacity={0.35}
      aria-hidden
    >
      <rect x={0} y={0} width={W} height={H} />
      <path d={`M${W / 2} 0 V${H}`} />
      <circle cx={W / 2} cy={MID} r={9.15} />
      <circle cx={W / 2} cy={MID} r={0.3} className="fill-bone" />
      <End />
      <g transform={`translate(${W} 0) scale(-1 1)`}>
        <End />
      </g>
    </g>
  );
}
