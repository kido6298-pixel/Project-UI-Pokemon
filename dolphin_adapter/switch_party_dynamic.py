from itertools import permutations

from dolphin_adapter.switch_party_recognition import (
    read_switch_party
)


def read_dynamic_switch_party(
    image, expected_party, directory=None
):
    if set(expected_party) != {1, 2, 3}:
        raise ValueError("Invalid party slots")

    species = [p[0] for p in expected_party.values()]

    if len(set(species)) != 3:
        raise ValueError("Duplicate species")

    matches = []

    for order in permutations((1, 2, 3)):
        mapping = {
            screen_slot: party_slot
            for screen_slot, party_slot
            in enumerate(order, 1)
        }

        screen_party = {
            screen_slot: expected_party[party_slot]
            for screen_slot, party_slot
            in mapping.items()
        }

        result = read_switch_party(
            image, screen_party, directory
        )

        if result["verified"] is not True:
            continue

        for member in result["party"]:
            screen_slot = member["slot"]

            member["screen_slot"] = screen_slot
            member["party_slot"] = mapping[screen_slot]

        result["screen_to_party"] = mapping

        result["party_to_screen"] = {
            party_slot: screen_slot
            for screen_slot, party_slot
            in mapping.items()
        }

        result["available_screen_slots"] = [
            p["screen_slot"]
            for p in result["party"]
            if p["available"]
        ]

        result["available_party_slots"] = [
            p["party_slot"]
            for p in result["party"]
            if p["available"]
        ]

        matches.append(result)

    if len(matches) != 1:
        return {
            "verified": False,
            "matching_layouts": len(matches),
            "available_screen_slots": [],
            "available_party_slots": [],
            "execution_authorized": False
        }

    result = matches[0]
    result["matching_layouts"] = 1
    result["execution_authorized"] = False

    return result
