<h1 align="center">
  <img src="../../src/static/icons/app/icon.svg" width="44" align="top" alt="Aevora logo" />
  Aevora Widget Library
</h1>

The **Aevora Widget Library** (`@seelen-ui/lib`) is the shared Rust + TypeScript library used by Aevora widgets, plugins
and themes. It is derived from Seelen UI 2.8.13 and keeps the `@seelen-ui/lib` package name, resource IDs and runtime
API for compatibility with existing compatible resources.

It provides generated TypeScript bindings, the `Widget` lifecycle/runtime helpers, command/event invocation wrappers,
theme styles and shared types.

## Usage

This package is a workspace dependency of the Aevora repository (`libs/core`). It is not currently published as a
standalone npm package by Aevora; use it from the monorepo:

```sh
npm run build:lib
```

Inside widgets, import the runtime from `@seelen-ui/lib` and generated types from `@seelen-ui/lib/types`.

## Contributing

Contributions are welcome! Please read the repository [contributing guidelines](../../CONTRIBUTING.md) and
[security policy](../../SECURITY.md) first. Do not edit non-English translation YAML files by hand.

## License

This npm package retains the upstream **AGPL-3.0-only** declaration. Root [`LICENSE`](../../LICENSE) retains the upstream AGPL-3.0 text; see
[`NOTICE`](../../NOTICE) and [`THIRD_PARTY_NOTICES.md`](../../THIRD_PARTY_NOTICES.md) for attribution and third-party
notices.

Upstream Seelen UI: <https://github.com/eythaann/Seelen-UI>.
