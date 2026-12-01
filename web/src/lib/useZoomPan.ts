import { useCallback, useEffect, useRef, useState } from "react";

type Range = [number, number];

interface Options {
  /** The whole x range of the data (any unit: ms, game number…). */
  domain: Range;
  /** The narrowest window the reader can zoom to, in the same unit. */
  minSpan: number;
  /** The svg's viewBox width and the plot's left / right padding inside it. */
  W: number; padL: number; padR: number;
  /** Changing this (e.g. a new team) puts the chart back to the full range. */
  resetKey?: string | number;
  /** Mouse moved over the plot with no button down, or a tap/click that wasn't a drag: x in domain units. */
  onHover?: (x: number) => void;
  onTap?: (x: number) => void;
}

/**
 * Zoom and pan for a hand-drawn svg chart, like the old Streamlit charts: scroll to zoom around the pointer, drag to
 * pan, double-click to reset; on a phone, pinch to zoom and drag to pan (a tap reads a point). Sideways scroll
 * (trackpad) pans. Spread `bind` on the <svg> and give it a ref from `svgRef`.
 */
export function useZoomPan({ domain, minSpan, W, padL, padR, resetKey, onHover, onTap }: Options) {
  const nodeRef = useRef<SVGSVGElement | null>(null);
  const [node, setNode] = useState<SVGSVGElement | null>(null);
  /** Pass as `ref` on the <svg>; works for charts that mount after data loads. */
  const svgRef = useCallback((n: SVGSVGElement | null) => { nodeRef.current = n; setNode(n); }, []);
  const [view, setViewState] = useState<Range | null>(null);
  const [dragging, setDragging] = useState(false);
  const [d0, d1] = domain;
  const full = d1 - d0;
  const v: Range = view ?? [d0, d1];

  // keep what the handlers need in a ref, so they don't re-bind on every pan
  const live = useRef({ v, d0, d1, minSpan, W, padL, padR, onHover, onTap });
  live.current = { v, d0, d1, minSpan, W, padL, padR, onHover, onTap };

  const clamp = useCallback((a: number, b: number): Range => {
    const L = live.current;
    const span = Math.min(Math.max(b - a, Math.min(L.minSpan, L.d1 - L.d0)), L.d1 - L.d0);
    const lo = Math.min(Math.max(a, L.d0), L.d1 - span);
    return [lo, lo + span];
  }, []);
  const setView = useCallback((a: number, b: number) => {
    const L = live.current;
    const r = clamp(a, b);
    setViewState(r[1] - r[0] >= L.d1 - L.d0 - 1e-9 ? null : r);
  }, [clamp]);

  useEffect(() => { setViewState(null); }, [resetKey]);

  /** clientX → the chart's x unit (null when the svg isn't laid out). */
  const toX = useCallback((clientX: number): number | null => {
    const el = nodeRef.current, L = live.current;
    if (!el) return null;
    const box = el.getBoundingClientRect();
    if (!box.width) return null;
    const vb = ((clientX - box.left) / box.width) * L.W;
    return L.v[0] + ((vb - L.padL) / (L.W - L.padL - L.padR)) * (L.v[1] - L.v[0]);
  }, []);
  const pxPerUnit = () => {
    const el = nodeRef.current, L = live.current;
    const box = el?.getBoundingClientRect();
    return box && box.width ? ((L.W - L.padL - L.padR) * (box.width / L.W)) / (L.v[1] - L.v[0]) : 1;   // screen px per x unit
  };

  /** Zoom by `factor` (<1 zooms in) keeping the x at `anchor` (a 0–1 position across the window) fixed. */
  const zoom = useCallback((factor: number, anchor = 0.5) => {
    const [a, b] = live.current.v;
    const span = b - a, next = span * factor, at = a + span * anchor;
    setView(at - next * anchor, at + next * (1 - anchor));
  }, [setView]);
  const reset = useCallback(() => setViewState(null), []);

  // wheel needs a non-passive listener to stop the page scrolling while the pointer is over the chart
  useEffect(() => {
    const el = node;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const L = live.current;
      e.preventDefault();
      const [a, b] = L.v, span = b - a;
      const box = el.getBoundingClientRect();
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        const dx = (e.deltaX / (((L.W - L.padL - L.padR) * box.width) / L.W)) * span;   // sideways scroll pans
        setView(a + dx, b + dx);
        return;
      }
      const vb = ((e.clientX - box.left) / box.width) * L.W;
      const anchor = Math.min(Math.max((vb - L.padL) / (L.W - L.padL - L.padR), 0), 1);
      const factor = Math.exp((e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY) * 0.0015);
      const next = span * factor, at = a + span * anchor;
      setView(at - next * anchor, at + next * (1 - anchor));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [node, setView]);

  const pointers = useRef(new Map<number, number>());   // pointerId → clientX
  const gesture = useRef<{ x0: number; view0: Range; moved: boolean; pinch?: { dist: number; center: number; span: number } } | null>(null);

  const bind = {
    onPointerDown: (e: React.PointerEvent<SVGSVGElement>) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      pointers.current.set(e.pointerId, e.clientX);
      e.currentTarget.setPointerCapture?.(e.pointerId);
      const L = live.current;
      if (pointers.current.size === 2) {
        const [x1, x2] = [...pointers.current.values()];
        gesture.current = { x0: e.clientX, view0: L.v, moved: true, pinch: { dist: Math.max(Math.abs(x1 - x2), 1), center: toX((x1 + x2) / 2) ?? L.v[0], span: L.v[1] - L.v[0] } };
      } else {
        gesture.current = { x0: e.clientX, view0: L.v, moved: false };
      }
    },
    onPointerMove: (e: React.PointerEvent<SVGSVGElement>) => {
      const g = gesture.current;
      if (!pointers.current.has(e.pointerId)) {
        if (e.pointerType === "mouse") { const x = toX(e.clientX); if (x != null) live.current.onHover?.(x); }
        return;
      }
      pointers.current.set(e.pointerId, e.clientX);
      if (!g) return;
      if (g.pinch && pointers.current.size === 2) {
        const [x1, x2] = [...pointers.current.values()];
        const next = g.pinch.span * (g.pinch.dist / Math.max(Math.abs(x1 - x2), 1));
        // keep the x under the original midpoint under the fingers' midpoint
        const L = live.current;
        const box = nodeRef.current?.getBoundingClientRect();
        const frac = box && box.width ? Math.min(Math.max((((((x1 + x2) / 2 - box.left) / box.width) * L.W) - L.padL) / (L.W - L.padL - L.padR), 0), 1) : 0.5;
        setView(g.pinch.center - next * frac, g.pinch.center + next * (1 - frac));
        return;
      }
      const dx = e.clientX - g.x0;
      if (!g.moved && Math.abs(dx) < 4) return;
      if (!g.moved) { g.moved = true; setDragging(true); }
      const span = g.view0[1] - g.view0[0];
      const L = live.current;
      const box = nodeRef.current?.getBoundingClientRect();
      if (!box) return;
      const unit = span / (((L.W - L.padL - L.padR) * box.width) / L.W);   // x units per screen px at drag start
      setView(g.view0[0] - dx * unit, g.view0[1] - dx * unit);
    },
    onPointerUp: (e: React.PointerEvent<SVGSVGElement>) => {
      const g = gesture.current;
      pointers.current.delete(e.pointerId);
      if (pointers.current.size === 0) {
        if (g && !g.moved) { const x = toX(e.clientX); if (x != null) live.current.onTap?.(x); }
        gesture.current = null;
        setDragging(false);
      } else if (g) {
        // one finger left after a pinch: carry on as a pan from here
        const [rest] = [...pointers.current.values()];
        gesture.current = { x0: rest, view0: live.current.v, moved: true };
      }
    },
    onPointerCancel: (e: React.PointerEvent<SVGSVGElement>) => {
      pointers.current.delete(e.pointerId);
      if (!pointers.current.size) { gesture.current = null; setDragging(false); }
    },
    onDoubleClick: () => reset(),
  };

  return { svgRef, view: v, zoomed: view != null, dragging, bind, zoom, reset, setRange: setView, toX, pxPerUnit, full };
}
