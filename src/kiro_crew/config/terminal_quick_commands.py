"""The write gate for ``dashboard.terminal.quick_commands``.

The terminal panel draws one Run / Stop button per entry. An entry is a command line,
which this machine types into a new terminal tab when the button is pressed, and an
optional label the button shows instead of the line.

Every refusal is for a character or size the button could not carry out as written: a
line break types a second command, Ctrl-C ends the one running, a bidirectional or
line-separator character makes the line read differently from how it runs, and an
entry past the caps would not fit the panel. Lengths count characters (code points),
as the dashboard does. The dashboard applies the same rule before it sends
(``website/src/utils/quickCommands.ts``), so a refusal here is only reachable by a
hand-written request.
"""

from __future__ import annotations

import re
from typing import Any

#: Most buttons the panel draws.
MAX_QUICK_COMMANDS = 16
#: Longest command line, in characters.
MAX_QUICK_COMMAND_LENGTH = 1024
#: Longest button label, in characters.
MAX_QUICK_COMMAND_LABEL_LENGTH = 40

#: C0 and C1 controls, the Unicode line and paragraph separators, and the bidirectional
#: marks, embeddings and isolates. The check runs on the text as given, before any
#: whitespace is dropped.
_CONTROL_CHARS = re.compile(
    "[\x00-\x1f\x7f-\x9f\u2028\u2029\u200e\u200f\u202a-\u202e\u2066-\u2069]"
)


def validate_quick_commands(value: Any) -> list[dict[str, str]]:
    """The list to store for *value*, or ``ValueError`` naming what is wrong.

    Each entry is ``{"command": str, "label": str}``; ``label`` may be left out or
    empty. Surrounding whitespace is dropped, and a command may appear only once, so
    one button never shares a run with another.
    """
    if not isinstance(value, list):
        raise ValueError("dashboard.terminal.quick_commands must be a list")
    if len(value) > MAX_QUICK_COMMANDS:
        raise ValueError(
            f"dashboard.terminal.quick_commands must be at most {MAX_QUICK_COMMANDS} items"
        )
    stored: list[dict[str, str]] = []
    seen: set[str] = set()
    for entry in value:
        if not isinstance(entry, dict) or not set(entry) <= {"command", "label"}:
            raise ValueError(
                "each quick command must be an object with a command and an optional label"
            )
        command = entry.get("command")
        label = entry.get("label", "")
        if not isinstance(command, str) or not isinstance(label, str):
            raise ValueError("a quick command's command and label must be strings")
        if _CONTROL_CHARS.search(command) or _CONTROL_CHARS.search(label):
            raise ValueError("a quick command and its label must hold no control character")
        command, label = command.strip(), label.strip()
        if not command or len(command) > MAX_QUICK_COMMAND_LENGTH:
            raise ValueError(f"a quick command must be 1 to {MAX_QUICK_COMMAND_LENGTH} characters")
        if len(label) > MAX_QUICK_COMMAND_LABEL_LENGTH:
            raise ValueError(
                f"a quick command's label must be at most {MAX_QUICK_COMMAND_LABEL_LENGTH} characters"
            )
        if command in seen:
            raise ValueError("a quick command may be listed only once")
        seen.add(command)
        stored.append({"command": command, "label": label})
    return stored
