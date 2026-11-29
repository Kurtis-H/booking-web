import { useEffect } from "react";

const SITE = "Booking";

/**
 * Give the page its own title (WCAG 2.4.2), such as "Shop | Booking". Screen
 * readers announce it on navigation, and tabs and history can be told apart.
 * Pass undefined while the page's subject is still loading.
 */
export function usePageTitle(title: string | undefined): void {
  useEffect(() => {
    document.title = title ? `${title} | ${SITE}` : SITE;
  }, [title]);
}

/**
 * After a client-side navigation, move focus to the new page's heading
 * (WCAG 2.4.3), as a full page load would put it at the top. Without this,
 * focus stays on the link that was followed, and a screen-reader user isn't
 * told the page changed. Pages load their data first, so this waits briefly
 * for the heading to appear; if none does, it focuses the main region.
 */
export function focusPageHeading(main: HTMLElement, timeoutMs = 3000): () => void {
  let frame = 0;
  const started = performance.now();
  const look = () => {
    const heading = main.querySelector<HTMLElement>("h1");
    if (heading) {
      if (!heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1");
      heading.focus();
      return;
    }
    if (performance.now() - started > timeoutMs) {
      main.focus();
      return;
    }
    frame = requestAnimationFrame(look);
  };
  frame = requestAnimationFrame(look);
  return () => cancelAnimationFrame(frame);
}
