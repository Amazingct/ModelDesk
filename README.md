# ModelDesk

A local Mac desktop viewer for following CadQuery changes together. Version 0.1.

## Start

Install the Mac app from the latest DMG in Releases by dragging ModelDesk into Applications, then open it from Applications or the Dock. The build is for Apple Silicon and is not yet notarized for public distribution. The repository contains the app source; personal CAD models and saved projects stay local.

For development: `npm ci`, then `npm start`. Node.js 22.12 or newer is required for development and the CLI; the packaged app includes its own runtime.

## Working together

1. Open Folder: choose any folder containing STEP, STP, or STL files. ModelDesk discovers and loads them recursively, including files added since the previous visit. The Project files list lets you browse and reload individual models. Show in Finder opens the current project folder directly. You can still open a single model separately.
2. Click a part in the viewport or Assembly list. Its outline and overall X, Y and Z dimensions appear on the model in millimetres. Turn Dimensions off in the viewport to hide those labels.
3. Use a checkbox to hide a part, Isolate to focus on it, and Show all to restore hidden or removed parts. Remove only removes it from the project view; it never deletes a source file.
4. Choose a colour for the selected part, or use Colour by part to assign a distinct palette. For folder projects, ModelDesk saves colours, visibility, names, selections and view settings automatically. Save Project writes immediately.
5. Edit the CadQuery source and export the same STEP/STL path. ModelDesk polls loaded files every 1.4 seconds and reloads changed geometry. Export atomically (temporary file then rename) to avoid reading an unfinished write. If an export fails to load, fix it and export again or use the CLI reload command.
6. Every opened folder becomes a project. ModelDesk creates `<folder>/_modeldesk/project.json` and stores its own exports in `<folder>/_modeldesk/Print`. Reopen the same folder to restore its settings and discover new models. The project file references geometry by paths relative to the folder; keep `_modeldesk` with the models when moving it. Older `.modeldesk.json` manifests remain readable through Open Project.

Use Measure to pick two points for distance, or choose Angle or Circle and pick three points. For an angle, pick an endpoint, the vertex, and the other endpoint. For a circle, pick three points on its rim; ModelDesk shows diameter and circumference. These are measurements of the displayed mesh, so circle values are approximate and the automatic X/Y/Z labels are bounding sizes, not every feature edge. Snapshots include the dimension labels.

Part identity uses the source file plus mesh order. Colours and visibility persist when the export keeps its body order; inserting or reordering bodies can shift those assignments. STEP assembly hierarchy is retained as a path tooltip; the first version shows a flat part list grouped by source file.

## Navigation and measuring

- Left drag: orbit. Middle or right drag: pan. Shift + middle drag: orbit.
- Scroll/trackpad scroll: zoom. F: fit visible parts. Double-click: orbit around a part.
- Front, Top, Right, Bottom and Isometric buttons; orthographic/perspective switch. The CLI also offers Back and Left.
- Measure/M: click two surface points. The result is a mesh point-to-point distance, not a CAD edge/radius constraint. Escape clears it. Measure with Explode at zero for actual assembled distances.
- Bounding size is the imported mesh's axis-aligned size. STEP is tessellated at 0.1 mm deflection; curved extrema and picked points are approximate. STL has no unit metadata and is interpreted as mm.
- Section Analysis cuts along X, Y or Z at 0–100% of the non-removed assembly bounds. Hidden parts still count toward these bounds; exploded offsets do not. Flip Side reverses the retained half. Fill Cut Faces uses a stencil cap to show the cut material of closed meshes; open or non-manifold STLs may not cap correctly. This is an inspection view and does not modify/export cut geometry. Explode is a viewing aid, not a disassembly simulation.
- Grid and Axes can be switched off independently to inspect the underside.
- Edges toggles feature lines. Snapshot downloads a PNG of the viewport. Right-click a part in the viewport or Assembly list to export just that part as an STL and import it through Creality Print’s Model File command. On macOS, Command-click parts to select or deselect multiple items; Control-click works too. Check orientation, supports and slicing there before sending to the printer. Exported STLs go into the project’s `_modeldesk/Print` folder, centred in X/Y with their lowest point at Z=0. Check orientation and supports in the slicer.

## Agent CLI

Run the app first. `node cli.cjs help` lists commands. The executable can also be called directly as `./cli.cjs`.

```sh
./cli.cjs open /path/to/assembly.step --replace
./cli.cjs folder /path/to/project
./cli.cjs reveal  # open the current project folder in Finder
./cli.cjs list
./cli.cjs hide PART_ID
./cli.cjs show PART_ID
./cli.cjs select PART_ID
./cli.cjs color PART_ID '#DFA16C'
./cli.cjs isolate PART_ID
./cli.cjs view top
./cli.cjs grid off
./cli.cjs section y 50 --flip
./cli.cjs section off
./cli.cjs explode 20
./cli.cjs edges on
./cli.cjs dimensions on
./cli.cjs projection orthographic
./cli.cjs measure 0 0 0 3 4 0
./cli.cjs measure angle 1 0 0 0 0 0 0 1 0
./cli.cjs measure circle 1 0 0 0 1 0 -1 0 0
./cli.cjs measure clear
./cli.cjs feedback
./cli.cjs snapshot /path/to/view.png
./cli.cjs reload
./cli.cjs save
./cli.cjs project /path/to/old-project.modeldesk.json  # legacy
```

