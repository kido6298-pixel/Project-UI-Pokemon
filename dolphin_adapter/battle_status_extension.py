from dolphin_adapter.enemy_hp_extension import (
    read_extended_battle_state
)
from dolphin_adapter.status_recognition import (
    recognize_status
)

def _read_status_battle_state_base(image):
    state = read_extended_battle_state(image)

    for side in ("own","enemy"):
        member = state.get(side)

        if not isinstance(member,dict):
            continue

        result = recognize_status(
            image,side,state.get("screen")
        )

        member["status"] = (
            result["status"]
            if result["verified"]
            else "unknown"
        )

        member["status_verified"] = result["verified"]
        member["status_recognition"] = result

    state["ready_for_ai"] = False
    state["execution_authorized"] = False

    return state



def read_status_battle_state(image):
    from dolphin_adapter.result_recognition import (
        recognize_result
    )

    state = _read_status_battle_state_base(image)

    if state.get("screen") not in (None,"unknown"):
        return state

    result = recognize_result(image)

    if not result["verified"]:
        return state

    state["screen"] = result["screen"]
    state["battle_finished"] = True
    state["battle_outcome"] = result["outcome"]
    state["outcome_verified"] = (
        result["outcome"] != "unknown"
    )
    state["result_recognition"] = result

    state["own"] = None
    state["enemy"] = None
    state["selection"] = None
    state["ready_for_ai"] = False
    state["execution_authorized"] = False

    return state

