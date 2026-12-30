"use client";

import { useEffect, useRef, useState } from "react";
import { useAtmos, derive } from "@/store/atmos";
import type { SkyRenderer } from "./SkyRenderer";
import { skyParams, type SkyParams } from "./params";
import { SkyFallback } from "./SkyFallback";

/** The atmospheric specimen. Decorative for assistive tech: every value it shows is also text on the page. */
export function Sky() {
  const host = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "fallback">("loading");
  const [still, setStill] = useState<SkyParams | null>(null);

  useEffect(() => {
    const el = host.current!;
    let sky: SkyRenderer | null = null;
    let gone = false;
    const cleanups: (() => void)[] = [];
    // React StrictMode mounts twice; a WebGL context cannot be reopened, so each mount owns a fresh canvas.
    const canvas = document.createElement("canvas");
    el.prepend(canvas);

    let lastPlace = "";
    const push = () => {
      const s = useAtmos.getState();
      const d = derive(s);
      if (!d || !s.forecast) return;
      const { lat, lon, id } = s.forecast.place;
      const p = skyParams(d.instant, lat, lon);
      if (sky) sky.set(p, lat, lastPlace === "");
      else setStill(p);
      lastPlace = id;
    };

    (async () => {
      try {
        const mod = await import("./SkyRenderer");
        if (gone) return;
        const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        sky = new mod.SkyRenderer(canvas, { reducedMotion, onReady: () => setState("ready") });
      } catch {
        if (!gone) setState("fallback");
      }
      push();
      cleanups.push(useAtmos.subscribe(push));
      const minute = setInterval(push, 60_000);
      cleanups.push(() => clearInterval(minute));
      if (!sky) return;
      const live = sky;
      const ro = new ResizeObserver(() => live.resize(el.clientWidth, el.clientHeight));
      ro.observe(el);
      const io = new IntersectionObserver(([e]) => live.setVisible(e.isIntersecting && !document.hidden));
      io.observe(el);
      const onMove = (e: PointerEvent) => {
        if (e.pointerType === "mouse") live.point((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
      };
      const onVis = () => live.setVisible(!document.hidden && el.getBoundingClientRect().bottom > 0);
      const onLost = (e: Event) => { e.preventDefault(); live.setVisible(false); setState("fallback"); };
      window.addEventListener("pointermove", onMove, { passive: true });
      document.addEventListener("visibilitychange", onVis);
      canvas.addEventListener("webglcontextlost", onLost);
      cleanups.push(() => {
        ro.disconnect(); io.disconnect();
        window.removeEventListener("pointermove", onMove);
        document.removeEventListener("visibilitychange", onVis);
        canvas.removeEventListener("webglcontextlost", onLost);
      });
    })();

    return () => {
      gone = true;
      cleanups.forEach((f) => f());
      sky?.dispose();
      canvas.remove();
    };
  }, []);

  return (
    <div ref={host} className="sky" data-state={state} aria-hidden="true">
      {state === "fallback" && still && <SkyFallback p={still} />}
    </div>
  );
}
