"""Pure battle information state reducer."""

from dataclasses import dataclass, field
from collections.abc import Mapping
# Event ordering uses sequence, not wall-clock time.

from .schema import (
    BattleEvent,
    BattleStatus,
    Outcome,
    EventType,
    Certainty,
    PokemonIdentity,
    Side,
    require,
    valid_id,
)

from .events import validate_event_context
from .immutable import freeze_json
from .serialization import normalize, content_hash


@dataclass(frozen=True)
class BattleState:
    battle_id: str
    status: BattleStatus = BattleStatus.CREATED
    outcome: Outcome = Outcome.UNKNOWN
    last_sequence: int = 0
    last_turn: int | None = None
    started_at: str | None = None
    finished_at: str | None = None
    last_event_at: str | None = None
    pokemon: Mapping = field(default_factory=dict)
    active: Mapping = field(default_factory=dict)
    applied_events: Mapping = field(default_factory=dict)
    outcome_provenance: Mapping | None = None
    actions: Mapping = field(default_factory=dict)
    move_history: tuple = ()
    item_activation_history: tuple = ()
    field_history: tuple = ()

    def __post_init__(self):
        require(valid_id(self.battle_id), "Invalid battle ID")

        for name in (
            "pokemon", "active",
            "applied_events", "actions"
        ):
            value = getattr(self, name)

            require(
                isinstance(value, Mapping),
                "Invalid state mapping"
            )

            object.__setattr__(
                self, name, freeze_json(value)
            )

        for name in (
            "move_history",
            "item_activation_history",
            "field_history",
        ):
            value = getattr(self, name)

            require(
                isinstance(value, (list, tuple)),
                "Invalid history"
            )

            object.__setattr__(
                self, name, freeze_json(value)
            )

        if self.outcome_provenance is not None:
            object.__setattr__(
                self,
                "outcome_provenance",
                freeze_json(self.outcome_provenance)
            )


def create_state(battle_id):
    return BattleState(battle_id=battle_id)


def fact(event, value):
    return {
        "value": normalize(value),
        "provenance": normalize(event.provenance),
        "event_id": event.event_id,
        "sequence": event.sequence,
        "observed_at": event.occurred_at,
    }


def identities_from_state(state):
    return {
        key: PokemonIdentity(
            pokemon_id=key,
            side=Side(member["side"]),
            species=member["species"],
            team_slot=member["team_slot"],
        )
        for key, member in state.pokemon.items()
    }


def new_member(identity):
    return {
        "pokemon_id": identity.pokemon_id,
        "side": identity.side.value,
        "species": identity.species,
        "team_slot": identity.team_slot,
        "hp": None,
        "pp": {},
        "status": None,
        "fainted": None,
        "item": None,
        "ability": None,
        "identity_evidence": [],
        "known_moves": [],
        "observation_history": [],
        "hp_fresh": False,
        "status_fresh": False,
        "pp_fresh": {},
    }


def register_pokemon(data, event):
    payload = event.payload

    identity = PokemonIdentity(
        pokemon_id=event.target_id,
        side=Side(payload["side"]),
        species=payload.get("species"),
        team_slot=payload.get("team_slot"),
    )

    members = data["pokemon"]
    existing = members.get(identity.pokemon_id)

    if existing is None:
        existing = new_member(identity)
        members[identity.pokemon_id] = existing
    else:
        require(
            existing["side"] == identity.side.value,
            "Conflicting Pokemon side"
        )

        for name in ("species", "team_slot"):
            previous = existing[name]
            incoming = getattr(identity, name)

            if incoming is None:
                continue

            require(
                previous is None or previous == incoming,
                "Conflicting Pokemon identity"
            )

            existing[name] = incoming

    slot = existing["team_slot"]

    if slot is not None:
        for key, other in members.items():
            if key == identity.pokemon_id:
                continue

            require(
                not (
                    other["side"] == existing["side"]
                    and other["team_slot"] == slot
                ),
                "Duplicate team slot"
            )

    existing["identity_evidence"].append(
        fact(event, payload)
    )


