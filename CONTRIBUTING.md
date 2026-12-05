# Contributing

## Development

Requires Node 22+ (`nvm use` picks the version in `.nvmrc`).

```sh
npm install
npm run dev        # rebuild on change and restart a local server on :8787
npm run check      # typecheck, lint and tests, the same as CI
npm run format     # fix formatting and import order
```

Other scripts: `build`, `typecheck`, `lint`, `test`, `test:watch`. CI runs `check` and `build` on Node 22 and 24 for every pull request.

Tooling: TypeScript 7 for type checking and builds, Vitest for tests, and Biome for linting and formatting (one dependency instead of ESLint plus Prettier).

## Releasing

Publish a GitHub release with a tag like `v0.1.2` (Releases, then Draft a new release). The `Release` workflow sets the package version from the tag, runs the full check, and publishes to npm with provenance. npm trusts the workflow directly (trusted publishing), so no token or 2FA code is involved. The version in `package.json` is only a placeholder between releases.

### Choosing the version

Versions are `X.Y.Z`. Pick the number from what users of the package will notice:

- **Z** (`0.8.0` to `0.8.1`): bug fixes only. Nothing new to learn, nothing behaves differently except what was broken.
- **Y** (`0.8.0` to `0.9.0`): new behaviour, a new command, flag, setting or environment variable, or anything that now runs on its own (such as a git hook doing a fetch). Before 1.0, a breaking change also goes here.
- **X** stays at `0` until we decide the commands, the MCP tools and the server API are stable. Going to `1.0.0` is that decision, not a side effect of a release.

A release with fixes and a new behaviour takes the bigger bump (Y).

Batch releases: each one asks every teammate to update. Let fixes collect on main and release them together, unless one fixes something people are hitting right now. Changes to files the package does not ship (`docs/`, CI, tests, this file) need no release: npm ships only `dist`, `README.md` and `LICENSE`.
