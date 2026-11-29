"""Diagnostic conversion of HP ranges to integer HP candidates.

No probability update or execution is authorized.
Uncalibrated observations cannot eliminate formal candidates.
"""

from fractions import Fraction
from math import isfinite


def resolve_hp_candidates(observation, max_hp):

    if type(max_hp) is not int or not 1 <= max_hp <= 714:
        raise ValueError("Invalid maximum HP")

    if not isinstance(observation, dict):
        raise ValueError("Invalid observation")

    result = {
        "schema_version": 1,
        "max_hp": max_hp,
        "quality": observation.get("quality"),
        "diagnostic_candidates": [],
        "diagnostic_candidate_count": 0,
        "formal_candidate_count": max_hp + 1,
        "diagnostic_min_hp": None,
        "diagnostic_max_hp": None,
        "diagnostic_unique": False,
        "exact_hp_verified": False,
        "range_calibrated": False,
        "formal_elimination_authorized": False,
        "usable_for_inference": False,
        "diagnostic_only": True,
        "execution_authorized": False,
        "ready_for_execution": False,
        "reasons": []
    }

    quality = observation.get("quality")

    if quality not in (
        "contiguous",
        "low_or_unknown"
    ):
        result["reasons"].append(
            "unsupported_observation_quality"
        )
        return result

    bounds = observation.get(
        "diagnostic_percent_range"
    )

    if not isinstance(bounds, (list, tuple)):
        result["reasons"].append(
            "missing_diagnostic_range"
        )
        return result

    if len(bounds) != 2:
        raise ValueError("Invalid range length")

    if any(
        type(value) not in (int, float)
        or not isfinite(value)
        for value in bounds
    ):
        raise ValueError("Invalid range values")

    lower, upper = bounds

    if not 0 <= lower <= upper <= 100:
        raise ValueError("Invalid range bounds")

    # Decimal input is interpreted consistently.
    # The tolerance only protects numerical boundaries.
    # It is not a calibrated recognition error margin.
    epsilon = Fraction(1, 10**9)

    low = Fraction(str(lower)) - epsilon
    high = Fraction(str(upper)) + epsilon

    candidates = [
        hp
        for hp in range(max_hp + 1)
        if low <= Fraction(100 * hp, max_hp) <= high
    ]

    result["diagnostic_candidates"] = candidates
    result["diagnostic_candidate_count"] = len(
        candidates
    )

    if candidates:
        result["diagnostic_min_hp"] = candidates[0]
        result["diagnostic_max_hp"] = candidates[-1]

    result["diagnostic_unique"] = (
        len(candidates) == 1
    )

    result["reasons"].extend([
        "rendering_model_unverified",
        "production_error_bound_unverified",
        "formal_candidate_elimination_disabled"
    ])

    if quality == "low_or_unknown":
        result["reasons"].append(
            "zero_hp_not_verified"
        )

    if not candidates:
        result["reasons"].append(
            "no_diagnostic_candidate"
        )

    return result


def resolve_multiple_max_hp(
    observation,
    max_hp_candidates
):
    if not isinstance(
        max_hp_candidates,
        (list, tuple)
    ):
        raise ValueError("Invalid maximum HP candidates")

    if not max_hp_candidates:
        raise ValueError("Empty maximum HP candidates")

    for maximum in max_hp_candidates:
        if type(maximum) is not int:
            raise ValueError("Invalid maximum HP")

    maxima = sorted(set(max_hp_candidates))

    results = [
        resolve_hp_candidates(
            observation,
            maximum
        )
        for maximum in maxima
    ]

    return {
        "schema_version": 1,
        "maximum_hp_candidates": maxima,
        "results": results,
        "diagnostic_pair_count": sum(
            row["diagnostic_candidate_count"]
            for row in results
        ),
        "formal_pair_count": sum(
            row["formal_candidate_count"]
            for row in results
        ),
        "formal_elimination_authorized": False,
        "usable_for_inference": False,
        "diagnostic_only": True,
        "execution_authorized": False,
        "ready_for_execution": False
    }
