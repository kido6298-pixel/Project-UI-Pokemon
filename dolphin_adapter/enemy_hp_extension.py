import numpy as np

from dolphin_adapter.battle_state import read_battle_state


def read_extended_battle_state(image):
    state = read_battle_state(image)

    enemy = state.get("enemy")

    if state.get("screen") not in (
        "battle_command","battle_move"
    ):
        return state

    if not enemy or not enemy.get("species"):
        return state

    if enemy.get("hp_percent") is not None:
        return state

    if enemy.get("hp_range") != [0,15]:
        return state

    if enemy.get("hp_color") is not None:
        return state

    pixels = np.asarray(
        image.convert("RGB").crop(
            (718,119,750,129)
        ),
        dtype=np.int16
    )

    r,g,b = (
        pixels[:,:,0],
        pixels[:,:,1],
        pixels[:,:,2]
    )

    red = (
        (r>=100)
        & (r-g>=30)
        & (r-b>=30)
    )

    counts = red.sum(axis=0)
    columns = np.flatnonzero(counts>=2)

    if not len(columns):
        return state

    if columns[0] != 0 or counts[0] < 6:
        return state

    # Evaluate only the contiguous run from the HP bar origin.
    # Disconnected red decoration must not extend the HP estimate.
    run = 0

    while run < len(counts) and counts[run] >= 2:
        run += 1

    if not 1 <= run <= 3:
        return state

    # Require a clear separation from disconnected decoration.
    if np.any(counts[run:run+4] >= 2):
        return state

    columns = np.arange(run)

    enemy["hp_color"] = "red"

    enemy["hp_extension"] = {
        "method": "left_edge_red_detection",
        "visible_columns": int(len(columns)),
        "red_pixels": int(red[:,:len(columns)].sum()),
        "estimated_hp_percent": None,
        "exact_hp_verified": False
    }

    return state
