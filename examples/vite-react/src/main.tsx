import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { HardalProvider } from "hardal/react";
import { App } from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <HardalProvider
      host="https://analytics.example.com"
      tenantId="11111111-1111-4111-8111-111111111111"
      sourceId="22222222-2222-4222-8222-222222222222"
    >
      <App />
    </HardalProvider>
  </StrictMode>,
);
