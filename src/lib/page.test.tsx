import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { focusPageHeading, usePageTitle } from "./page";

function Titled({ title }: { title?: string }) {
  usePageTitle(title);
  return null;
}

describe("usePageTitle", () => {
  it("names the page, then the site", () => {
    render(<Titled title="Shop" />);
    expect(document.title).toBe("Shop | Booking");
  });

  it("is just the site while the page's subject loads", () => {
    render(<Titled />);
    expect(document.title).toBe("Booking");
  });
});

describe("focusPageHeading", () => {
  afterEach(() => vi.useRealTimers());

  it("focuses the heading once it appears, making it focusable", async () => {
    const { container } = render(<main tabIndex={-1} />);
    const main = container.querySelector("main")!;
    focusPageHeading(main);
    const heading = document.createElement("h1");
    heading.textContent = "Shop";
    main.append(heading);
    await vi.waitFor(() => expect(document.activeElement).toBe(heading));
    expect(heading.getAttribute("tabindex")).toBe("-1");
  });

  it("falls back to the main region when no heading appears", async () => {
    render(<main tabIndex={-1} aria-label="Content" />);
    const main = screen.getByRole("main");
    focusPageHeading(main, 20);
    await vi.waitFor(() => expect(document.activeElement).toBe(main));
  });

  it("can be cancelled, as when the user navigates again", async () => {
    render(<main tabIndex={-1} />);
    const main = screen.getByRole("main");
    const stop = focusPageHeading(main, 20);
    stop();
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(document.activeElement).not.toBe(main);
  });
});
