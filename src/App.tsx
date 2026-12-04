import { lazy } from "react";
import { Route, Routes } from "react-router";
import { Layout } from "./components/Layout";
import { usePageTitle } from "./lib/page";
import { EventPage } from "./pages/EventPage";
import { EventsPage } from "./pages/EventsPage";
import { OrderPage, OrdersPage } from "./pages/OrdersPage";
import { ShopPage } from "./pages/ShopPage";
import { ConfirmEmailPage, SignInPage, SignUpPage } from "./pages/SignInPage";

// The support console is for staff, so it's its own chunk, loaded when it's
// first visited: buyers never download it. Buyer pages stay in the main
// bundle. Splitting them too saved about 7 KB and made the home page about
// 240 ms faster on Lighthouse's mobile profile, but a direct visit to an event
// or the shop 290 to 440 ms slower (one more round trip before the page can
// render). Shared links go straight to events, so they stay in.
const SupportPage = lazy(() =>
  import("./pages/SupportPage").then((m) => ({ default: m.SupportPage })),
);

// The help chat is used by few visitors, so it loads on first visit too.
const HelpPage = lazy(() => import("./pages/HelpPage").then((m) => ({ default: m.HelpPage })));

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<EventsPage />} />
        <Route path="events/:eventId" element={<EventPage />} />
        <Route path="orders" element={<OrdersPage />} />
        <Route path="orders/:orderId" element={<OrderPage />} />
        <Route path="shop" element={<ShopPage />} />
        <Route path="help" element={<HelpPage />} />
        <Route path="signin" element={<SignInPage />} />
        <Route path="signup" element={<SignUpPage />} />
        <Route path="confirm-email" element={<ConfirmEmailPage />} />
        <Route path="support" element={<SupportPage />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}

function NotFound() {
  usePageTitle("Page not found");
  return (
    <>
      <h1>Page not found</h1>
      <p>That page doesn't exist.</p>
    </>
  );
}
