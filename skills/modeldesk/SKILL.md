---
name: modeldesk
description: Install, launch and control the ModelDesk CAD viewer on macOS with Claude Code, Codex or another local agent. When the user mentions a demo or says they are screen recording a ModelDesk task, present the work live. Use for KiCad schematics, PCB layout, ERC, DRC, 3D board integration, live CadQuery previews, STEP, STP and STL viewing, parts, colours, sections, measurements, project state and Creality Print model import.
---

# ModelDesk CLI

## Live demos

In a ModelDesk task, **“demo” alone is enough**. Treat “this is a demo”, “demo this board” or “I'm recording my screen” as a cue to present the work live, even mid-task. Assume the audience is already watching. Choose the shots yourself and keep the requested scope. Leave OBS and recording controls alone unless explicitly asked. Ignore incidental mentions in filenames like `demo.step`.

1. **Show the subject early.** Keep ModelDesk in the foreground. Use `modeldesk tabs focus ID` to select an existing project or create a named, visible tab for a new one. Pin commands to its ID and check `feedback`. Keep unrelated windows and raw CLI output out of the shot. On an existing project, note the starting visibility and view because folder settings auto-save.
2. **Show progress as it happens.** Frame the existing model or publish the first useful shape as soon as it exists. For CadQuery use `LivePreview(preview_path, interval=0)` with `update()` and `flush()` at deliberate milestones, then `finish()`. Give each stage a short descriptive name. Keep the last good view visible during longer operations. Avoid replaying earlier stages on every rebuild.
3. **Guide the eye.** Start wide, then move in on the feature that changed. For an orbit or zoom, send small, eased camera changes through `modeldesk --tab ID live`. In Python, write `json.dumps({"cmd": "camera", "args": [json.dumps(camera)]})` as one line per pose. Wait for each reply to avoid a backlog. Hold key views long enough to read them. Keep commentary brief and tied to the visible change.
4. **Show how it works.** Choose views that explain the design. For an assembly, isolate a group, section the housing or gently explode the parts to reveal how they fit. Return to `explode 0` before measuring. For KiCad, follow a feature from schematic to layout to the populated 3D board when available. Verify each drawing or render before moving on.
5. **Finish with a clear reveal.** Undo temporary selections, overlays, sections and visibility changes. Avoid `show-all` on an existing project because it also restores removed parts. For a new build, reassemble it, make a slow final turn and hold a clean, fitted three-quarter view. Respect any requested final view. Verify the visible parts, camera and renderer with targeted `feedback` before reporting completion.

## Install or reconnect

