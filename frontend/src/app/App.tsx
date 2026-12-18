import { WorkspaceControls, WorkspaceProvider } from "@/features/workspaces";
import { useEffect, useState } from "react";
import { BlueprintEditor } from "@/features/blueprints";
import { Brand } from "./Brand";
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
    <main className="flex h-svh min-w-[800px] flex-col">
      <WorkspaceProvider>
        <BlueprintEditor
          brand={<Brand />}
          headerControls={<WorkspaceControls />}
          health={
            <span
              role="status"
              className="flex items-center gap-2 text-xs text-muted-foreground"
            >
              <span
                className={`size-1.5 rounded-full ${status === "Backend connected" ? "bg-success" : status === "Backend unavailable" ? "bg-destructive" : "bg-warning"}`}
              />
              {status}
            </span>
          }
        />
      </WorkspaceProvider>
    </main>
  );
}
