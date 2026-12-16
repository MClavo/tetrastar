import { useEffect, useState } from "react";
import { isBackendHealthy } from "./api/health";

export function App() {
  const [status, setStatus] = useState("Checking backend…");
  useEffect(() => {
    const controller = new AbortController();
    isBackendHealthy(controller.signal)
      .then((healthy) => {
        setStatus(healthy ? "Backend connected" : "Backend unavailable");
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus("Backend unavailable");
      });
    return () => controller.abort();
  }, []);
  return (
    <main className="grid min-h-svh place-content-center gap-2 text-center">
      <h1 className="text-4xl font-semibold tracking-tight">Tetrastar</h1>
      <p role="status" className="text-sm text-muted-foreground">
        {status}
      </p>
    </main>
  );
}
