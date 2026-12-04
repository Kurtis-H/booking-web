import { expect, request } from "@playwright/test";

// The inbox the API's emails go to in CI: Mailpit, a throwaway SMTP server
// with an HTTP API (see the e2e job in .github/workflows/ci.yml).
const MAILPIT_URL = process.env.MAILPIT_URL ?? "http://localhost:8025";

type Summary = { ID: string; Subject: string };

/** Waits for the newest email to `to` with this subject, and returns its text. */
export async function latestEmail(to: string, subject: string): Promise<string> {
  const mailpit = await request.newContext({ baseURL: MAILPIT_URL });
  try {
    let found: Summary | undefined;
    await expect
      .poll(
        async () => {
          const res = await mailpit.get("/api/v1/search", { params: { query: `to:"${to}"` } });
          const { messages } = (await res.json()) as { messages: Summary[] };
          found = messages.find((m) => m.Subject === subject);
          return found !== undefined;
        },
        { message: `an email to ${to}: "${subject}"`, timeout: 15_000 },
      )
      .toBe(true);
    const message = await mailpit.get(`/api/v1/message/${found!.ID}`);
    return ((await message.json()) as { Text: string }).Text;
  } finally {
    await mailpit.dispose();
  }
}

/** The confirmation link in a sign-up email. */
export function confirmLink(text: string): string {
  const link = text.match(/https?:\/\/\S+\/confirm-email#token=[\w-]+/)?.[0];
  expect(link, text).toBeTruthy();
  return link!;
}

export const tokenOf = (link: string): string => link.split("#token=")[1] ?? "";
