import { useCallback, useEffect, useRef, useState } from "react";

interface View { x: number; y: number; w: number }
interface Pt { x: number; y: number }

/**
 * Zoom and pan for a picture drawn in a fixed viewBox (0 0 W H), such as a rink: scroll to zoom around the pointer,
 * drag to pan, double-click to reset; on a phone pinch to zoom and drag to pan (before zooming, one finger still
 * scrolls the page). Give the <svg> `viewBox={zp.viewBox}`, `ref={zp.svgRef}`, `style={{ touchAction: zp.touchAction }}`
 * and spread `zp.bind`. Same feel as `useZoomPan`, which does the horizontal-only line charts.
 */
export function useZoomPan2D({ W, H, maxZoom = 6, resetKey }: { W: number; H: number; maxZoom?: number; resetKey?: string | number }) {
  const nodeRef = useRef<SVGSVGElement | null>(null);
  const [node, setNode] = useState<SVGSVGElement | null>(null);
  const svgRef = useCallback((n: SVGSVGElement | null) => { nodeRef.current = n; setNode(n); }, []);
  const [view, setView] = useState<View | null>(null);
  const [dragging, setDragging] = useState(false);
  const v: View = view ?? { x: 0, y: 0, w: W };
  const live = useRef({ v, W, H, maxZoom });
  live.current = { v, W, H, maxZoom };

  const clamp = useCallback((x: number, y: number, w: number): View | null => {
    const L = live.current;
    const ww = Math.min(Math.max(w, L.W / L.maxZoom), L.W), hh = ww * (L.H / L.W);
    if (ww >= L.W - 1e-9) return null;
    return { x: Math.min(Math.max(x, 0), L.W - ww), y: Math.min(Math.max(y, 0), L.H - hh), w: ww };
  }, []);
  const put = useCallback((x: number, y: number, w: number) => setView(clamp(x, y, w)), [clamp]);
  useEffect(() => { setView(null); }, [resetKey]);

  /** Fraction (0–1) of the picture's box that a screen point is across and down. */
  const frac = (cx: number, cy: number) => {
    const box = nodeRef.current?.getBoundingClientRect();
    return box && box.width && box.height ? { fx: (cx - box.left) / box.width, fy: (cy - box.top) / box.height, box } : null;
  };

  /** Zoom by `factor` (<1 zooms in), keeping the point at (fx, fy) of the window fixed. */
  const zoomAt = useCallback((factor: number, fx = 0.5, fy = 0.5) => {
    const { x, y, w } = live.current.v;
    const h = w * (live.current.H / live.current.W);
    const nw = Math.min(Math.max(w * factor, live.current.W / live.current.maxZoom), live.current.W);
    const nh = nw * (live.current.H / live.current.W);
    put(x + fx * w - fx * nw, y + fy * h - fy * nh, nw);
  }, [put]);
  const zoom = useCallback((factor: number) => zoomAt(factor), [zoomAt]);
  const reset = useCallback(() => setView(null), []);

  useEffect(() => {
    const el = node;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const f = frac(e.clientX, e.clientY);
      if (!f) return;
      e.preventDefault();
      zoomAt(Math.exp((e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY) * 0.0015), Math.min(Math.max(f.fx, 0), 1), Math.min(Math.max(f.fy, 0), 1));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [node, zoomAt]);

  const pointers = useRef(new Map<number, Pt>());
  const gesture = useRef<{ start: Pt; v0: View; moved: boolean; pinch?: { dist: number; w0: number; wx: number; wy: number } } | null>(null);
  const dist = () => { const [a, b] = [...pointers.current.values()]; return Math.max(Math.hypot(a.x - b.x, a.y - b.y), 1); };
  const mid = (): Pt => { const [a, b] = [...pointers.current.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };

  const bind = {
    onPointerDown: (e: React.PointerEvent<SVGSVGElement>) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const L = live.current;
      if (pointers.current.size === 2) {
        e.currentTarget.setPointerCapture?.(e.pointerId);
        const m = mid(), f = frac(m.x, m.y);
        const h = L.v.w * (L.H / L.W);
        gesture.current = { start: m, v0: L.v, moved: true,
          pinch: { dist: dist(), w0: L.v.w, wx: L.v.x + (f?.fx ?? 0.5) * L.v.w, wy: L.v.y + (f?.fy ?? 0.5) * h } };
      } else {
        gesture.current = { start: { x: e.clientX, y: e.clientY }, v0: L.v, moved: false };
      }
    },
    onPointerMove: (e: React.PointerEvent<SVGSVGElement>) => {
      const g = gesture.current;
      if (!pointers.current.has(e.pointerId) || !g) return;
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const L = live.current;
      if (g.pinch && pointers.current.size === 2) {
        const m = mid(), f = frac(m.x, m.y);
        const nw = g.pinch.w0 * (g.pinch.dist / dist()), nh = nw * (L.H / L.W);
        const fx = f?.fx ?? 0.5, fy = f?.fy ?? 0.5;
        put(g.pinch.wx - fx * nw, g.pinch.wy - fy * nh, nw);
        return;
      }
      const dx = e.clientX - g.start.x, dy = e.clientY - g.start.y;
      if (!g.moved) {
        if (Math.hypot(dx, dy) < 4 || g.v0.w >= L.W) return;          // unzoomed: leave the gesture to the page
        g.moved = true; setDragging(true); e.currentTarget.setPointerCapture?.(e.pointerId);
      }
      const box = nodeRef.current?.getBoundingClientRect();
      if (!box || !box.width) return;
      const per = g.v0.w / box.width;                                 // picture units per screen px
      put(g.v0.x - dx * per, g.v0.y - dy * per, g.v0.w);
    },
    onPointerUp: (e: React.PointerEvent<SVGSVGElement>) => {
      pointers.current.delete(e.pointerId);
      if (pointers.current.size === 0) { gesture.current = null; setDragging(false); }
      else if (gesture.current) {
        const [rest] = [...pointers.current.values()];
        gesture.current = { start: rest, v0: live.current.v, moved: true };
      }
    },
    onPointerCancel: (e: React.PointerEvent<SVGSVGElement>) => {
      pointers.current.delete(e.pointerId);
      if (!pointers.current.size) { gesture.current = null; setDragging(false); }
    },
    onDoubleClick: () => reset(),
  };

  const k = W / v.w;
  return {
    svgRef, viewBox: `${v.x} ${v.y} ${v.w} ${v.w * (H / W)}`, k, zoomed: view != null, dragging, bind, zoom, reset,
    /** "pan-y" lets one finger scroll the page until the picture is zoomed in; then drags pan the picture. */
    touchAction: (view != null ? "none" : "pan-y") as "none" | "pan-y",
    cursor: dragging ? "grabbing" : view != null ? "grab" : "zoom-in",
  };
}
