import { useCallback, useEffect, useMemo, useState } from "react";
import type { Preset } from "./three/camera";

let webgl2: boolean | undefined;

/** Checked once, releasing the test context straight away. */
function hasWebGL2() {
  if (webgl2 === undefined) {
    const gl = document.createElement("canvas").getContext("webgl2");
    webgl2 = gl !== null;
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  }
  return webgl2;
}

/** Whether 3D is offered, wanted, mounted and actually on screen. */
export function use3DView({ visible, reduced }: { visible: boolean; reduced: boolean }) {
  const [available, setAvailable] = useState(false);
  const [failed, setFailed] = useState(false);
  const [wanted, setWanted] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [showing, setShowing] = useState(false);
  const [camera, setCamera] = useState<{ preset: Preset }>({ preset: "broadcast" });

  const close = useCallback(() => {
    setWanted(false);
    setMounted(false);
    setShowing(false);
  }, []);

  useEffect(() => {
    const query = window.matchMedia("(pointer: fine) and (min-width: 900px)");
    const update = () => {
      const ok = query.matches && hasWebGL2();
      setAvailable(ok);
      if (!ok) close();
    };
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, [close]);

  const open = useCallback(() => {
    if (!mounted) setCamera({ preset: "broadcast" });
    setWanted(true);
    setMounted(true);
  }, [mounted]);

  /** Tilts back overhead first, unless 3D never got as far as the screen. */
  const leave = useCallback(() => {
    if (showing) setWanted(false);
    else close();
  }, [showing, close]);

  const fail = useCallback(() => {
    setFailed(true);
    close();
  }, [close]);

  const ready = useCallback(() => setShowing(true), []);

  const view = useMemo(
    () => ({ visible, reduced, leaving: !wanted, camera }),
    [visible, reduced, wanted, camera]
  );

  return {
    offered: available && !failed,
    wanted,
    mounted,
    showing,
    view,
    setCamera,
    open,
    leave,
    ready,
    close,
    fail,
  };
}
