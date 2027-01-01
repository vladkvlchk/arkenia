"use client";

import { useEffect, useRef } from "react";
import type { FlowRibbon } from "./flow";

interface FlowDotsProps {
  ribbons: FlowRibbon[][];
  width: number;
  height: number;
  /** From one column to the next. */
  step: number;
  /** The width of a node, which ribbons begin behind. */
  inset: number;
}

const RADIUS = 1.25;
/** One dot for so many pixels of a ribbon's thickness. */
const PER_DOT = 4;
/** From one column to the next. */
const DURATION_MS = 12_000;
/** The part of the way at each end on which a dot comes and goes. */
const FADE = 0.12;

/** Between 0 and 1, and the same for the same seed: a dot does not jump when something else is drawn again. */
function scatter(seed: number) {
  const x = Math.sin(seed * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
}

/** Where every dot is, for a moment between 0 and 1 of the way from column to column. */
function dotsOf(ribbons: FlowRibbon[][], step: number, inset: number) {
  return ribbons.flatMap((inColumn, column) =>
    inColumn.flatMap((ribbon, r) =>
      Array.from({ length: Math.max(1, Math.round(ribbon.height / PER_DOT)) }, (_, i) => {
        const seed = column * 7919 + r * 613 + i;
        const start = scatter(seed);
        const room = Math.max(ribbon.height - 4 * RADIUS, 0);
        const lane = ribbon.from + (ribbon.height - room) / 2 + room * scatter(seed + 0.5);
        return (moment: number) => {
          // A point of the curve that both edges of the ribbon follow: how far along, and how far down.
          const t = (start + moment) % 1;
          return {
            x: column * step + inset + (1.5 * t - 1.5 * t ** 2 + t ** 3) * (step - inset),
            y: lane + (3 * t ** 2 - 2 * t ** 3) * (ribbon.to - ribbon.from),
            opacity: Math.min(1, t / FADE, (1 - t) / FADE),
          };
        };
      })
    )
  );
}

/**
 * Dots that drift along the ribbons, from where the money was to where it is. All of them are one picture: more than
 * a hundred elements that move on their own would keep a phone busy. They rest while nobody can see them, and stand
 * still for people who prefer no motion.
 */
export function FlowDots({ ribbons, width, height, step, inset }: FlowDotsProps) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const pen = canvas?.getContext("2d");
    if (!canvas || !pen) return;

    const density = window.devicePixelRatio || 1;
    canvas.width = width * density;
    canvas.height = height * density;
    pen.scale(density, density);

    const dots = dotsOf(ribbons, step, inset);
    const draw = (now: number) => {
      pen.clearRect(0, 0, width, height);
      // Every time: the theme can change while they move.
      pen.fillStyle = getComputedStyle(canvas).color;
      for (const dot of dots) {
        const { x, y, opacity } = dot(now / DURATION_MS);
        pen.globalAlpha = opacity;
        pen.beginPath();
        pen.arc(x, y, RADIUS, 0, 2 * Math.PI);
        pen.fill();
      }
    };

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return draw(0);

    // At once: the picture is empty now, and it is drawn anew whenever the figures are asked for.
    draw(performance.now());
    let frame = 0;
    const move = (now: number) => {
      draw(now);
      frame = requestAnimationFrame(move);
    };
    const inSight = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame);
      if (entry.isIntersecting) frame = requestAnimationFrame(move);
    });
    inSight.observe(canvas);
    return () => {
      inSight.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [ribbons, width, height, step, inset]);

  return (
    <canvas
      ref={ref}
      aria-hidden
      style={{ width, height }}
      className="pointer-events-none absolute inset-0 text-work opacity-[0.34] dark:opacity-40"
    />
  );
}
