import { screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { api } from "../api/client";
import { SESSION_ENDED } from "../auth";
import { BAD_LINK, db, DEMO_PASSWORD, LOGIN_FAILED, pendingSignUp } from "../test/fakeApi";
import { renderApp } from "../test/render";
import { server } from "../test/setup";
import { safeNext } from "./SignInPage";

type User = ReturnType<typeof renderApp>["user"];

const storedSession = () => JSON.parse(sessionStorage.getItem("booking.session") ?? "null");

async function signIn(user: User, email: string, password: string) {
  await user.type(await screen.findByLabelText("Email"), email);
  await user.type(screen.getByLabelText("Password"), password);
  await user.click(screen.getByRole("button", { name: "Sign in" }));
}

describe("Signing in", () => {
  it("signs in with an email and password and goes back where you came from", async () => {
    const { user } = renderApp("/signin?next=/orders");
    await signIn(user, "user2@example.test", DEMO_PASSWORD);
    expect(await screen.findByRole("heading", { name: "My orders" })).toBeInTheDocument();
    expect(storedSession().token).toMatch(/^fake-session-/);
    expect(sessionStorage.getItem("booking.apiKey")).toBeNull();
  });

  it("ignores the email's case and surrounding spaces", async () => {
    const { user } = renderApp("/signin");
    await signIn(user, "  User1@Example.TEST ", DEMO_PASSWORD);
    expect(await screen.findByRole("button", { name: "Sign out" })).toBeInTheDocument();
  });

  it.each([
    ["a wrong password", "user1@example.test", "not the right one"],
    ["an email with no account", "nobody@example.test", DEMO_PASSWORD],
  ])("shows the same message for %s", async (_, email, password) => {
    const { user } = renderApp("/signin");
    await signIn(user, email, password);
    expect(await screen.findByRole("alert")).toHaveTextContent(LOGIN_FAILED);
    expect(screen.getByLabelText("Email")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Password")).toHaveAttribute("aria-describedby", "auth-error");
    expect(storedSession()).toBeNull();
  });

  it("asks for both fields before calling the API", async () => {
    const { user } = renderApp("/signin");
    await user.type(await screen.findByLabelText("Email"), "user1@example.test");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Enter your email and password.");
  });

  it("says when to try again after too many wrong passwords", async () => {
    for (let n = 0; n < 5; n += 1) {
      await api.login("user1@example.test", `wrong guess ${n}`).catch(() => undefined);
    }
    const { user } = renderApp("/signin");
    await signIn(user, "user1@example.test", DEMO_PASSWORD);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Too many attempts. Please try again in 15 minutes.",
    );
  });

  it("says so when the service can't be reached", async () => {
    server.use(http.post("*/api/auth/login", () => HttpResponse.error()));
    const { user } = renderApp("/signin");
    await signIn(user, "user1@example.test", DEMO_PASSWORD);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "couldn't reach the booking service",
    );
  });

  it("has a one-click demo account", async () => {
    const { user } = renderApp("/signin");
    await user.click(await screen.findByRole("button", { name: "use the demo account" }));
    expect(await screen.findByRole("heading", { name: "Upcoming events" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "My orders" })).toBeInTheDocument();
  });

  it("works with the browser's password manager", async () => {
    renderApp("/signin");
    expect(await screen.findByLabelText("Email")).toHaveAttribute("autocomplete", "username");
    expect(screen.getByLabelText("Password")).toHaveAttribute("autocomplete", "current-password");
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "password");
  });
});

