# Aevora cloud audit — 2026-12-27

## Scope and baseline

- Independent work branch: `aevora/audit-cloud-2026-12-27`, forked from `9381d87489b47944f1a10bccb0edaebe3e25e54e`.
- At inspection, `main` and `aevora/phase1-isolation` point to that revision. `aevora/v2.0-lightweight` points to `827adcf745a2f972faf6ead3c107dc88f30de5ea`, an ancestor 16 commits behind. No changes to those refs.
- Read `docs/roadmap.md`, `docs/audit-report.md`, `docs/performance.md`, current implementation and actual CI results. The old audit's shared-identity finding is not current: isolation/migration work is present; this does **not** establish successful Windows installation or recovery.
- Execution environment: Linux cloud; Node 24.24.0, npm 11.21.3, Rust nightly 2026-05-22 (1.97.0-nightly), PowerShell 7.7.1. No user computer was accessed. Dependencies installed from the existing lockfile; no manifest/lockfile changes.

## Findings fixed

| Priority | Finding | Fix / evidence |
|---|---|---|
| P1 | Profile overlap helper rejected every relative path starting with `..`, treating a legitimate child named `..backup` as outside the source. This bypassed the overlap guard for migration state, target, and manifest validation. | Compare the complete parent segment instead. Cross-platform regression fails before and passes after; Windows synthetic migration-path integration test added, not run here. `c161d93c`. |
| P1 | Installer smoke workflow's uninstall step had an unmatched `}` before `else`; PowerShell would reject the entire step before performing cleanup. | Correct the block; the official PowerShell AST parser reproduced one error before (`Unexpected token '}'`) and zero in all three PowerShell steps after. Windows execution still pending. `ebf05138`. |
| P1 | The actual CI for `9381d874` failed at Clippy setup, not at source compilation. Run 52050641482, job 160940630291: `cargo-clippy.exe` not installed for pinned Windows nightly. Frontend and Rust-test jobs succeeded; dependency security succeeded. | Pass existing `rust-components: clippy` setup input; verified YAML forwarding and local installation of the component on the pinned Linux nightly. Windows CI remains to be rerun. `ebf05138`. |
| P1 | The built-in migration/isolated-license tests were only run by the manually triggered installer smoke workflow. | Add lightweight Windows CI job using the same Node 24 and pinned action versions, with no build/install required, guarding ordinary branch/PR changes. YAML parsed; hosted Windows run pending. `ebf05138`. |
| P1 | Frontend plugin placement moved a plugin to the end of a group even when the backend kept it already in that group. Replaying an event changed order and needlessly scheduled persistence work. | Match backend placement behavior: keep the existing slot, remove duplicate references, reconcile the canonical dock ID and leave unrelated items untouched; reject invalid directions. Reproducer failed before; targeted desktop-behavior suite passed 9/9 after (including duplicate/event replay checks). `e8c8deb6`. |
| P1 | The existing Windows sampler omitted handle count and WebView2 role counts, and compared raw PIDs across sample boundaries. A reused PID could create invalid CPU/I/O deltas; missing GPU data could abort the entire capture. | Add process creation-time identity, complete-tree/role/handle fields, unavailable-counter handling and safe CSV schema rollover, while retaining existing columns and commands. Synthetic process-tree, role, PID reuse, CSV and mocked entry-point checks passed under PowerShell 7.7.1. CI runs the synthetic tests. `de078d8f`. This is measurement instrumentation, **not** a measured runtime performance improvement. |

## Verification to date

- `node --test --test-name-pattern='distinguishes parent traversal' scripts/migrate-profile.test.mjs`: before 1 failed, after 1 passed. Targeted Windows integration case explicitly skipped under Linux; no full migration suite claimed. The full pre-change migration/license command on Linux reported 10 passed, 20 failed and one skipped with failures from using Windows-specific paths and expectations on Linux. The license suite separately passed 7/7. Three portable migration helper tests passed after the patch.
- `npm ci --ignore-scripts` using a writable local cache: 448 packages installed. `npm run build:lib` then succeeded (105 Rust unit tests plus 3 time-compatibility tests; 0 failures; SDK ES module and CommonJS builds succeeded). A separate `cargo test --locked --features gen-binds` recheck also passed.
- `npm audit --audit-level=low`: zero vulnerabilities.
- Baseline UI type-check and oxlint succeeded; direct npm `test` and `build:ui` CLI initially failed before executing their task because the restricted Linux executor disallows the `tsx` CLI's IPC socket. Using the same installed `tsx` package as Node's import loader (`node --import tsx --test 'src/ui/svelte/**/*.test.ts' 'libs/ui/**/*.test.ts'`, core JS tests likewise, `node --import tsx scripts/build.ts --production`) succeeded: 102 frontend + 30 JS core tests, UI production build complete. No repository scripts were altered to work around the executor. This was the baseline before the placement change.
- Actual remote `main` CI (push run 52050641482) recorded success for the Windows Rust test job and frontend; only rust-check Linter failed because Clippy was not installed. This does not certify our new independent branch.
- Final frontend verification after placement fix: type-check 0 errors/0 warnings, oxlint exit 0, 104 frontend + 30 JS core tests pass, production UI build succeeds.
- `git diff --check`: passed. PowerShell parse and CI YAML checks described above.
- Remote push preflight returned `fatal: could not read Username for https://github.com`; commits are retained in the cloud checkout and exported in a patch series. No remote refs changed.

## Acceptance still pending (not claimed)

- Fresh Windows installer build + double install/upgrade/uninstall; no use of old installers; prove legacy and Aevora profiles and startup task isolation. Complete third-party license provenance review and unresolved nonblocking advisory warnings as appropriate.
- Windows GUI, Explorer recovery after abnormal exit, profile migration/rollback (including new integration test), permissions, IPC, WebView2 asset access, multi-monitor/fullscreen, Dock/WeChat/UU/QQ Music/system control, and layout state persistence.
- Actual cold start, five- and thirty-minute idle, two-hour run, and component lifecycle resource measurements (complete process tree). No performance improvement is asserted from this Linux work.
- Daily-use readiness: not yet established. The changes above reduce specific migration and CI risks; they do not make the product a release candidate by themselves.
