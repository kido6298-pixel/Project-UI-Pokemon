from pathlib import Path
from collections import Counter, defaultdict
import hashlib
import json
import shutil

base = Path("data/pokemon_knowledge")
inventory = base / "gen4_inventory"
structure = base / "gen4_structure"
output = base / "gen4_active_effects"
temporary = output.with_name(output.name + ".tmp")

if output.exists() or temporary.exists():
    raise RuntimeError("Output already exists")

def digest(data):
    return hashlib.sha256(data).hexdigest()

def load(root, name):
    return json.loads(
        (root / name).read_text(encoding="utf-8")
    )

for root in (inventory, structure):
    manifest = load(root, "manifest.json")

    for name, info in manifest["files"].items():
        if digest((root / name).read_bytes()) != info["sha256"]:
            raise RuntimeError("Source hash mismatch: " + name)

print("Source inventory verification: PASS")

effect_fields = {
    "basePower": "base_power",
    "damage": "fixed_or_special_damage",
    "heal": "healing",
    "drain": "drain",
    "recoil": "recoil",
    "hasCrashDamage": "crash_damage",
    "struggleRecoil": "struggle_recoil",
    "status": "status_application",
    "volatileStatus": "volatile_application",
    "secondary": "secondary_effect",
    "secondaries": "secondary_effect",
    "boosts": "stat_change",
    "selfBoost": "self_stat_change",
    "selfSwitch": "self_switch",
    "forceSwitch": "forced_switch",
    "weather": "weather_application",
    "pseudoWeather": "field_application",
    "sideCondition": "side_condition",
    "slotCondition": "slot_condition",
    "terrain": "terrain_application",
    "duration": "duration",
    "multihit": "multi_hit",
    "multiaccuracy": "multi_accuracy",
    "willCrit": "guaranteed_critical",
    "critRatio": "critical_ratio",
    "ohko": "one_hit_ko",
    "ignoreImmunity": "ignore_immunity",
    "ignoreAbility": "ignore_ability",
    "ignoreDefensive": "ignore_defensive_stats",
    "ignoreOffensive": "ignore_offensive_stats",
    "ignoreEvasion": "ignore_evasion",
    "ignoreAccuracy": "ignore_accuracy",
    "noPPBoosts": "pp_boost_restriction",
    "breaksProtect": "protection_break",
    "sleepUsable": "usable_while_asleep",
    "selfdestruct": "self_faint",
    "thawsTarget": "target_thaw",
    "stealsBoosts": "steal_boosts",
    "pressureTarget": "pressure_target",
    "condition": "embedded_condition",
    "fling": "fling_definition",
    "naturalGift": "natural_gift_definition"
}

base_fields = {
    "id", "name", "num", "gen",
    "exists", "effectType", "fullname",
    "type", "category", "accuracy",
    "priority", "pp", "target",
    "desc", "shortDesc", "flags",
    "isNonstandard"
}

def meaningful(value):
    if value is None or value is False:
        return False

    if isinstance(value, dict):
        if value.get("$kind") == "undefined":
            return False

        if value.get("$kind") == "function":
            return True

        return any(meaningful(v) for v in value.values())

    if isinstance(value, list):
        return any(meaningful(v) for v in value)

    if isinstance(value, str):
        return bool(value.strip())

    if isinstance(value, (int, float)):
        return value != 0

    return True

def walk(value, path=""):
    if isinstance(value, dict):
        if "$kind" in value:
            return

        for key, child in value.items():
            current = f"{path}.{key}" if path else key

            yield current, key, child

            if isinstance(child, (dict, list)):
                yield from walk(child, current)

    elif isinstance(value, list):
        for index, child in enumerate(value):
            yield from walk(child, f"{path}[{index}]")

records = []
callback_catalog = defaultdict(list)
effect_catalog = defaultdict(list)
unknown_fields = defaultdict(list)
inactive_fields = Counter()

def inspect(category, entry_id, entry):
    original_id = entry_id

    if category == "moves" and entry_id == "hiddenpower":
        if entry.get("name") != "Hidden Power":
            entry_id += entry["type"].lower()

    identity = f"{category}:{entry_id}"

    effects = []
    callbacks = []
    unresolved = []
    attributes = {}

    for field, key, value in walk(entry):

        if isinstance(value, dict):
            if value.get("$kind") == "function":
                callback = {
                    "path": field,
                    "sha256": value["sha256"],
                    "semantic_status": "UNVERIFIED"
                }

                callbacks.append(callback)

                callback_catalog[key].append({
                    "record": identity,
                    **callback
                })

                continue

        if key in effect_fields:
            if meaningful(value):
                effect = {
                    "path": field,
                    "effect": effect_fields[key],
                    "value": value,
                    "semantic_status": "UNVERIFIED"
                }

                effects.append(effect)

                effect_catalog[effect["effect"]].append({
                    "record": identity,
                    "path": field
                })
            else:
                inactive_fields[key] += 1

            continue

        if "." not in field and key in base_fields:
            attributes[key] = value
            continue

        if meaningful(value):
            if not isinstance(value, (dict, list)):
                unresolved.append({
                    "path": field,
                    "value": value
                })

                unknown_fields[field].append(identity)

    records.append({
        "id": identity,
        "original_entry_id": original_id,
        "name": entry.get("name"),
        "category": category,
        "base_attributes": attributes,
        "effects": effects,
        "callbacks": callbacks,
        "unresolved_fields": unresolved,
        "semantic_status": "UNVERIFIED"
    })

