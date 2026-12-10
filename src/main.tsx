import { QueryClientProvider } from "@tanstack/react-query";
import { newQueryClient } from "./lib/queryClient";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { App } from "./App";
import { AuthProvider } from "./auth";
import { previewStep } from "./lib/previewPath";
import "@fontsource-variable/inter";
import "./styles.css";

const queryClient = newQueryClient({ queries: { retry: 1, staleTime: 10_000 } });

// Served from a sub-path on GitHub Pages ("/booking-web/"), from "/" elsewhere.
const basename = import.meta.env.BASE_URL.replace(/\/$/, "");

async function main() {
  if (import.meta.env.VITE_DEMO === "1") {
    const step = previewStep(
      import.meta.env.BASE_URL,
      location.pathname,
      location.search,
      location.hash,
    );
    if (step && "redirect" in step) return location.replace(step.redirect);
    if (step) history.replaceState(null, "", step.replace);
  }
  // The demo build starts an in-browser API first; other builds leave this
  // branch out entirely, so none of the demo code ships with them.
  if (import.meta.env.VITE_DEMO === "1") {
    const { startDemoApi } = await import("./demo/start");
    await startDemoApi();
  }
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <BrowserRouter basename={basename}>
            <App />
          </BrowserRouter>
        </AuthProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
}

void main();
