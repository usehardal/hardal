"use client";

import { HardalProvider } from "hardal/react";
import type { ReactNode } from "react";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <HardalProvider
      host="https://analytics.example.com"
      tenantId="11111111-1111-4111-8111-111111111111"
      sourceId="22222222-2222-4222-8222-222222222222"
    >
      {children}
    </HardalProvider>
  );
}
