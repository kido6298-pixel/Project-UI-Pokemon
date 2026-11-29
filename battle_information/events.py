"""Typed event payload validation."""

from collections.abc import Mapping

from .schema import (
    BattleEvent,
    PokemonIdentity,
    Side,
    EventType,
    Outcome,
    Certainty,
    HPKind,
    HPObservation,
    PPObservation,
    StatusObservation,
    ActionVerification,
    require,
    valid_id,
)
from .serialization import canonical_json


def _validate_event(event):
    require(
        isinstance(event, BattleEvent),
        "Invalid event"
    )

    payload = event.payload
    kind = event.event_type

    canonical_json(event)

    allowed_fields = {
        EventType.BATTLE_STARTED: set(),
        EventType.BATTLE_ENDED: {"outcome"},
        EventType.POKEMON_OBSERVED: {
            "side", "species", "team_slot"
        },
        EventType.HP_OBSERVED: {
            "kind", "current", "maximum", "percent",
            "lower_percent", "upper_percent"
        },
        EventType.PP_OBSERVED: {
            "move", "current", "maximum"
        },
        EventType.STATUS_OBSERVED: {"status"},
        EventType.ACTION_SELECTED: {
            "decision_id", "action", "verification"
        },
        EventType.ACTION_SUBMITTED: {
            "decision_id", "action", "verification"
        },
        EventType.ACTION_RECONCILED: {
            "decision_id", "action", "verification"
        },
        EventType.MOVE_EXECUTED: {"move", "executed"},
        EventType.ENTER_FIELD: set(),
        EventType.ACTIVE_POKEMON_OBSERVED: set(),
        EventType.SWITCH: set(),
        EventType.FAINT: set(),
        EventType.ITEM_REVEALED: {"item"},
        EventType.ITEM_ACTIVATED: {"item"},
        EventType.ABILITY_REVEALED: {"ability"},
    }

    if kind in allowed_fields:
        require(
            set(payload).issubset(allowed_fields[kind]),
            "Unexpected event payload fields"
        )

    if kind == EventType.BATTLE_STARTED:
        require(
            event.provenance.certainty
            in (Certainty.CONFIRMED, Certainty.OBSERVED),
            "Battle start must be observed"
        )

    elif kind == EventType.POKEMON_OBSERVED:
        PokemonIdentity(
            pokemon_id=event.target_id,
            side=Side(payload["side"]),
            species=payload.get("species"),
            team_slot=payload.get("team_slot"),
        )

    elif kind == EventType.HP_OBSERVED:
        require(
            valid_id(event.target_id),
            "HP target required"
        )

        HPObservation(
            kind=HPKind(payload["kind"]),
            provenance=event.provenance,
            current=payload.get("current"),
            maximum=payload.get("maximum"),
            percent=payload.get("percent"),
            lower_percent=payload.get("lower_percent"),
            upper_percent=payload.get("upper_percent"),
        )

    elif kind == EventType.PP_OBSERVED:
        PPObservation(
            pokemon_id=event.target_id,
            move=payload.get("move"),
            provenance=event.provenance,
            current=payload.get("current"),
            maximum=payload.get("maximum"),
        )

    elif kind == EventType.STATUS_OBSERVED:
        require("status" in payload, "Status field required")

        StatusObservation(
            pokemon_id=event.target_id,
            status=payload["status"],
            provenance=event.provenance,
        )

    elif kind == EventType.BATTLE_ENDED:
        outcome = Outcome(payload["outcome"])

        if outcome != Outcome.UNKNOWN:
            require(
                event.provenance.certainty
                == Certainty.CONFIRMED,
                "Known outcome requires confirmation"
            )

    elif kind in (
        EventType.ACTION_SELECTED,
        EventType.ACTION_SUBMITTED,
        EventType.ACTION_RECONCILED,
    ):
        require(
            valid_id(payload.get("decision_id")),
            "Decision ID required"
        )

        require(
            valid_id(payload.get("action")),
            "Action required"
        )

        verification = payload.get("verification", {})

        require(
            isinstance(verification, Mapping),
            "Invalid verification payload"
        )

        ActionVerification(**verification)

        if kind == EventType.ACTION_SELECTED:
            require(
                not any(
                    value is True
                    for value in verification.values()
                ),
                "Selection cannot verify execution"
            )

        if kind == EventType.ACTION_RECONCILED:
            require(
                verification.get("input_submitted")
                is not False,
                "Reconciliation contradicts submission"
            )

        if kind == EventType.ACTION_SUBMITTED:
            require(
                verification.get("input_submitted") is True,
                "Submission must be verified"
            )

    elif kind == EventType.MOVE_EXECUTED:
        require(valid_id(event.actor_id), "Actor required")
        require(
            valid_id(payload.get("move")),
            "Move required"
        )
        require(
            type(payload.get("executed")) is bool,
            "Execution result required"
        )

    elif kind == EventType.ACTIVE_POKEMON_OBSERVED:
        require(
            valid_id(event.target_id),
            "Active observation target required"
        )
        require(
            event.actor_id is None,
            "Active observation cannot specify a switch actor"
        )
        require(
            event.provenance.certainty
            in (Certainty.OBSERVED, Certainty.CONFIRMED),
            "Active Pokemon must be observed"
        )

    elif kind == EventType.ENTER_FIELD:
        require(
            valid_id(event.target_id),
            "Appearance target required"
        )
        require(
            event.actor_id is None,
            "Appearance must not have a switch actor"
        )

    elif kind == EventType.SWITCH:
        require(valid_id(event.actor_id), "Switch actor required")
        require(valid_id(event.target_id), "Switch target required")
        require(
            event.actor_id != event.target_id,
            "Cannot switch to the same individual"
        )

    elif kind == EventType.FAINT:
        require(valid_id(event.target_id), "Faint target required")

    elif kind in (
        EventType.ITEM_REVEALED,
        EventType.ITEM_ACTIVATED,
        EventType.ABILITY_REVEALED,
    ):
        require(valid_id(event.target_id), "Target required")

        field = (
            "ability"
            if kind == EventType.ABILITY_REVEALED
            else "item"
        )

        require(
            valid_id(payload.get(field)),
            f"{field} required"
        )

    else:
        raise ValueError(
            f"Event type not yet supported: {kind.value}"
        )

    return event



