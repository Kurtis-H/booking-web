import { useState } from "react";
import { Link } from "react-router";
import { db } from "../test/fakeApi";

/**
 * The demo has no real email: this shows what the in-browser API "sent" to
 * this address, so the sign-up link can be followed. Demo build only.
 */
export default function DemoInbox({ to }: { to: string }) {
  const [mail] = useState(() => db.mail.filter((m) => m.to === to.trim().toLowerCase()).at(-1));
  if (!mail) return null;
  return (
    <div className="demo">
      <p className="muted">
        <strong>Demo inbox.</strong> No real email is sent. This one arrived for {to}:
      </p>
      <p>
        <strong>{mail.subject}</strong>
      </p>
      {mail.token ? (
        <Link className="primary button" to={`/confirm-email#token=${mail.token}`}>
          Confirm your email
        </Link>
      ) : (
        <p className="muted">It says the email already has an account, and nothing changed.</p>
      )}
    </div>
  );
}
