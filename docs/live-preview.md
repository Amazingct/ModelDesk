# Live CadQuery previews

ModelDesk can show a Python model after each completed operation. This is optional. Opening existing STEP and STL files never requires Python. The viewer reloads watched files on its own.

Use a Python environment with CadQuery. For a new environment, run the following with Python 3.12 and pip. Keep the virtual environment outside the CAD project.

```bash
python3.12 -m venv "$HOME/.local/share/modeldesk/cad-env"
source "$HOME/.local/share/modeldesk/cad-env/bin/activate"
python -m pip install cadquery==2.8.0
```

## Stream to one project

Create a new project in a terminal. Record the ID returned by `tabs new`. Replace `tab-2` below with that ID. Keep the same shell for the Python process.

```bash
export PATH="$HOME/.local/bin:$PATH"
export PYTHONPATH="$HOME/.local/share/modeldesk${PYTHONPATH:+:$PYTHONPATH}"
modeldesk start
modeldesk tabs new "Plate preview"
export MODELDESK_TAB_ID=tab-2
mkdir -p "$HOME/ModelDesk-Example"
cd "$HOME/ModelDesk-Example"
modeldesk folder "$PWD"
```

Save the following as `plate.py` in that folder and run `python plate.py`. The first two stages use `flush()` for deliberate inspection. During normal generation, omit those calls to let modeling continue while the previous stage renders.

```python
from pathlib import Path
import cadquery as cq
from modeldesk_preview import LivePreview

preview = Path("_modeldesk/Preview/plate.step")
with LivePreview(preview, interval=0) as live:
    base = cq.Workplane("XY").box(80, 50, 5)
    live.update(base, "Base plate")
    live.flush()

    rounded = base.edges("|Z").fillet(5)
    live.update(rounded, "Rounded corners")
    live.flush()

    plate = rounded.faces(">Z").workplane().rect(65, 35).vertices().hole(4)
    live.finish(plate, "Mounting holes ready")
```

```bash
modeldesk feedback
modeldesk build idle ""
```

Confirm the expected tab, a ready renderer, the part bounds and `build.status` of `complete` before clearing the indicator. Use a separate final path for any manufacturing export.

## Cost and guarantees

- Each accepted `update` copies a completed CadQuery shape or assembly and returns while a single worker exports and publishes it. The default minimum interval is 0.75 seconds. If the worker is busy or the interval has not elapsed, the call returns `False`. No backlog builds up.
- `finish` waits for an outstanding update, exports the original final object using the regular CadQuery exporter and waits for the renderer. Interim assemblies use a compound. The final STEP export uses the named assembly. ModelDesk tessellates STEP for display. Use the original CAD source for production.
- A single slow CAD operation cannot be displayed until it returns. Copying, export and rendering have a cost. Raise `interval` or publish only meaningful milestones on large projects.
- The helper pins the explicit `tab=` argument, then `MODELDESK_TAB_ID`, then the active tab when the stream starts. A dedicated file under `_modeldesk/Preview` avoids duplicate models on project reopen. Files are atomically replaced. Failed imports keep the last good on-screen geometry.
- For one blocking stage use `publish(shape, output, stage, complete=False)`. Other CAD tools can write a STEP or STL atomically and run `modeldesk --tab ID build working "Stage" /absolute/path/to/preview.step`, then `build complete "Ready" PATH`.

To test against an installed app with this Python environment, run `python tests/live-preview.py` from the checkout with the PATH and PYTHONPATH above. The test generates a temporary assembly, checks renderer feedback and STEP volume, and closes its temporary tab.
