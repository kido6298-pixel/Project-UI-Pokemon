"""Diagnostic importer for the completed Dolphin battle.

No emulator operations, source mutations or database writes.
"""

import hashlib
import json
from pathlib import Path

from .schema import (
    BattleEvent,
    EventType,
    Source,
    Certainty,
    Provenance,
    require,
)

from .records import (
    BattleRecord,
    EvidenceRecord,
    ObservationRecord,
)

from .historical_actions import (
    read_action_ledger,
    build_action_observations,
)

from .historical_action_evidence import enrich_action_observations

from .serialization import normalize, content_hash
from .reducer import replay


SESSION_NAMES = (
    "next_turn_range_session.json",
    "next_turn_bronzong_session.json",
    "next_turn_burn_session.json",
)

COMPLETED_NAME = "step69nei6_battle_completed.json"
LEDGER_NAME = "action_ledger.db"


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def build_import_bundle(repo):
    repo = Path(repo).resolve()
    root = repo / "data/dolphin/live"

    names = SESSION_NAMES + (
        COMPLETED_NAME,
        LEDGER_NAME,
    )

    paths = {
        name: root / name
        for name in names
    }

    hashes = {
        name: digest(path)
        for name, path in paths.items()
    }

    documents = {
        name: json.loads(
            paths[name].read_text(encoding="utf-8-sig")
        )
        for name in names
        if name != LEDGER_NAME
    }

    completed = documents[COMPLETED_NAME]
    sessions = [documents[name] for name in SESSION_NAMES]

    require(
        completed["battle_finished"] is True
        and completed["outcome_verified"] is True
        and completed["outcome"] == "loss",
        "Unsupported completed battle",
    )

    history = sessions[-1]["history"]

    require(len(history) == 17, "Unexpected history length")

    for session, count in zip(sessions, (12, 15, 17)):
        require(
            len(session["history"]) == count
            and session["history"] == history[:count],
            "Session history divergence",
        )

    action_history = completed["action_history"]

    require(
        len(action_history) == 9,
        "Unexpected action count",
    )

    battle_id = "dolphin-" + content_hash([
        row["decision_id"]
        for row in action_history
    ])

    battle = BattleRecord(
        battle_id=battle_id,
        source=Source.DOLPHIN,
        created_at=completed["completed_at"],
    )

    evidence = []
    evidence_ids = {}

    for name in names:
        evidence_id = "source-" + name
        evidence_ids[name] = evidence_id

        evidence.append(EvidenceRecord(
            evidence_id=evidence_id,
            battle_id=battle_id,
            source=(
                Source.ACTION_LEDGER
                if name == LEDGER_NAME
                else Source.DOLPHIN
            ),
            captured_at=None,
            kind="historical_source_file",
            relative_path=paths[name]
                .relative_to(repo).as_posix(),
            sha256=hashes[name],
            description="Original historical source",
        ))

    observations = []
    events = []

    def provenance(
        name,
        certainty=Certainty.OBSERVED,
        source=Source.DOLPHIN,
    ):
        return Provenance(
            source,
            certainty,
            (evidence_ids[name],),
        )

    def emit(
        kind,
        target=None,
        payload=None,
        actor=None,
        name=SESSION_NAMES[-1],
        certainty=Certainty.OBSERVED,
        source=Source.DOLPHIN,
        time=None,
    ):
        sequence = len(events) + 1

        events.append(BattleEvent(
            event_id=f"event-{sequence:04d}",
            battle_id=battle_id,
            sequence=sequence,
            event_type=kind,
            occurred_at=time,
            provenance=provenance(
                name, certainty, source
            ),
            target_id=target,
            actor_id=actor,
            payload=payload or {},
        ))

    def observe(
        record_id,
        kind,
        payload,
        name,
        certainty=Certainty.OBSERVED,
        source=Source.DOLPHIN,
    ):
        observations.append(ObservationRecord(
            observation_id=record_id,
            battle_id=battle_id,
            observed_at=None,
            provenance=provenance(
                name, certainty, source
            ),
            kind=kind,
            payload=payload,
        ))

    def confirmed(kind, target=None, **kwargs):
        emit(
            kind,
            target=target,
            certainty=Certainty.CONFIRMED,
            **kwargs,
        )

    actions = build_action_observations(
        battle_id,
        completed,
        read_action_ledger(paths[LEDGER_NAME]),
        (
            evidence_ids[LEDGER_NAME],
            evidence_ids[COMPLETED_NAME],
        ),
    )

    actions = enrich_action_observations(
        actions,
        history,
        evidence_ids[SESSION_NAMES[-1]],
    )

    observations.extend(actions)

    action_index = {
        record.payload["decision_id"]: record
        for record in actions
    }

    # Retain original session metadata separately.
    for index, name in enumerate(SESSION_NAMES, 1):
        session = documents[name]

        observe(
            f"session-{index:02d}",
            "historical_session_snapshot",
            session,
            name,
        )

    emit(EventType.BATTLE_STARTED)

    party = sessions[-1]["party"]
    own_ids = {}
    enemy_ids = {}
    fainted = set()
    active = {}

    def register(species, side):
        indexed = own_ids if side == "OWN" else enemy_ids

        if species in indexed:
            return indexed[species]

        pokemon_id = (
            side.lower() + "-" + str(len(indexed) + 1)
        )

        indexed[species] = pokemon_id

        payload = {
            "side": side,
            "species": species,
        }

        if side == "OWN":
            payload["team_slot"] = party[species]["slot"]

        emit(
            EventType.POKEMON_OBSERVED,
            target=pokemon_id,
            payload=payload,
        )

        return pokemon_id

    def activate(species, side):
        pokemon_id = register(species, side)

        if active.get(side) != pokemon_id:
            emit(
                EventType.ACTIVE_POKEMON_OBSERVED,
                target=pokemon_id,
            )

            active[side] = pokemon_id

        return pokemon_id

    def own_hp(species, current, **kwargs):
        pokemon_id = register(species, "OWN")

        emit(
            EventType.HP_OBSERVED,
            target=pokemon_id,
            payload={
                "kind": "EXACT",
                "current": current,
                "maximum": party[species]["max_hp"],
            },
            **kwargs,
        )

    def faint(species, **kwargs):
        pokemon_id = register(species, "OWN")

        if pokemon_id not in fainted:
            confirmed(
                EventType.FAINT,
                target=pokemon_id,
                **kwargs,
            )

            fainted.add(pokemon_id)

            if active.get("OWN") == pokemon_id:
                active.pop("OWN")

    for species in sorted(
        party,
        key=lambda name: party[name]["slot"],
    ):
        register(species, "OWN")

    linked_actions = set()

    for index, entry in enumerate(history, 1):
        kind = entry["type"]
        decision_id = entry.get("decision_id")

        observe(
            f"history-{index:03d}",
            "historical_session_entry",
            {
                "history_index": index,
                "turn": None,
                "entry": entry,
            },
            SESSION_NAMES[-1],
        )

        if decision_id is not None:
            require(
                decision_id in action_index,
                "Unknown historical decision",
            )

            action = action_index[decision_id].payload

            if "action" in entry:
                require(
                    entry["action"] == action["action"],
                    "Historical action mismatch",
                )

            if "move" in entry:
                require(
                    entry["move"] == action["move"],
                    "Historical move mismatch",
                )

            linked_actions.add(decision_id)

        if kind == "observation":
            species = entry["active"]
            pokemon_id = activate(species, "OWN")

            if "current_hp" in entry:
                own_hp(species, entry["current_hp"])

            enemy = entry["enemy"]

            if enemy.get("currently_observed", True):
                enemy_id = activate(
                    enemy["species"], "ENEMY"
                )

                if enemy.get("hp_percent") is not None:
                    emit(
                        EventType.HP_OBSERVED,
                        target=enemy_id,
                        payload={
                            "kind": "PERCENT",
                            "percent": enemy["hp_percent"],
                        },
                    )

                elif enemy.get("hp_range") is not None:
                    low, high = enemy["hp_range"]

                    emit(
                        EventType.HP_OBSERVED,
                        target=enemy_id,
                        payload={
                            "kind": "RANGE",
                            "lower_percent": low,
                            "upper_percent": high,
                        },
                    )

                if enemy.get("status_verified") is True:
                    confirmed(
                        EventType.STATUS_OBSERVED,
                        target=enemy_id,
                        payload={"status": enemy["status"]},
                    )

            if entry.get("own_status") == "unknown":
                emit(
                    EventType.STATUS_OBSERVED,
                    target=pokemon_id,
                    payload={"status": None},
                    certainty=Certainty.UNKNOWN,
                )

            for move, pp in entry.get("moves", {}).items():
                if pp.get("observed") is True:
                    emit(
                        EventType.PP_OBSERVED,
                        target=pokemon_id,
                        payload={
                            "move": move,
                            "current": pp["current_pp"],
                            "maximum": pp["max_pp"],
                        },
                    )

        elif kind == "forced_switch_observation":
            species = entry["active"]

            if entry.get("current_hp") == 0:
                own_hp(species, 0)

            for name, member in entry.get("party", {}).items():
                if member.get("fainted") is True:
                    if own_ids[name] not in fainted:
                        own_hp(name, 0)
                        faint(name)

            if entry.get("active_fainted") is True:
                faint(species)

            if entry.get("enemy_currently_observed") is False:
                enemy_id = active.get("ENEMY")

                if enemy_id is not None:
                    emit(
                        EventType.HP_OBSERVED,
                        target=enemy_id,
                        payload={"kind": "UNKNOWN"},
                        certainty=Certainty.UNKNOWN,
                    )

        elif kind == "switch_confirmed":
            previous = register(
                entry["previous_active"], "OWN"
            )

            target = register(entry["active"], "OWN")

            confirmed(
                EventType.SWITCH,
                actor=previous,
                target=target,
            )

            active["OWN"] = target

        elif kind == "enemy_changed":
            activate(entry["current_enemy"], "ENEMY")

        elif kind in (
            "action_submitted",
            "attack_reconciled",
        ):
            # Preserve source records without inventing
            # missing action lifecycle stages.
            pass

        else:
            raise ValueError(
                "Unsupported history type: " + kind
            )

    observe(
        "completed-record",
        "historical_completed_record",
        completed,
        COMPLETED_NAME,
    )

    final = completed["final_turn_manual_observation"]
    final_action = completed["last_action"]

    own_id = own_ids["Tyranitar"]
    enemy_id = enemy_ids["Bronzong"]

    require(
        final["enemy_item"] == "Quick Claw"
        and final["enemy_item_activation"] is True
        and final["enemy_item_verification"] == "user_confirmed"
        and final["enemy_move"] == "Gyro Ball"
        and final["own_fainted"] is True
        and final_action["move_executed"] is False,
        "Unexpected final turn evidence",
    )

    manual = {
        "name": COMPLETED_NAME,
        "source": Source.MANUAL,
    }

    confirmed(
        EventType.ITEM_REVEALED,
        target=enemy_id,
        payload={"item": "Quick Claw"},
        **manual,
    )

    confirmed(
        EventType.ITEM_ACTIVATED,
        target=enemy_id,
        payload={"item": "Quick Claw"},
        **manual,
    )

    confirmed(
        EventType.MOVE_EXECUTED,
        actor=enemy_id,
        target=own_id,
        payload={
            "move": "Gyro Ball",
            "executed": True,
        },
        **manual,
    )

    own_hp(
        "Tyranitar",
        0,
        certainty=Certainty.CONFIRMED,
        **manual,
    )

    faint("Tyranitar", **manual)

    confirmed(
        EventType.MOVE_EXECUTED,
        actor=own_id,
        payload={
            "move": final_action["move"],
            "executed": False,
        },
        **manual,
    )

    observe(
        "final-manual-observation",
        "historical_manual_turn",
        final,
        COMPLETED_NAME,
        certainty=Certainty.CONFIRMED,
        source=Source.MANUAL,
    )

    confirmed(
        EventType.BATTLE_ENDED,
        payload={"outcome": "LOSS"},
        name=COMPLETED_NAME,
    )

    state = replay(battle_id, events)

    for name, path in paths.items():
        require(
            digest(path) == hashes[name],
            "Historical source changed: " + name,
        )

    for suffix in ("-wal", "-shm", "-journal"):
        require(
            not Path(
                str(paths[LEDGER_NAME]) + suffix
            ).exists(),
            "Unexpected ledger sidecar",
        )

    return {
        "battles": (battle,),
        "evidence": tuple(evidence),
        "observations": tuple(observations),
        "events": tuple(events),
        "state": state,
        "linked_action_count": len(linked_actions),
        "source_hashes": hashes,
    }
