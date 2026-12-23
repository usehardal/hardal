"use client";

import { track } from "hardal";
import { useHardal } from "hardal/react";

export default function HomePage() {
  const hardal = useHardal();

  return (
    <main>
      <h1>Hardal Next.js example</h1>
      <button type="button" onClick={() => void hardal.track("example_click")}>
        Track click
      </button>
      <button
        type="button"
        onClick={() => {
          void track("server_safe_click").then((result) => {
            console.log(result);
          });
        }}
      >
        Track from hardal
      </button>
    </main>
  );
}
