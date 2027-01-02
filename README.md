# ModelDesk

ModelDesk brings KiCad and mechanical CAD into one Mac window. Review schematics, inspect PCB layouts, fit the board into a 3D enclosure and follow a local agent’s design changes as they happen. Each project has its own tab.

## Install with an agent

Paste this into **Claude Code**, **ChatGPT/Codex** or any agent that can run commands on your Mac.

> Install and launch ModelDesk on this Mac. Follow https://raw.githubusercontent.com/Amazingct/ModelDesk/main/agent_readme.md and verify the CLI, skills and live renderer. Leave the app ready to use.

Already have the source? Give the agent the path to [agent_readme.md](agent_readme.md) instead. The [ModelDesk skill](skills/modeldesk/SKILL.md) is included in the repository and works directly in the current session.

## Build and install yourself

Use macOS 13 or later, an internet connection and a logged-in desktop session. The build selects the native Apple Silicon or Intel architecture. You can [download the source ZIP](https://github.com/Amazingct/ModelDesk/archive/refs/heads/main.zip), unpack it and run `bash install.sh` inside the folder. With Git, run these commands.

```bash
git clone https://github.com/Amazingct/ModelDesk.git
cd ModelDesk
bash install.sh
```

**KiCad 10+ is required.** The installer reuses a compatible local copy. On a new Mac it downloads the official universal KiCad 10.0.9 disk image (about 1.4 GB), verifies its checksum and installs the suite under `~/Applications/KiCad-10`. Allow at least 8 GB free for setup. See [KiCad setup and workflow](docs/kicad.md).

The installer uses Node.js 22.12+ and npm if available. Otherwise it downloads a temporary, checksum-verified Node.js toolchain. It installs locked dependencies, builds the Electron application locally, installs the CLI and skills, starts the app and waits for a live renderer. No Homebrew, permanent Node.js installation, API key or administrator access is needed for a new per-user install.

| Installed item | Location |
| --- | --- |
| Mac app | `~/Applications/ModelDesk.app` for new installs. Existing system installations update in `/Applications` when permitted. Protected ones get a per-user copy. |
| CLI | `~/.local/bin/modeldesk` uses the installed app's runtime |
| Python preview helper | `~/.local/share/modeldesk/modeldesk_preview.py` |
| Claude Code skill | `~/.claude/skills/modeldesk/SKILL.md` |
| Codex skill | `~/.agents/skills/modeldesk/SKILL.md` and `~/.codex/skills/modeldesk/SKILL.md` |

The installer respects `CLAUDE_CONFIG_DIR` and `CODEX_HOME`. It leaves shell profiles alone. To use the short command in your current terminal, run the export below. In an agent shell without that PATH, use `"$HOME/.local/bin/modeldesk"` directly.

```bash
export PATH="$HOME/.local/bin:$PATH"
modeldesk start
modeldesk tabs list
modeldesk feedback
```

Look for `ready: true`, `stale: false`, `pending: false` and no renderer error. If a skill picker hasn't refreshed, the agent can read the skill file directly or start a new session. The installed viewer and CLI keep working if you move or remove the source checkout.

**Updating** — Save your work and quit ModelDesk with ⌘Q. In a clean checkout, run `git pull --ff-only` followed by `bash install.sh`. For a downloaded copy, repeat the source download and installation. The local build is not Developer ID signed or notarized. See [development and packaging](docs/development.md) to run from source, test, build just the app or create a local DMG.

The installer removes its temporary build on exit so macOS only needs to list the installed app. Manual release builds in `dist` are kept.

## Test a new Mac

Run `bash install.sh --verify` instead of the basic installer to run the full local checks before and after launch. The tests use temporary projects and generated geometry. A final check opens a test board in the installed app, verifies both drawings, ERC, DRC and the 3D board dimensions, then closes its test tab. They open several short-lived test viewers in sequence and leave your installed app ready. To repeat the tests with a development Node installation, run `npm run verify`.

## Review a KiCad design

Click **Open KiCad** and choose a `.kicad_pro`, `.kicad_sch` or `.kicad_pcb` file. The tab offers **Schematic**, **Layout** and **3D model** views. Run **Checks** for electrical or design rule findings. The viewer refreshes after saved changes. Use KiCad or an external coding agent to edit files.

The live 3D view shows front and back silkscreen, translucent solder mask, tracks, pads, zones, vias and multicolor component models. Hide a mask layer in Assembly to inspect the copper. If the detailed preview fails, ModelDesk displays the mechanical STEP and reports the reason in Checks.

Open a KiCad project or mechanical folder, then choose **Link board to assembly** from the project menu. Repeat for each PCB. **Boards** lets you switch the active design and place each board in the shared 3D view. Each linked project has its own live updates, schematic, layout, checks and mechanical STEP. Check for missing component warnings and verify alignment. See [board alignment, checks and CLI commands](docs/kicad.md).

## Open a mechanical project

Choose **Open folder** in ModelDesk or run the following with your own path.

```bash
modeldesk folder "/absolute/path/to/models"
modeldesk list
modeldesk view iso
modeldesk feedback
```

The viewer finds models recursively. It watches them for changes and restores names, colors, groups, visibility and the camera from `_modeldesk/project.json`. Keep the `_modeldesk` directory with the models when moving a project. A project references its geometry by relative path. Reordering bodies during export can change part assignments.

- **Inspect** a part by selecting it in the viewport or Assembly list. Command-click to select several. **Group selected parts** creates a reusable group. Highlighted group rows show how many members are selected, even when collapsed.
- **Navigate** by dragging to orbit, right-dragging to pan and scrolling to zoom. Press **F** to fit, **M** to measure, **Shift+F** for focus mode and **?** for shortcuts.
- **Measure** distances, angles or fitted circles on the displayed mesh. STL coordinates are treated as millimeters. Set explode to zero for assembly measurements. Curves and bounding sizes are approximate.
- **Inspect a section** with the Section tab. Change grid, axes, edges, dimensions and explode in Display. These operations leave the source CAD files intact.
- **Iterate** by re-exporting the same STEP or STL path from your CAD tool. Use atomic saves where possible. If a STEP import completes without displayable triangles, try individual STLs. CadQuery users can publish stages with [modeldesk_preview.py](integrations/modeldesk_preview.py).
- **Work in tabs** with **+** or ⌘T. Open Folder preserves a populated tab and opens another project beside it. Control+Tab switches projects and ⌘W closes the current tab. The CLI follows the selected tab. Use `modeldesk tabs new "Review" --background` and target the returned ID with `modeldesk --tab ID feedback` to work without changing the visible project.

## Watch a model take shape

For a live walkthrough, just mention **demo** in your ModelDesk request.

> This is a demo. Build a compact smart plug in ModelDesk with a PCB and enclosure.

The agent presents the work as it progresses, moves in on important details and finishes on the assembled design. You control the screen recording.

The installer includes a [CadQuery preview helper](docs/live-preview.md). An agent can send a completed base, then new features and the final assembly while a Python script runs. A single background worker skips excess updates. The final export uses the original shape and waits for renderer confirmation. This feature requires CadQuery and a few calls in the modeling script. Existing STEP and STL files also reload automatically whenever their contents change.

Run `modeldesk help` for all commands. The [skill](skills/modeldesk/SKILL.md) covers sections, groups, materials, measurements, reference photos, snapshots and live commands. The CLI waits for the viewer to acknowledge changes. While a large file is loading, check `modeldesk status` before treating an empty parts list as an error.

## Optional features and privacy

The viewer and external CLI run locally. The authenticated API listens on loopback. Keep runtime tokens in `~/.modeldesk`, project data, screenshots and CAD files private.

- **Camera** requests macOS camera permission only when used. Close the panel to release the camera. A reference photo alone does not establish scale.
- **Print** can export one part with `modeldesk print-part PART_ID --export-only`. Creality Print handoff requires macOS Accessibility permission. Printer status and upload are experimental. Check orientation, supports and slicing in the slicer. Importing geometry never starts a print.

## License

The project is marked `UNLICENSED`. Public source access does not grant a general redistribution license. Dependencies retain their respective licenses.
