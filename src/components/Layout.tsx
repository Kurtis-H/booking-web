import { Suspense, useEffect, useRef } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router";
import { useAuth } from "../auth";
import { useFlags } from "../lib/flags";
import { focusPageHeading } from "../lib/page";
import { Loading } from "./Status";

export function Layout() {
  const { credential, signOut } = useAuth();
  const flags = useFlags();
  const { pathname } = useLocation();
  const main = useRef<HTMLElement>(null);
  const firstPath = useRef(pathname);

  // Focus the new page's heading after a navigation (not on the first load,
  // and not when only the query changes, such as a support lookup).
  useEffect(() => {
    if (pathname === firstPath.current || !main.current) return;
    firstPath.current = "";
    return focusPageHeading(main.current);
  }, [pathname]);
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      {import.meta.env.VITE_DEMO === "1" && (
        <p className="demo-banner">
          {import.meta.env.VITE_PREVIEW_PR ? (
            <strong>Preview of pull request #{import.meta.env.VITE_PREVIEW_PR}. </strong>
          ) : (
            <strong>Demo. </strong>
          )}
          Everything runs in your browser with sample data, and reloading starts over. Sign in as a
          buyer, or as support staff to try the support console.
        </p>
      )}
      <header className="site-header">
        <Link to="/" className="brand">
          <svg className="brand-mark" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M4 7a2 2 0 0 0 2-2h12a2 2 0 0 0 2 2v3a2 2 0 0 0 0 4v3a2 2 0 0 0-2 2H6a2 2 0 0 0-2-2v-3a2 2 0 0 0 0-4z" />
            <path d="M14 5v14" strokeDasharray="2 2" />
          </svg>
          {/* Hidden on the narrowest phones so the signed-in links fit; still the link's name. */}
          <span className="brand-name">Booking</span>
        </Link>
        <nav aria-label="Main">
          <NavLink to="/" end>
            Events
          </NavLink>
          {flags.shop && <NavLink to="/shop">Shop</NavLink>}
          {credential && <NavLink to="/orders">My orders</NavLink>}
          {credential ? (
            <button type="button" className="link-button" onClick={signOut}>
              Sign out
            </button>
          ) : (
            <NavLink to="/signin">Sign in</NavLink>
          )}
        </nav>
      </header>
      <main id="main" tabIndex={-1} ref={main}>
        {/* The support console loads on first visit (App.tsx). */}
        <Suspense fallback={<Loading />}>
          <Outlet />
        </Suspense>
      </main>
      <footer className="site-footer">
        <p>
          A demo ticketing app, built and tested as part of a QA portfolio. No real tickets are
          sold.
        </p>
        <p>
          Questions? <Link to="/help">Ask the help assistant</Link>
        </p>
        <p>
          <Link to="/support">Support console</Link> (for support staff)
        </p>
      </footer>
    </>
  );
}
