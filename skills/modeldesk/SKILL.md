---
name: modeldesk
description: Control the local ModelDesk Mac CAD viewer through its modeldesk CLI for PetalFlow or other STEP/STL assemblies. Use for views, parts, colours, sections, measurements, project state, and Creality Print model import; not for editing source CAD geometry or controlling unrelated apps.
---

# ModelDesk CLI

Use `modeldesk` for ModelDesk work, even when the chat workspace is outside the app repository. The app can display STEP assemblies and STLs; the CLI controls the same live viewer and reports what actually rendered. Do not start with mouse, keyboard, or screen recording for supported actions.

1. Run `command -v modeldesk` and `modeldesk feedback`. If the app is not running, open `/Applications/ModelDesk.app`, wait for startup, and retry. If the app has no parts, identify the user's model folder and open it with `modeldesk folder ABSOLUTE_PATH`. ModelDesk discovers supported models and restores `<folder>/_modeldesk/project.json`. Use `modeldesk project ABSOLUTE_PATH` only for an older manifest. Do not guess a folder or model file.
2. Run `modeldesk help` for supported commands. Use `modeldesk controls JSON_OBJECT` to batch view changes. For repeated work, keep `modeldesk live` open and send newline-delimited JSON commands through its stdin.
3. Check the returned renderer report or run `modeldesk feedback`. Confirm `ready`, `error`, visible parts, selection, camera and section state before claiming success. A successful API request alone does not prove the viewer changed. Large STEP assemblies can take more than a minute to import. While `status.busy` or `feedback.pending` is true, an empty parts list is a loading state, not proof of a broken STEP file. Wait for the import command to finish and for `busy` to clear before choosing a fallback. If renderer confirmation times out, inspect `modeldesk status`: parsed parts may exist while the viewer is still loading them.
   If the completed import reports no triangles, the STEP reader found body records but no displayable geometry. Use separately exported STL parts when available, and verify the fallback rendered.
4. Use `modeldesk snapshot ABSOLUTE_PNG_PATH` only when the user asks to see an image or appearance needs visual inspection. Keep snapshots with the current project. Use UI automation only for an action the CLI cannot perform, and verify that action afterward.

Useful commands: `view iso|front|back|top|bottom|left|right|fit`; `reveal` opens the current project folder in Finder; `grid on|off`; `dimensions on|off`; `section x|y|z 50 --flip` or `section off`; `select PART_NAME --add` for multi-selection; `show`, `hide`, `remove`, `restore`, `color`, `measure`, `save`, and `feedback`. `remove` changes the project view, not the source STEP file. Folder projects auto-save settings in `_modeldesk/project.json` and reference geometry by paths relative to the folder. `status.importErrors` reports files that could not render.

Selecting one part automatically shows its outline and X/Y/Z bounding dimensions. Use `measure angle` with three XYZ points (vertex second) or `measure circle` with three points on a rim to get angle, diameter, and circumference; inspect `feedback` for numeric results. Circle fits are approximate because the viewer receives tessellated meshes.

CadQuery generates the PetalFlow models. If asked to alter geometry, edit and regenerate the CAD source; then let ModelDesk reload the STEP/STL or run `modeldesk reload`. ModelDesk itself is the viewer, not a CAD authoring tool.

`modeldesk print-part PART_NAME` exports an STL and imports it into Creality Print for review. The CLI does not slice or start a physical print. Verify the chosen part and build plate in Creality Print before any print workflow. Never expose the local API token or commit personal project files.
