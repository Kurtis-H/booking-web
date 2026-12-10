import type { ReactNode } from "react";
import { Link, useLocation } from "react-router";
import { ApiError } from "../api/client";
import { loadErrorMessage } from "../lib/errors";
import { isPlanted } from "../lib/plantedBug";

export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <p role="status" className="muted">
      {label}
    </p>
  );
}

/**
 * An address that names no event or order: say so in a heading, and give a
 * way on from the page, not just one line of red text.
 */
export function NotThere({
  title,
  children,
  back,
}: {
  title: string;
  children: ReactNode;
  back: { to: string; label: string };
}) {
  return (
    <div className="not-there">
      <h1>{title}</h1>
      <p role="alert" className="error">
        {children}
      </p>
      <p>
        <Link to={back.to}>{back.label}</Link>
      </p>
    </div>
  );
}

/** True when the API said the thing asked for doesn't exist. */
export const isNotFound = (error: unknown) => error instanceof ApiError && error.status === 404;

export function LoadError({ error }: { error: unknown }) {
  const location = useLocation();
  // The key was revoked or mistyped: refreshing can never fix that, so offer
  // the way back in, to the page they were on.
  // The unknown-key check is skipped when planted; see plantedBug.ts.
  if (error instanceof ApiError && error.status === 401 && !isPlanted("unknown-key")) {
    const next = encodeURIComponent(location.pathname + location.search);
    return (
      <p role="alert" className="error">
        Your session has ended. Please <Link to={`/signin?next=${next}`}>sign in again</Link>.
      </p>
    );
  }
  return (
    <p role="alert" className="error">
      {loadErrorMessage(error)}
    </p>
  );
}
