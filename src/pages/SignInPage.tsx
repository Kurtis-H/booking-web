import { lazy, Suspense, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { useAuth } from "../auth";
import { usePageTitle } from "../lib/page";

// The demo build's stand-in for an inbox; other builds leave it out entirely.
const DemoInbox = import.meta.env.VITE_DEMO === "1" ? lazy(() => import("../demo/Inbox")) : null;

/** The real API's seed data uses this password for every demo account. */
const DEMO_PASSWORD = "booking-demo-password";
const DEMO_EMAIL = "user1@example.test";
const SUPPORT_DEMO_EMAIL = "support@example.test";
const MIN_PASSWORD = 12;

/** Only follow redirects to paths inside this app. */
export function safeNext(next: string | null): string {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

/** Runs a sign-in, shows its error, then goes where the visitor was headed. */
function useAttempt(fallback = "/") {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const attempt = async (action: () => Promise<void>, to?: string) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      navigate(to ?? safeNext(params.get("next") ?? fallback), { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sign-in failed.");
    } finally {
      setBusy(false);
    }
  };
  return { error, busy, attempt, next: params.get("next") };
}

/** The email field, the same on sign-in and sign-up. */
function EmailField({
  value,
  onChange,
  invalid,
}: {
  value: string;
  onChange: (email: string) => void;
  invalid: boolean;
}) {
  return (
    <Field id="email" label="Email" invalid={invalid}>
      {(describedBy) => (
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          inputMode="email"
          spellCheck={false}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
        />
      )}
    </Field>
  );
}

function Field({
  id,
  label,
  hint,
  invalid,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  invalid: boolean;
  children: (describedBy: string | undefined) => ReactNode;
}) {
  const describedBy =
    [hint ? `${id}-hint` : null, invalid ? "auth-error" : null].filter(Boolean).join(" ") ||
    undefined;
  return (
    <>
      <label htmlFor={id}>{label}</label>
      {hint && (
        <p id={`${id}-hint`} className="hint">
          {hint}
        </p>
      )}
      {children(describedBy)}
    </>
  );
}

function ErrorText({ error }: { error: string | null }) {
  return error ? (
    <p id="auth-error" role="alert" className="error">
      {error}
    </p>
  ) : null;
}

export function SignInPage() {
  usePageTitle("Sign in");
  const { signIn, signInWithKey, notice } = useAuth();
  const { error, busy, attempt, next } = useAttempt();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [key, setKey] = useState("");
  const invalid = error !== null;

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void attempt(() => signIn(email, password));
  };

  return (
    <section className="signin">
      <div className="card signin-card">
        <h1>Sign in</h1>
        {notice ? (
          <p className="notice" role="status">
            {notice}
          </p>
        ) : (
          <p className="muted">Sign in to buy seats and see your orders.</p>
        )}
        <form onSubmit={onSubmit} className="form" noValidate>
          <EmailField value={email} onChange={setEmail} invalid={invalid} />
          <Field id="password" label="Password" invalid={invalid}>
            {(describedBy) => (
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-invalid={invalid || undefined}
                aria-describedby={describedBy}
              />
            )}
          </Field>
          <ErrorText error={error} />
          <button type="submit" className="primary" disabled={busy}>
            {busy ? "Signing in…" : "Sign in"}
          </button>
        </form>
        <p className="muted">
          New here?{" "}
          <Link to={next ? `/signup?next=${encodeURIComponent(next)}` : "/signup"}>
            Create an account
          </Link>
        </p>
        <div className="demo">
          <p className="muted">This is a demo of the booking API. Sign in as a test buyer:</p>
          <button
            type="button"
            className="secondary"
            onClick={() => void attempt(() => signIn(DEMO_EMAIL, DEMO_PASSWORD))}
          >
            use the demo account
          </button>
          {import.meta.env.VITE_DEMO === "1" && (
            <button
              type="button"
              className="secondary"
              onClick={() =>
                void attempt(() => signIn(SUPPORT_DEMO_EMAIL, DEMO_PASSWORD), "/support")
              }
            >
              use the support account
            </button>
          )}
          <details className="api-key">
            <summary>Use an API key instead (for testers)</summary>
            <form
              className="form"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                void attempt(() => signInWithKey(key));
              }}
            >
              <label htmlFor="api-key">API key</label>
              <input
                id="api-key"
                name="api-key"
                type="password"
                autoComplete="off"
                value={key}
                onChange={(e) => setKey(e.target.value)}
              />
              <button type="submit" className="secondary" disabled={busy}>
                Sign in with the key
              </button>
            </form>
          </details>
        </div>
      </div>
    </section>
  );
}

