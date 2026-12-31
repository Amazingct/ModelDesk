"""Exercise the installed helper against an open, disposable project tab."""
from pathlib import Path
from tempfile import TemporaryDirectory
import json
import subprocess

import cadquery as cq
from modeldesk_preview import LivePreview


def cli(*args):
    return json.loads(subprocess.check_output(["modeldesk", *args], text=True))


with TemporaryDirectory(prefix="modeldesk-stream-") as temp:
    tab = cli("tabs", "new", "Preview test", "--background")["id"]
    target = ["--tab", tab]
    try:
        cli(*target, "folder", temp)
        preview = Path(temp) / "_modeldesk" / "Preview" / "working.step"
        with LivePreview(preview, tab=tab, interval=0) as live:
            base = cq.Workplane("XY").box(40, 30, 5)
            assert live.update(base, "Base")
            assert not live.update(base, "Skip while busy")
            drilled = base.faces(">Z").workplane().hole(4)
            first = live.flush()
            assert first["renderer"]["ready"] and len(first["renderer"]["parts"]) == 1
            triangles = cli(*target, "list")[0]["triangles"]
            assert live.update(drilled, "Drilled plate")
            pin = cq.Workplane("XY").circle(1.5).extrude(10)
            assembly = cq.Assembly(name="Bracket").add(drilled, name="Plate").add(pin, name="Pin")
            second = live.flush()
            assert second["renderer"]["ready"] and cli(*target, "list")[0]["triangles"] > triangles
            assert live.update(assembly, "Fit check")
            final = live.finish(assembly, "Finished")
            assert len(final["renderer"]["parts"]) == 2
        feedback = cli(*target, "feedback")
        assert feedback["ready"] and not feedback["stale"] and not feedback["error"]
        assert feedback["build"]["status"] == "complete" and feedback["tabId"] == tab
        assert all(part["visible"] for part in feedback["parts"])
        assert len(cli(*target, "status")["sources"]) == 1
        assert abs(cq.importers.importStep(str(preview)).val().Volume() - assembly.toCompound().Volume()) < 1e-4
        print("Verified working stages, bounded updates, targeted final render and STEP volume.")
    finally:
        cli("tabs", "close", tab)
