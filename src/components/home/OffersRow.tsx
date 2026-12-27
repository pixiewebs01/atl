"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

const BUTTON =
  "absolute top-[110px] sm:top-[125px] z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-secondary/15 bg-white text-secondary shadow-[0_8px_20px_-8px_rgba(18,26,43,0.35)] transition-colors hover:bg-secondary hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary aria-disabled:cursor-default aria-disabled:bg-white aria-disabled:text-secondary/30";

/**
 * A row of offer cards with a button on each side instead of a scrollbar. It can still be swiped.
 * The buttons only show when the cards don't all fit, and sit level with the middle of the photos.
 */
export default function OffersRow({ children }: { children: ReactNode }) {
  const row = useRef<HTMLUListElement>(null);
  const [can, setCan] = useState({ back: false, forward: false });

  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const measure = () => {
      const back = el.scrollLeft > 8;
      const forward = el.scrollLeft + el.clientWidth < el.scrollWidth - 8;
      setCan((now) => (now.back === back && now.forward === forward ? now : { back, forward }));
    };
    const resize = new ResizeObserver(measure); // also measures once at the start
    resize.observe(el);
    el.addEventListener("scroll", measure, { passive: true });
    return () => {
      resize.disconnect();
      el.removeEventListener("scroll", measure);
    };
  }, []);

  // Moves by as many whole cards as fit in the row.
  const move = (direction: 1 | -1) => {
    const el = row.current;
    const [first, second] = Array.from(el?.children ?? []) as HTMLElement[];
    if (!el || !second) return;
    const card = second.offsetLeft - first.offsetLeft;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: direction * card * Math.max(1, Math.floor(el.clientWidth / card)), behavior: still ? "auto" : "smooth" });
  };

  return (
    <div className="relative">
      <ul
        ref={row}
        className="-mx-1 flex snap-x scroll-px-1 gap-4 overflow-x-auto px-1 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {children}
      </ul>
      {(can.back || can.forward) && (
        <>
          <button
            type="button"
            aria-label="Previous offers"
            aria-disabled={!can.back}
            onClick={() => move(-1)}
            className={`${BUTTON} -left-2 lg:-left-5`}
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            aria-label="Next offers"
            aria-disabled={!can.forward}
            onClick={() => move(1)}
            className={`${BUTTON} -right-2 lg:-right-5`}
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </>
      )}
    </div>
  );
}
