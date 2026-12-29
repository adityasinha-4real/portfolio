import { useSyncExternalStore } from "react";

/** Lets a section that hides the hero canvas stop it drawing for a while. */
let paused = false;
const listeners = new Set<() => void>();

export function setHeroPaused(next: boolean) {
  if (next === paused) return;
  paused = next;
  listeners.forEach((fn) => fn());
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};

export const useHeroPaused = () =>
  useSyncExternalStore(
    subscribe,
    () => paused,
    () => false
  );
