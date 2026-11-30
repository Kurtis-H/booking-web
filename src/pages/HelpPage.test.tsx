import { screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { api } from "../api/client";
import { oneLine } from "../lib/text";
import { NOT_YOURS } from "../test/fakeChat";
import { renderApp } from "../test/render";
import { server } from "../test/setup";

const BUYER = { apiKey: "key-user-1" };

async function ask(user: ReturnType<typeof renderApp>["user"], question: string) {
  await user.type(await screen.findByLabelText("Your question"), question);
  await user.click(screen.getByRole("button", { name: "Send" }));
}

const log = () => screen.findByRole("log", { name: "Conversation" });

describe("Help chat", () => {
  it("asks a signed-out visitor to sign in", async () => {
    renderApp("/help");
    expect(await screen.findByRole("heading", { name: "Help" })).toBeInTheDocument();
    const main = screen.getByRole("main");
    expect(within(main).getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/signin?next=/help",
    );
    expect(screen.queryByLabelText("Your question")).not.toBeInTheDocument();
  });

  it("answers from the help center and names the article", async () => {
    const { user } = renderApp("/help", BUYER);
    await ask(user, "How long can I hold seats?");
    const conversation = await log();
    expect(within(conversation).getByText("How long can I hold seats?")).toBeInTheDocument();
    expect(await within(conversation).findByText(/hold seats for 10 minutes/)).toBeInTheDocument();
    expect(
      within(conversation).getByText(/^From the help center: Holding seats/),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Your question")).toHaveValue("");
  });

  it("starts from a suggested question", async () => {
    const { user } = renderApp("/help", BUYER);
    await user.click(await screen.findByRole("button", { name: "How do I get a refund?" }));
    expect(await within(await log()).findByText(/24 hours before/)).toBeInTheDocument();
  });

  it("knows your own orders but not anyone else's", async () => {
    const mine = await api.createOrder([1, 2], BUYER);
    const theirs = await api.createOrder([5], { apiKey: "key-user-2" });
    const { user } = renderApp("/help", BUYER);

    await ask(user, `What's in ${mine.reference}?`);
    expect(
      await within(await log()).findByText(new RegExp(`Order ${mine.reference}: 2 seats`)),
    ).toBeInTheDocument();

    await ask(user, `What's in ${theirs.reference}?`);
    expect(await screen.findByText(NOT_YOURS)).toBeInTheDocument();
    expect(screen.queryByText(new RegExp(`Order ${theirs.reference}`))).not.toBeInTheDocument();
  });

  it("won't send an empty question", async () => {
    const { user } = renderApp("/help", BUYER);
    await user.type(await screen.findByLabelText("Your question"), "   ");
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
  });

  it("limits a question to 500 characters", async () => {
    renderApp("/help", BUYER);
    expect(await screen.findByLabelText("Your question")).toHaveAttribute("maxLength", "500");
  });

  it.each([
    [429, { "Retry-After": "30" }, "Please wait 30 seconds"],
    [503, {}, "isn't available right now"],
  ])("explains a %i", async (status, headers, message) => {
    server.use(
      http.post("*/api/chat", () =>
        HttpResponse.json({ detail: "nope" }, { status, headers: headers as HeadersInit }),
      ),
    );
    const { user } = renderApp("/help", BUYER);
    await ask(user, "hello");
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
  });
});

describe("oneLine", () => {
  it("turns line breaks and control characters into spaces", () => {
    expect(oneLine("  one\ntwo three\u0085four\u0007  ")).toBe("one two three four");
    expect(oneLine("Café 東京")).toBe("Café 東京");
  });
});
