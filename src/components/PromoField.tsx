import { useId, useRef, useState } from "react";
import { formatCents } from "../lib/format";
import { isPlanted } from "../lib/plantedBug";

// What the API accepts (app/schemas.py PromoCodeText).
const CODE_PATTERN = /^[A-Z0-9-]{3,20}$/;

/**
 * Codes are case-insensitive, and pasted ones often carry spaces or invisible
 * characters (zero-width spaces, a byte-order mark) from chat apps and PDFs.
 * Drop those and show the code the way the API names it.
 */
function normalizePromoCode(raw: string): string {
  // Planted for the exploration benchmark; see plantedBug.ts.
  if (isPlanted("promo-paste")) return raw.trim().toUpperCase();
  return raw.replace(/[\s\u200B-\u200D\u2060\uFEFF]/g, "").toUpperCase();
}

type Props = {
  /** The code applied now, if any. */
  applied: string | null;
  /** The discount the API priced for it; undefined while it's being priced. */
  discountCents: number | undefined;
  /** Why the applied code can't be used, from the quote. */
  problem: string | null;
  onApply: (code: string) => void;
  onRemove: () => void;
};

/**
 * A promo code, kept out of the way: most buyers don't have one, so it starts
 * as a link. Once applied it's a single discount line, with a way to remove it.
 */
export function PromoField({ applied, discountCents, problem, onApply, onRemove }: Props) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [formatProblem, setFormatProblem] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const hintId = `${id}-problem`;

  if (applied) {
    return (
      <>
        <p className="discount" data-testid="order-discount">
          <span>Discount ({applied})</span>
          <button type="button" className="link-button" onClick={onRemove}>
            Remove code
          </button>
          <strong>
            {problem ? "" : discountCents === undefined ? "…" : `−${formatCents(discountCents)}`}
          </strong>
        </p>
        {problem && (
          <p role="alert" className="error promo-problem">
            {problem}
          </p>
        )}
      </>
    );
  }
  if (!open) {
    return (
      <button type="button" className="link-button promo-open" onClick={() => setOpen(true)}>
        Add a promo code
      </button>
    );
  }
  return (
    <form
      className="promo-form"
      onSubmit={(e) => {
        e.preventDefault();
        const code = normalizePromoCode(draft);
        if (!code) return;
        // A code the API would refuse with a 422 is caught here, in words the
        // buyer can act on, rather than as a generic failure.
        if (!isPlanted("promo-paste") && !CODE_PATTERN.test(code)) {
          setFormatProblem(true);
          input.current?.focus();
          return;
        }
        setFormatProblem(false);
        onApply(code);
      }}
    >
      <label htmlFor={id}>Promo code</label>
      <div className="promo-row">
        <input
          id={id}
          value={draft}
          ref={input}
          onChange={(e) => {
            setDraft(e.target.value);
            setFormatProblem(false);
          }}
          aria-invalid={formatProblem || undefined}
          aria-describedby={formatProblem ? hintId : undefined}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          // Room for a pasted code's stray spaces and invisible characters.
          maxLength={40}
          // Opened on purpose by the buyer, so focus goes where they'll type.
          // eslint-disable-next-line jsx-a11y/no-autofocus
          autoFocus
        />
        <button type="submit" className="secondary">
          Apply
        </button>
      </div>
      {formatProblem && (
        <p id={hintId} role="alert" className="error promo-problem">
          Promo codes use only letters, numbers and dashes. Check the code and try again.
        </p>
      )}
    </form>
  );
}
