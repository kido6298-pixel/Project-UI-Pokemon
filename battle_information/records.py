"""Battle, evidence and observation records."""

from dataclasses import dataclass, field
from datetime import datetime
from pathlib import PurePosixPath
import re
from collections.abc import Mapping
from .immutable import freeze_json

from .schema import (
    SCHEMA_VERSION,
    BattleStatus,
    Outcome,
    Provenance,
    Certainty,
    Source,
    require,
    valid_id,
    valid_int,
    validate_timestamp,
)


@dataclass(frozen=True)
class BattleRecord:
    battle_id: str
    source: Source
    created_at: str
    status: BattleStatus = BattleStatus.CREATED
    outcome: Outcome = Outcome.UNKNOWN
    generation: int = 4
    level: int = 50
    team_size: int = 6
    selected_size: int = 3
    finished_at: str | None = None
    outcome_provenance: Provenance | None = None
    schema_version: int = SCHEMA_VERSION

    def __post_init__(self):
        require(valid_id(self.battle_id), "Invalid battle ID")
        require(
            self.source in (Source.DOLPHIN, Source.SHOWDOWN)
            and isinstance(self.source, Source),
            "Invalid battle source"
        )
        require(
            isinstance(self.status, BattleStatus),
            "Invalid battle status"
        )
        require(
            isinstance(self.outcome, Outcome),
            "Invalid outcome"
        )

        validate_timestamp(self.created_at)

        for value, expected in (
            (self.generation, 4),
            (self.level, 50),
            (self.team_size, 6),
            (self.selected_size, 3),
            (self.schema_version, SCHEMA_VERSION),
        ):
            require(
                valid_int(value) and value == expected,
                "Unsupported battle configuration"
            )

        if self.status == BattleStatus.FINISHED:
            require(
                self.finished_at is not None,
                "Finished battle requires timestamp"
            )
            validate_timestamp(self.finished_at)

            require(
                datetime.fromisoformat(self.finished_at)
                >= datetime.fromisoformat(self.created_at),
                "Invalid finish time"
            )
        else:
            require(
                self.finished_at is None,
                "Unfinished battle has finish time"
            )
            require(
                self.outcome == Outcome.UNKNOWN,
                "Unfinished battle has outcome"
            )

        if self.outcome != Outcome.UNKNOWN:
            require(
                isinstance(self.outcome_provenance, Provenance)
                and self.outcome_provenance.certainty
                == Certainty.CONFIRMED,
                "Known outcome requires confirmed evidence"
            )
        else:
            require(
                self.outcome_provenance is None
                or (
                    isinstance(self.outcome_provenance, Provenance)
                    and self.outcome_provenance.certainty
                    == Certainty.UNKNOWN
                ),
                "Invalid unknown outcome provenance"
            )


@dataclass(frozen=True)
class EvidenceRecord:
    evidence_id: str
    battle_id: str
    source: Source
    captured_at: str | None
    kind: str
    relative_path: str | None = None
    sha256: str | None = None
    description: str | None = None

    def __post_init__(self):
        for value in (
            self.evidence_id,
            self.battle_id,
            self.kind,
        ):
            require(valid_id(value), "Invalid evidence field")

        require(
            isinstance(self.source, Source),
            "Invalid evidence source"
        )
        if self.captured_at is not None:
            validate_timestamp(self.captured_at)

        require(
            (self.relative_path is None)
            == (self.sha256 is None),
            "File path and hash must be paired"
        )

        if self.relative_path is not None:
            require(
                valid_id(self.relative_path),
                "Invalid evidence path"
            )

            path = PurePosixPath(self.relative_path)

            require(
                not path.is_absolute()
                and ".." not in path.parts
                and "." not in path.parts
                and str(path) != "."
                and ":" not in self.relative_path
                and chr(92) not in self.relative_path
                and chr(0) not in self.relative_path,
                "Unsafe evidence path"
            )

            require(
                isinstance(self.sha256, str)
                and re.fullmatch(
                    r"[0-9a-fA-F]{64}", self.sha256
                ) is not None,
                "Invalid SHA256"
            )

            object.__setattr__(
                self, "sha256", self.sha256.lower()
            )

        if self.description is not None:
            require(
                valid_id(self.description),
                "Invalid evidence description"
            )

        require(
            self.relative_path is not None
            or self.description is not None,
            "Evidence content required"
        )


@dataclass(frozen=True)
class ObservationRecord:
    observation_id: str
    battle_id: str
    observed_at: str | None
    provenance: Provenance
    kind: str
    payload: Mapping = field(default_factory=dict)
    pokemon_id: str | None = None

    def __post_init__(self):
        for value in (
            self.observation_id,
            self.battle_id,
            self.kind,
        ):
            require(valid_id(value), "Invalid observation field")

        if self.observed_at is not None:
            validate_timestamp(self.observed_at)

        require(
            isinstance(self.provenance, Provenance),
            "Invalid observation provenance"
        )
        require(
            isinstance(self.payload, Mapping),
            "Invalid observation payload"
        )

        object.__setattr__(
            self, "payload", freeze_json(self.payload)
        )
        require(
            self.pokemon_id is None
            or valid_id(self.pokemon_id),
            "Invalid Pokemon ID"
        )
