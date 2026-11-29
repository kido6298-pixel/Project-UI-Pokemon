import copy
import json
import hashlib
import sqlite3
from pathlib import Path
from datetime import datetime, timezone
from contextlib import closing

from PIL import Image

from dolphin_adapter.battle_state import read_battle_state
from dolphin_adapter.battle_move_identity import verify_move
from dolphin_adapter.battle_pp_shape import read_shape_pp
from dolphin_adapter.battle_pp_execution import verify_execution_pp
from dolphin_adapter.action_ledger import decision_id

ROOT = Path(__file__).resolve().parent.parent
LIVE = ROOT / "data/dolphin/live"


def build_next_session(previous, decision, result, frames, ledger_path):
    key = decision_id(previous, decision)

    if result["decision_id"] != key:
        raise RuntimeError("Decision ID mismatch")

    if (
        previous["execution_authorized"] is not False
        or decision["execution_authorized"] is not False
        or result["execution_authorized"] is not False
    ):
        raise RuntimeError("Invalid authorization")

    if (
        result["input_submitted"] is not True
        or result["pp_consumption_verified"] is not True
        or result["next_turn_observed"] is not True
    ):
        raise RuntimeError("Unverified result")

    with closing(sqlite3.connect(ledger_path)) as db:
        pending = db.execute(
            "SELECT COUNT(*) FROM actions "
            "WHERE state != 'RECONCILED'"
        ).fetchone()[0]

        row = db.execute(
            "SELECT state,action,move FROM actions "
            "WHERE decision_id=?",
            (key,)
        ).fetchone()

    if pending != 0:
        raise RuntimeError("Pending actions remain")

    if row != (
        "RECONCILED", result["action"], result["move"]
    ):
        raise RuntimeError("Ledger mismatch")

    active = previous["active"]
    member = previous["party"][active]
    old_moves = previous["pp_state"][active]["moves"]

    if (
        result["own_species"] != active
        or result["own_hp_before"] != member["current_hp"]
        or result["own_max_hp"] != member["max_hp"]
        or result["enemy_species"] != previous["enemy"]["species"]
        or result["enemy_hp_before_percent"] != previous["enemy"]["hp_percent"]
    ):
        raise RuntimeError("Previous board mismatch")

    selected = decision["decision"]["chosen"]

    if (
        selected["name"] != result["move"]
        or selected["action"] != result["action"]
        or decision["expected_pp"] != result["pp_before"]
        or decision["expected_max_pp"] != result["max_pp"]
        or old_moves[result["move"]]["current_pp"] != result["pp_before"]
        or result["pp_before"] - result["pp_after"] != 1
    ):
        raise RuntimeError("PP transition mismatch")

    if len(frames) < 3:
        raise RuntimeError("Three frames required")

    expected_own = {
        "species": active,
        "current_hp": result["own_hp_after"],
        "max_hp": member["max_hp"],
        "hp_valid": True
    }

    expected_enemy = {
        "species": result["enemy_species"],
        "hp_percent": result["enemy_hp_after_percent"],
        "hp_color": "green",
        "currently_observed": True
    }

    evidence = []
    observations = []

    for path in frames:
        path = Path(path)
        digest = hashlib.sha256(path.read_bytes()).hexdigest()

        with Image.open(path) as image:
            state = read_battle_state(image)

            if state["screen"] != "battle_move":
                raise RuntimeError("Move screen required")

            if state["own"] != expected_own:
                raise RuntimeError("Own HP mismatch")

            enemy = state["enemy"]

            for field in ("species", "hp_percent", "hp_color"):
                if enemy[field] != expected_enemy[field]:
                    raise RuntimeError("Enemy mismatch")

            moves = {}

            for name, old in old_moves.items():
                slot = old["slot"]

                identity = verify_move(image, slot, name)
                observed = read_shape_pp(image, slot)

                if not identity["verified"]:
                    raise RuntimeError(f"Move mismatch: {name}")

                if not observed["valid"]:
                    raise RuntimeError(f"PP unknown: {name}")

                current = observed["pp"]
                maximum = observed["max_pp"]

                expected = (
                    result["pp_after"]
                    if name == result["move"]
                    else old["current_pp"]
                )

                if (
                    current != expected
                    or maximum != old["max_pp"]
                ):
                    raise RuntimeError(f"PP mismatch: {name}")

                verified = verify_execution_pp(
                    image, slot, current, maximum
                )

                moves[name] = {
                    "slot": slot,
                    "current_pp": current,
                    "max_pp": maximum,
                    "observed": True,
                    "execution_verified": verified["verified"]
                }

                if name == result["move"] and not verified["verified"]:
                    raise RuntimeError("Used move PP not verified")

        observations.append(moves)

        evidence.append({
            "file": path.name,
            "sha256": digest
        })

    if any(m != observations[0] for m in observations):
        raise RuntimeError("Unstable move observation")

    moves = observations[0]
    session = copy.deepcopy(previous)

    session["created_at"] = datetime.now(
        timezone.utc
    ).isoformat()

    session["previous_decision_id"] = key

    session["previous_action"] = {
        "action": result["action"],
        "name": result["move"],
        "ledger_state": "RECONCILED",
        "input_submitted": True,
        "pp_before": result["pp_before"],
        "pp_after": result["pp_after"],
        "pp_consumption_verified": True,
        "move_effect_verified": False
    }

    session["party"][active]["current_hp"] = (
        result["own_hp_after"]
    )

    session["party"][active]["hp_source"] = (
        "observed_battle_move"
    )

    session["enemy"] = expected_enemy

    session["observation_count"] += 1

    session["pp_state"][active] = {
        "current_pp_verified": True,
        "moves": copy.deepcopy(moves)
    }

    session["history"].append({
        "type": "attack_reconciled",
        "decision_id": key,
        "action": result["action"],
        "name": result["move"],
        "pp_before": result["pp_before"],
        "pp_after": result["pp_after"],
        "pp_consumption_verified": True,
        "move_effect_verified": False
    })

    session["history"].append({
        "type": "observation",
        "active": active,
        "current_hp": result["own_hp_after"],
        "enemy": copy.deepcopy(expected_enemy),
        "moves": copy.deepcopy(moves)
    })

    session["evidence"] = evidence
    session["execution_authorized"] = False
    session["ready_for_ai"] = False

    return session