For a new installation, read [agent_readme.md](https://raw.githubusercontent.com/Amazingct/ModelDesk/main/agent_readme.md) or the local file at the repository root. From the trusted source directory run `bash install.sh` as the desktop user on macOS 13+ with network access. Use `bash install.sh --verify` for the full test run. Check for the installed 40 mm board verification and the final ready message. The installer closes its disposable test tab. A compatible KiCad 10+ is required. If missing, setup downloads and verifies the official 10.0.9 universal suite (about 1.4 GB). Allow at least 8 GB free. The installer builds for native Apple Silicon or Intel, bootstraps Node.js if needed, installs the app and CLI, copies this skill for Claude Code and Codex, launches and checks live feedback. For an upgrade, preserve active projects and quit the app first. A developer can sync only the CLI and skills with `npm run install:agent-tools` after `npm ci`.

New installations use `~/Applications/ModelDesk.app`. System installs update in `/Applications/ModelDesk.app` when permitted. If protected, use the new per-user app printed by the installer. Use the absolute CLI path if PATH resets. You can use the skill from disk in the same conversation without waiting for automatic discovery. No account, camera or printer setup is needed for the external CLI.

```sh
export PATH="$HOME/.local/bin:$PATH"
modeldesk start
modeldesk tabs list
modeldesk feedback
```

`start` opens an installed app or reuses the running one. Before reporting success check `ready: true`, `pending: false`, `stale: false` and no renderer error. An empty tab is normal before a model is opened. Use `modeldesk status` for an import taking longer than the startup wait.

`bash install.sh` builds the app in a temporary directory and removes that directory on exit. Verify the installed copy with `modeldesk feedback`. Standalone `npm run package` builds stay in `dist` for release work and may appear as another app in macOS.

## Operate the viewer

Use `modeldesk` for ModelDesk work, even when the workspace is outside the app repository. The app can display STEP assemblies and STLs; the CLI controls the same live viewer and reports what actually rendered. Do not start with mouse, keyboard, or screen recording for supported actions.

1. Check the tab list. For parallel work, create your own named tab with `modeldesk tabs new "Agent name"`; use its returned ID with `--tab ID` on every command (or set `MODELDESK_TAB_ID`). Do not replace another agent's project or rely on the active tab. Run `modeldesk --tab ID feedback` before operating the viewer. If the app has no parts, identify the user's model folder and open it with `modeldesk folder ABSOLUTE_PATH`. ModelDesk discovers supported models and restores `<folder>/_modeldesk/project.json`. Use `modeldesk project ABSOLUTE_PATH` only for an older manifest. Do not guess a folder or model file.
2. Run `modeldesk help` for supported commands. Use `modeldesk controls JSON_OBJECT` to batch view changes. For repeated work, keep `modeldesk live` open and send newline-delimited JSON commands through its stdin.
3. Check the returned renderer report or run `modeldesk feedback`. Confirm `ready`, `error`, visible parts, selection, camera and section state before claiming success. A successful API request alone does not prove the viewer changed. Large STEP assemblies can take more than a minute to import. While `status.busy` or `feedback.pending` is true, an empty parts list is a loading state, not proof of a broken STEP file. Wait for the import command to finish and for `busy` to clear before choosing a fallback. If renderer confirmation times out, inspect `modeldesk status`: parsed parts may exist while the viewer is still loading them.
   If the completed import reports no triangles, the STEP reader found body records but no displayable geometry. Use separately exported STL parts when available, and verify the fallback rendered.
4. Use `modeldesk snapshot ABSOLUTE_PNG_PATH` only when the user asks to see an image or appearance needs visual inspection. Keep snapshots with the current project. Use UI automation only for an action the CLI cannot perform, and verify that action afterward.

Useful commands: `view iso|front|back|top|bottom|left|right|fit`; `reveal` opens the current project folder in Finder; `grid on|off`; `dimensions on|off`; `section x|y|z 50 --flip` or `section off`; `select PART_NAME --add` for multi-selection; `show`, `hide`, `remove`, `restore`, `color`, `measure`, `save`, and `feedback`. `remove` changes the project view, not the source STEP file. Folder projects auto-save settings in `_modeldesk/project.json` and reference geometry by paths relative to the folder. `status.importErrors` reports files that could not render.

Selecting one part automatically shows its outline and X/Y/Z bounding dimensions. Use `measure angle` with three XYZ points (vertex second) or `measure circle` with three points on a rim to get angle, diameter, and circumference; inspect `feedback` for numeric results. Circle fits are approximate because the viewer receives tessellated meshes.

To change geometry, edit and regenerate the source in the CAD tool, then let ModelDesk reload the STEP/STL or run `modeldesk reload`. Verify the new geometry with `modeldesk feedback`.

`modeldesk print-part PART_NAME` exports an STL and imports it into Creality Print for review. The CLI does not slice or start a physical print. Verify the chosen part and build plate in Creality Print before any print workflow. Never expose the local API token or commit personal project files.

Camera references: `modeldesk webcam on|off|devices|status`; `modeldesk webcam on DEVICE_ID`; `modeldesk webcam capture /absolute/project/_modeldesk/References/reference.png`. Capture returns a local PNG path: inspect that image before answering what the camera sees. Camera access requires OS permission, starts off, and never records audio. Closing the floating Camera panel stops its tracks. `feedback` reports webcam and build status.

Live CAD previews: `modeldesk build working "Stage" /absolute/project/_modeldesk/Preview/working.step` imports a completed milestone and waits for the renderer. Use `build complete "Done" PATH`, `build error "Reason"`, or `build idle ""`. The repository's `integrations/modeldesk_preview.py` exports CadQuery stages atomically through `publish(shape, output, stage, complete=False)`. Keep one preview path, isolate it when appropriate, and restore the final assembly afterward. This displays exported stages, not intermediate operations inside the CAD kernel. References do not supply accurate physical scale without known dimensions.

## Tabs and parallel agents

One window holds independent projects. Click **+** or press ⌘T for a tab, ⌘W to close it, and Control+Tab or Control+Shift+Tab to cycle. Opening a folder from a populated viewer creates a tab. Selecting an already-open folder focuses its existing tab. Closing the last project leaves an empty tab.

```sh
modeldesk tabs list
modeldesk tabs new "Review" --background
modeldesk --tab tab-2 folder /absolute/path/to/model-folder
modeldesk --tab tab-2 feedback
modeldesk --tab tab-2 live
modeldesk tabs focus tab-2
modeldesk tabs close tab-2
```

Use the ID returned by `tabs new` or `tabs list`. The example assumes `tab-2`. Without a target the CLI follows the active tab. Always pass `--tab ID` or set `MODELDESK_TAB_ID` for repeated commands. An explicit ID takes precedence. A closed target fails. Omit `--background` when the user should see the new project right away. A background tab keeps rendering while the user works elsewhere.

The CLI's `folder` command loads the targeted tab. Never replace another project accidentally. Each tab has an independent selection, camera, renderer and settings. Two tabs cannot write to the same project folder, even through symlinks. Use separate source copies as well for concurrent edits. Tab IDs last until the app quits.

## KiCad electronics projects

Open a free tab for a standalone project. For combined CAD and PCB work, open the mechanical folder and then use `kicad link FILE`. A folder with a single top-level KiCad project is discovered automatically. Use the ID of the correct tab for every step.

```sh
modeldesk --tab ID kicad open /path/to/control.kicad_pro
modeldesk --tab ID kicad view schematic
modeldesk --tab ID kicad view layout
modeldesk --tab ID kicad check all
modeldesk --tab ID kicad view 3d
modeldesk --tab ID kicad status
modeldesk --tab ID feedback
```

- Source files may be `.kicad_pro`, `.kicad_sch` or `.kicad_pcb`. Use KiCad or edit the actual design files for changes. The app renders saved same-basename designs. A schematic-only save refreshes the schematic without rebuilding the 3D assembly. Update and save the PCB in KiCad to sync board changes.
- `kicad check erc` and `kicad check drc` run the respective KiCad checks. Inspect returned counts and reports before claiming a pass. Check results expire on refresh. The panel lists non-excluded findings. These checks cannot certify the hardware.
- The 2D drawing viewer offers sheets and front/back copper with silkscreen and outline. Check `feedback.drawing.ready` and `drawing.view`. The 3D viewport snapshot is separate. `kicad status` reports export errors and warnings, including missing component models. Wait for `syncing` to clear. Failed exports may leave the last good geometry visible.
- The generated STEP is under `_modeldesk/KiCad`. Change STEP alignment with `kicad origin X_MM Y_MM`, then `view fit` and check 3D bounds. Refresh external library or nested-sheet changes with `kicad refresh`. The CLI uses its own KiCad documents directory by default to avoid scanning personal plug-ins. Check custom model paths and export warnings if third-party libraries are missing. See [KiCad guide](https://github.com/Amazingct/ModelDesk/blob/main/docs/kicad.md).

- Check `modeldesk --tab ID kicad status` for `renderMode`. In `detailed` mode the live board shows outer copper, pads, vias, translucent mask, silkscreen and available component colors. Check `feedback.parts[].material.vertexColors` for multicolor components and `opacity` for mask layers. A solid color overrides face colors. Use `modeldesk --tab ID color PART_ID '#ffffff'` to restore them.
- In `step` mode check `warnings` for the detail failure. The generated mechanical STEP stays separate from the temporary display mesh. Use `kicad refresh` to retry. Older installations without `renderMode` only show the mechanical export.

### Multiple live boards in one tab

Start with the KiCad project or mechanical folder. Use **Boards → + Link board** or the project menu’s **Link board to assembly**. Repeat `kicad link FILE` for each additional design. Each link gets a collapsible Assembly group. One design can be linked once. Same-named designs in separate folders are supported. New boards are placed beside existing boards with a 10 mm gap. Verify the intended placement before checking fit.

```sh
modeldesk --tab ID kicad link /path/to/other.kicad_pcb
modeldesk --tab ID kicad list
# Use actual IDs from the list.
modeldesk --tab ID kicad select pcb-2
modeldesk --tab ID kicad place 0 0 15 0 0 90 pcb-2
modeldesk --tab ID kicad view 3d
modeldesk --tab ID view fit
modeldesk --tab ID feedback
```

- `kicad place X Y Z RX RY RZ [BOARD_ID]` sets absolute assembly placement, defaulting to the selected board. Rotations in degrees around fixed X, Y, Z axes at the exported origin precede translation in mm. The local STEP and KiCad design retain their coordinates. Use **Boards → Apply** for the same operation.
- Inspect all `feedback.kicadBoards` for `syncing`, `errors`, `warnings` and `renderMode`. `feedback.kicad` remains the selected design. Match `parts[].boardId` and `groups[].boardId`, use part IDs for repeated names and verify bounds and visibility. Board group membership follows the design. `drawing.boardId` identifies the displayed sheet or layout.
- Select the board before running `kicad status`, `kicad refresh`, `kicad check`, `kicad origin` or changing drawing views. Other boards continue syncing. `reload` refreshes all. Checks cover each project individually. `kicad unlink BOARD_ID` removes the link and its preview while keeping the design files. Links, origins, placements and active design persist in the assembly's `_modeldesk/project.json` using relative paths. Keep linked folders together when moving projects.
- API: `GET /api/kicad/list`, POST `/api/kicad/select` and `/api/kicad/unlink` with `{id}`, POST `/api/kicad/place` with `{id,position:[x,y,z],rotation:[rx,ry,rz]}`. Verify with `npm run test:kicad`.

## Live Python previews

When generating models with CadQuery, show completed stages with the installed helper. Use the user's existing CadQuery Python environment. Set `PYTHONPATH="$HOME/.local/share/modeldesk${PYTHONPATH:+:$PYTHONPATH}"` and `MODELDESK_TAB_ID` in that process. Use a dedicated preview path inside the open project, keep it separate from production exports and never overwrite a user's source. Read [the live preview guide](https://github.com/Amazingct/ModelDesk/blob/main/docs/live-preview.md) for a runnable example.

```python
from modeldesk_preview import LivePreview
with LivePreview(preview_path) as live:
    base = make_base()
    live.update(base, "Base")
    body = add_features(base)
    live.update(body, "Features")
    result = live.finish(add_cover(body), "Cover fitted")
```

Replace the example functions with the actual modeling steps. Each accepted update copies the current shape and exports it in one background worker. Updates within 0.75 seconds or while busy are skipped. Call `flush()` to inspect an accepted milestone. Always call `finish()` with the original final shape or assembly, then verify targeted `feedback`, visible bodies, bounds and build status. The helper cannot show partial results from inside one CAD operation. Export and import consume CPU and memory. For slow models, increase `interval` or send fewer stages.

## Workspace navigation

The dark workspace groups project actions under the project-name menu. The left browser has Assembly and Files tabs; the right inspector has Part, Section, Measure, and Print tabs. Grid, axes, feature edges, dimensions, and explode are available in Display below the canvas. At narrow widths, the toolbar explode slider moves out of view but remains available in Display. Right/Back/Left/Bottom views are available through the camera-view menu when not shown directly; Front and Top also move into that menu in the narrowest canvas layout.

Use the existing CLI commands for model and camera changes and verify `modeldesk feedback` as before. Layout-only actions (collapsing sidebars, inspector tabs, focus mode) have no CLI endpoint; use UI automation only if those actions are needed. Shift+F toggles focus mode and restores the previous arrangement; / focuses part search; ? opens shortcuts. Camera opens a movable reference panel.

`node tests/workspace-smoke.cjs` exercises the redesigned workspace with generated geometry and isolated runtime/profile directories. It verifies UI/CLI synchronization, panel layout at the 980×650 minimum window size, selection, measurement, sectioning, and save behavior without touching user projects.

## Named component groups

Group related bodies (for example a populated PCB) without merging or changing source geometry. Groups are saved with the project using relative source paths and imported body indices. The Assembly browser shows collapsible groups with visibility checkboxes; select bodies and choose **Group selected parts**. The group menu supports isolation, rename, membership changes and **Ungroup (keep parts)**. A part may belong to more than one group; actions affect the actual shared part. Selecting a part highlights every group that contains it, including collapsed groups. The count on each highlighted row shows selected members / total members.

```sh
modeldesk group list
modeldesk group create "Keypad PCB" PART_ID PART_ID
modeldesk group create "Selected hardware"  # uses current selection
modeldesk group add "Keypad PCB" PART_ID
modeldesk group subtract "Keypad PCB" PART_ID
modeldesk group hide "Keypad PCB"
modeldesk group show "Keypad PCB"
modeldesk group select "Keypad PCB"
modeldesk group isolate "Keypad PCB"
modeldesk group color "Keypad PCB" '#267A56'
modeldesk group collapse "Keypad PCB"
modeldesk group expand "Keypad PCB"
modeldesk group rename "Keypad PCB" "Populated keypad"
modeldesk group delete "Populated keypad"  # removes group only, keeps bodies
```

Use explicit `--tab ID` as usual. IDs or unique exact part names are accepted; duplicate names require IDs. Group names must be unique. `group list` reports member IDs, counts and mixed visibility; `feedback.groups` confirms renderer visibility after group commands. Hidden members remain individually accessible; show does not restore removed bodies. Existing ordinary part commands still target individual bodies. Groups do not fuse meshes, change CAD geometry or make members rigid during explode. Print/export remains per body. Group identity survives reopening or moving the project folder, but a source re-export that changes body ordering requires checking membership, just like existing per-body settings.

API: `GET /api/groups`, `POST /api/group` with `action`, `id` (or `name` for create), optional `parts` array, `name` for rename or linear RGB `color`. Omitted parts on create/add/subtract use the current selection. `delete` is ungroup, never source deletion. Verify with `node tests/groups-smoke.cjs` and `npm test`.

## Display materials and screen artwork

`modeldesk material PART_ID_OR_NAME JSON_OR_FILE` assigns a saved display finish;
`null` resets the default. JSON fields: `metalness` and `roughness` (0..1),
`emissiveIntensity` (0..2). Use `color` separately for the base colour.
A local JSON file avoids passing large artwork through command arguments.
Optional `texture` contains `png` (embedded PNG data URL, under 1 MB), `origin`
(world XYZ at bottom left), perpendicular unit vectors `u` and `v`, and positive
`width`/`height` in model units. Artwork is fitted with preserved aspect ratio
and padding on a dark screen background. Set the screen colour to white.
It is planar projection across a whole body, not face selection or UV unwrapping;
use a separate display/glass body. These finishes affect viewing only, never CAD
or print geometry. Material projects add a studio reflection environment.
Authenticated `/api/material` accepts `{ids:[...],material:{...}}` for a batch;
invalid requests do not partially apply. Materials travel in `_modeldesk/project.json`,
including embedded art, and survive reload and folder relocation.
Verify `feedback.parts[].material` reports the applied values and `textured:true`
after rendering; inspect a snapshot for orientation. The current UI has colour
controls; extended finish and artwork settings use the CLI/API.
`node tests/materials-smoke.cjs` tests desktop rendering, reset and persistence.
