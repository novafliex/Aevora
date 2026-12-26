# Security Policy

## Supported Versions

Aevora is an independently maintained derivative of Seelen UI. Security fixes are applied to the latest published
release and the active development branch; older builds are not maintained.

| Version                                      | Security support |
| -------------------------------------------- | ---------------- |
| Latest GitHub release / active `main` branch | Supported        |
| Older releases, forks and repackaged builds  | Not supported    |

## Reporting a Vulnerability

Please do **not** report vulnerabilities to the upstream Seelen UI maintainers or use upstream support channels; they do
not maintain Aevora.

- Preferred: use GitHub's private vulnerability reporting for
  [`novafliex/Aevora`](https://github.com/novafliex/Aevora/security/advisories/new) (Security → Advisories → Report a
  vulnerability) if it is enabled for the repository.
- If private reporting is unavailable, open a minimal GitHub issue asking the maintainer for a private channel. Do not
  include exploit details, credentials, personal data or other sensitive information in a public issue.

Useful details include the Aevora version/build, Windows version, WebView2 version, steps to reproduce, impact, and
whether the issue is in Aevora-added code, inherited upstream code, or a third-party dependency.

## What to Expect

This is a small, maintainer-led project. Reports are handled on a best-effort basis: the maintainer will acknowledge
receipt when possible, investigate, and coordinate disclosure after a fix is available. No fixed response or resolution
deadline is promised.

## Security-Relevant Project Notes

- Aevora's local build (`fliex-local`) disables upstream telemetry, cloud backup, account login, Discord RPC, official
  update checks and official resource-store downloads. See `docs/architecture.md`.
- Release installers are currently unsigned. Verify downloaded files against the SHA-256 values in the GitHub release.
- Aevora keeps the upstream application identifier (`com.seelen.seelen-ui`), user data directories, process names and
  startup task for compatibility. It should not be run side by side with Seelen UI or another derivative sharing the
  same identifiers.
- Custom widgets, themes and plugins are executable resources. Only install resources from sources you trust.
- Never attach real credentials, tokens or private keys to a public issue or pull request. Redact personal paths,
  desktop screenshots, wallpapers, logs and configuration files before sharing them.
