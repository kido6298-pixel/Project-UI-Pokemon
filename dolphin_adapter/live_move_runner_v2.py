import json
from pathlib import Path

from dolphin_adapter.battle_state import read_battle_state
from dolphin_adapter.enemy_hp_extension import read_extended_battle_state
from dolphin_adapter.battle_move_identity import verify_move
from dolphin_adapter.battle_pp_execution import verify_execution_pp
from dolphin_adapter.action_ledger import (
    ActionLedger, decision_id
)

ROOT = Path(__file__).resolve().parent.parent
LIVE = ROOT / "data/dolphin/live"


def resolve_action(session, decision):
    key = decision_id(session, decision)

    if session.get("execution_authorized") is not False:
        raise PermissionError("Invalid session authorization")

    if decision.get("execution_authorized") is not False:
        raise PermissionError("Invalid decision authorization")

    if decision["decision"].get("executionAuthorized") is not False:
        raise PermissionError("Invalid inner authorization")

    chosen = decision["decision"]
    action = chosen["action"]
    parts = action.split()

    if len(parts) != 2 or parts[0] != "move":
        raise ValueError("Unsupported action")

    slot = int(parts[1])

    if slot not in (1, 2, 3, 4):
        raise ValueError("Invalid move slot")

    move = chosen["chosen"]["name"]

    if not isinstance(move, str) or not move.strip():
        raise ValueError("Invalid move")

    expected_pp = decision["expected_pp"]
    maximum_pp = decision["expected_max_pp"]

    validate_pp(expected_pp, maximum_pp)

    return key, slot, move, expected_pp, maximum_pp


def validate_pp(current, maximum):
    if type(current) is not int or type(maximum) is not int:
        raise ValueError("PP must be integers")

    if not 1 <= current <= maximum <= 64:
        raise ValueError("Invalid PP")


def load_context(live=LIVE):
    session = json.loads(
        (live / "next_turn_session.json").read_text(
            encoding="utf-8"
        )
    )

    decision = json.loads(
        (live / "next_turn_decision.json").read_text(
            encoding="utf-8"
        )
    )

    resolve_action(session, decision)

    return session, decision


def _inspect_frame_without_status(image, session, slot, move, current, maximum):
    validate_pp(current, maximum)

    state = read_extended_battle_state(image)

    active = session["active"]
    member = session["party"][active]
    enemy = session["enemy"]

    own = state.get("own") or {}
    opponent = state.get("enemy") or {}

    identity = verify_move(image, slot, move)

    pp = verify_execution_pp(
        image, slot, current, maximum
    )

    checks = {
        "screen": state["screen"] == "battle_move",

        "own_species": own.get("species") == active,

        "own_hp": (
            own.get("hp_valid") is True
            and own.get("current_hp") == member["current_hp"]
            and own.get("max_hp") == member["max_hp"]
        ),

        "enemy_species": (
            opponent.get("species") == enemy["species"]
        ),

        "enemy_hp": (
            (
                enemy.get("hp_percent") is None
                and enemy.get("hp_range") == [0,15]
                and enemy.get("hp_color") == "red"
                and opponent.get("hp_percent") is None
                and opponent.get("hp_range") == [0,15]
                and opponent.get("hp_color") == "red"
            )
            if enemy.get("hp_percent") is None
            else (
                opponent.get("hp_percent") == enemy["hp_percent"]
            )
        ),

        "enemy_color": (
            opponent.get("hp_color") == enemy["hp_color"]
        ),

        "move_identity": identity["verified"] is True,

        "pp_verified": (
            pp["verified"] is True
            and pp["pp"] == current
            and pp["max_pp"] == maximum
        )
    }

    board_ok = all(checks.values())

    return {
        "board_verified": board_ok,
        "cursor_verified": state.get("selection") == slot,
        "frame_verified": (
            board_ok and state.get("selection") == slot
        ),
        "cursor": state.get("selection"),
        "checks": checks,
        "pp": pp,
        "identity": identity,
        "execution_authorized": False
    }


def make_battle_check(session, slot, move, current, maximum):
    def check(image, actual_slot, actual_move):
        if actual_slot != slot or actual_move != move:
            return False

        return inspect_frame(
            image, session, slot, move, current, maximum
        )["board_verified"]

    return check


def reserve_pending(ledger, session, decision):
    return ledger.reserve(
        session,
        decision,
        execution_authorized=True
    )


def submit_once(
    executor,
    controller,
    ledger,
    session,
    decision,
    *,
    authorized_decision_id=None,
    execution_authorized=False
):
    if execution_authorized is not True:
        raise PermissionError("Execution not authorized")

    key, slot, move, current, maximum = resolve_action(
        session, decision
    )

    if key != authorized_decision_id:
        raise PermissionError("Decision authorization mismatch")

    if not controller.foreground_ok():
        raise RuntimeError("Dolphin is not foreground")

    battle_check = make_battle_check(
        session, slot, move, current, maximum
    )

    initial = executor.capture_checked()

    if not battle_check(initial, slot, move):
        raise RuntimeError("Initial board verification failed")

    reserved = reserve_pending(ledger, session, decision)

    if reserved != key:
        raise RuntimeError("Ledger reservation mismatch")

    try:
        try:
            controller.enable()

            result = executor.execute(
                slot,
                move,
                execution_authorized=True,
                battle_check=battle_check
            )

            if result is not True:
                raise RuntimeError("Submission not confirmed")

        finally:
            try:
                controller.release_all()
            finally:
                controller.disable()

    except BaseException:
        ledger.finish(
            key,
            "UNCERTAIN",
            "Execution interrupted; automatic retry prohibited"
        )
        raise

    ledger.finish(
        key,
        "SUBMITTED",
        "Controller input completed; result verification pending"
    )

    return key




def inspect_frame(image,session,slot,move,current,maximum):
    from dolphin_adapter.battle_status_extension import (
        read_status_battle_state
    )

    result = _inspect_frame_without_status(
        image,session,slot,move,current,maximum
    )

    state = read_status_battle_state(image)

    expected = {
        "own":session["party"][session["active"]],
        "enemy":session["enemy"]
    }

    checks = {}

    for side,member in expected.items():
        observed = state.get(side) or {}

        expected_status = member.get("status")
        expected_verified = member.get(
            "status_verified"
        ) is True

        observed_verified = observed.get(
            "status_verified"
        ) is True

        if expected_verified:
            valid = (
                observed_verified
                and observed.get("status") == expected_status
            )
        else:
            valid = (
                expected_status in (None,"unknown")
                and not observed_verified
            )

        checks[side + "_status"] = valid

    status_verified = all(checks.values())

    result["checks"].update(checks)
    result["status_check_passed"] = status_verified

    result["board_verified"] = bool(
        result["board_verified"]
        and status_verified
    )

    result["frame_verified"] = bool(
        result["frame_verified"]
        and status_verified
    )

    result["execution_authorized"] = False

    return result


if __name__ == "__main__":
    session, decision = load_context()

    key, slot, move, current, maximum = resolve_action(
        session, decision
    )

    print("=== LIVE MOVE RUNNER V2 ===")
    print("Decision:", key)
    print("Active:", session["active"])
    print("Enemy:", session["enemy"]["species"])
    print("Move:", move)
    print("Slot:", slot)
    print("PP:", f"{current}/{maximum}")
    print("Ledger:", "READY")
    print("Execution authorized: NO")
    print("Controller operations: 0")