# ModelDesk agent guide

ModelDesk is a local Apple Silicon STEP/STL viewer with a command-line interface for collaborating with a human on CAD projects. Read this file before automating the app. The reusable Codex skill lives in [skills/modeldesk/SKILL.md](skills/modeldesk/SKILL.md); run `npm run install:agent-tools` after cloning to install that skill and the CLI for other chats on the same Mac.

## Operating contract

- Keep the human's source STEP/STL files and saved `_modeldesk` settings and legacy `.modeldesk.json` files intact unless explicitly asked to change them. `remove` only removes a part from the current view.
- Use the CLI for routine changes and `feedback` to verify the renderer applied them. Ask for a viewport snapshot only when geometry or appearance needs visual inspection.
- Do not start a physical print from a model file. `print-part` exports an STL and imports it into Creality Print; the human still chooses orientation, supports, slicing settings, and print start.
- Never print or commit the local API token in `~/.modeldesk/runtime.json`.
- A folder project discovers STEP/STP/STL files recursively and keeps its settings in `<folder>/_modeldesk/project.json`. It references models by relative path and does not embed geometry. Keep `_modeldesk` with the folder when moving it.

## Start and inspect

Open ModelDesk.app, then open a folder with STEP/STP/STL files. Older `.modeldesk.json` project files and single models still open. Run `modeldesk help` for the current command list. The CLI requires Node.js 22.12 or newer and a running ModelDesk app.

```sh
modeldesk folder /absolute/path/to/model-folder
modeldesk reveal  # opens that folder in Finder
modeldesk feedback
modeldesk list
```

`folder` loads the discovered models and restores saved names, colours, visibility, selection and view. Changes save automatically under `_modeldesk`; `save` flushes immediately. `status.importErrors` lists models that failed to import. Never mistake a discovered file for a rendered part.

`feedback` reports the camera, grid, axes, projection, selection IDs, visible parts, bounds, section plane, measurement and errors. A control command waits for the viewer to acknowledge it. A stale or missing report means the app may be closed or unresponsive. For large STEP files, `busy` or `pending` means the import is still working even if the parts list is temporarily empty. Do not switch to separate STLs until the import has completed or returned a real error; after an acknowledgment timeout, check `modeldesk status` for parsed parts before assuming failure.

Some STEP files contain named body records but no usable triangles from the bundled OpenCascade reader. When ModelDesk reports this after import completes, use separately exported STL parts if available and explain that the STEP geometry could not be displayed. Do not describe a body count alone as a successful import. A failed replacement keeps the current assembly visible.

For repeated commands, run `modeldesk live` and send one JSON object per line. It keeps a CLI process open and returns a compact confirmation with the same ID. Add `"verbose":true` for the full report.

```json
{"id":1,"command":"controls","args":["{\"grid\":false,\"view\":\"bottom\"}"]}
{"id":2,"command":"feedback","args":[]}
```

## Common changes

```sh
modeldesk view iso
modeldesk grid off
modeldesk section y 50 --flip
modeldesk section off
modeldesk color PART_NAME '#3B82F6'
modeldesk select PART_NAME
modeldesk select ANOTHER_PART --add
modeldesk hide PART_NAME
modeldesk show PART_NAME
modeldesk remove PART_NAME
modeldesk restore PART_NAME
modeldesk dimensions on
modeldesk measure 0 0 0 3 4 0
modeldesk measure angle 1 0 0 0 0 0 0 1 0
modeldesk measure circle 1 0 0 0 1 0 -1 0 0
modeldesk snapshot /absolute/path/to/view.png
modeldesk save
```

Selecting one part shows its outline and three overall bounding dimensions on the model; `dimensions off` hides those labels. Angle uses three points with the vertex second. Circle uses three points around the rim and reports fitted diameter and circumference. The STEP/STL viewer has tessellated meshes, so circle values are approximate and automatic labels do not describe every geometric edge. `feedback` returns `selectedPartDimensions` and the current measurement result.

`select --add` toggles a part in the multi-selection. In the UI, Command-click is the Mac shortcut. The view's `remove` state and colours are saved in the project file, while the underlying STEP/STL remains untouched.

## CAD and print workflow

CadQuery is used for the PetalFlow models; ModelDesk reads the generated assembly STEP or print STLs. A single STEP may contain multiple named bodies with their positions already embedded. Imported STLs are assumed to use millimetres. ModelDesk watches source files and reloads when they change.

`modeldesk print-part PART_NAME` exports one body as a binary STL in the folder project's `_modeldesk/Print` folder and imports it through Creality Print's File > Import > Model File dialog. The export is centred in X/Y with its lowest Z at zero. `--export-only` saves the STL without opening Creality Print. Creality Print import requires macOS Accessibility permission for ModelDesk; report a permission failure rather than claiming the import succeeded. Verify the selected part, orientation and build plate in Creality Print before any print.

## Code and tests

- `app/server.cjs`: local authenticated API, project state, imports and STL export.
- `app/import-worker.cjs`: STEP/STL decoding off the UI thread.
- `app/ui/`: Three.js viewer and controls.
- `app/creality-import.applescript`: Creality Print's own import dialog.
- `cli.cjs`: human and agent command surface.
- `scripts/package.cjs`: Mac packaging.

Run `npm ci`, then `npm test`. Optional desktop tests use local model fixtures through `MODELDESK_TEST_STEP` and `MODELDESK_TEST_PROJECT`; do not commit those fixtures or the saved project. See [development and release guide](docs/development.md).