Commands return JSON. Every view/part control waits for the renderer to acknowledge the resulting revision (up to 30 seconds). A successful API write alone is not treated as a successful visual update. `feedback` returns the actual camera position, target, zoom and projection; viewport size; part colours and bounds; visible/removed parts and selection; camera-frustum and section clipping status; actual section coordinate and retained side; measurement endpoints and distance, angle or fitted circle; rendered revision, error state and timestamps. A heartbeat distinguishes an idle viewer from one that is disconnected. `status` includes the full server state and renderer report. `inCameraFrustum` is a bounding-box test, not an occlusion guarantee.

`folder DIRECTORY` loads all supported models and restores `_modeldesk/project.json` when present. `save` writes it immediately; changes also save automatically. `status` includes import errors for files the STEP reader could not display.

The CLI covers project/file operations, colours, rename/remove/restore/isolate, named or custom cameras, projection, fit, grid, axes, edges, dimension labels, explode, all section options, part-list search, measurement mode or numeric endpoints, snapshots and printer operations. `controls JSON_OBJECT` batches changes into one rendered update. For example:

```sh
./cli.cjs controls '{"grid":false,"axes":false,"view":"front","section":{"enabled":true,"axis":"y","percent":50,"flip":true,"caps":true}}'
./cli.cjs camera '{"position":[300,-400,300],"target":[0,0,120],"up":[0,0,1]}'
```

Use structured feedback for routine agent work. Request a PNG snapshot only when appearance or geometry needs visual inspection; it captures just this app’s viewport, not the screen. No screen-recording permission is needed. The `modeldesk live` command keeps one CLI process open for rapid commands. Send one JSON object per line, such as `{"id":1,"command":"view","args":["bottom"]}`; each line returns one compact JSON reply with the same ID. Add `"verbose":true` to receive the full renderer report. This avoids launching a new CLI process for every adjustment. Use `select PART_NAME --add` to add or remove a part from the selection by CLI. Use `print-part PART_NAME` to export and import a part into Creality Print, or add `--export-only` to save its STL without opening the slicer.

Both sidebars have draggable edges; widths are remembered for the next launch.

`list` returns IDs, names, source paths, colours, visibility, triangle counts and dimensions. Source files are watched automatically. A loopback-only HTTP API is started on an available port. The local runtime descriptor is stored with owner-only permissions in `~/.modeldesk/runtime.json`; it contains the API token. Do not share it. The renderer has no Node access. Imported names are rendered as text.

## Printer integration — experimental

The current adapter reads stock Creality status over port 9999 and uploads an existing `.gcode` file through the Creality HTTP upload endpoint. Model import uses macOS Accessibility to operate Creality Print’s File → Import → Model File dialog; macOS may ask you to grant ModelDesk control of the computer. If that permission is declined, the STL remains saved in the project `_modeldesk/Print` folder for manual import. This is not a slicer. STEP and STL must first be sliced for the correct printer and material. It does not send a start command; start on the printer after clearing the bed. A successful HTTP response only confirms the transport response, not successful printing.

```sh
./cli.cjs printer-status PRINTER_IP
./cli.cjs upload PRINTER_IP /path/to/sliced.gcode
```

The printer at the last known address refused the status connection during development, so hardware upload compatibility is not verified. The adapter needs testing against the connected Ender-3 V3 KE firmware. No print was started during app development.

## Implementation and checks

Electron desktop shell; Three.js viewport; OpenCascade via `occt-import-js` for STEP, running in a worker thread so importing does not block the API; Three.js STLLoader for STL. Everything operates locally after installation.

Some STEP exports contain named body records that this OpenCascade reader cannot triangulate. ModelDesk reports this as an import error and retains the current assembly when a replacement fails. Export individual STL parts from the source CAD tool to inspect such assemblies.

`npm test` checks folder discovery and per-folder persistence, control validation and persistence, renderer feedback, STL dimensions, access protection, visibility and colour persistence, reload, and source preservation. Set `MODELDESK_TEST_STEP` to run the optional PetalFlow assembly check. `node tests/desktop-smoke.cjs` exercises the Mac window, real STEP rendering, colour assignment and project save. `node tests/dimensions-smoke.cjs` checks selected-part labels, snapshot output and angle measurement. `node tests/folder-smoke.cjs` verifies folder projects through a desktop close and reopen. `node tests/inspection-smoke.cjs` tests the real Electron viewer through CLI commands: all three section axes, grid, camera, measurements, hide/show, saved state and snapshots. `npm run package` creates the Apple Silicon app; `npm run release:mac` creates the DMG and checksum. Set `ELECTRON_ZIP_DIR` to use a directory containing a predownloaded official Electron ZIP when building offline.

References: https://github.com/kovacsv/occt-import-js and https://github.com/CrealityOfficial/CrealityPrint . Dependencies retain their own licences. This project has no redistribution licence chosen yet.

See [agent_readme.md](agent_readme.md) for agent workflows and [docs/development.md](docs/development.md) for building, testing and release steps.

To make the CLI and Codex skill available in other chats on this Mac, run `npm run install:agent-tools` from this repository. The reusable skill is versioned at [skills/modeldesk/SKILL.md](skills/modeldesk/SKILL.md). Restart an existing Codex chat if it does not pick up the newly installed skill.
