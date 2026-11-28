import { useId, useState } from "react";
import { formatCents } from "../lib/format";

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
  const id = useId();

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
        // Codes are case-insensitive; show them the way the API names them.
        const code = draft.trim().toUpperCase();
        if (code) onApply(code);
      }}
    >
      <label htmlFor={id}>Promo code</label>
      <div className="promo-row">
        <input
          id={id}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          maxLength={20}
          // Opened on purpose by the buyer, so focus goes where they'll type.
          // eslint-disable-next-line jsx-a11y/no-autofocus
          autoFocus
        />
        <button type="submit" className="secondary">
          Apply
        </button>
      </div>
    </form>
  );
}
