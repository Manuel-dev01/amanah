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
    let gone = false;
    import("./story").then(
      ({ runStory }) => {
        if (gone || !root.current || !canvas.current) return;
        const captions = [...root.current.querySelectorAll<HTMLElement>("[data-caption]")];
        stop = runStory({ root: root.current, canvas: canvas.current, captions });
      },
      (error) => console.warn("[story]", error),
    );
    return () => {
      gone = true;
      stop?.();
    };
  }, []);

  return (
    <div ref={root} className="story relative -mt-16 h-[600svh]">
      <div className="sticky top-0 h-svh [overflow:clip] overflow-hidden">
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
