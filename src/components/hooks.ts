"use client";
import { useEffect, useRef, useState } from "react";
import { animate, useReducedMotion } from "motion/react";

/** Element width in CSS pixels, so SVG can be drawn 1:1 and hairlines stay hairlines. */
export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(ref.current!);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

const EASE = [0.22, 0.8, 0.24, 1] as const;

/** Tween a whole series to its next values. Equal-length windows let one forecast period flow into another. */
export function useSeries(next: number[], seconds = 0.7): number[] {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(next);
  const live = useRef(next);
  const key = next.join();
  useEffect(() => {
    const from = live.current;
    const commit = (v: number[]) => { live.current = v; setShown(v); };
    if (reduced || from.length !== next.length || from.join() === key) return commit(next);
    const controls = animate(0, 1, {
      duration: seconds, ease: EASE,
      onUpdate: (t) => commit(next.map((v, i) => (Number.isFinite(from[i]) ? from[i] + (v - from[i]) * t : v))),
    });
    return () => controls.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, reduced]);
  return shown.length === next.length ? shown : next;
}

/** True once the element has been on screen. Used to defer work and to draw charts on arrival. */
export function useSeen<T extends HTMLElement>(margin = "0px") {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect(); } }, { rootMargin: margin });
    io.observe(ref.current!);
    return () => io.disconnect();
  }, [margin]);
  return [ref, seen] as const;
}