def validate_event(event):
    try:
        return _validate_event(event)
    except (KeyError, TypeError) as exc:
        raise ValueError(
            "Invalid event payload"
        ) from exc


def validate_event_context(event, identities):
    """Validate references and prevent hidden enemy HP leakage."""

    validate_event(event)

    for pokemon_id in (event.actor_id, event.target_id):
        if pokemon_id is None:
            continue

        if (
            event.event_type == EventType.POKEMON_OBSERVED
            and pokemon_id == event.target_id
        ):
            continue

        require(
            pokemon_id in identities,
            "Unknown Pokemon reference"
        )

        identity = identities[pokemon_id]

        require(
            isinstance(identity, PokemonIdentity)
            and identity.pokemon_id == pokemon_id,
            "Invalid Pokemon identity reference"
        )

    if event.event_type == EventType.HP_OBSERVED:
        identity = identities[event.target_id]

        if identity.side == Side.ENEMY:
            require(
                HPKind(event.payload["kind"]) != HPKind.EXACT,
                "Exact enemy HP is not permitted"
            )

    if event.event_type == EventType.PP_OBSERVED:
        identity = identities[event.target_id]

        if identity.side == Side.ENEMY:
            require(
                event.payload.get("current") is None
                and event.payload.get("maximum") is None,
                "Exact enemy PP is not permitted"
            )

    if event.event_type == EventType.SWITCH:
        require(
            identities[event.actor_id].side
            == identities[event.target_id].side,
            "Cannot switch across sides"
        )

    return event
