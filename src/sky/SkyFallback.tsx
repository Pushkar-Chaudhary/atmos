import { useEffect, useRef, useState } from "react";
import { frame, HORIZON, type SkyParams } from "./params";

/** Engraved version of the same scene for devices without WebGL2: ruled lines whose length follows cloud cover. */
export function SkyFallback({ p }: { p: SkyParams }) {
  const ref = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState<[number, number]>([0, 0]);
  useEffect(() => {
    const el = ref.current!.parentElement!;
    const ro = new ResizeObserver(() => setSize([el.clientWidth, el.clientHeight]));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const [w, h] = size;
  const f = frame(w || 1, h || 1);
  const X = (x: number) => f.cx + x * f.unit;
  const Y = (y: number) => f.horizon - (y - HORIZON) * f.unit;
  const rows = [
    ...ruled(p.low, -0.45, 0.45, 16, 2.0),
    ...ruled(p.mid, 0.62, 0.92, 6, 1.7),
    ...ruled(p.high, 1.1, 1.3, 4, 1.9),
  ];
  return (
    <svg ref={ref} width="100%" height="100%" className="sky-fallback">
      {w > 0 && (
        <>
          <clipPath id="above"><rect width={w} height={f.horizon} /></clipPath>
          <g clipPath="url(#above)">
            {p.night < 0.5 && <circle cx={X(p.sunX)} cy={Y(p.sunY)} r={0.46 * f.unit} className="fb-sun" opacity={1 - p.veil * 0.8} />}
            {p.night >= 0.5 && <circle cx={X(p.moonX)} cy={Y(p.moonY)} r={0.36 * f.unit} className="fb-moon" opacity={1 - p.veil * 0.8} />}
          </g>
          {rows.map((r, i) => <line key={i} x1={X(r.a)} x2={X(r.b)} y1={Y(r.y)} y2={Y(r.y)} className="fb-line" strokeWidth={r.w} />)}
        </>
      )}
    </svg>
  );
}

function ruled(cover: number, y0: number, y1: number, n: number, half: number) {
  if (cover < 0.05) return [];
  return Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1);
    const reach = half * cover * Math.sin(Math.PI * (0.12 + 0.76 * (1 - t) ** 0.7)) * (0.86 + 0.14 * Math.sin(i * 2.4));
    const off = Math.sin(i * 1.7) * 0.12;
    return { a: off - reach, b: off + reach, y: y0 + (y1 - y0) * t, w: 1 + 3 * cover * (1 - t) };
  });
}
