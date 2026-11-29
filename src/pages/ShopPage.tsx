import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { api, ApiError, type Basket } from "../api/client";
import { required, useAuth } from "../auth";
import { ProductList } from "../components/ProductList";
import { PromoField } from "../components/PromoField";
import { LoadError, Loading } from "../components/Status";
import {
  buyLabel,
  itemCount,
  productLines,
  productsCents,
  setQuantity,
  type Quantities,
} from "../lib/basket";
import { orderErrorMessage } from "../lib/errors";
import { formatCents, pluralize } from "../lib/format";
import { usePageTitle } from "../lib/page";
import { useFlags } from "../lib/flags";

/** Merch, bought on its own: no seats needed. */
export function ShopPage() {
  usePageTitle("Shop");
  const { credential } = useAuth();
  const flags = useFlags();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const merch = useQuery({
    queryKey: ["merch"],
    queryFn: ({ signal }) => api.merch(signal),
    enabled: flags.shop,
  });
  const [quantities, setQuantities] = useState<Quantities>(new Map());
  const [promoCode, setPromoCode] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // A code applied before promo codes were switched off drops out of the basket.
  const code = flags.promo_codes ? promoCode : null;
  const basket: Basket = { seatIds: [], products: productLines(quantities), promoCode: code };
  const items = itemCount(quantities);
  const quote = useQuery({
    queryKey: ["quote", credential, basket],
    queryFn: ({ signal }) => api.quote(basket, required(credential), signal),
    enabled: Boolean(credential && code && items > 0),
    retry: false,
  });

  const order = useMutation({
    mutationFn: (bought: Basket) => api.createOrder(bought, required(credential)),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({ queryKey: ["orders"] });
      void queryClient.invalidateQueries({ queryKey: ["merch"] });
      navigate(`/orders/${created.id}`, { state: { justBought: true } });
    },
    onError: (error) => {
      // A feature was switched off since the page loaded: show the page as it now is.
      if (error instanceof ApiError && error.status === 403) {
        void queryClient.invalidateQueries({ queryKey: ["flags"] });
      }
      setNotice(orderErrorMessage(error));
      void queryClient.invalidateQueries({ queryKey: ["merch"] });
    },
  });

  if (!flags.shop) {
    return (
      <>
        <h1>Shop</h1>
        <p className="muted page-intro">Merch is switched off for now.</p>
        <section className="card add-ons" aria-labelledby="closed-heading">
          <h2 id="closed-heading">The shop is closed right now</h2>
          <p>
            Tickets are still on sale: <Link to="/">see events</Link>.
          </p>
        </section>
      </>
    );
  }
  if (merch.isPending) return <Loading label="Loading the shop…" />;
  if (merch.isError) return <LoadError error={merch.error} />;

  const products = merch.data;
  const subtotal = productsCents(products, quantities);
  const total = quote.data?.total_cents ?? subtotal;
  const promoProblem = quote.error ? orderErrorMessage(quote.error) : null;

  return (
    <>
      <h1>Shop</h1>
      <p className="muted page-intro">Take something home from the season. No ticket needed.</p>
      <div className="event-layout">
        <section className="card add-ons" aria-labelledby="merch-heading">
          <h2 id="merch-heading">Merch</h2>
          <ProductList
            products={products}
            quantities={quantities}
            label="Merch"
            onChange={(product, quantity) => {
              setNotice(null);
              setQuantities((current) => setQuantity(current, product, quantity));
            }}
          />
        </section>

        <aside
          className="card summary"
          aria-labelledby="basket-heading"
          data-testid="order-summary"
        >
          <h2 id="basket-heading">Your order</h2>
          {items === 0 ? (
            <p className="muted">Nothing added yet.</p>
          ) : (
            <ul>
              {products
                .filter((p) => quantities.has(p.id))
                .map((p) => (
                  <li key={p.id}>
                    {p.name} × {quantities.get(p.id)} ·{" "}
                    {formatCents(p.price_cents * (quantities.get(p.id) ?? 0))}
                  </li>
                ))}
            </ul>
          )}
          {credential && items > 0 && flags.promo_codes && (
            <PromoField
              applied={promoCode}
              onApply={setPromoCode}
              onRemove={() => setPromoCode(null)}
              problem={promoProblem}
              discountCents={quote.data?.discount_cents}
            />
          )}
          <p className="total">
            Total: <strong data-testid="order-total">{formatCents(total)}</strong>
          </p>
          {notice && (
            <p role="alert" className="error">
              {notice}
            </p>
          )}
          {credential ? (
            <button
              type="button"
              className="primary"
              disabled={items === 0 || order.isPending || Boolean(promoProblem)}
              onClick={() => order.mutate(basket)}
            >
              {order.isPending
                ? "Placing order…"
                : items === 0
                  ? "Add something to buy"
                  : buyLabel(0, items, pluralize)}
            </button>
          ) : (
            <Link className="button primary" to="/signin?next=/shop">
              Sign in to buy
            </Link>
          )}
        </aside>
      </div>
    </>
  );
}
