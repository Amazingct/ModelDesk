"""Optional CadQuery previews for a running ModelDesk tab. No network services required."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import json
import os
import shutil
import subprocess
import tempfile
import time
import warnings


def _cli(*args, tab=None):
    command = shutil.which("modeldesk") or str(Path.home() / ".local/bin/modeldesk")
    target = ["--tab", tab] if tab else []
    result = subprocess.run([command, *target, *args], capture_output=True, text=True, timeout=180)
    if result.returncode:
        raise RuntimeError(result.stderr.strip() or "ModelDesk command failed")
    return result.stdout


def _target(tab):
    if tab or os.getenv("MODELDESK_TAB_ID"):
        return tab or os.environ["MODELDESK_TAB_ID"]
    return next(t["id"] for t in json.loads(_cli("tabs", "list")) if t["active"])


def _output(path):
    file = Path(path).expanduser().resolve()
    if file.suffix.lower() not in (".step", ".stp", ".stl"):
        raise ValueError("Use STEP or STL for the preview")
    return file


def _failure(tab, stage):
    try:
        _cli("build", "error", stage, tab=tab)
    except (RuntimeError, OSError, subprocess.SubprocessError):
        pass  # Preserve the original CAD/export error.


def publish(shape, output, stage, complete=False, *, tab=None):
    """Atomically replace a dedicated preview and wait for renderer confirmation."""
    import cadquery as cq
    output = _output(output)
    target = _target(tab)
    output.parent.mkdir(parents=True, exist_ok=True)
    fd, temporary = tempfile.mkstemp(suffix=output.suffix, dir=output.parent)
    os.close(fd)
    try:
        if isinstance(shape, cq.Assembly):
            shape.export(temporary)
        else:
            kind = "STL" if output.suffix.lower() == ".stl" else "STEP"
            cq.exporters.export(shape, temporary, exportType=kind)
        os.replace(temporary, output)
        return _cli("build", "complete" if complete else "working", stage, str(output), tab=target)
    except Exception:
        _failure(target, "Could not display " + stage)
        raise
    finally:
        Path(temporary).unlink(missing_ok=True)


def _snapshot(shape):
    # Never give the background exporter a mutable builder or the original B-rep.
    import cadquery as cq
    if isinstance(shape, cq.Assembly):
        shape = shape.toCompound()
    elif isinstance(shape, cq.Workplane):
        solids = [obj for obj in shape.vals() if isinstance(obj, cq.Shape)]
        if not solids:
            raise ValueError("Preview a completed shape")
        shape = solids[0] if len(solids) == 1 else cq.Compound.makeCompound(solids)
    return shape.copy()


class LivePreview:
    """Sample completed CAD stages with one background export and no growing queue.

    Call update() between CAD operations and finish() with the final original
    shape. Use a dedicated output under _modeldesk/Preview, never a production file.
    """

    def __init__(self, output, *, tab=None, interval=0.75):
        self.output = _output(output)
        self.tab = _target(tab)
        self.interval = max(0.0, float(interval))
        self._next = 0.0
        self._pending = None
        self._finished = False
        self._worker = ThreadPoolExecutor(max_workers=1, thread_name_prefix="modeldesk-preview")

    def __enter__(self):
        return self

    def update(self, shape, stage):
        """Return True for a scheduled snapshot, False if throttled or still busy."""
        if self._finished:
            raise RuntimeError("Preview already finished")
        if time.monotonic() < self._next or (self._pending and not self._pending.done()):
            return False
        self._drain()
        self._next = time.monotonic() + self.interval
        try:
            snapshot = _snapshot(shape)
        except Exception as error:
            warnings.warn(f"Skipped ModelDesk preview: {error}", RuntimeWarning)
            return False
        self._pending = self._worker.submit(publish, snapshot, self.output, stage, tab=self.tab)
        return True

    def flush(self):
        """Wait for the in-flight preview when a particular stage must be inspected."""
        pending, self._pending = self._pending, None
        if pending:
            return json.loads(pending.result())

    def _drain(self):
        try:
            self.flush()
        except Exception as error:
            warnings.warn(f"Skipped ModelDesk preview: {error}", RuntimeWarning)

    def finish(self, shape, stage="Complete"):
        """Always export the original final shape, including named assembly parts."""
        if self._finished:
            raise RuntimeError("Preview already finished")
        self._drain()
        result = json.loads(publish(shape, self.output, stage, complete=True, tab=self.tab))
        self._finished = True
        return result

    def __exit__(self, exc_type, exc, traceback):
        self._worker.shutdown(wait=True)
        self._drain()
        if exc_type:
            _failure(self.tab, "CAD generation stopped")
        elif not self._finished:
            _cli("build", "idle", "", tab=self.tab)
