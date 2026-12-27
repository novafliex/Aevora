# Round 21 — Recovery-service startup and deliberate shutdown

Scope: independent cloud audit branch, from 05369663. No main/remote change.

## Findings and fixes

- P1: the scheduled-task launch returned success without proving the service could answer IPC. A successful direct retry could also return the original launch error. The app now probes an empty-frame acknowledgement asynchronously, waits under a single 10-second deadline per launch phase and permits the existing elevated fallback if scheduling does not produce a ready service. An accepted direct launch or retry must still reach readiness. The IPC probe has its existing 3-second timeout; explicit dialog/UAC user interaction is not covered by the 10-second readiness deadline.
- P0 candidate: handling Stop by exiting inside the IPC handler could terminate the service before its own response. The watchdog is disabled when the explicit Stop is accepted; a deferred post-response action exits after the bounded send attempt (also on client disconnect). This acknowledgement means Stop was accepted, not that native recovery has already completed. Existing generic IPC callback interface and wire messages remain compatible.
- Desktop transitions stop accepting new active intents immediately when deliberate app exit begins; a transition checks the exit flag before resuming widgets. This reduces the chance of re-hiding the taskbar during the stop handshake; an actual concurrent Windows transition remains an acceptance case.

## Verification

- 9 tests pass in a Linux integration fixture using the actual startup/readiness/reply modules with mocked scheduler, IPC, shell and dialog; these include delayed readiness, scheduler timeout fallback, failed first launch followed by successful retry, declined retry, timeout and response-before-exit ordering.
- `cargo check --locked -p slu-ipc --tests --target x86_64-pc-windows-msvc` passed. A focused Windows-target compile fixture linked the actual IPC metadata and verified the extracted real Stop handler satisfies the new callback bounds (other action handlers stubbed). These are type checks, not Windows execution.
- No new physical measurements, executable installer, Windows administrative/UAC run or end-to-end watchdog recovery were produced. Whole application native build remains blocked by this cloud host's missing MSVC tools. 
- Acceptance: delayed service/task scheduler response, direct UAC retry, explicit exit during desktop activation, and recovery after interrupted reply must be checked on Windows. Daily-use certification remains pending.