export function SignUpPage() {
  const { signUp } = useAuth();
  const [params] = useSearchParams();
  const next = params.get("next");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const invalid = error !== null;
  usePageTitle(sent ? "Check your email" : "Create an account");

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signUp(name, email, password);
      setSent(email.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-up failed.");
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    // The same screen whether or not the email already has an account: the
    // inbox says which (pentest BP-13).
    return (
      <section className="signin">
        <div className="card signin-card">
          <h1>Check your email</h1>
          <p role="status">
            We sent an email to <strong>{sent}</strong>. Open the link in it to finish signing up.
          </p>
          {DemoInbox && (
            <Suspense fallback={null}>
              <DemoInbox to={sent} />
            </Suspense>
          )}
          <p className="muted">
            No email? Check your spam folder, or{" "}
            <button type="button" className="link-button" onClick={() => setSent(null)}>
              try again
            </button>
            .
          </p>
          <p className="muted">
            Have an account?{" "}
            <Link to={next ? `/signin?next=${encodeURIComponent(next)}` : "/signin"}>Sign in</Link>
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="signin">
      <div className="card signin-card">
        <h1>Create an account</h1>
        <form onSubmit={(e) => void onSubmit(e)} className="form" noValidate>
          <Field id="name" label="Name" invalid={invalid}>
            {(describedBy) => (
              <input
                id="name"
                name="name"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                aria-invalid={invalid || undefined}
                aria-describedby={describedBy}
              />
            )}
          </Field>
          <EmailField value={email} onChange={setEmail} invalid={invalid} />
          <Field
            id="new-password"
            label="Password"
            hint={`At least ${MIN_PASSWORD} characters. A short phrase is easy to remember.`}
            invalid={invalid}
          >
            {(describedBy) => (
              <input
                id="new-password"
                name="new-password"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-invalid={invalid || undefined}
                aria-describedby={describedBy}
              />
            )}
          </Field>
          <ErrorText error={error} />
          <button type="submit" className="primary" disabled={busy}>
            {busy ? "Sending…" : "Create account"}
          </button>
        </form>
        <p className="muted">
          Have an account?{" "}
          <Link to={next ? `/signin?next=${encodeURIComponent(next)}` : "/signin"}>Sign in</Link>
        </p>
      </div>
    </section>
  );
}

/** The page the sign-up email links to: /confirm-email#token=... */
export function ConfirmEmailPage() {
  usePageTitle("Confirm your email");
  const { confirmSignUp } = useAuth();
  const navigate = useNavigate();
  const { hash, pathname } = useLocation();
  // Read once: the address loses it below. In the fragment, so it's never sent
  // to a server or written to its logs.
  const [token] = useState(() => new URLSearchParams(hash.slice(1)).get("token") ?? "");
  const [failure, setFailure] = useState<string | null>(null);
  const error = token
    ? failure
    : "This link is missing its code. Open the link from the email again.";
  const tried = useRef(false);

  useEffect(() => {
    // Once, even in React's development double-run: a token works once.
    if (tried.current || !token) return;
    tried.current = true;
    // Keep the token out of the history and any address the person shares.
    navigate(pathname, { replace: true });
    confirmSignUp(token)
      .then(() => navigate("/", { replace: true }))
      .catch((e: unknown) => setFailure(e instanceof Error ? e.message : "Sign-up failed."));
  }, [confirmSignUp, navigate, token, pathname]);

  return (
    <section className="signin">
      <div className="card signin-card">
        <h1>Confirm your email</h1>
        {error ? (
          <>
            <ErrorText error={error} />
            <p className="muted">
              <Link to="/signup">Sign up again</Link> or <Link to="/signin">sign in</Link>.
            </p>
          </>
        ) : (
          <p role="status">Finishing your sign-up…</p>
        )}
      </div>
    </section>
  );
}
