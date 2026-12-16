export async function isBackendHealthy(signal: AbortSignal): Promise<boolean> {
  const response = await fetch("/api/health", { signal });
  const body: unknown = await response.json();
  return (
    response.ok &&
    typeof body === "object" &&
    body !== null &&
    "status" in body &&
    body.status === "ok"
  );
}
