"""Shared battle information schema.

No filesystem access, emulator control or hidden enemy data.
"""

from dataclasses import dataclass, field
from enum import StrEnum
from math import isfinite
from datetime import datetime
from collections.abc import Mapping
from .immutable import freeze_json

SCHEMA_VERSION = 1


class Certainty(StrEnum):
    CONFIRMED = "CONFIRMED"
    OBSERVED = "OBSERVED"
    INFERRED = "INFERRED"
    UNKNOWN = "UNKNOWN"
    CONFLICT = "CONFLICT"


class Source(StrEnum):
    DOLPHIN = "DOLPHIN"
    SHOWDOWN = "SHOWDOWN"
    MANUAL = "MANUAL"
    INFERENCE = "INFERENCE"
    ACTION_LEDGER = "ACTION_LEDGER"


class Side(StrEnum):
    OWN = "OWN"
    ENEMY = "ENEMY"


class HPKind(StrEnum):
    EXACT = "EXACT"
    PERCENT = "PERCENT"
    RANGE = "RANGE"
    UNKNOWN = "UNKNOWN"


class BattleStatus(StrEnum):
    CREATED = "CREATED"
    ACTIVE = "ACTIVE"
    FINISHED = "FINISHED"


class Outcome(StrEnum):
    UNKNOWN = "UNKNOWN"
    WIN = "WIN"
    LOSS = "LOSS"
    DRAW = "DRAW"


class EventType(StrEnum):
    BATTLE_STARTED = "BATTLE_STARTED"
    BATTLE_ENDED = "BATTLE_ENDED"
    POKEMON_OBSERVED = "POKEMON_OBSERVED"
    HP_OBSERVED = "HP_OBSERVED"
    PP_OBSERVED = "PP_OBSERVED"
    STATUS_OBSERVED = "STATUS_OBSERVED"
    ACTION_SELECTED = "ACTION_SELECTED"
    ACTION_SUBMITTED = "ACTION_SUBMITTED"
    ACTION_RECONCILED = "ACTION_RECONCILED"
    MOVE_EXECUTED = "MOVE_EXECUTED"
    MOVE_EFFECT = "MOVE_EFFECT"
    ENTER_FIELD = "ENTER_FIELD"
    ACTIVE_POKEMON_OBSERVED = "ACTIVE_POKEMON_OBSERVED"
    SWITCH = "SWITCH"
    FAINT = "FAINT"
    DAMAGE = "DAMAGE"
    HEAL = "HEAL"
    ITEM_REVEALED = "ITEM_REVEALED"
    ITEM_ACTIVATED = "ITEM_ACTIVATED"
    ABILITY_REVEALED = "ABILITY_REVEALED"
    ACTION_ORDER = "ACTION_ORDER"
    WEATHER = "WEATHER"
    FIELD = "FIELD"
    BOOST = "BOOST"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def valid_id(value):
    return isinstance(value, str) and bool(value.strip())


def valid_int(value):
    return type(value) is int


def valid_number(value):
    return (
        type(value) in (int, float)
        and isfinite(value)
    )


def valid_percent(value):
    return valid_number(value) and 0 <= value <= 100


def validate_timestamp(value):
    require(isinstance(value, str), "Invalid timestamp")

    try:
        parsed = datetime.fromisoformat(value)
    except ValueError as exc:
        raise ValueError("Invalid timestamp") from exc

    require(
        parsed.tzinfo is not None,
        "Timestamp must include timezone"
    )


@dataclass(frozen=True)
class Provenance:
    source: Source
    certainty: Certainty
    evidence_ids: tuple[str, ...] = ()

    def __post_init__(self):
        require(isinstance(self.source, Source), "Invalid source")
        require(
            isinstance(self.certainty, Certainty),
            "Invalid certainty"
        )
        require(
            isinstance(self.evidence_ids, tuple),
            "Evidence IDs must be a tuple"
        )
        require(
            all(valid_id(x) for x in self.evidence_ids),
            "Invalid evidence ID"
        )
        require(
            len(set(self.evidence_ids)) == len(self.evidence_ids),
            "Duplicate evidence ID"
        )
        if self.certainty == Certainty.CONFIRMED:
            require(bool(self.evidence_ids), "Evidence required")

        if self.source == Source.INFERENCE:
            require(
                self.certainty != Certainty.CONFIRMED,
                "Inference cannot confirm facts"
            )