def reduce_event(state, event):
    require(
        isinstance(state, BattleState),
        "Invalid battle state"
    )
    require(
        isinstance(event, BattleEvent),
        "Invalid event"
    )
    require(
        event.battle_id == state.battle_id,
        "Battle ID mismatch"
    )

    digest = content_hash(event)

    previous = state.applied_events.get(event.event_id)

    if previous is not None:
        require(
            previous == digest,
            "Conflicting duplicate event"
        )
        return state

    require(
        state.status != BattleStatus.FINISHED,
        "Battle already finished"
    )

    require(
        event.sequence == state.last_sequence + 1,
        "Invalid event sequence"
    )

    if event.turn is not None and state.last_turn is not None:
        require(
            event.turn >= state.last_turn,
            "Turn moved backwards"
        )

    validate_event_context(
        event,
        identities_from_state(state)
    )

    require(
        event.provenance.certainty
        != Certainty.CONFLICT,
        "Conflicting evidence requires resolution"
    )

    kind = event.event_type
    payload = event.payload

    if state.status == BattleStatus.CREATED:
        require(
            kind == EventType.BATTLE_STARTED,
            "Battle must start first"
        )

    data = normalize(state)

    if kind == EventType.BATTLE_STARTED:
        require(
            state.status == BattleStatus.CREATED,
            "Battle already started"
        )

        data["status"] = BattleStatus.ACTIVE
        data["started_at"] = event.occurred_at

    elif kind == EventType.POKEMON_OBSERVED:
        require(
            event.provenance.certainty
            in (Certainty.CONFIRMED, Certainty.OBSERVED),
            "Pokemon identity must be observed"
        )

        register_pokemon(data, event)

    elif kind in (
        EventType.HP_OBSERVED,
        EventType.PP_OBSERVED,
        EventType.STATUS_OBSERVED,
    ):
        member = data["pokemon"][event.target_id]

        require(
            event.provenance.certainty
            != Certainty.INFERRED,
            "Inference cannot overwrite observations"
        )

        member["observation_history"].append(
            fact(event, {
                "type": kind.value,
                "payload": normalize(payload),
            })
        )

        if event.provenance.certainty == Certainty.UNKNOWN:
            if kind == EventType.HP_OBSERVED:
                member["hp_fresh"] = False

            elif kind == EventType.PP_OBSERVED:
                member["pp_fresh"][payload["move"]] = False

            else:
                member["status_fresh"] = False

        elif kind == EventType.HP_OBSERVED:
            fainted = member["fainted"]

            if fainted and fainted["value"] is True:
                hp_kind = payload["kind"]

                positive_hp = (
                    (hp_kind == "EXACT"
                     and payload["current"] > 0)
                    or
                    (hp_kind == "PERCENT"
                     and payload["percent"] > 0)
                    or
                    (hp_kind == "RANGE"
                     and payload["lower_percent"] > 0)
                )

                require(
                    not positive_hp,
                    "Positive HP after confirmed faint"
                )
            member["hp"] = fact(event, payload)
            member["hp_fresh"] = (
                event.provenance.certainty
                in (Certainty.OBSERVED, Certainty.CONFIRMED)
                and data["active"].get(member["side"], {})
                .get("value") == event.target_id
            )

        elif kind == EventType.PP_OBSERVED:
            member["pp"][payload["move"]] = fact(
                event, payload
            )
            member["pp_fresh"][payload["move"]] = (
                payload.get("current") is not None
                and event.provenance.certainty
                in (Certainty.OBSERVED, Certainty.CONFIRMED)
            )

        else:
            member["status"] = fact(event, payload["status"])
            member["status_fresh"] = (
                event.provenance.certainty
                in (Certainty.OBSERVED, Certainty.CONFIRMED)
                and data["active"].get(member["side"], {})
                .get("value") == event.target_id
            )

    elif kind == EventType.ACTIVE_POKEMON_OBSERVED:
        target = data["pokemon"][event.target_id]
        side = target["side"]

        fainted = target["fainted"]

        require(
            fainted is None or fainted["value"] is not True,
            "Fainted Pokemon cannot be observed as active"
        )

        current = data["active"].get(side)

        previous_id = (
            current["value"]
            if current is not None
            else None
        )

        if previous_id != event.target_id:
            affected = [target]

            if previous_id is not None:
                affected.append(
                    data["pokemon"][previous_id]
                )

            for member in affected:
                member["hp_fresh"] = False
                member["status_fresh"] = False

                for move in member["pp_fresh"]:
                    member["pp_fresh"][move] = False

        data["active"][side] = fact(
            event, event.target_id
        )

        data["field_history"].append(
            fact(event, {
                "type": "ACTIVE_POKEMON_OBSERVED",
                "previous_id": previous_id,
                "target_id": event.target_id,
                "change_reason": None,
            })
        )

    elif kind == EventType.ENTER_FIELD:
        require(
            event.provenance.certainty
            in (Certainty.CONFIRMED, Certainty.OBSERVED),
            "Appearance must be observed"
        )

        target = data["pokemon"][event.target_id]
        side = target["side"]

        require(
            side not in data["active"],
            "Side already has an active Pokemon"
        )

        fainted = target["fainted"]

        require(
            fainted is None or fainted["value"] is not True,
            "Fainted Pokemon cannot enter field"
        )

        target["hp_fresh"] = False
        target["status_fresh"] = False

        data["active"][side] = fact(
            event, event.target_id
        )

        data["field_history"].append(
            fact(event, {
                "type": "ENTER_FIELD",
                "target_id": event.target_id,
            })
        )

    elif kind == EventType.SWITCH:
        require(
            event.provenance.certainty
            in (Certainty.CONFIRMED, Certainty.OBSERVED),
            "Switch must be observed"
        )

        target = data["pokemon"][event.target_id]
        side = target["side"]

        current = data["active"].get(side)

        require(
            current is None
            or current["value"] == event.actor_id,
            "Switch actor is not active"
        )

        fainted = target["fainted"]

        require(
            fainted is None
            or fainted["value"] is not True,
            "Cannot switch to fainted Pokemon"
        )

        previous_member = data["pokemon"][event.actor_id]

        for member in (previous_member, target):
            member["hp_fresh"] = False
            member["status_fresh"] = False

            for move in member["pp_fresh"]:
                member["pp_fresh"][move] = False

        data["active"][side] = fact(
            event, event.target_id
        )

        data["field_history"].append(
            fact(event, {
                "type": "SWITCH",
                "actor_id": event.actor_id,
                "target_id": event.target_id,
            })
        )

    elif kind == EventType.FAINT:
        require(
            event.provenance.certainty
            == Certainty.CONFIRMED,
            "Faint must be confirmed"
        )

        member = data["pokemon"][event.target_id]
        member["fainted"] = fact(event, True)
        member["hp_fresh"] = False
        member["status_fresh"] = False

        for move in member["pp_fresh"]:
            member["pp_fresh"][move] = False

        data["field_history"].append(
            fact(event, {
                "type": "FAINT",
                "target_id": event.target_id,
            })
        )

        side = member["side"]
        active = data["active"].get(side)

        if active and active["value"] == event.target_id:
            data["active"].pop(side)

    elif kind in (
        EventType.ITEM_REVEALED,
        EventType.ITEM_ACTIVATED,
        EventType.ABILITY_REVEALED,
    ):
        require(
            event.provenance.certainty
            == Certainty.CONFIRMED,
            "Item or ability must be confirmed"
        )

        member = data["pokemon"][event.target_id]

        field_name = (
            "ability"
            if kind == EventType.ABILITY_REVEALED
            else "item"
        )

        incoming = payload[field_name]
        previous = member[field_name]

        require(
            previous is None
            or previous["value"] == incoming,
            "Conflicting item or ability"
        )

        member[field_name] = fact(event, incoming)

        if kind == EventType.ITEM_ACTIVATED:
            data["item_activation_history"].append(
                fact(event, {
                    "pokemon_id": event.target_id,
                    "item": incoming,
                })
            )

    elif kind in (
        EventType.ACTION_SELECTED,
        EventType.ACTION_SUBMITTED,
        EventType.ACTION_RECONCILED,
    ):
        require(
            event.provenance.certainty
            in (Certainty.OBSERVED, Certainty.CONFIRMED),
            "Action history must be observed"
        )

        decision_id = payload["decision_id"]

        record = data["actions"].get(decision_id)

        if record is None:
            record = {
                "decision_id": decision_id,
                "action": payload["action"],
                "actor_id": event.actor_id,
                "stage": None,
                "history": [],
            }
            data["actions"][decision_id] = record

        require(
            record["action"] == payload["action"],
            "Conflicting decision action"
        )

        if event.actor_id is not None:
            require(
                record["actor_id"] is None
                or record["actor_id"] == event.actor_id,
                "Conflicting decision actor"
            )
            record["actor_id"] = event.actor_id

        previous_stage = record["stage"]

        allowed = {
            EventType.ACTION_SELECTED: (None,),
            EventType.ACTION_SUBMITTED: ("ACTION_SELECTED",),
            EventType.ACTION_RECONCILED: ("ACTION_SUBMITTED",),
        }

        require(
            previous_stage in allowed[kind],
            "Invalid action lifecycle"
        )

        record["stage"] = kind.value

        record["history"].append(
            fact(event, payload)
        )

        if kind == EventType.ACTION_SUBMITTED:
            actor = data["pokemon"].get(event.actor_id)

            if actor is not None:
                for move in actor["pp_fresh"]:
                    actor["pp_fresh"][move] = False

    elif kind == EventType.MOVE_EXECUTED:
        require(
            event.provenance.certainty
            in (Certainty.CONFIRMED, Certainty.OBSERVED),
            "Move execution must be observed"
        )

        member = data["pokemon"][event.actor_id]

        data["move_history"].append(
            fact(event, {
                "actor_id": event.actor_id,
                "target_id": event.target_id,
                "move": payload["move"],
                "executed": payload["executed"],
            })
        )

        if payload["executed"]:
            move = payload["move"]

            if move not in member["known_moves"]:
                member["known_moves"].append(move)

            member["pp_fresh"][move] = False

            for active in data["active"].values():
                active_member = data["pokemon"][active["value"]]
                active_member["hp_fresh"] = False
                active_member["status_fresh"] = False

    elif kind == EventType.BATTLE_ENDED:
        require(
            event.provenance.certainty
            == Certainty.CONFIRMED,
            "Battle end must be confirmed"
        )

        data["status"] = BattleStatus.FINISHED
        data["outcome"] = Outcome(payload["outcome"])
        data["finished_at"] = event.occurred_at

        data["outcome_provenance"] = normalize(
            event.provenance
        )

    else:
        raise ValueError(
            f"Reducer event not supported: {kind.value}"
        )

    data["last_sequence"] = event.sequence
    data["last_event_at"] = event.occurred_at

    if event.turn is not None:
        data["last_turn"] = event.turn

    data["applied_events"][event.event_id] = digest

    data["status"] = BattleStatus(data["status"])
    data["outcome"] = Outcome(data["outcome"])

    return BattleState(**data)


def replay(battle_id, events):
    state = create_state(battle_id)

    for event in events:
        state = reduce_event(state, event)

    return state
