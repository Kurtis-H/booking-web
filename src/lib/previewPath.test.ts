import { describe, expect, it } from "vitest";
import { previewStep } from "./previewPath";

const MAIN = "/booking-web/";
const PR = "/booking-web/pr/84/";

describe("previewStep", () => {
  it("the main demo sends a link into a preview to that preview, path and all", () => {
    expect(previewStep(MAIN, "/booking-web/pr/84/events/2", "?x=1", "#top")).toEqual({
      redirect: "/booking-web/pr/84/?path=events%2F2%3Fx%3D1%23top",
    });
  });

  it("the preview puts the path back", () => {
    expect(previewStep(PR, PR, "?path=events%2F2%3Fx%3D1%23top", "")).toEqual({
      replace: "/booking-web/pr/84/events/2?x=1#top",
    });
  });

  it("does nothing for the main demo's own pages, or a preview's own pages", () => {
    expect(previewStep(MAIN, "/booking-web/shop", "", "")).toBeNull();
    expect(previewStep(MAIN, "/elsewhere/booking-web/pr/84/shop", "", "")).toBeNull();
    expect(previewStep(PR, "/booking-web/pr/84/shop", "", "")).toBeNull();
  });

  it("never sends the path anywhere but inside the app", () => {
    expect(
      previewStep(PR, PR, `?path=${encodeURIComponent("https://evil.example/x")}`, ""),
    ).toBeNull();
    expect(previewStep(PR, PR, `?path=${encodeURIComponent("//evil.example/x")}`, "")).toBeNull();
  });

  it("only acts on ?path= at a preview's front door, and only when it's there", () => {
    expect(previewStep(PR, PR, "", "")).toBeNull();
    expect(previewStep(PR, "/booking-web/pr/84/shop", "?path=events%2F2", "")).toBeNull();
  });

  it("drops a leading slash, and lets a colon or two slashes later in the path through", () => {
    expect(previewStep(PR, PR, `?path=${encodeURIComponent("/shop")}`, "")).toEqual({
      replace: "/booking-web/pr/84/shop",
    });
    expect(
      previewStep(PR, PR, `?path=${encodeURIComponent("help?topic=refund:policy")}`, ""),
    ).toEqual({
      replace: "/booking-web/pr/84/help?topic=refund:policy",
    });
    expect(previewStep(PR, PR, `?path=${encodeURIComponent("help?see=//x")}`, "")).toEqual({
      replace: "/booking-web/pr/84/help?see=//x",
    });
  });
});
