import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { bootstrapSession } from "./auth/bootstrap";
import { ThemeProvider } from "./context/ThemeContext";
import { initVitals } from "./vitals";
import App from "./App";
import "./index.css";

initVitals();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 30_000 },
  },
});

const isInstitutionalHost =
  window.location.hostname === "oikonomia.ar" || window.location.hostname === "www.oikonomia.ar";

// Older builds persisted the access token in localStorage. Drop any leftover
// copy; the access token is memory-only now.
try {
  window.localStorage.removeItem("auth_token");
} catch {
  // Storage can be unavailable in private modes; auth still works in memory.
}

// The access token is memory-only; restore it from the httpOnly refresh cookie
// before the first render so route guards see the session on a reload. The
// bootstrap is bounded so a stalled refresh cannot leave the app blank.
const authBootstrap = bootstrapSession({ isInstitutionalHost });

void authBootstrap.finally(() => {
  ReactDOM.createRoot(document.getElementById("root")!).render(
    <React.StrictMode>
      <BrowserRouter>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider>
            <App />
          </ThemeProvider>
        </QueryClientProvider>
      </BrowserRouter>
    </React.StrictMode>,
  );
});
