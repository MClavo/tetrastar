# Failure diagnosis

- Start from the existing failure output. Extract the failing check, relevant error and affected symbols before opening reports, screenshots or traces.
- When a failure identifies the exact location and an unambiguous cause, apply the correction directly using existing context. Inspect additional source only when necessary to resolve uncertainty.
- Inspect additional artifacts only when they resolve a specific diagnostic uncertainty.
- Distinguish application defects from missing dependencies, blocked ports and sandbox failures. Follow the applicable permission policy for blocked operations; do not repeatedly retry unchanged commands or change application behavior to accommodate a sandbox.
- If an unexpected failure appears unrelated to the requested changes, reproduce the smallest failing check against the unchanged baseline before extensive debugging. Preserve the user's work when comparing baselines.
- Once an unrelated failure is reproduced against the unchanged baseline, report it as a pre-existing failure and stop investigating or fixing it unless it blocks the requested outcome or requires resolution under the verification policy.
- Do not retry unrelated baseline failures with alternative runtimes, configurations or environments solely to identify their root cause.
- Group related corrections before rerunning a check. Reuse established diagnostic evidence and reassess only the affected conclusions.
- Prefer an appropriate wait for running processes over frequent polling. Inspect new output only when it may change the next action.
- If the Stop hook reports failures, fix related issues together and allow the hook to verify the corrected implementation. Never bypass, modify, poll or manually invoke the hook to make a task pass. If the hook cannot complete or still fails, report that verification is not confirmed.
- Close only browser sessions and servers started for the current task.
