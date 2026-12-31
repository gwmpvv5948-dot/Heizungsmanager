"""Use the room contact for planning and VTherm for the delayed window action."""
from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class WindowControl:
    managed: frozenset[str]
    paused: frozenset[str]
    local: frozenset[str]
    bypassed: frozenset[str]


def window_control(states, config):
    """Delegate each source only if it actually monitors this room's contact."""
    contact = config.get("window_sensor")
    sources = {key for key in ("radiators", "heat_pump") if config.get(key)}
    managed, paused, bypassed = set(), set(), set()
    for key in sources:
        state = states.get(config[key])
        if not contact or not state or state.state in ("unknown", "unavailable"):
            continue
        attrs = state.attributes
        info = attrs.get("window_manager")
        if (attrs.get("restored") or not attrs.get("is_window_configured")
                or not isinstance(info, dict)
                or info.get("window_sensor_entity_id") != contact
                or info.get("window_state") not in ("on", "off")):
            continue
        managed.add(key)
        if info.get("is_window_bypass"):
            bypassed.add(key)
        elif info["window_state"] == "on":
            paused.add(key)
    return WindowControl(frozenset(managed), frozenset(paused),
                         frozenset(sources - managed), frozenset(bypassed))
