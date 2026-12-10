"use client";

/**
 * Animated beams background.
 * Adapted from the "Beams Background" component on 21st.dev (disclosed in the README).
 * Changes from the original:
 * - renders `children` over the beams (the original showed a fixed demo heading)
 * - the canvas is fixed to the viewport, so long pages scroll over it
 * - respects prefers-reduced-motion (draws one still frame, no animation)
 * - fixes the transform growing on every resize (setTransform, not scale)
 * - beams are laid out in CSS pixels, so they fill the screen on high-DPI displays
 */
import { useEffect, useRef } from "react";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

interface BeamsBackgroundProps {
  className?: string;
  children?: React.ReactNode;
  intensity?: "subtle" | "medium" | "strong";
}

interface Beam {
  x: number;
  y: number;
  width: number;
  length: number;
  angle: number;
  speed: number;
  opacity: number;
  hue: number;
  pulse: number;
  pulseSpeed: number;
}

const MINIMUM_BEAMS = 20;
const OPACITY: Record<NonNullable<BeamsBackgroundProps["intensity"]>, number> = {
  subtle: 0.7,
  medium: 0.85,
  strong: 1,
};

function createBeam(width: number, height: number): Beam {
  return {
    x: Math.random() * width * 1.5 - width * 0.25,
    y: Math.random() * height * 1.5 - height * 0.25,
    width: 30 + Math.random() * 60,
    length: height * 2.5,
    angle: -35 + Math.random() * 10,
    speed: 0.6 + Math.random() * 1.2,
    opacity: 0.12 + Math.random() * 0.16,
    hue: 190 + Math.random() * 70,
    pulse: Math.random() * Math.PI * 2,
    pulseSpeed: 0.02 + Math.random() * 0.03,
  };
}

export function BeamsBackground({ className, children, intensity = "strong" }: BeamsBackgroundProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const beamsRef = useRef<Beam[]>([]);
  const frameRef = useRef<number>(0);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    let w = 0;
    let h = 0;

    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      beamsRef.current = Array.from({ length: MINIMUM_BEAMS * 1.5 }, () => createBeam(w, h));
    };

    const resetBeam = (beam: Beam, index: number, total: number) => {
      const spacing = w / 3;
      beam.y = h + 100;
      beam.x = (index % 3) * spacing + spacing / 2 + (Math.random() - 0.5) * spacing * 0.5;
      beam.width = 100 + Math.random() * 100;
      beam.speed = 0.5 + Math.random() * 0.4;
      beam.hue = 190 + (index * 70) / total;
      beam.opacity = 0.2 + Math.random() * 0.1;
    };

    const drawBeam = (beam: Beam) => {
      ctx.save();
      ctx.translate(beam.x, beam.y);
      ctx.rotate((beam.angle * Math.PI) / 180);
      const o = beam.opacity * (0.8 + Math.sin(beam.pulse) * 0.2) * OPACITY[intensity];
      const g = ctx.createLinearGradient(0, 0, 0, beam.length);
      g.addColorStop(0, `hsla(${beam.hue}, 85%, 65%, 0)`);
      g.addColorStop(0.1, `hsla(${beam.hue}, 85%, 65%, ${o * 0.5})`);
      g.addColorStop(0.4, `hsla(${beam.hue}, 85%, 65%, ${o})`);
      g.addColorStop(0.6, `hsla(${beam.hue}, 85%, 65%, ${o})`);
      g.addColorStop(0.9, `hsla(${beam.hue}, 85%, 65%, ${o * 0.5})`);
      g.addColorStop(1, `hsla(${beam.hue}, 85%, 65%, 0)`);
      ctx.fillStyle = g;
      ctx.fillRect(-beam.width / 2, 0, beam.width, beam.length);
      ctx.restore();
    };

    const frame = (move: boolean) => {
      ctx.clearRect(0, 0, w, h);
      ctx.filter = "blur(35px)";
      const total = beamsRef.current.length;
      beamsRef.current.forEach((beam, i) => {
        if (move) {
          beam.y -= beam.speed;
          beam.pulse += beam.pulseSpeed;
          if (beam.y + beam.length < -100) resetBeam(beam, i, total);
        }
        drawBeam(beam);
      });
    };

    const animate = () => {
      frame(true);
      frameRef.current = requestAnimationFrame(animate);
    };

    const onResize = () => {
      resize();
      if (reduceMotion) frame(false);
    };

    resize();
    window.addEventListener("resize", onResize);
    if (reduceMotion) frame(false);
    else animate();

    return () => {
      window.removeEventListener("resize", onResize);
      cancelAnimationFrame(frameRef.current);
    };
  }, [intensity, reduceMotion]);

  return (
    <div className={cn("relative min-h-screen w-full bg-neutral-950", className)}>
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <canvas ref={canvasRef} className="absolute inset-0" style={{ filter: "blur(15px)" }} />
        <motion.div
          className="absolute inset-0 bg-neutral-950/5"
          animate={reduceMotion ? undefined : { opacity: [0.05, 0.15, 0.05] }}
          transition={{ duration: 10, ease: "easeInOut", repeat: Number.POSITIVE_INFINITY }}
          style={{ backdropFilter: "blur(50px)" }}
        />
      </div>
      <div className="relative z-10">{children}</div>
    </div>
  );
}
