import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { db, setFlag } from "../test/fakeApi";
import { renderApp } from "../test/render";
import { server } from "../test/setup";

const VISA = "4242 4242 4242 4242";

/** Every request body the app sends, to check where the card goes. */
function recordBodies(): string[] {
  const bodies: string[] = [];
  server.events.on("request:start", ({ request }) => {
    void request
      .clone()
      .text()
      .then((text) => bodies.push(`${request.method} ${new URL(request.url).pathname} ${text}`));
  });
  return bodies;
}

type User = ReturnType<typeof renderApp>["user"];

async function fillCard(user: User, number = VISA, expiry = "12/30", cvc = "123") {
  await user.type(screen.getByLabelText("Card number"), number);
  await user.type(screen.getByLabelText("Expiry (MM/YY)"), expiry);
  await user.type(screen.getByLabelText("Security code"), cvc);
}

async function pickSeat(user: User) {
  await user.click(await screen.findByRole("button", { name: /^Seat R1-1,/ }));
}

describe("card checkout off (as the API starts)", () => {
  it("asks for no card, and orders go through as before", async () => {
    const { user } = renderApp("/events/1", { apiKey: "key-user-1" });
    await pickSeat(user);
    expect(screen.queryByLabelText("Card number")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Buy 1 seat" }));
    await screen.findByRole("heading", { level: 1, name: "Order #1" });
    expect(screen.queryByTestId("order-payment")).not.toBeInTheDocument();
  });
});

describe("card checkout on", () => {
  beforeEach(() => setFlag("card_checkout", true));

  it("asks a signed-out visitor to sign in, not for a card", async () => {
    const { user } = renderApp("/events/1");
    await pickSeat(user);
    expect(screen.queryByLabelText("Card number")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in to buy" })).toBeInTheDocument();
  });

  it("waits for the card, then pays for the seats with it", async () => {
    const { user } = renderApp("/events/1", { apiKey: "key-user-1" });
    await pickSeat(user);
    const buy = screen.getByRole("button", { name: "Buy 1 seat" });
    expect(buy).toBeDisabled();
    expect(screen.getByTestId("card-needed")).toHaveTextContent(
      "Fill in your card details to buy.",
    );
    // Tickets aren't shipped: no address.
    expect(screen.queryByLabelText("Street address")).not.toBeInTheDocument();
    expect(screen.getByText(/Test cards only: use 4242 4242 4242 4242/)).toBeInTheDocument();

    await fillCard(user);
    expect(buy).toBeEnabled();
    await user.click(buy);
    await screen.findByRole("heading", { level: 1, name: "Order #1" });
    expect(screen.getByTestId("order-payment")).toHaveTextContent("Visa ending 4242");
    expect(screen.queryByTestId("order-shipping")).not.toBeInTheDocument();
    expect(db.orders[0]?.payment).toEqual({ brand: "visa", last4: "4242" });
  });

  it("takes the expiry as MM/YY or MM/YYYY, and spaces in the number", async () => {
    const { user } = renderApp("/events/1", { apiKey: "key-user-1" });
    await pickSeat(user);
    await fillCard(user, "5555-5555-5555-4444", "1/2031", "321");
    await user.click(screen.getByRole("button", { name: "Buy 1 seat" }));
    expect(await screen.findByTestId("order-payment")).toHaveTextContent("Mastercard ending 4444");
  });

  it.each([
    ["4000 0000 0000 0002", "Your card was declined. Try another card."],
    ["4000 0000 0000 9995", "Your card has insufficient funds. Try another card."],
    ["4000 0000 0000 0119", "The payment service had a problem and you were not charged."],
    ["4111 1111 1111 1111", "This demo only takes test cards"],
  ])("says why %s can't be used, and keeps the seat chosen", async (number, says) => {
    const { user } = renderApp("/events/1", { apiKey: "key-user-1" });
    await pickSeat(user);
    await fillCard(user, number);
    await user.click(screen.getByRole("button", { name: "Buy 1 seat" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(says);
    expect(alert).not.toHaveTextContent(number.replace(/ /g, ""));
    expect(db.orders).toHaveLength(0);
    // Still chosen: change the card and buy.
    expect(screen.getByRole("button", { name: "Buy 1 seat" })).toBeEnabled();
  });

  it("stops checking cards after too many are refused", async () => {
    const { user } = renderApp("/events/1", { apiKey: "key-user-1" });
    await pickSeat(user);
    await fillCard(user, "4000 0000 0000 0002");
    for (let i = 0; i < 5; i++) {
      await user.click(screen.getByRole("button", { name: "Buy 1 seat" }));
      await screen.findByText("Your card was declined. Try another card.");
    }
    // Even a good card is refused now, so a list of numbers can't be checked.
    const number = screen.getByLabelText("Card number");
    await user.clear(number);
    await user.type(number, VISA);
    await user.click(screen.getByRole("button", { name: "Buy 1 seat" }));
    expect(
      await screen.findByText(
        "Too many cards were refused. Please wait 15 minutes before trying again.",
      ),
    ).toBeInTheDocument();
  });

  it("ships merch to the address given", async () => {
    const { user } = renderApp("/shop", { apiKey: "key-user-1" });
    await user.click(await screen.findByRole("button", { name: "One more Tour T-shirt" }));
    await fillCard(user);
    const buy = screen.getByRole("button", { name: "Buy 1 item" });
    expect(buy).toBeDisabled(); // no address yet
    await user.type(screen.getByLabelText("Full name"), "Ada Lovelace");
    await user.type(screen.getByLabelText("Street address"), "1 Main St");
    await user.type(screen.getByLabelText("Apartment, suite (optional)"), "Apt 2");
    await user.type(screen.getByLabelText("City"), "Eagle Mountain");
    await user.selectOptions(screen.getByLabelText("State"), "UT");
    await user.type(screen.getByLabelText("ZIP code"), "84005");
    expect(buy).toBeEnabled();
    await user.click(buy);

    const shipping = await screen.findByTestId("order-shipping");
    expect(shipping).toHaveTextContent("Ada Lovelace1 Main StApt 2Eagle Mountain, UT 84005");
    expect(screen.getByTestId("order-payment")).toHaveTextContent("Visa ending 4242");
  });

  it("asks for a ZIP code the API will take before letting you buy", async () => {
    const { user } = renderApp("/shop", { apiKey: "key-user-1" });
    await user.click(await screen.findByRole("button", { name: "One more Tour T-shirt" }));
    await fillCard(user);
    await user.type(screen.getByLabelText("Full name"), "Ada Lovelace");
    await user.type(screen.getByLabelText("Street address"), "1 Main St");
    await user.type(screen.getByLabelText("City"), "Eagle Mountain");
    await user.selectOptions(screen.getByLabelText("State"), "UT");
    await user.type(screen.getByLabelText("ZIP code"), "8400");
    expect(screen.getByRole("button", { name: "Buy 1 item" })).toBeDisabled();
  });

  it("sends the card with the order only: not with a quote, and never stored", async () => {
    const bodies = recordBodies();
    const { user } = renderApp("/events/1", { apiKey: "key-user-1" });
    await pickSeat(user);
    await fillCard(user);
    // A promo code makes the page ask for a quote while the card is filled in.
    await user.click(screen.getByRole("button", { name: "Add a promo code" }));
    await user.type(screen.getByLabelText("Promo code"), "welcome10");
    await user.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(screen.getByTestId("order-total")).toHaveTextContent("$22.50"));
    await user.click(screen.getByRole("button", { name: "Buy 1 seat" }));
    await screen.findByRole("heading", { level: 1, name: "Order #1" });

    const withCard = bodies.filter((b) => b.includes("4242424242424242"));
    expect(withCard).toHaveLength(1);
    expect(withCard[0]).toMatch(/^POST \/api\/orders /);
    expect(bodies.some((b) => b.startsWith("POST /api/quote"))).toBe(true);
    const stored = JSON.stringify({ ...sessionStorage }) + JSON.stringify({ ...localStorage });
    expect(stored).not.toContain("4242");
  });

  it("labels every field for autofill and screen readers", async () => {
    const { user } = renderApp("/shop", { apiKey: "key-user-1" });
    await user.click(await screen.findByRole("button", { name: "One more Tour T-shirt" }));
    const card = screen.getByRole("group", { name: "Pay by card" });
    expect(within(card).getByLabelText("Card number")).toHaveAttribute("autocomplete", "cc-number");
    expect(within(card).getByLabelText("Expiry (MM/YY)")).toHaveAttribute("autocomplete", "cc-exp");
    expect(within(card).getByLabelText("Security code")).toHaveAttribute("autocomplete", "cc-csc");
    const ship = screen.getByRole("group", { name: "Ship merch to" });
    expect(within(ship).getByLabelText("ZIP code")).toHaveAttribute(
      "autocomplete",
      "shipping postal-code",
    );
  });

  describe("the fields tidy what's typed and say what's wrong", () => {
    async function openCard(user: User) {
      await pickSeat(user);
      return {
        number: screen.getByLabelText("Card number"),
        expiry: screen.getByLabelText("Expiry (MM/YY)"),
        cvc: screen.getByLabelText("Security code"),
      };
    }

    it("groups the card number in fours and drops anything but digits", async () => {
      const { user } = renderApp("/events/1", { apiKey: "key-user-1" });
      const { number } = await openCard(user);
      await user.type(number, "4242abcd4242-4242 4242");
      expect(number).toHaveValue("4242 4242 4242 4242");
    });

    it("adds the slash to the expiry and keeps only digits", async () => {
      const { user } = renderApp("/events/1", { apiKey: "key-user-1" });
      const { expiry, cvc } = await openCard(user);
      await user.type(expiry, "12x30");
      expect(expiry).toHaveValue("12/30");
      await user.clear(expiry);
      await user.type(expiry, "1/2031");
      expect(expiry).toHaveValue("01/2031");
      await user.type(cvc, "1a2b3");
      expect(cvc).toHaveValue("123");
    });

    it("says nothing while you type, then names the problem when you leave a field", async () => {
      const { user } = renderApp("/events/1", { apiKey: "key-user-1" });
      const { number } = await openCard(user);
      await user.type(number, "4242");
      expect(number).not.toHaveAttribute("aria-invalid", "true");
      expect(screen.queryByText("Enter the full card number.")).not.toBeInTheDocument();
      await user.tab();
      expect(number).toHaveAttribute("aria-invalid", "true");
      expect(number).toHaveAccessibleDescription(/Enter the full card number\./);
      // Fixing it clears the message.
      await user.click(number);
      await user.type(number, " 4242 4242 4242");
      await user.tab();
      expect(number).not.toHaveAttribute("aria-invalid", "true");
      expect(screen.queryByText("Enter the full card number.")).not.toBeInTheDocument();
    });

    it.each([
      ["Card number", "4242 4242 4242 4241", "That card number isn't valid. Check the digits."],
      ["Expiry (MM/YY)", "13/30", "Enter a month from 01 to 12."],
      ["Expiry (MM/YY)", "01/20", "This card has expired."],
      ["Expiry (MM/YY)", "1", "Enter the expiry as MM/YY."],
      ["Security code", "12", "Enter the 3 or 4 digit security code."],
    ])("%s %s: says %s, and won't buy", async (label, typed, says) => {
      const { user } = renderApp("/events/1", { apiKey: "key-user-1" });
      await pickSeat(user);
      await fillCard(user);
      const field = screen.getByLabelText(label);
      await user.clear(field);
      await user.type(field, typed);
      await user.tab();
      expect(field).toHaveAttribute("aria-invalid", "true");
      expect(field).toHaveAccessibleDescription(says);
      expect(screen.getByRole("button", { name: "Buy 1 seat" })).toBeDisabled();
      expect(db.orders).toHaveLength(0);
    });

    it("says what's wrong with the ZIP code", async () => {
      const { user } = renderApp("/shop", { apiKey: "key-user-1" });
      await user.click(await screen.findByRole("button", { name: "One more Tour T-shirt" }));
      const zip = screen.getByLabelText("ZIP code");
      await user.type(zip, "8400");
      await user.tab();
      expect(zip).toHaveAttribute("aria-invalid", "true");
      expect(zip).toHaveAccessibleDescription("Enter a 5-digit ZIP code.");
    });
  });
});
