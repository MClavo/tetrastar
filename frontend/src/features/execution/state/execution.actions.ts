import {
  ExecutionError,
  postExecution,
  readExecution,
  type RunRequest,
} from "../api/executions";
import { execution } from "./execution.store";

export async function startExecution(
  request: RunRequest,
  blueprintName: string,
  workspaceName: string,
) {
  const { starting, run, synchronization } = execution.getState();
  if (
    starting ||
    (run && synchronization !== "finished" && synchronization !== "missing")
  )
    throw new ExecutionError(
      "execution_busy",
      "An execution is already being tracked.",
    );
  execution.setState({ starting: true });
  try {
    const { id } = await postExecution(request);
    execution.setState({
      run: { id, blueprintName, workspaceName },
      snapshot: null,
      synchronization: "polling",
    });
  } finally {
    execution.setState({ starting: false });
  }
}

export function retryExecution() {
  if (execution.getState().synchronization === "paused")
    execution.setState({ synchronization: "polling" });
}

export function pollExecution(id: string) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const isCurrent = () =>
    !controller.signal.aborted &&
    execution.getState().run?.id === id &&
    execution.getState().synchronization === "polling";

  async function poll() {
    try {
      const snapshot = await readExecution(id, controller.signal);
      if (!isCurrent()) return;
      if (snapshot.status === "pending" || snapshot.status === "running") {
        execution.setState({ snapshot });
        timer = setTimeout(() => {
          poll().catch(console.error);
        }, 1000);
      } else {
        execution.setState({ snapshot, synchronization: "finished" });
      }
    } catch (error) {
      if (!isCurrent()) return;
      const missing =
        error instanceof ExecutionError && error.code === "execution_missing";
      execution.setState(
        missing
          ? { snapshot: null, synchronization: "missing" }
          : { synchronization: "paused" },
      );
    }
  }

  poll().catch(console.error);
  return () => {
    controller.abort();
    clearTimeout(timer);
  };
}
