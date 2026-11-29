"""Diagnostic enemy HP observations.

This module does not authorize inference or execution.
Pixel geometry is not a calibrated PBR rendering model.
"""

from collections import Counter

from dolphin_adapter.hp_recognition import (
    ENEMY_BAR,
    FULL_WIDTH,
    HIDDEN_WIDTH,
    hp_color
)


def observe_enemy_hp(image):
    if image.size != (1000, 800):
        raise ValueError("Invalid image size")

    image = image.convert("RGB")
    x1, y1, x2, y2 = ENEMY_BAR

    columns = []

    for x in range(x1, x2):
        colors = Counter(
            color
            for y in range(y1, y2)
            if (color := hp_color(
                *image.getpixel((x, y))
            )) is not None
        )

        count = sum(colors.values())

        if count >= 6:
            color = sorted(
                colors,
                key=lambda c: (-colors[c], c)
            )[0]
        else:
            color = None

        columns.append({
            "x": x,
            "color": color,
            "valid_pixels": count
        })

    active = [
        column["color"] is not None
        for column in columns
    ]

    run = 0

    while run < len(active) and active[run]:
        run += 1

    disconnected = [
        column["x"]
        for column in columns[run:]
        if column["color"] is not None
    ]

    run_colors = Counter(
        column["color"]
        for column in columns[:run]
    )

    result = {
        "schema_version": 1,
        "method": "contiguous_hp_bar_observation",
        "full_width_px": FULL_WIDTH,
        "excluded_width_px": HIDDEN_WIDTH,
        "contiguous_visible_width_px": run,
        "disconnected_columns": disconnected,
        "observed_width_px": None,
        "estimated_percent": None,
        "diagnostic_percent_range": None,
        "range_calibrated": False,
        "exact_hp_verified": False,
        "rendering_model_verified": False,
        "production_error_bound_verified": False,
        "usable_for_inference": False,
        "diagnostic_only": True,
        "execution_authorized": False,
        "ready_for_execution": False,
        "color": None,
        "quality": "unknown",
        "reasons": []
    }

    if disconnected:
        result["quality"] = "ambiguous"
        result["reasons"].append(
            "disconnected_color_columns"
        )
        return result

    if run == 0:
        result["quality"] = "low_or_unknown"
        result["diagnostic_percent_range"] = [0, 15]
        result["reasons"].extend([
            "excluded_left_region",
            "zero_hp_not_verified"
        ])
        return result

    if len(run_colors) != 1:
        result["quality"] = "ambiguous"
        result["reasons"].append(
            "mixed_hp_bar_colors"
        )
        return result

    width = HIDDEN_WIDTH + run
    percent = width / FULL_WIDTH * 100

    # Hypothetical one-pixel quantization interval.
    # This is not a verified recognition error bound.
    lower = max(
        0.0,
        (width - 1) / FULL_WIDTH * 100
    )

    upper = min(
        100.0,
        (width + 1) / FULL_WIDTH * 100
    )

    result.update({
        "observed_width_px": width,
        "estimated_percent": round(percent, 6),
        "diagnostic_percent_range": [
            lower,
            upper
        ],
        "color": next(iter(run_colors)),
        "quality": "contiguous"
    })

    result["reasons"].extend([
        "rendering_model_unverified",
        "production_error_bound_unverified"
    ])

    return result
