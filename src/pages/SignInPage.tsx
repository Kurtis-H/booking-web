import { useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useAuth } from "../auth";
import { usePageTitle } from "../lib/page";

/** The real API's seed data uses this password for every demo account. */
export const DEMO_PASSWORD = "booking-demo-password";
export const DEMO_EMAIL = "user1@example.test";
export const SUPPORT_DEMO_EMAIL = "support@example.test";
export const MIN_PASSWORD = 12;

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
          <Field id="email" label="Email" invalid={invalid}>
            {(describedBy) => (
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="username"
                inputMode="email"
                spellCheck={false}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-invalid={invalid || undefined}
                aria-describedby={describedBy}
              />
            )}
          </Field>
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
  usePageTitle("Create an account");
  const { signUp } = useAuth();
  const { error, busy, attempt, next } = useAttempt();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const invalid = error !== null;

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void attempt(() => signUp(name, email, password));
  };

  return (
    <section className="signin">
      <div className="card signin-card">
        <h1>Create an account</h1>
        <form onSubmit={onSubmit} className="form" noValidate>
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
          <Field id="email" label="Email" invalid={invalid}>
            {(describedBy) => (
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="username"
                inputMode="email"
                spellCheck={false}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-invalid={invalid || undefined}
                aria-describedby={describedBy}
              />
            )}
          </Field>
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
            {busy ? "Creating your account…" : "Create account"}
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
