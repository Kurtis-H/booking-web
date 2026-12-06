import { expect, test } from "./fixtures";
import type { APIRequestContext, Page } from "@playwright/test";
import { confirmLink, latestEmail, tokenOf } from "./mailbox";

// Signing in against the real API: the forms, the session, and what happens
// to it. Each test that needs an account makes its own, so a wrong-password
// test can't lock an account another test (or the other browser) signs in to.

const PASSWORD = "correct horse battery staple";
let accounts = 0;

async function newAccount(api: APIRequestContext, project: string): Promise<string> {
  accounts += 1;
  const email = `e2e.${project}.${accounts}.${Date.now()}@example.test`;
  // As a buyer does it: sign up, then use the link from the email.
  const started = await api.post("/auth/signup", {
    data: { email, password: PASSWORD, name: "E2E Buyer" },
  });
  expect(started.status(), await started.text()).toBe(202);
  const text = await latestEmail(email, CONFIRM_SUBJECT);
  const confirmed = await api.post("/auth/signup/confirm", {
    data: { token: tokenOf(confirmLink(text)) },
  });
  expect(confirmed.status(), await confirmed.text()).toBe(201);
  return email;
}

const CONFIRM_SUBJECT = "Confirm your email to finish signing up";

async function signIn(page: Page, email: string, password: string) {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

const storedToken = (page: Page) =>
  page.evaluate(() => JSON.parse(sessionStorage.getItem("booking.session") ?? "null")?.token);

test("sign in with an email and password, and go back where you came from", async ({
  page,
  bookingApi,
}, testInfo) => {
  const email = await newAccount(bookingApi, testInfo.project.name);
  await page.goto("/orders");
  await expect(page).toHaveURL(/\/signin\?next=%2Forders|\/signin\?next=\/orders/);
  await signIn(page, email.toUpperCase(), PASSWORD);
  await expect(page.getByRole("heading", { name: "My orders" })).toBeVisible();
  // The token is the API's own session, not a key.
  const me = await bookingApi.get("/auth/me", {
    headers: { Authorization: `Bearer ${await storedToken(page)}` },
  });
  expect(((await me.json()) as { email: string }).email).toBe(email);
});

test("a wrong password and an unknown email look the same", async ({
  page,
  bookingApi,
}, testInfo) => {
  const email = await newAccount(bookingApi, testInfo.project.name);
  await page.goto("/signin");
  await signIn(page, email, "not the right password");
  await expect(page.getByRole("alert")).toHaveText("Email or password is incorrect");
  await page.getByLabel("Password").fill("");
  await signIn(page, `nobody.${email}`, PASSWORD);
  await expect(page.getByRole("alert")).toHaveText("Email or password is incorrect");
  await expect(page.getByLabel("Email")).toHaveAttribute("aria-invalid", "true");
});

test("Enter submits the form", async ({ page, bookingApi }, testInfo) => {
  const email = await newAccount(bookingApi, testInfo.project.name);
  await page.goto("/signin");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByLabel("Password").press("Enter");
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
});

test("create an account, then buy with it", async ({ page, newEvent }, testInfo) => {
  const event = await newEvent(2);
  const email = `e2e.buyer.${testInfo.project.name}.${Date.now()}@example.test`;
  await page.goto("/signup");
  await page.getByLabel("Name").fill("New Buyer");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("short");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("alert")).toHaveText("Use at least 12 characters");
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await page.goto(confirmLink(await latestEmail(email, CONFIRM_SUBJECT)));
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await page.goto(`/events/${event.id}`);
  await page.getByRole("button", { name: /^Seat S-1,/ }).click();
  await page.getByRole("button", { name: "Buy 1 seat" }).click();
  await expect(page.getByTestId("order-confirmation")).toBeVisible();
});

test("signing out ends the session on the server", async ({ page, bookingApi }, testInfo) => {
  const email = await newAccount(bookingApi, testInfo.project.name);
  await page.goto("/signin");
  await signIn(page, email, PASSWORD);
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  const token = await storedToken(page);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
  // Anyone holding a copy of the token (a shared computer, a log) is out too.
  await expect
    .poll(async () => {
      const after = await bookingApi.get("/orders", {
        headers: { Authorization: `Bearer ${token}` },
      });
      return after.status();
    })
    .toBe(401);
});

test("a session ended elsewhere sends you to sign in and says why", async ({
  page,
  bookingApi,
}, testInfo) => {
  const email = await newAccount(bookingApi, testInfo.project.name);
  await page.goto("/signin?next=/orders");
  await signIn(page, email, PASSWORD);
  await expect(page.getByRole("heading", { name: "My orders" })).toBeVisible();
  // Signed out somewhere else with the same token, as a password change would.
  await bookingApi.post("/auth/logout", {
    headers: { Authorization: `Bearer ${await storedToken(page)}` },
  });
  await page.reload();
  await expect(page.getByRole("status")).toHaveText(
    "Your session has ended. Please sign in again.",
  );
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
});

test("the demo account signs in with one click", async ({ page }) => {
  await page.goto("/signin");
  await page.getByRole("button", { name: "use the demo account" }).click();
  await expect(page.getByRole("link", { name: "My orders" })).toBeVisible();
});

test("testers can still sign in with an API key", async ({ page, buyerKey }) => {
  await page.goto("/signin?next=/orders");
  await page.getByText("Use an API key instead (for testers)").click();
  await page.getByLabel("API key").fill(buyerKey);
  await page.getByRole("button", { name: "Sign in with the key" }).click();
  await expect(page.getByRole("heading", { name: "My orders" })).toBeVisible();
});

test("sign up, confirm from the email, and land signed in", async ({ page }, testInfo) => {
  const email = `e2e.signup.${testInfo.project.name}.${Date.now()}@example.test`;
  await page.goto("/signup");
  await page.getByLabel("Name").fill("Ada Lovelace");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();

  const link = confirmLink(await latestEmail(email, CONFIRM_SUBJECT));
  await page.goto(link);
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  // The token is gone from the address bar once used.
  expect(page.url()).not.toContain("token=");

  // A link works once.
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.goto(link);
  await expect(page.getByRole("alert")).toContainText(
    "That sign-up link is wrong, used or expired",
  );
});

test("a taken email gets the same page, and the inbox says why", async ({
  page,
  bookingApi,
}, testInfo) => {
  // Pentest BP-13: the page mustn't say which emails have accounts.
  const email = await newAccount(bookingApi, testInfo.project.name);
  await page.goto("/signup");
  await page.getByLabel("Name").fill("Someone Else");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  const note = await latestEmail(email, "You already have an account");
  expect(note).not.toContain("token=");
});

// Exploratory find: a key the API doesn't know (revoked, or mistyped on the
// API key sign-in) gave "We couldn't load this right now. Please refresh",
// and refreshing can never fix it.
test("a key the API doesn't know asks the buyer to sign in again", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("booking.apiKey", "key-user-999999"));
  await page.goto("/orders");
  await expect(page.getByRole("alert")).toHaveText("Your session has ended. Please sign in again.");
  await page.getByRole("link", { name: "sign in again" }).click();
  await expect(page).toHaveURL(/\/signin\?next=%2Forders$|\/signin\?next=\/orders$/);
});
