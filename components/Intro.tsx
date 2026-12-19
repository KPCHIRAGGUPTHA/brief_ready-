"use client";

/**
 * One-time intro: a full-screen "BRIEF READY" wordmark with a byline, which then
 * zooms out into the small "BriefReady" label at the top left of the page
 * (the element marked data-intro-target).
 *
 * - Plays once per browser session; any click or key press skips it.
 * - Skipped entirely with prefers-reduced-motion, or once seen (decided by an
 *   inline script in app/layout.tsx before first paint, so nothing flashes).
 * - A CSS failsafe in globals.css hides the overlay even if this script fails.
 * - Decorative: the wordmark is aria-hidden; the page's real h1 is untouched.
 */
import { useEffect, useRef, useState } from "react";

export const INTRO_KEY = "briefready:intro-seen";
const ACCENT = "#ff4d2e";
const HOLD_MS = 3000; // time the full-size wordmark stays before zooming out
const ZOOM_MS = 850;

export function Intro() {
  const [gone, setGone] = useState(false);
  const overlayRef = useRef<HTMLDivElement>(null);
  const markRef = useRef<HTMLDivElement>(null);
  const bylineRef = useRef<HTMLParagraphElement>(null);
  const skipBtnRef = useRef<HTMLButtonElement>(null);
  const skipRef = useRef<() => void>(() => {});

  useEffect(() => {
    const root = document.documentElement;
    if (root.dataset.intro === "skip") {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time decision made before paint
      setGone(true);
      return;
    }
    try {
      sessionStorage.setItem(INTRO_KEY, "1");
    } catch {
      /* private mode: the intro may replay, which is harmless */
    }

    const overlay = overlayRef.current!;
    const mark = markRef.current!;
    const byline = bylineRef.current!;
    const anims: Animation[] = [];
    let ended = false;
    const end = () => {
      if (ended) return;
      ended = true;
      anims.forEach((a) => a.cancel());
      root.dataset.intro = "done";
      setGone(true);
    };
    skipRef.current = end;

    const ease = "cubic-bezier(.2,.8,.2,1)";
    mark.querySelectorAll<HTMLElement>("[data-line]").forEach((line, i) =>
      anims.push(
        line.animate([{ transform: "translateY(110%)" }, { transform: "translateY(0)" }], {
          duration: 650,
          delay: 100 + i * 110,
          easing: ease,
          fill: "both",
        }),
      ),
    );
    anims.push(
      byline.animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], {
        duration: 500,
        delay: 450,
        easing: ease,
        fill: "both",
      }),
    );

    const zoomTimer = window.setTimeout(() => {
      const target = document.querySelector<HTMLElement>("[data-intro-target]");
      const [brief, ready] = mark.querySelectorAll<HTMLElement>("[data-line]");
      if (!target || !brief || !ready) return end();
      // While shrinking, "READY" slides up beside "BRIEF" so the two-line
      // wordmark becomes one line and lands exactly on the "BriefReady" label.
      mark.querySelectorAll<HTMLElement>("[data-clip]").forEach((c) => (c.style.overflow = "visible"));
      const from = mark.getBoundingClientRect();
      const to = target.getBoundingClientRect();
      const b = brief.getBoundingClientRect();
      const r = ready.getBoundingClientRect();
      const lineH = r.top - b.top;
      const s = to.width / (b.width + r.width);
      const dx = to.left - from.left;
      const dy = to.top + to.height / 2 - (from.top + (b.height * s) / 2);
      const zoomEase = "cubic-bezier(.7,0,.2,1)";
      const zoom = mark.animate(
        [
          { transform: "none", opacity: 1 },
          { opacity: 1, offset: 0.75 },
          { transform: `translate(${dx}px, ${dy}px) scale(${s})`, opacity: 0 },
        ],
        { duration: ZOOM_MS, easing: zoomEase, fill: "forwards" },
      );
      anims.push(
        zoom,
        ready.animate(
          [{ transform: "none" }, { transform: `translate(${b.left + b.width - r.left}px, ${-lineH}px)` }],
          { duration: ZOOM_MS, easing: zoomEase, fill: "forwards" },
        ),
        // Stay dark until the wordmark has nearly landed, then reveal the page.
        overlay.animate(
          [
            { backgroundColor: "rgb(10 10 10)" },
            { backgroundColor: "rgb(10 10 10)", offset: 0.45 },
            { backgroundColor: "rgb(10 10 10 / 0)" },
          ],
          { duration: ZOOM_MS, easing: "ease-out", fill: "forwards" },
        ),
        byline.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: "forwards" }),
        ...(skipBtnRef.current ? [skipBtnRef.current.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: "forwards" })] : []),
      );
      // Reveal the real label as the wordmark lands on it.
      window.setTimeout(() => (root.dataset.intro = "done"), ZOOM_MS * 0.6);
      zoom.finished.then(end, () => {});
    }, HOLD_MS);

    const onKey = () => end();
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(zoomTimer);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  if (gone) return null;

  return (
    <div
      ref={overlayRef}
      className="intro fixed inset-0 z-50 flex cursor-pointer flex-col justify-center bg-neutral-950 px-6 sm:px-12"
      onClick={() => skipRef.current()}
    >
      <p
        ref={bylineRef}
        aria-hidden="true"
        className="intro-byline absolute top-8 left-6 text-xs font-semibold tracking-[0.3em] text-neutral-300 sm:left-12"
      >
        CREATED BY <span style={{ color: ACCENT }}>/</span> K P CHIRAG GUPTHA
      </p>
      <div
        ref={markRef}
        aria-hidden="true"
        className="mx-auto origin-top-left text-[clamp(3.5rem,19vw,13rem)] leading-[0.86] font-black tracking-tight uppercase"
      >
        {/* data-clip hides each line until it slides in; inline-block lines measure as their text width. */}
        <span data-clip className="block overflow-hidden pb-[0.04em]">
          <span data-line className="inline-block" style={{ color: ACCENT }}>
            Brief
          </span>
        </span>
        <span data-clip className="block overflow-hidden pb-[0.04em]">
          <span data-line className="inline-block text-neutral-100">
            Ready
          </span>
        </span>
      </div>
      <button
        ref={skipBtnRef}
        type="button"
        className="absolute right-6 bottom-6 rounded-md px-3 py-1.5 text-xs font-medium text-neutral-400 hover:text-neutral-100 sm:right-12"
        onClick={(e) => {
          e.stopPropagation();
          skipRef.current();
        }}
      >
        Skip intro
      </button>
    </div>
  );
}
