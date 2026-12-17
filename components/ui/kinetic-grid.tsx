"use client";

/**
 * Interactive grid background: the grid bends toward the pointer and each
 * click sends a ripple outward. Our own canvas implementation; the idea was
 * inspired by 21st.dev's "Kinetic Grid" (none of its code was used).
 *
 * - purely decorative: aria-hidden, pointer-events none, listens on window
 * - respects prefers-reduced-motion (draws a still grid only)
 * - only animates while something is moving, so it idles at zero CPU
 */
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

const SPACING = 56; // px between grid lines
const PULL_RADIUS = 220; // how far the pointer reaches
const PULL_STRENGTH = 0.32; // fraction of the distance a point moves toward the pointer
const RIPPLE_SPEED = 0.9; // px per ms
const RIPPLE_WIDTH = 70;
const RIPPLE_AMPLITUDE = 18;
const RIPPLE_LIFE = 1400; // ms
const EASE = 0.14; // how quickly points follow their target

type Ripple = { x: number; y: number; t0: number };

export function KineticGrid({ className, children }: { className?: string; children?: React.ReactNode }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0, h = 0, cols = 0, rows = 0;
    let ox = new Float32Array(0), oy = new Float32Array(0); // current offsets
    const pointer = { x: -9999, y: -9999, active: false };
    const ripples: Ripple[] = [];
    let raf = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cols = Math.ceil(w / SPACING) + 2;
      rows = Math.ceil(h / SPACING) + 2;
      ox = new Float32Array(cols * rows);
      oy = new Float32Array(cols * rows);
      draw(performance.now());
    };

    // Returns true while anything is still moving.
    const step = (now: number): boolean => {
      while (ripples.length && now - ripples[0].t0 > RIPPLE_LIFE) ripples.shift();
      let moving = ripples.length > 0;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const i = r * cols + c;
          const bx = (c - 1) * SPACING, by = (r - 1) * SPACING;
          let tx = 0, ty = 0;
          if (pointer.active) {
            const dx = pointer.x - bx, dy = pointer.y - by;
            const d = Math.hypot(dx, dy);
            if (d < PULL_RADIUS) {
              const f = (1 - d / PULL_RADIUS) ** 2 * PULL_STRENGTH;
              tx += dx * f;
              ty += dy * f;
            }
          }
          for (const rp of ripples) {
            const age = now - rp.t0;
            const dx = bx - rp.x, dy = by - rp.y;
            const d = Math.hypot(dx, dy) || 1;
            const band = Math.abs(d - age * RIPPLE_SPEED);
            if (band < RIPPLE_WIDTH) {
              const amp = RIPPLE_AMPLITUDE * (1 - band / RIPPLE_WIDTH) * (1 - age / RIPPLE_LIFE);
              tx += (dx / d) * amp;
              ty += (dy / d) * amp;
            }
          }
          ox[i] += (tx - ox[i]) * EASE;
          oy[i] += (ty - oy[i]) * EASE;
          if (Math.abs(tx - ox[i]) > 0.05 || Math.abs(ty - oy[i]) > 0.05) moving = true;
        }
      }
      return moving;
    };

    const glow = (x: number, y: number) => {
      if (!pointer.active) return 0;
      const d = Math.hypot(pointer.x - x, pointer.y - y);
      return d < PULL_RADIUS ? 1 - d / PULL_RADIUS : 0;
    };

    const draw = (now: number) => {
      void now;
      ctx.clearRect(0, 0, w, h);
      // Warm orange on the dark theme, a deeper orange on the light one.
      const light = document.documentElement.dataset.theme === "light";
      const base = light ? "rgba(194,65,12,0.08)" : "rgba(255,170,120,0.09)";
      const hot = light ? "194,65,12" : "255,138,76";
      const dot = light ? "194,65,12" : "255,190,150";
      const px = (c: number, r: number) => (c - 1) * SPACING + ox[r * cols + c];
      const py = (c: number, r: number) => (r - 1) * SPACING + oy[r * cols + c];

      ctx.lineWidth = 1;
      // Base lines.
      ctx.strokeStyle = base;
      ctx.beginPath();
      for (let r = 0; r < rows; r++) {
        ctx.moveTo(px(0, r), py(0, r));
        for (let c = 1; c < cols; c++) ctx.lineTo(px(c, r), py(c, r));
      }
      for (let c = 0; c < cols; c++) {
        ctx.moveTo(px(c, 0), py(c, 0));
        for (let r = 1; r < rows; r++) ctx.lineTo(px(c, r), py(c, r));
      }
      ctx.stroke();

      // Highlighted segments and dots near the pointer.
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = px(c, r), y = py(c, r);
          const g = glow(x, y);
          if (c + 1 < cols) {
            const g2 = Math.max(g, glow(px(c + 1, r), py(c + 1, r)));
            if (g2 > 0) {
              ctx.strokeStyle = `rgba(${hot},${0.55 * g2})`;
              ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(px(c + 1, r), py(c + 1, r)); ctx.stroke();
            }
          }
          if (r + 1 < rows) {
            const g2 = Math.max(g, glow(px(c, r + 1), py(c, r + 1)));
            if (g2 > 0) {
              ctx.strokeStyle = `rgba(${hot},${0.55 * g2})`;
              ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(px(c, r + 1), py(c, r + 1)); ctx.stroke();
            }
          }
          ctx.fillStyle = g > 0 ? `rgba(${dot},${0.35 + 0.65 * g})` : `rgba(${dot},${light ? 0.14 : 0.18})`;
          const s = g > 0 ? 1.5 + 1.5 * g : 1.2;
          ctx.beginPath(); ctx.arc(x, y, s, 0, Math.PI * 2); ctx.fill();
        }
      }
    };

    const tick = (now: number) => {
      const moving = step(now);
      draw(now);
      raf = moving ? requestAnimationFrame(tick) : 0;
    };
    const wake = () => {
      if (!raf && !reduce) raf = requestAnimationFrame(tick);
    };

    const onMove = (e: PointerEvent) => {
      pointer.x = e.clientX; pointer.y = e.clientY; pointer.active = true;
      wake();
    };
    const onLeave = () => { pointer.active = false; wake(); };
    const onDown = (e: PointerEvent) => {
      ripples.push({ x: e.clientX, y: e.clientY, t0: performance.now() });
      wake();
    };

    // Redraw at once when the theme changes (ThemeToggle), so the ink transition captures the new colours.
    const onTheme = () => draw(performance.now());

    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("briefready:theme", onTheme);
    if (!reduce) {
      window.addEventListener("pointermove", onMove, { passive: true });
      window.addEventListener("pointerdown", onDown, { passive: true });
      document.documentElement.addEventListener("pointerleave", onLeave);
      window.addEventListener("blur", onLeave);
    }
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("briefready:theme", onTheme);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("blur", onLeave);
    };
  }, []);

  return (
    <div className={cn("kinetic-bg relative min-h-screen w-full bg-neutral-950", className)}>
      <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none fixed inset-0" />
      <div
        aria-hidden="true"
        className="kinetic-vignette pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_center,transparent_40%,rgb(10_10_10/0.85))]"
      />
      <div className="relative z-10">{children}</div>
    </div>
  );
}
