# Development and packaging

## Full local installation

Run `bash install.sh` from the project root in a logged-in macOS 13+ session. See the [agent guide](../agent_readme.md) for a fresh Mac and [README](../README.md) for paths and upgrades. The app and CLI run without a system Node.js installation. The build uses the Mac's native architecture and the pinned dependencies in `package-lock.json`.

## Run from a checkout

The first command below verifies KiCad 10+ and installs it if missing. See [KiCad](kicad.md) for the download size and paths. Install native Node.js 22.12 or newer with npm for development. The bootstrap toolchain used by `install.sh` is temporary. Use a normal user account and quit other instances before development runs that share the default profile.

```sh
node scripts/ensure-kicad.cjs
npm ci --include=dev --include=optional
npm test
npm start
```

In another terminal run `node cli.cjs tabs list`, then `node cli.cjs feedback`. To refresh only the personal skills and CLI, run `npm run install:agent-tools`. It uses a matching installed CLI if available. Otherwise the developer launcher depends on this checkout and Node.js. Run `bash install.sh` for a standalone install.

## Compile, install and package manually

The source installer (`bash install.sh`) builds in a private temporary directory and removes it on exit, including on failure. The manual workflow below keeps the package in `dist` for disk image creation. macOS may list this extra copy in the app launcher while it exists.

After `npm ci`, run the desired steps from the project root.

```sh
npm run package
node scripts/install-mac.cjs
npm run release:mac  # optional local disk image and checksum
```

The app is JavaScript packed with Electron. The host Node architecture selects `dist/ModelDesk-darwin-arm64/ModelDesk.app` or `dist/ModelDesk-darwin-x64/ModelDesk.app`. Use a native shell and Node installation. The packager includes app code, CLI, skill and production dependencies. Set `ELECTRON_ZIP_DIR` to the folder containing an official Electron ZIP of the locked version and matching architecture to reuse a local download.

The install step stages the bundle before replacing an existing app. It leaves projects and user settings in place. On a same-version rerun with a live app, the installer reuses the app and refreshes the tools. Quit first to replace the bundle. A disk image contains the app only. For automatic CLI and skill setup use the source installer. The local build is not notarized or signed with an Apple Developer ID. Do not commit binaries, personal models, exports, screenshots, keys or runtime state.

## Verification

Run `npm run verify` to exercise all self-contained checks. `npm test` uses generated fixtures and a STEP test cube from the pinned importer. Set `MODELDESK_TEST_STEP` to exercise an additional real STEP file. Optional `npm run test:desktop` exercises the older ten-body assembly checks and needs `MODELDESK_TEST_STEP` and `MODELDESK_TEST_PROJECT` pointing to compatible disposable test inputs. Keep other instances closed for those checks. The independent workspace, groups, materials and multi-tab smoke tests generate their own models. The full installer with `--verify` additionally runs `tests/installed-kicad.cjs` against the packaged application, in a disposable background tab. This catches differences in macOS file permissions between developer tools and the installed app.

```sh
npm run test:workspace
npm run test:groups
npm run test:materials
npm run test:tabs
npm run test:camera
npm run test:kicad
```

## Project tabs

A single BrowserWindow hosts the tab bar and one WebContentsView per project. Each tab owns a separate server, camera, renderer and selection. The active tab sets the default CLI target. All CLI sessions that need stable routing should pin `--tab ID`. Runtime files are private under `~/.modeldesk/tabs/<id>.json`. Never log their tokens. Use `MODELDESK_RUNTIME_DIR` only in isolated tests.

`npm run test:tabs` verifies a single window, parallel rendering, targeting, tab controls, folder ownership and closing. `npm run test:camera` uses synthetic frames and checks preview recovery. See [live previews](live-preview.md) to exercise the CadQuery helper.

## Workspace verification

`npm run test:workspace` launches an isolated Electron profile/runtime and generates a seven-part mechanical assembly. It exercises the project menu, empty state, part and file browsing, selection/search, focus mode and resizing, display options, sections, measurements, shortcuts and project save. It also checks toolbar bounds at 980×650. Set `MODELDESK_SCREENSHOTS` to a local directory to capture welcome, assembly, section and compact layouts. Generated fixtures and profile data are removed afterward.

`app/ui/workspace.js` owns presentation-only panel/tab/menu interactions. `viewer.js` remains the model/renderer integration and dispatches `modeldesk:state` for workspace labels. The design tokens and responsive layout live in `style.css`. Update the skill when moving user-facing controls.

`app/groups.cjs` owns named group validation, actions and portable member references. Group changes are atomic; source identity is relative path plus mesh index. Run `node tests/groups-smoke.cjs` for the isolated desktop test covering UI creation, mixed part/group state, visibility, selection, isolation, colour, save/reopen and ungroup. `npm test` also covers moved-folder and legacy-project persistence.
