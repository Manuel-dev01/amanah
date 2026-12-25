"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Holds the words still while the page scrolls past, and loads the drawing
 * once the page is up. The words are on the page either way.
 */
export function StoryStage({ picture, children }: { picture: string; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    // Inside Pi the landing page is hidden and about to be replaced.
    if (document.documentElement.classList.contains("in-pi")) return;
    let stop: (() => void) | undefined;
    let unwatch: (() => void) | undefined;
    let gone = false;
    import("./story").then(
      ({ runStory }) => {
        if (gone || !root.current || !canvas.current) return;
        const captions = [...root.current.querySelectorAll<HTMLElement>("[data-caption]")];
        const stage = root.current;
        const picture = canvas.current;
        // Big text or a very short window: the words don't fit on one screen, so
        // they go one below the other instead, without the moving picture.
        const fit = () => {
          stage.classList.remove("story-plain");
          const fits = captions.every((one) => one.scrollHeight <= one.clientHeight + 1);
          stage.classList.toggle("story-plain", !fits);
          if (fits) stop ??= runStory({ root: stage, canvas: picture, captions });
          else {
            stop?.();
            stop = undefined;
          }
        };
        fit();
        window.addEventListener("resize", fit);
        unwatch = () => window.removeEventListener("resize", fit);
      },
      (error) => console.warn("[story]", error),
    );
    return () => {
      gone = true;
      unwatch?.();
      stop?.();
    };
  }, []);

  return (
    <div ref={root} className="story relative -mt-16 h-[600svh]">
      <div className="sticky top-0 h-svh">
        <canvas
          ref={canvas}
          role="img"
          aria-label={picture}
          className="absolute inset-0 block size-full"
        />
        {children}
      </div>
    </div>
  );
}
