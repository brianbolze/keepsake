"use client";

import { useEffect, useState } from "react";
import { ArrowUp } from "lucide-react";

// How far down the page the reader must be before the way back is worth offering.
const DEPTH = 900;
// How far a scroll must travel against its last direction before it counts as a change of mind.
const TRAVEL = 48;

// True while the reader, well down the page, is scrolling back up.
function useScrollingBackUp() {
  const [backUp, setBackUp] = useState(false);
  useEffect(() => {
    // The lowest point of the current descent; while heading up it trails TRAVEL below the reader.
    let mark = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (y >= mark) {
        mark = y;
        setBackUp(false);
      } else if (mark - y > TRAVEL) {
        mark = y + TRAVEL;
        setBackUp(y > DEPTH);
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return backUp;
}

// A pill at the top of the column that takes the reader back to the start of the library.
// It appears on the way back up, when going to the top is likely what they want.
export function BackToTop() {
  const shown = useScrollingBackUp();
  return (
    <div className="back-to-top" data-shown={shown || undefined}>
      <button
        type="button"
        inert={!shown}
        onClick={(event) => {
          event.currentTarget.blur();
          window.scrollTo({
            top: 0,
            behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
              ? "auto"
              : "smooth",
          });
        }}
      >
        <ArrowUp size={14} aria-hidden />
        Back to top
      </button>
    </div>
  );
}