for category in ("moves", "abilities", "items"):
    for entry in load(
        inventory, f"showdown_{category}.json"
    ):
        inspect(category, entry["id"], entry)

for entry_id, entry in load(
    inventory, "showdown_conditions_raw.json"
).items():
    inspect("conditions_raw", entry_id, entry)

for entry in load(
    inventory, "showdown_embedded_conditions.json"
):
    inspect(
        "embedded_conditions",
        entry["category"] + ":" + entry["id"],
        entry["condition"]
    )

ids = [record["id"] for record in records]

assert len(records) == 930
assert len(set(ids)) == 930

previous = load(structure, "records.json")
previous_ids = {record["id"] for record in previous}

assert set(ids) == previous_ids

previous_callbacks = {
    (record["id"], callback)
    for record in previous
    for callback in record["callbacks"]
}

import re

def normalize_path(path):
    return re.sub(r"\[\d+\]", "[]", path)

current_callbacks = {
    (record["id"], normalize_path(callback["path"]))
    for record in records
    for callback in record["callbacks"]
}

missing_callbacks = previous_callbacks - current_callbacks

if missing_callbacks:
    print("Missing callbacks:", sorted(missing_callbacks))
    raise RuntimeError("Callback coverage regression")

summary = {
    "records": len(records),
    "records_with_effects": sum(
        bool(r["effects"]) for r in records
    ),
    "records_with_callbacks": sum(
        bool(r["callbacks"]) for r in records
    ),
    "records_without_effects_or_callbacks": [
        r["id"] for r in records
        if not r["effects"] and not r["callbacks"]
    ],
    "effect_occurrences": sum(
        len(r["effects"]) for r in records
    ),
    "callback_occurrences": sum(
        len(r["callbacks"]) for r in records
    ),
    "unique_callback_names": len(callback_catalog),
    "effect_groups": {
        key: len(value)
        for key, value in sorted(effect_catalog.items())
    },
    "inactive_fields": dict(inactive_fields),
    "unresolved_field_paths": len(unknown_fields),
    "semantic_verified": 0
}

files = {
    "records.json": records,
    "effect_catalog.json": dict(effect_catalog),
    "callback_catalog.json": dict(callback_catalog),
    "unresolved_fields.json": dict(unknown_fields),
    "summary.json": summary
}

temporary.mkdir(parents=True, exist_ok=False)

try:
    hashes = {}

    for name, value in files.items():
        data = (
            json.dumps(
                value,
                ensure_ascii=False,
                sort_keys=True,
                indent=2
            ) + chr(10)
        ).encode("utf-8")

        destination = temporary / name

        with destination.open("xb") as f:
            f.write(data)

        stored = destination.read_bytes()
        json.loads(stored)

        if stored != data:
            raise RuntimeError("File verification failed")

        hashes[name] = {
            "bytes": len(stored),
            "sha256": digest(stored)
        }

    manifest = {
        "schema_version": 1,
        "generation": 4,
        "source_inventory_manifest": digest(
            (inventory / "manifest.json").read_bytes()
        ),
        "source_structure_manifest": digest(
            (structure / "manifest.json").read_bytes()
        ),
        "semantic_status": "UNVERIFIED",
        "files": hashes
    }

    (temporary / "manifest.json").write_text(
        json.dumps(manifest, indent=2) + chr(10),
        encoding="utf-8"
    )

    temporary.rename(output)

except Exception:
    shutil.rmtree(temporary)
    raise

print("Record coverage: 930/930")
print("Callback coverage regression: NONE")

print("\n=== ACTIVE EFFECT SUMMARY ===")
print(json.dumps(summary, indent=2))

print("\n=== REPRESENTATIVE EFFECTS ===")

targets = {
    "moves:whirlpool",
    "moves:leechseed",
    "moves:thunderbolt",
    "conditions_raw:par",
    "conditions_raw:partiallytrapped",
    "conditions_raw:sandstorm",
    "abilities:liquidooze",
    "abilities:quickfeet",
    "items:bigroot"
}

for record in records:
    if record["id"] in targets:
        print(json.dumps({
            "id": record["id"],
            "effects": [
                {
                    "path": x["path"],
                    "effect": x["effect"]
                }
                for x in record["effects"]
            ],
            "callbacks": [
                x["path"] for x in record["callbacks"]
            ]
        }))

print("\n=== SAVED ACTIVE EFFECT INDEX ===")
print("Files:", len(files) + 1)
print("Output:", output)
print("ACTIVE EFFECT EXTRACTION: PASS")
