"""``dashboard.terminal.quick_commands``: the command lines the terminal panel runs by button.

Each entry is typed into a terminal when its button is pressed, so the write refuses
what would type more than one command or send a control key, and only the owner may
change the list.
"""

from __future__ import annotations

import pytest

from kiro_crew.config.terminal_quick_commands import (
    MAX_QUICK_COMMAND_LABEL_LENGTH,
    MAX_QUICK_COMMAND_LENGTH,
    MAX_QUICK_COMMANDS,
    validate_quick_commands,
)
from kiro_crew.dashboard.core_config_schema import _EDITABLE_CONFIG
from kiro_crew.shared_crew.teammate_rules import owner_rule_for_config_key

KEY = "dashboard.terminal.quick_commands"


def test_the_key_is_written_through_the_validator():
    assert _EDITABLE_CONFIG[KEY] == {"type": "normalized", "normalize": validate_quick_commands}


def test_entries_are_stored_with_a_label_that_may_be_empty():
    assert validate_quick_commands(
        [{"command": "npm run dev", "label": "Dev server"}, {"command": "make run"}]
    ) == [
        {"command": "npm run dev", "label": "Dev server"},
        {"command": "make run", "label": ""},
    ]
    assert validate_quick_commands([]) == []


def test_surrounding_whitespace_is_dropped():
    assert validate_quick_commands([{"command": "  make run  ", "label": " Run "}]) == [
        {"command": "make run", "label": "Run"}
    ]


@pytest.mark.parametrize(
    "text",
    [
        "npm run dev\nrm -rf build",
        "a\rb",
        "sleep 1\x03",
        "\x1b[A",
        "x\x00y",
        "a\x7fb",
        "a\x85b",
        "a\u2028b",
        "a\u2029b",
        "a\u202eb",
        "a\u2066b",
        "a\u200fb",
        "\x1cmake run",
    ],
)
def test_a_command_or_label_with_a_control_or_direction_character_is_refused(text):
    with pytest.raises(ValueError, match="control character"):
        validate_quick_commands([{"command": text}])
    with pytest.raises(ValueError, match="control character"):
        validate_quick_commands([{"command": "make run", "label": text}])


@pytest.mark.parametrize("command", ["", "   "])
def test_a_command_with_nothing_in_it_is_refused(command):
    with pytest.raises(ValueError, match="1 to"):
        validate_quick_commands([{"command": command}])


def test_lengths_count_characters_not_bytes_or_utf16_units():
    validate_quick_commands([{"command": "\U0001f600" * MAX_QUICK_COMMAND_LENGTH}])
    with pytest.raises(ValueError, match="1 to"):
        validate_quick_commands([{"command": "\U0001f600" * (MAX_QUICK_COMMAND_LENGTH + 1)}])


def test_the_list_and_each_entry_are_bounded():
    validate_quick_commands([{"command": f"c{i}"} for i in range(MAX_QUICK_COMMANDS)])
    with pytest.raises(ValueError, match="at most"):
        validate_quick_commands([{"command": f"c{i}"} for i in range(MAX_QUICK_COMMANDS + 1)])
    validate_quick_commands([{"command": "x" * MAX_QUICK_COMMAND_LENGTH}])
    with pytest.raises(ValueError, match="1 to"):
        validate_quick_commands([{"command": "x" * (MAX_QUICK_COMMAND_LENGTH + 1)}])
    validate_quick_commands([{"command": "a", "label": "x" * MAX_QUICK_COMMAND_LABEL_LENGTH}])
    with pytest.raises(ValueError, match="label"):
        validate_quick_commands(
            [{"command": "a", "label": "x" * (MAX_QUICK_COMMAND_LABEL_LENGTH + 1)}]
        )


@pytest.mark.parametrize(
    "value",
    [
        "make run",
        ["make run"],
        [{"command": 7}],
        [{"command": "a", "label": 3}],
        [{"command": "a", "extra": "b"}],
        [{"label": "no command"}],
    ],
)
def test_a_value_that_is_not_a_list_of_command_objects_is_refused(value):
    with pytest.raises(ValueError):
        validate_quick_commands(value)


def test_a_command_may_be_listed_only_once():
    with pytest.raises(ValueError, match="only once"):
        validate_quick_commands(
            [{"command": "make run"}, {"command": " make run ", "label": "again"}]
        )


def test_only_the_owner_changes_the_list():
    rule = owner_rule_for_config_key(KEY)
    assert rule is not None and rule.action == "config.security"
