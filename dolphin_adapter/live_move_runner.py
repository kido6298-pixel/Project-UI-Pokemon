import json
from pathlib import Path

from dolphin_adapter.battle_state import read_battle_state
from dolphin_adapter.battle_move_identity import verify_move
from dolphin_adapter.battle_pp_recognition import read_battle_pp
from dolphin_adapter.action_ledger import ActionLedger, decision_id

ROOT = Path(__file__).resolve().parent.parent
LIVE = ROOT / "data/dolphin/live"

def resolve_action(session, decision):
    key = decision_id(session, decision)

    if (
        session["execution_authorized"] is not False
        or decision["execution_authorized"] is not False
        or decision["decision"]["executionAuthorized"] is not False
    ):
        raise RuntimeError("Unexpected authorization state")

    chosen = decision["decision"]
    parts = chosen["action"].split()

    if (
        len(parts) != 2
        or parts[0] != "move"
        or parts[1] not in ("1", "2", "3", "4")
    ):
        raise ValueError("Unsupported action")

    move = chosen["chosen"]["name"]

    if not isinstance(move, str) or not move.strip():
        raise ValueError("Invalid move name")

    return key, int(parts[1]), move


def validate_pp(expected_pp):
    if type(expected_pp) is not int:
        raise ValueError("Expected PP must be integer")

    if not 1 <= expected_pp <= 64:
        raise ValueError("Invalid expected PP")


def load_context(live=LIVE):
    session = json.loads(
        (live / "battle_session.json").read_text(
            encoding="utf-8-sig"
        )
    )

    decision = json.loads(
        (live / "session_decision.json").read_text(
            encoding="utf-8-sig"
        )
    )

    resolve_action(session, decision)

    if (
        session["execution_authorized"] is not False
        or decision["execution_authorized"] is not False
        or decision["decision"]["executionAuthorized"] is not False
    ):
        raise RuntimeError("Unexpected authorization state")

    return session, decision


def screen_check(image):
    return (
        read_battle_state(image)["screen"]
        == "battle_move"
    )


def inspect_frame(image, session, target, move, expected_pp):
    validate_pp(expected_pp)

    if target not in (1, 2, 3, 4):
        raise ValueError("Invalid move slot")
    state = read_battle_state(image)

    active = session["active"]
    member = session["party"][active]
    enemy = session["enemy"]

    own = state.get("own") or {}
    opponent = state.get("enemy") or {}

    identity = verify_move(image, target, move)
    pp = read_battle_pp(image, target)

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
            opponent.get("hp_percent") == enemy["hp_percent"]
        ),
        "enemy_hp_color": (
            opponent.get("hp_color") == enemy["hp_color"]
        ),
        "identity": identity["verified"] is True,
        "pp": (
            pp["valid"] is True
            and pp["execution_verified"] is True
            and pp["pp"] == expected_pp
            and pp["max_pp"] == expected_pp
        )
    }

    board_ok = all(checks.values())
    cursor_ok = state.get("selection") == target

    return {
        "board_verified": board_ok,
        "cursor_verified": cursor_ok,
        "frame_verified": board_ok and cursor_ok,
        "cursor": state.get("selection"),
        "checks": checks,
        "pp": pp["raw"],
        "identity_score": identity["score"],
        "execution_authorized": False
    }


def make_battle_check(session, target, move, expected_pp):
    validate_pp(expected_pp)

    def check(image, actual_target, actual_move):
        if actual_target != target or actual_move != move:
            return False

        return inspect_frame(
            image, session, target, move, expected_pp
        )["board_verified"]

    return check


def reserve_pending(ledger, session, decision):
    from dolphin_adapter.action_ledger import observation_id, now

    key = decision_id(session, decision)
    chosen = decision["decision"]
    timestamp = now()

    with ledger.connect() as db:
        db.execute("BEGIN IMMEDIATE")

        pending = db.execute(
            "SELECT decision_id FROM actions LIMIT 1"
        ).fetchone()

        if pending is not None:
            raise RuntimeError(
                "Previous submission requires result verification"
            )

        db.execute(
            """
            INSERT INTO actions (
                decision_id,
                observation_id,
                state,
                action,
                move,
                reserved_at,
                updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                key,
                observation_id(session),
                "RESERVED",
                chosen["action"],
                chosen["chosen"]["name"],
                timestamp,
                timestamp
            )
        )

    return key


def submit_once(
    executor,
    controller,
    ledger,
    session,
    decision,
    *,
    expected_pp,
    authorized_decision_id=None,
    execution_authorized=False
):
    if execution_authorized is not True:
        raise PermissionError("Execution not authorized")

    key, target, move = resolve_action(session, decision)
    validate_pp(expected_pp)

    if key != authorized_decision_id:
        raise PermissionError("Decision authorization mismatch")

    if not controller.foreground_ok():
        raise RuntimeError("Dolphin is not foreground")

    battle_check = make_battle_check(
        session, target, move, expected_pp
    )

    initial = executor.capture_checked()

    if not battle_check(initial, target, move):
        raise RuntimeError("Initial board mismatch")

    key = reserve_pending(ledger, session, decision)

    try:
        try:
            controller.enable()

            result = executor.execute(
                target,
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
            "Execution interrupted; do not retry"
        )
        raise

    ledger.finish(
        key,
        "SUBMITTED",
        "Controller input completed; battle result pending"
    )

    return key
