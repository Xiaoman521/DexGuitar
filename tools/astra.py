"""Public interface stub for DexGuitar transcription orchestration.

Proprietary DexGuitar Core module. The tuned implementation is distributed with official DexGuitar Web Studio (https://dexguitar-b75da6e13d.web.app/) and official release packages.
"""

MODEL = "gpt-6.3-astra"
INSTRUMENTS = ("acoustic", "electric")


class NoGuitar(ValueError):
    """Raised when an interval contains no playable guitar notes."""


def analyze(*args, **kwargs):
    raise NotImplementedError("Proprietary DexGuitar Core module. The tuned implementation is distributed with official DexGuitar Web Studio (https://dexguitar-b75da6e13d.web.app/) and official release packages.")
