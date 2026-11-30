import { useMutation } from "@tanstack/react-query";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { api, type ChatReply } from "../api/client";
import { required, useAuth } from "../auth";
import { chatErrorMessage } from "../lib/errors";
import { oneLine } from "../lib/text";
import { usePageTitle } from "../lib/page";

export const MAX_MESSAGE = 500;
const SUGGESTIONS = [
  "How long can I hold seats?",
  "How do I get a refund?",
  "What's in my last order?",
];

type Turn = { id: number; from: "you" | "assistant"; text: string; reply?: ChatReply };

export function HelpPage() {
  usePageTitle("Help");
  const { credential } = useAuth();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const nextId = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  const end = useRef<HTMLLIElement>(null);

  const ask = useMutation({
    mutationFn: (message: string) => api.chat(message, required(credential)),
    onSuccess: (reply) => {
      setTurns((t) => [
        ...t,
        { id: nextId.current++, from: "assistant", text: reply.reply, reply },
      ]);
    },
  });

  // Braces matter: Chrome's scrollIntoView returns a value, and an effect may
  // only return a cleanup function. Returning it crashed the page.
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: "nearest" });
  }, [turns]);

  if (!credential) {
    return (
      <section className="intro">
        <h1>Help</h1>
        <p>
          <Link to="/signin?next=/help">Sign in</Link> to ask the support assistant about tickets,
          holds, refunds, payments or your orders.
        </p>
      </section>
    );
  }

  const send = (text: string) => {
    const message = oneLine(text);
    if (!message || ask.isPending) return;
    setTurns((t) => [...t, { id: nextId.current++, from: "you", text: message }]);
    setDraft("");
    ask.mutate(message);
    input.current?.focus();
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    send(draft);
  };

  return (
    <div className="help">
      <section className="intro">
        <h1>Help</h1>
        <p className="muted">
          Ask about tickets, holds, refunds, payments or your orders. The assistant answers from the
          help center and your own orders only. For anything else, contact support with your order
          reference.
        </p>
      </section>

      <div className="card chat">
        {turns.length === 0 ? (
          <div className="chat-empty">
            <p className="muted">Try one of these:</p>
            <ul className="chat-suggestions">
              {SUGGESTIONS.map((s) => (
                <li key={s}>
                  <button type="button" className="secondary" onClick={() => send(s)}>
                    {s}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="chat-log" role="log" aria-label="Conversation" aria-live="polite">
            <ol className="chat-list">
              {turns.map((turn) => (
                <li key={turn.id} className={`chat-turn chat-${turn.from}`}>
                  <span className="visually-hidden">
                    {turn.from === "you" ? "You said:" : "Assistant:"}
                  </span>
                  <p className="chat-text">{turn.text}</p>
                  {turn.reply && turn.reply.sources && turn.reply.sources.length > 0 && (
                    <p className="small muted chat-sources">
                      From the help center: {turn.reply.sources.map((s) => s.title).join(", ")}
                    </p>
                  )}
                </li>
              ))}
              {ask.isPending && (
                <li className="chat-turn chat-assistant muted" aria-label="The assistant is typing">
                  …
                </li>
              )}
              <li ref={end} aria-hidden="true" className="chat-end" />
            </ol>
          </div>
        )}

        {ask.isError && (
          <p role="alert" className="error chat-error">
            {chatErrorMessage(ask.error)}
          </p>
        )}

        <form className="chat-form" onSubmit={onSubmit}>
          <label htmlFor="chat-message" className="visually-hidden">
            Your question
          </label>
          <input
            id="chat-message"
            ref={input}
            value={draft}
            maxLength={MAX_MESSAGE}
            autoComplete="off"
            placeholder="Ask a question"
            onChange={(e) => setDraft(e.target.value)}
          />
          <button type="submit" className="primary" disabled={ask.isPending || !oneLine(draft)}>
            Send
          </button>
        </form>
      </div>
      <p className="small muted">
        The assistant never sees your card number or anyone else's orders. Check anything important
        on <Link to="/orders">My orders</Link>.
      </p>
    </div>
  );
}
