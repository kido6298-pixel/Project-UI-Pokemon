def compare_attack_result(
    before_state,
    before_pp,
    after_state,
    after_pp
):
    """
    Compare two observations without performing game inputs.

    PP decrease confirms move consumption.
    HP decrease is recorded separately as effect evidence.
    """

    def valid_pp(data):
        return (
            isinstance(data, dict)
            and data.get("verified") is True
            and isinstance(data.get("pp"), int)
            and isinstance(data.get("max_pp"), int)
            and data["max_pp"] > 0
            and 0 <= data["pp"] <= data["max_pp"]
        )

    before_pp_ok = valid_pp(before_pp)
    after_pp_ok = valid_pp(after_pp)

    pp_decreased = None

    if before_pp_ok and after_pp_ok:
        if before_pp["max_pp"] == after_pp["max_pp"]:
            pp_decreased = after_pp["pp"] < before_pp["pp"]

    before_own = before_state.get("own") or {}
    after_own = after_state.get("own") or {}

    before_enemy = before_state.get("enemy") or {}
    after_enemy = after_state.get("enemy") or {}

    same_own = (
        before_own.get("species") is not None
        and before_own.get("species") == after_own.get("species")
    )

    same_enemy = (
        before_enemy.get("species") is not None
        and before_enemy.get("species") == after_enemy.get("species")
    )

    enemy_hp_loss = None

    if (
        same_enemy
        and isinstance(before_enemy.get("hp_percent"), (int, float))
        and isinstance(after_enemy.get("hp_percent"), (int, float))
    ):
        enemy_hp_loss = (
            before_enemy["hp_percent"]
            - after_enemy["hp_percent"]
        )

    own_hp_loss = None

    if (
        same_own
        and before_own.get("hp_valid") is True
        and after_own.get("hp_valid") is True
        and isinstance(before_own.get("current_hp"), int)
        and isinstance(after_own.get("current_hp"), int)
    ):
        own_hp_loss = (
            before_own["current_hp"]
            - after_own["current_hp"]
        )

    if pp_decreased is True:
        status = "CONFIRMED_USED"
    else:
        status = "UNCERTAIN"

    return {
        "schema_version": 1,
        "status": status,
        "move_consumption": {
            "confirmed": pp_decreased is True,
            "before_pp": before_pp.get("pp"),
            "after_pp": after_pp.get("pp"),
            "decreased": pp_decreased
        },
        "effect_evidence": {
            "enemy_identity_matched": same_enemy,
            "enemy_hp_loss_percent": enemy_hp_loss,
            "enemy_hp_decreased": (
                enemy_hp_loss is not None
                and enemy_hp_loss > 0
            )
        },
        "own_state": {
            "identity_matched": same_own,
            "hp_loss": own_hp_loss
        },
        "screens": {
            "before": before_state.get("screen"),
            "after": after_state.get("screen")
        },
        "execution_authorized": False,
        "automatic_retry_allowed": False
    }