describe("Signing in with an API key (for testers)", () => {
  it("still works", async () => {
    const { user } = renderApp("/signin?next=/orders");
    await user.click(await screen.findByText("Use an API key instead (for testers)"));
    await user.type(screen.getByLabelText("API key"), "key-user-2");
    await user.click(screen.getByRole("button", { name: "Sign in with the key" }));
    expect(await screen.findByRole("heading", { name: "My orders" })).toBeInTheDocument();
    expect(sessionStorage.getItem("booking.apiKey")).toBe("key-user-2");
  });

  it("rejects an unknown key", async () => {
    const { user } = renderApp("/signin");
    await user.click(await screen.findByText("Use an API key instead (for testers)"));
    await user.type(screen.getByLabelText("API key"), "key-nobody");
    await user.click(screen.getByRole("button", { name: "Sign in with the key" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That API key wasn't recognized.");
  });
});

describe("Creating an account", () => {
  async function fill(user: User, email: string, password: string) {
    await user.type(await screen.findByLabelText("Name"), "Ada");
    await user.type(screen.getByLabelText("Email"), email);
    await user.type(screen.getByLabelText("Password"), password);
    await user.click(screen.getByRole("button", { name: "Create account" }));
  }

  it("sends a confirmation link, and the link makes the account and signs you in", async () => {
    const { user } = renderApp("/signin");
    await user.click(await screen.findByRole("link", { name: "Create an account" }));
    // After a navigation the app moves focus to the new page's heading.
    const heading = await screen.findByRole("heading", { name: "Create an account" });
    await waitFor(() => expect(heading).toHaveFocus());
    await fill(user, "ada@example.test", "correct horse battery staple");

    expect(await screen.findByRole("heading", { name: "Check your email" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("We sent an email to ada@example.test.");
    expect(db.accounts.has("ada@example.test")).toBe(false); // not until the link is used
    const sent = db.mail.at(-1);
    expect(sent).toMatchObject({
      to: "ada@example.test",
      subject: "Confirm your email to finish signing up",
    });
  });

  it("opening the link signs you in to the new account", async () => {
    const token = pendingSignUp("ada@example.test", "Ada", "correct horse battery staple");
    renderApp(`/confirm-email#token=${token}`);
    expect(await screen.findByRole("button", { name: "Sign out" })).toBeInTheDocument();
    expect(db.accounts.get("ada@example.test")?.name).toBe("Ada");
    expect(storedSession()).not.toBeNull();
  });

  it("a used or wrong link says to sign up again", async () => {
    renderApp("/confirm-email#token=not-a-real-token");
    expect(await screen.findByRole("alert")).toHaveTextContent(BAD_LINK);
    expect(screen.getByRole("link", { name: "Sign up again" })).toHaveAttribute("href", "/signup");
  });

  it("a link with no code says to open it again", async () => {
    renderApp("/confirm-email");
    expect(await screen.findByRole("alert")).toHaveTextContent("This link is missing its code");
  });

  it("states the password rule before you type, and the API's reason after", async () => {
    const { user } = renderApp("/signup");
    expect(await screen.findByLabelText("Password")).toHaveAccessibleDescription(
      "At least 12 characters. A short phrase is easy to remember.",
    );
    await fill(user, "ada@example.test", "too short");
    expect(await screen.findByRole("alert")).toHaveTextContent("Use at least 12 characters");
  });

  it("answers a taken email the same way, and only the inbox says why", async () => {
    // Pentest BP-13: the page mustn't tell anyone which emails have accounts.
    const { user } = renderApp("/signup");
    await fill(user, "user1@example.test", "correct horse battery staple");
    expect(await screen.findByRole("heading", { name: "Check your email" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(db.mail.at(-1)).toEqual({
      to: "user1@example.test",
      subject: "You already have an account",
    });
  });
});

describe("Signing out", () => {
  it("ends the session on the server, not only in the browser", async () => {
    const { user } = renderApp("/signin");
    await signIn(user, "user1@example.test", DEMO_PASSWORD);
    await screen.findByRole("button", { name: "Sign out" });
    const { token } = storedSession();
    await user.click(screen.getByRole("button", { name: "Sign out" }));
    expect(screen.getByRole("link", { name: "Sign in" })).toBeInTheDocument();
    expect(storedSession()).toBeNull();
    await waitFor(() => expect(db.sessions.get(token)?.revoked).toBe(true));
  });

  it("says nothing about an ended session when you sign out of one the server has forgotten", async () => {
    // Found by the portfolio scan (B3): the logout call's 401 set the notice.
    const { user, queryClient } = renderApp("/signin");
    await signIn(user, "user1@example.test", DEMO_PASSWORD);
    await screen.findByRole("button", { name: "Sign out" });
    await waitFor(() => expect(queryClient.isFetching()).toBe(0)); // the session's flags are in
    db.sessions.clear();
    await user.click(screen.getByRole("button", { name: "Sign out" }));
    await user.click(screen.getByRole("link", { name: "Sign in" }));
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(screen.getByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    expect(screen.queryByText(SESSION_ENDED)).toBeNull();
  });

  it("signs out with a key too", async () => {
    const { user } = renderApp("/", { apiKey: "key-user-1" });
    await user.click(await screen.findByRole("button", { name: "Sign out" }));
    expect(sessionStorage.getItem("booking.apiKey")).toBeNull();
  });
});

describe("A session that ends", () => {
  it("sends you to sign in, and says why, when the API refuses the session", async () => {
    const { user, queryClient } = renderApp("/signin?next=/orders");
    await signIn(user, "user1@example.test", DEMO_PASSWORD);
    await screen.findByRole("heading", { name: "My orders" });
    // Ended elsewhere (a password change), or expired.
    for (const session of db.sessions.values()) session.revoked = true;
    await queryClient.invalidateQueries();
    expect(await screen.findByRole("status")).toHaveTextContent(SESSION_ENDED);
    expect(screen.getByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    expect(storedSession()).toBeNull();
  });

  it("doesn't use a stored session that has expired", async () => {
    sessionStorage.setItem(
      "booking.session",
      JSON.stringify({ token: "fake-session-old", expiresAt: "2020-01-01T00:00:00Z" }),
    );
    renderApp("/");
    expect(await screen.findByRole("link", { name: "Sign in" })).toBeInTheDocument();
    expect(sessionStorage.getItem("booking.session")).toBeNull();
  });
});

describe("safeNext", () => {
  it.each([
    ["/orders", "/orders"],
    [null, "/"],
    ["https://evil.example", "/"],
    ["//evil.example", "/"],
  ])("%s -> %s", (input, out) => {
    expect(safeNext(input)).toBe(out);
  });
});
