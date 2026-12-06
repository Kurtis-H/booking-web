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
