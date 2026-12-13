"""Public interface stub for DexGuitar right-hand inverse kinematics.

Proprietary DexGuitar Core module. The tuned implementation is distributed with official DexGuitar Web Studio (https://dexguitar-b75da6e13d.web.app/) and official release packages.
"""


def effector(note):
    tool = note.get("pluck", "pick")
    return "thumb" if note.get("thumbPick") and tool == "pick" else tool


def trajectory(*args, **kwargs):
    raise NotImplementedError("Proprietary DexGuitar Core module. The tuned implementation is distributed with official DexGuitar Web Studio (https://dexguitar-b75da6e13d.web.app/) and official release packages.")
