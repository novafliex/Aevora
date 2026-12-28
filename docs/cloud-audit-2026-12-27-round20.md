# Aevora cloud audit — round 20 (2026-12-27)

Continuation at 69180aaf. Scope: reproducible Windows verification, trustworthy performance sampling, and handoff.

| Commit | Finding and change | Evidence |
| --- | --- | --- |
| 1f7e7c90 | The manual clean Windows installer smoke workflow discarded its tested package after the run, making Windows acceptance harder for a user developing from cloud. Add an explicit opt-in, disabled by default, for a temporary unsigned Actions artifact only after build, install/repair/uninstall and strict dependency text checks succeed. Include exact commit, hash, size, unsigned/interactive-not-tested manifest, and license texts/inventory. Pin GitHub's upload action v7.0.0 to the official tag SHA. No Release and no remote workflow execution in this round. | Five CI policy tests, actionlint, PowerShell syntax parse and synthetic artifact preparation checks (commit/hash/size/file allowlist and rejection of multiple installers) passed. |
| c1b76700 | The sampler could report a matched remaining process set as an apparently complete delta even when earlier processes exited, omit orphaned child processes once a parent died, and return zero/partial totals for unavailable counters. Retain exact previously observed descendants, track departed and previous unknown identities, report delta completeness, skip missing/nonmonotonic counters, retain genuine zero GPU readings while treating absent matches as unknown, and avoid partial memory/thread/handle totals. | Actual PowerShell entry-point tests on synthetic process/GPU inputs (no Win32 queries), PID reuse/orphan/departure/unknown-counter/CSV schema and zero-versus-unknown tests passed. No new Windows CPU or memory measurements. |
| bd54f288 | Consolidate the scattered audit reports into the Chinese Windows acceptance checklist linked from README: branch/patch integrity, fresh build/CI artifact, profile isolation, P0 shell safety, P1 genuine user interactions, full-tree measurement and honest daily-use/release criteria. | Cross-checked commands against the existing build, migration, CI and sampling scripts. |

16 portable engineering tests (CI, license and resource verification) passed; GitHub workflow syntax/policy and PowerShell synthetic tests passed. The remote main/phase1 refs were rechecked as 9381d874 and v2 as 827adcf7, unchanged. The host is still Linux without MSVC, and no GitHub workflow was run or pushed.

**Current daily-use conclusion:** not yet proven on the independent Windows build. The cloud code and tests provide a candidate for Windows testing, not evidence that installer, shell recovery, multi-monitor, hardware controls, real-app behavior or process tree performance are ready for daily use. Refer to [Windows acceptance checklist](windows-acceptance-2026-12-27.md) for the executable handoff.

Next: only fix further concrete, testable priority issues; do not fabricate improvements or repeat the known blocked native build.
