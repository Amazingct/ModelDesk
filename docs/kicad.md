# KiCad projects in ModelDesk

The installer checks for [KiCad 10 or newer](https://www.kicad.org/download/macos/). If needed, it downloads the official universal 10.0.9 disk image, verifies the pinned SHA-256 checksum and installs the suite in `~/Applications/KiCad-10`. Allow about 1.4 GB of download and 8 GB of available disk space for a fresh installation. Existing compatible installs stay in place. ModelDesk uses the local [KiCad CLI](https://docs.kicad.org/10.0/en/cli/cli.html) for drawing, model and rule-check exports.

ModelDesk sets [KiCad’s `KICAD_DOCUMENTS_HOME`](https://docs.kicad.org/10.0/en/kicad/kicad.html) for its CLI subprocesses to a dedicated folder under `~/Library/Application Support/ModelDesk` unless explicitly set. This keeps routine checks from scanning personal Documents plug-ins. It leaves the KiCad GUI configuration in place. Projects relying on plug-ins or third-party models in KiCad’s default Documents directory may need explicit library paths. Check export warnings and compare the result with KiCad before relying on clearances.

## Review a design

1. Click **Open KiCad** and pick a `.kicad_pro`, `.kicad_pcb` or `.kicad_sch` file in a writable project folder. ModelDesk looks for the matching board and schematic by basename. A folder containing a single project can also be opened directly.
2. Choose **Schematic** for sheet navigation or **Layout** for front and back copper, silkscreen and outline. Drag to pan, scroll to zoom and press **F** to fit. The back layer is viewed in board coordinates. These are read-only SVG exports. Use KiCad or a local coding agent to edit the source.
3. **3D model** combines the live board preview with the folder's other STEP, STP and STL models. Missing component libraries can produce an incomplete board. Review the warnings in **Checks**, especially before checking clearance.
4. **Checks** runs electrical rules on the saved schematic and design rules on the saved PCB. The report lists KiCad's errors and warnings. It includes unconnected items and omits excluded violations. A completed check can have findings. Review the actual counts and affected items. The tool does not route a board, transfer schematic changes into the PCB, or certify a design for manufacture.

## Inspect the 3D layers

ModelDesk asks KiCad for a detailed GLB on board refresh. It imports the display mesh in millimetres with the same origin and axes as the mechanical STEP, then discards the temporary GLB. Each component is selectable as one part. The Assembly list also lets you hide the front and back solder masks and silkscreens or inspect pads, vias and outer copper separately. Internal copper is omitted. Layer surfaces are for display and can be open meshes. Use the STEP for mechanical work and the saved KiCad design for manufacturing checks.

A solid color overrides the component’s face colors. Set it to white to restore them. The renderer reports `parts[].material.vertexColors` and `opacity` in `feedback`. Folder settings track KiCad reference designators and layer names across refreshes. Check assignments after renumbering components, changing libraries or opening an older project that only stored STEP indices. Project-local model files referenced by footprints are excluded from automatic assembly import so they do not appear twice.

Run `modeldesk --tab ID kicad status` to see `renderMode`. Expect `detailed` after a successful GLB import. If that export or import fails, ModelDesk reports a warning and loads the basic `step` preview. Both modes retain the mechanical STEP. Check warnings for missing models or geometry issues even if the view loaded.

## Combine electronics and mechanical CAD

Open the mechanical project folder first. If the PCB is elsewhere, choose **Link board to assembly** from the project-name menu. This stores a relative reference in `_modeldesk/project.json`. Keep the KiCad and mechanical folders together when moving the project. One board can be linked per project. Open another tab for a second board.

The STEP file goes under `_modeldesk/KiCad/` in the open folder. The default KiCad origin is (0, 0) mm. To align a board with an enclosure, use `kicad origin X Y` in KiCad millimeters and verify 3D bounds. The command shifts the generated STEP and its preview together. The example uses (100, 80) mm. KiCad's increasing board Y direction maps to negative CAD Y. Adjust the mechanical source for other rotations and offsets.

```bash
modeldesk tabs new "Enclosure"
# Substitute the actual ID returned above.
modeldesk --tab tab-2 folder "/absolute/path/to/mechanical"
modeldesk --tab tab-2 kicad link "/absolute/path/to/board.kicad_pcb"
modeldesk --tab tab-2 kicad origin 100 80
modeldesk --tab tab-2 kicad view 3d
modeldesk --tab tab-2 view fit
modeldesk --tab tab-2 feedback
```

## Agent workflow

```bash
modeldesk --tab tab-3 kicad open "/absolute/path/to/control.kicad_pro"
modeldesk --tab tab-3 kicad status
modeldesk --tab tab-3 kicad view schematic
modeldesk --tab tab-3 kicad view layout
modeldesk --tab tab-3 kicad check all
modeldesk --tab tab-3 kicad view 3d
modeldesk --tab tab-3 feedback
```

Use a free tab or the tab already showing the requested project. `open` chooses a project folder. `link` adds electronics to an existing CAD folder. `kicad check erc` and `kicad check drc` run a single check. Results are returned as JSON. Check `drawing.ready` and `drawing.view` for 2D, or visible bodies and bounds for 3D. A viewport `snapshot` captures the 3D scene.

The watcher waits for stable saved changes to the board, project, rules or sibling schematics and refreshes the views. A schematic-only save updates the drawings without regenerating the board STEP. Transfer any component changes to the PCB in KiCad and save the board to update 3D. After changes to external libraries, nested sheets or referenced models, run `modeldesk --tab ID kicad refresh`. Check `kicad status` for `syncing`, `errors`, `warnings` and the latest export path. Failed exports can leave an older drawing or mesh on screen. Re-run checks after changes. Source files and libraries remain under your control.