@dataclass(frozen=True)
class HPObservation:
    kind: HPKind
    provenance: Provenance
    current: int | None = None
    maximum: int | None = None
    percent: float | None = None
    lower_percent: float | None = None
    upper_percent: float | None = None

    def __post_init__(self):
        require(isinstance(self.kind, HPKind), "Invalid HP kind")
        require(
            isinstance(self.provenance, Provenance),
            "Invalid provenance"
        )

        exact = (self.current, self.maximum)
        bounds = (self.lower_percent, self.upper_percent)

        if self.kind == HPKind.EXACT:
            require(
                all(valid_int(x) for x in exact),
                "Exact HP requires integers"
            )
            require(
                self.maximum > 0
                and 0 <= self.current <= self.maximum,
                "Invalid exact HP"
            )
            require(
                self.percent is None
                and all(x is None for x in bounds),
                "Mixed HP representations"
            )

        elif self.kind == HPKind.PERCENT:
            require(
                valid_percent(self.percent),
                "Invalid HP percentage"
            )
            require(
                all(x is None for x in exact + bounds),
                "Mixed HP representations"
            )

        elif self.kind == HPKind.RANGE:
            require(
                all(valid_percent(x) for x in bounds),
                "Invalid HP range"
            )
            require(
                self.lower_percent <= self.upper_percent,
                "Reversed HP range"
            )
            require(
                all(x is None for x in exact)
                and self.percent is None,
                "Mixed HP representations"
            )

        else:
            require(
                all(x is None for x in exact + bounds)
                and self.percent is None,
                "Unknown HP cannot contain values"
            )

        if self.kind == HPKind.UNKNOWN:
            require(
                self.provenance.certainty == Certainty.UNKNOWN,
                "Unknown HP requires unknown certainty"
            )
        else:
            require(
                self.provenance.certainty != Certainty.UNKNOWN,
                "Known HP cannot have unknown certainty"
            )


@dataclass(frozen=True)
class PokemonIdentity:
    pokemon_id: str
    side: Side
    species: str | None = None
    team_slot: int | None = None

    def __post_init__(self):
        require(valid_id(self.pokemon_id), "Invalid Pokemon ID")
        require(isinstance(self.side, Side), "Invalid side")

        if self.species is not None:
            require(valid_id(self.species), "Invalid species")

        if self.team_slot is not None:
            require(
                valid_int(self.team_slot)
                and 1 <= self.team_slot <= 6,
                "Invalid team slot"
            )


@dataclass(frozen=True)
class PPObservation:
    pokemon_id: str
    move: str
    provenance: Provenance
    current: int | None = None
    maximum: int | None = None

    def __post_init__(self):
        require(valid_id(self.pokemon_id), "Invalid Pokemon ID")
        require(valid_id(self.move), "Invalid move")
        require(
            isinstance(self.provenance, Provenance),
            "Invalid provenance"
        )

        if self.provenance.certainty == Certainty.UNKNOWN:
            require(
                self.current is None and self.maximum is None,
                "Unknown PP cannot contain values"
            )

        if self.maximum is not None:
            require(
                valid_int(self.maximum) and self.maximum > 0,
                "Invalid maximum PP"
            )

        if self.current is not None:
            require(
                valid_int(self.current) and self.current >= 0,
                "Invalid current PP"
            )

            if self.maximum is not None:
                require(
                    self.current <= self.maximum,
                    "PP exceeds maximum"
                )

            require(
                self.provenance.certainty != Certainty.UNKNOWN,
                "Known PP cannot have unknown certainty"
            )


@dataclass(frozen=True)
class StatusObservation:
    pokemon_id: str
    status: str | None
    provenance: Provenance

    def __post_init__(self):
        require(valid_id(self.pokemon_id), "Invalid Pokemon ID")
        require(
            isinstance(self.provenance, Provenance),
            "Invalid provenance"
        )
        require(
            self.status in (
                None, "none", "brn", "par",
                "slp", "frz", "psn", "tox"
            ),
            "Invalid status"
        )

        require(
            (self.status is None)
            == (self.provenance.certainty == Certainty.UNKNOWN),
            "Status certainty mismatch"
        )


@dataclass(frozen=True)
class ActionVerification:
    input_submitted: bool | None = None
    move_executed: bool | None = None
    pp_consumption_verified: bool | None = None
    move_effect_verified: bool | None = None

    def __post_init__(self):
        values = (
            self.input_submitted,
            self.move_executed,
            self.pp_consumption_verified,
            self.move_effect_verified,
        )

        require(
            all(x is None or type(x) is bool for x in values),
            "Invalid action verification"
        )

        if self.move_executed is False:
            require(
                self.move_effect_verified is not True,
                "Unexecuted move cannot have verified effect"
            )


@dataclass(frozen=True)
class BattleEvent:
    event_id: str
    battle_id: str
    sequence: int
    event_type: EventType
    occurred_at: str | None
    provenance: Provenance
    turn: int | None = None
    actor_id: str | None = None
    target_id: str | None = None
    payload: Mapping = field(default_factory=dict)

    def __post_init__(self):
        require(valid_id(self.event_id), "Invalid event ID")
        require(valid_id(self.battle_id), "Invalid battle ID")
        require(
            valid_int(self.sequence) and self.sequence >= 1,
            "Invalid sequence"
        )
        require(
            isinstance(self.event_type, EventType),
            "Invalid event type"
        )
        require(
            isinstance(self.provenance, Provenance),
            "Invalid provenance"
        )
        if self.occurred_at is not None:
            validate_timestamp(self.occurred_at)

        if self.turn is not None:
            require(
                valid_int(self.turn) and self.turn >= 1,
                "Invalid turn"
            )

        for value in (self.actor_id, self.target_id):
            require(
                value is None or valid_id(value),
                "Invalid participant ID"
            )

        require(
            isinstance(self.payload, Mapping),
            "Invalid event payload"
        )

        object.__setattr__(
            self, "payload", freeze_json(self.payload)
        )
