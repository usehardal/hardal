import { useHardal } from "hardal/react";

export function App() {
  const { track } = useHardal();

  return (
    <main>
      <h1>Hardal Vite example</h1>
      <button type="button" onClick={() => void track("example_click")}>
        Track click
      </button>
    </main>
  );
}
