"""Enrich historical actions using explicit structured evidence."""

from dataclasses import replace

from .schema import require, Provenance
from .serialization import normalize


def enrich_action_observations(
    actions,
    history,
    session_evidence_id,
):
    indexed = {}

    for index, entry in enumerate(history, 1):
        decision_id = entry.get("decision_id")

        if decision_id is not None:
            indexed.setdefault(
                decision_id, []
            ).append((index, entry))

    result = []

    for record in actions:
        payload = normalize(record.payload)
        verification = payload["verification"]
        decision_id = payload["decision_id"]

        matches = indexed.get(decision_id, [])

        payload["history_links"] = []
        payload["pp_consumption"] = None
        payload["switch_verified"] = None
        payload["switch_target"] = None
        payload["verification_sources"] = []

        for index, entry in matches:
            kind = entry["type"]

            if "action" in entry:
                require(
                    entry["action"] == payload["action"],
                    "Action mismatch",
                )

            for key in ("move", "name"):
                if key in entry:
                    require(
                        entry[key] == payload["move"],
                        "Move name mismatch",
                    )

            payload["history_links"].append(index)

            payload["verification_sources"].append({
                "history_index": index,
                "type": kind,
            })

            if kind == "action_submitted":
                verification["input_submitted"] = True

            elif kind == "switch_confirmed":
                require(
                    payload["action"].startswith("switch "),
                    "Unexpected switch record",
                )

                require(
                    entry["active"] == payload["move"],
                    "Switch target mismatch",
                )

                payload["switch_verified"] = True
                payload["switch_target"] = entry["active"]

            elif kind == "attack_reconciled":
                before = entry.get("pp_before")
                after = entry.get("pp_after")
                verified = (
                    entry.get("pp_consumption_verified")
                    is True
                )

                if before is not None or after is not None:
                    require(
                        type(before) is int
                        and type(after) is int
                        and before >= after >= 0,
                        "Invalid PP transition",
                    )

                    transition = {
                        "before": before,
                        "after": after,
                        "difference": before - after,
                        "verified": True if verified else None,
                        "history_index": index,
                    }

                    previous = payload["pp_consumption"]

                    require(
                        previous is None
                        or previous == transition,
                        "Conflicting PP transition",
                    )

                    payload["pp_consumption"] = transition

                if verified:
                    require(
                        before is not None
                        and after is not None
                        and before > after,
                        "Verified PP consumption missing",
                    )

                    verification[
                        "pp_consumption_verified"
                    ] = True

                if entry.get("move_effect_verified") is True:
                    verification["move_effect_verified"] = True

        if payload["source_final_action"] is not None:
            payload["verification_sources"].append({
                "type": "completed_last_action",
            })

        payload["normal_speed_evidence"] = False
        payload["direct_damage_evidence"] = False

        provenance = record.provenance

        if matches:
            evidence_ids = tuple(dict.fromkeys(
                provenance.evidence_ids
                + (session_evidence_id,)
            ))

            provenance = Provenance(
                provenance.source,
                provenance.certainty,
                evidence_ids,
            )

        result.append(replace(
            record,
            payload=payload,
            provenance=provenance,
        ))

    return tuple(result)
