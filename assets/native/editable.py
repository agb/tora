"""Confirm the active X11 window, editable control and original selection."""
import base64
import hashlib
import subprocess
import sys

import gi

gi.require_version("Atspi", "2.0")
from gi.repository import Atspi


def xdo(*args):
    return subprocess.check_output(["xdotool", *args], timeout=1).strip().decode()


def focused_editor(node):
    states = node.get_state_set()
    if states.contains(Atspi.StateType.FOCUSED):
        if (node.get_role() in (Atspi.Role.ENTRY, Atspi.Role.TEXT)
                and states.contains(Atspi.StateType.EDITABLE)
                and states.contains(Atspi.StateType.ENABLED)
                and not states.contains(Atspi.StateType.READ_ONLY)):
            return node
        return None
    for index in range(node.get_child_count()):
        editor = focused_editor(node.get_child_at_index(index))
        if editor:
            return editor
    return None


def check():
    expected_hash, expected_target = input(), input()
    Atspi.init()
    Atspi.set_timeout(300, 500)
    desktop = Atspi.get_desktop(0)
    window = xdo("getactivewindow")
    pid = int(xdo("getwindowpid", window))
    for index in range(desktop.get_child_count()):
        app = desktop.get_child_at_index(index)
        if app.get_process_id() != pid:
            continue
        editor = focused_editor(app)
        if not editor or Atspi.Text.get_n_selections(editor) != 1:
            return
        span = Atspi.Text.get_selection(editor, 0)
        if not 0 < span.end_offset - span.start_offset <= 10000:
            return
        selected = Atspi.Text.get_text(editor, span.start_offset, span.end_offset).strip().replace("\r\n", "\n")
        digest = hashlib.sha256(selected.encode()).digest()
        if base64.b64encode(digest).decode() != expected_hash:
            return
        identity = f"{window}:{pid}:{editor.path}"
        if xdo("getactivewindow") != window:
            return
        if expected_target:
            if expected_target != identity:
                return
            xdo("key", "--clearmodifiers", "ctrl+v")
        print(identity)
        return


if __name__ == "__main__":
    check()
