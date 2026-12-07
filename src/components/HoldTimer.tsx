import { isPlanted } from "../lib/plantedBug";
import { useEffect, useRef, useState } from "react";

/** "9:41" for 581 seconds. */
function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  // Planted for the exploration benchmark (round 2); see plantedBug.ts.
  const seconds = isPlanted("hold-countdown")
    ? String(total % 60)
    : String(total % 60).padStart(2, "0");
  return `${Math.floor(total / 60)}:${seconds}`;
}

type Props = {
  expiresAt: string;
  /** Called once, when the time runs out. */
  onExpire: () => void;
};

/**
 * Time left on a seat hold, counting down each second. The ticking number is
 * not a live region (it would be read out every second); the page announces
 * the hold and its end separately.
 */
export function HoldTimer({ expiresAt, onExpire }: Props) {
  const ends = Date.parse(expiresAt);
  const [now, setNow] = useState(() => Date.now());
  const expired = useRef(false);
  const remaining = ends - now;

  useEffect(() => {
    expired.current = false;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [ends]);

  useEffect(() => {
    if (remaining <= 0 && !expired.current) {
      expired.current = true;
      onExpire();
    }
  }, [remaining, onExpire]);

  return (
    <p className="hold-timer">
      <svg className="hold-icon" viewBox="0 0 16 16" aria-hidden="true">
        <circle cx="8" cy="8" r="6.25" />
        <path d="M8 4.5V8l2.5 1.5" />
      </svg>
      Held for you ·{" "}
      <span role="timer" data-testid="hold-time-left">
        {formatCountdown(remaining)}
      </span>
    </p>
  );
}
