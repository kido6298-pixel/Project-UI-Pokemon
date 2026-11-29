"""Read-only diagnostic bridge for HP observations.

This module creates diagnostic candidate damage ranges.
It never submits evidence to EnemyBelief or changes probabilities.
"""

from copy import deepcopy

from dolphin_adapter.hp_candidate_resolution import (
    resolve_multiple_max_hp
)

from dolphin_adapter.hp_change_attribution import (
    attribute_hp_change
)


def build_hp_inference_diagnostic(
    previous,
    current,
    events,
    max_hp_candidates,
    *,
    event_coverage_confirmed=False
):

    attribution = attribute_hp_change(
        previous,
        current,
        events,
        event_coverage_confirmed=event_coverage_confirmed
    )

    before = resolve_multiple_max_hp(
        previous["observation"],
        max_hp_candidates
    )

    after = resolve_multiple_max_hp(
        current["observation"],
        max_hp_candidates
    )

    result = {
        "schema_version": 1,
        "mode": "hp_inference_diagnostic",
        "battle_id": current["battle_id"],
        "subject_id": current["subject_id"],
        "species": current["species"],
        "appearance_id": current["appearance_id"],
        "previous_sequence": previous["sequence"],
        "current_sequence": current["sequence"],
        "attribution": attribution,
        "before_candidates": before,
        "after_candidates": after,
        "damage_candidates": [],
        "diagnostic_damage_candidate_count": 0,
        "diagnostic_damage_range": None,
        "diagnostic_available": False,
        "formal_evidence": None,
        "formal_evidence_authorized": False,
        "formal_candidate_elimination_authorized": False,
        "probability_update_authorized": False,
        "usable_for_inference": False,
        "diagnostic_only": True,
        "execution_authorized": False,
        "ready_for_execution": False,
        "reasons": [
            "rendering_model_unverified",
            "production_error_bound_unverified",
            "actual_event_context_unverified",
            "formal_inference_disabled"
        ]
    }

    if not attribution[
        "single_direct_damage_candidate"
    ]:
        result["reasons"].append(
            "single_direct_damage_not_established"
        )
        return result

    if (
        previous["observation"].get("quality")
        != "contiguous"
        or current["observation"].get("quality")
        != "contiguous"
    ):
        result["reasons"].append(
            "low_or_unknown_hp_not_supported"
        )
        return result

    after_by_max = {
        row["max_hp"]: row
        for row in after["results"]
    }

    for prior in before["results"]:

        maximum = prior["max_hp"]

        later = after_by_max[maximum]

        before_hp = prior[
            "diagnostic_candidates"
        ]

        after_hp = later[
            "diagnostic_candidates"
        ]

        if not before_hp or not after_hp:
            continue

        # Exclude possible fainting and zero-HP
        # starting states from this diagnostic path.
        if 0 in before_hp or 0 in after_hp:
            continue

        # Candidate lists are contiguous integer
        # intervals produced by the resolver.
        minimum = max(
            1,
            before_hp[0] - after_hp[-1]
        )

        maximum_damage = (
            before_hp[-1] - after_hp[0]
        )

        if minimum > maximum_damage:
            continue

        damages = list(
            range(minimum, maximum_damage + 1)
        )

        result["damage_candidates"].append({
            "max_hp": maximum,
            "before_hp_range": [
                before_hp[0],
                before_hp[-1]
            ],
            "after_hp_range": [
                after_hp[0],
                after_hp[-1]
            ],
            "damage_candidates": damages,
            "damage_range": [
                minimum,
                maximum_damage
            ],
            "candidate_count": len(damages),
            "actual_damage_verified": False
        })

    rows = result["damage_candidates"]

    if not rows:
        result["reasons"].append(
            "no_diagnostic_damage_candidates"
        )
        return result

    result["diagnostic_available"] = True

    result["diagnostic_damage_candidate_count"] = sum(
        row["candidate_count"]
        for row in rows
    )

    result["diagnostic_damage_range"] = [
        min(row["damage_range"][0] for row in rows),
        max(row["damage_range"][1] for row in rows)
    ]

    return result
