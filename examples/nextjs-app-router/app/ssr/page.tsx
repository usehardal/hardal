import { track } from "hardal";

export default async function SsrPage() {
  const result = await track("ssr_probe");
  return (
    <main>
      <h1>SSR track</h1>
      <pre>{JSON.stringify(result)}</pre>
    </main>
  );
}
