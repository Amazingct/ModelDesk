# Development and release

## Requirements

- macOS on Apple Silicon for the desktop build.
- Node.js 22.12 or newer and npm.
- Creality Print only when testing the optional import action.

## Run from source

```sh
npm ci
npm start
```

Run `npm run install:agent-tools` to install the versioned Codex skill and link the CLI in `~/.local/bin`. In another terminal, run `modeldesk help` (or `node cli.cjs help` without installation). The server listens only on loopback and gives the app a per-run API token. The token is stored in a user-only runtime file; never add it to Git.

## Test

```sh
npm test
```

The core suite uses a generated STL and does not need PetalFlow files. Large STEP assemblies can take a minute or more; an empty list while `status.busy` is nonempty means loading is still underway. To run the optional visual checks with your own ten-body assembly, set `MODELDESK_TEST_STEP` to an absolute STEP path and `MODELDESK_TEST_PROJECT` to an absolute project-manifest path, then run `node tests/menu-resize-smoke.cjs` or `node tests/inspection-smoke.cjs`. These checks write temporary snapshots and projects under the system temporary directory. Close any other running ModelDesk instance first, because Electron uses a single-instance lock.

## Package for Mac

```sh
npm run package
npm run release:mac
```

`package` creates `dist/ModelDesk-darwin-arm64/ModelDesk.app`. `release:mac` wraps it in a DMG with an Applications shortcut and writes a SHA-256 checksum. The source packager excludes personal saved projects, exported STLs, screenshots, tests, and Git internals. The app is currently unsigned and not notarized. It is intended for local or controlled sharing; a public release needs a signing/notarization pass and an explicit license decision.

The source repository is private. Dependencies have their own licenses; this project currently has no permission-granting redistribution license.
