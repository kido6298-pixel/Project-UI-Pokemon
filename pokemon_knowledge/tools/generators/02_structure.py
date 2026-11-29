from pathlib import Path
from collections import Counter, defaultdict
import hashlib
import json
import re

root = Path("data/pokemon_knowledge/gen4_inventory")
output = Path("data/pokemon_knowledge/gen4_structure")
temporary = output.with_name(output.name + ".tmp")

if output.exists() or temporary.exists():
    raise RuntimeError("Output already exists")

def sha256(data):
    return hashlib.sha256(data).hexdigest()

def load(name):
    return json.loads(
        (root / name).read_text(encoding="utf-8")
    )

manifest = load("manifest.json")

for name, record in manifest["files"].items():
    data = (root / name).read_bytes()

    if sha256(data) != record["sha256"]:
        raise RuntimeError("Source hash mismatch: " + name)

print("Source inventory verification: PASS")

# Structural classification only.
# These labels do not prove actual game semantics.

groups = {
    "damage": {
        "basePower", "damage", "damageCallback",
        "basePowerCallback", "onDamage",
        "onSourceModifyDamage", "onModifyDamage",
        "onBasePower", "onSourceBasePower"
    },
    "healing": {
        "heal", "drain", "onTryHeal", "onHeal"
    },
    "recoil": {
        "recoil", "hasCrashDamage", "struggleRecoil"
    },
    "status": {
        "status", "onSetStatus", "onAfterSetStatus",
        "onUpdate", "onTryHit"
    },
    "volatile": {
        "volatileStatus", "onStart", "onEnd",
        "onRestart", "onTryAddVolatile"
    },
    "secondary_effect": {
        "secondary", "secondaries", "chance",
        "onModifySecondaries", "onAfterMoveSecondary"
    },
    "stat_change": {
        "boosts", "onBoost", "onModifyBoost",
        "onModifyAtk", "onModifyDef",
        "onModifySpA", "onModifySpD",
        "onModifySpe", "onModifyStats"
    },
    "accuracy": {
        "accuracy", "onAccuracy",
        "onModifyAccuracy", "onSourceModifyAccuracy"
    },
    "action_order": {
        "priority", "onModifyPriority",
        "onFractionalPriority", "onBeforeTurn"
    },
    "action_restriction": {
        "onBeforeMove", "onDisableMove",
        "onLockMove", "onTryMove"
    },
    "switching": {
        "selfSwitch", "forceSwitch",
        "onSwitchIn", "onSwitchOut",
        "onBeforeSwitchOut", "onTrapPokemon",
        "onFoeTrapPokemon", "onMaybeTrapPokemon"
    },
    "weather": {
        "weather", "onWeather",
        "onWeatherModifyDamage",
        "onAnySetWeather"
    },
    "field": {
        "pseudoWeather", "sideCondition",
        "slotCondition", "terrain"
    },
    "residual": {
        "onResidual", "onResidualOrder",
        "onResidualSubOrder", "onAfterMove"
    },
    "duration": {
        "duration", "durationCallback"
    },
    "item": {
        "onEat", "onTakeItem", "onUse",
        "onTryEatItem", "onAfterUseItem"
    },
    "type": {
        "type", "onImmunity", "onEffectiveness",
        "onModifyType"
    },
    "target": {
        "target", "onRedirectTarget",
        "onTryHitSide", "onTryHitField"
    }
}

field_index = defaultdict(list)
callback_index = defaultdict(list)
effect_index = defaultdict(list)
function_bodies = {}
unknown_callbacks = defaultdict(list)
records = []

# Detect references without executing function bodies.
reference_pattern = re.compile(
    r"\b("
    r"addVolatile|removeVolatile|"
    r"setStatus|trySetStatus|cureStatus|"
    r"damage|directDamage|heal|boost|"
    r"setWeather|clearWeather|"
    r"addSideCondition|removeSideCondition|"
    r"addPseudoWeather|removePseudoWeather|"
    r"setAbility|setItem|takeItem|"
    r"useItem|eatItem|"
    r"randomChance|random|chainModify|"
    r"runEvent|singleEvent"
    r")\s*\("
)

def walk(value, path=""):
    if isinstance(value, dict):
        if value.get("$kind") == "function":
            yield path, value, "function"
            return

        if "$kind" in value:
            yield path, value, "marker"
            return

        for key, child in value.items():
            next_path = f"{path}.{key}" if path else key

            yield next_path, child, "field"

            if isinstance(child, (dict, list)):
                yield from walk(child, next_path)

    elif isinstance(value, list):
        for child in value:
            yield from walk(child, path + "[]")

def inspect(category, entry_id, entry):
    original_entry_id = entry_id

    if category == "moves" and entry_id == "hiddenpower":
        name = entry.get("name", "")

        if name != "Hidden Power":
            move_type = entry.get("type", "")

            if move_type not in {
                "Bug", "Dark", "Dragon", "Electric",
                "Fighting", "Fire", "Flying", "Ghost",
                "Grass", "Ground", "Ice", "Poison",
                "Psychic", "Rock", "Steel", "Water"
            }:
                raise RuntimeError(
                    "Unexpected Hidden Power variant"
                )

            if name != "Hidden Power " + move_type:
                raise RuntimeError(
                    "Hidden Power name/type mismatch"
                )

            entry_id = "hiddenpower" + move_type.lower()

    identity = f"{category}:{entry_id}"

    tags = set()
    fields = set()
    callbacks = set()
    references = set()
    markers = set()

    for field, value, kind in walk(entry):
        key = field.rsplit(".", 1)[-1]
        key = key.removesuffix("[]")

        if kind == "field":
            fields.add(field)

        if kind == "marker":
            markers.add(field)

        if kind == "function":
            callbacks.add(field)

            source = value["source"]
            digest = value["sha256"]

            if sha256(source.encode("utf-8")) != digest:
                raise RuntimeError("Function hash mismatch")

            function_bodies[digest] = source

            callback_index[field].append({
                "entry": identity,
                "sha256": digest
            })

            references.update(
                reference_pattern.findall(source)
            )

            if not any(key in keys for keys in groups.values()):
                unknown_callbacks[field].append(identity)

        if kind in ("field", "function"):
            for group, keys in groups.items():
                if key in keys:
                    tags.add(group)

    for field in fields:
        field_index[field].append(identity)

    for tag in tags:
        effect_index[tag].append(identity)

    records.append({
        "id": identity,
        "category": category,
        "entry_id": entry_id,
        "original_entry_id": original_entry_id,
        "is_variant": entry_id != original_entry_id,
        "variant_family": (
            "hiddenpower"
            if category == "moves"
            and original_entry_id == "hiddenpower"
            else None
        ),
        "name": entry.get("name"),
        "structural_tags": sorted(tags),
        "fields": sorted(fields),
        "callbacks": sorted(callbacks),
        "function_references": sorted(references),
        "serialization_markers": sorted(markers),
        "semantic_status": "UNVERIFIED",
        "generation_status": "CANDIDATE"
    })

for category in ("moves", "abilities", "items"):
    for entry in load(f"showdown_{category}.json"):
        inspect(category, entry["id"], entry)

for entry_id, entry in load(
    "showdown_conditions_raw.json"
).items():
    inspect("conditions_raw", entry_id, entry)

for entry in load("showdown_embedded_conditions.json"):
    inspect(
        "embedded_conditions",
        entry["category"] + ":" + entry["id"],
        entry["condition"]
    )

ids = [record["id"] for record in records]

if len(ids) != len(set(ids)):
    raise RuntimeError("Duplicate structural record ID")

hidden_power = [
    record for record in records
    if record["variant_family"] == "hiddenpower"
]

assert len(records) == 930
assert len(hidden_power) == 17
assert sum(x["is_variant"] for x in hidden_power) == 16
assert len({x["id"] for x in hidden_power}) == 17

print("Hidden Power definitions: 17/17")
print("Hidden Power variants: 16/16")
print("Original move IDs preserved: PASS")
print("Structural record uniqueness: PASS")
print("No records discarded: PASS")

unclassified = [
    record["id"] for record in records
    if not record["structural_tags"]
]

summary = {
    "records": len(records),
    "categories": dict(Counter(
        record["category"] for record in records
    )),
    "unique_field_paths": len(field_index),
    "unique_callback_paths": len(callback_index),
    "unique_function_bodies": len(function_bodies),
    "unclassified_records": len(unclassified),
    "unclassified_callback_paths": len(unknown_callbacks),
    "structural_groups": {
        key: len(value)
        for key, value in sorted(effect_index.items())
    },
    "semantic_verified": 0,
    "notes": [
        "Structural tags are not verified mechanics.",
        "Raw conditions include later-generation entries.",
        "Embedded conditions may duplicate parent definitions.",
        "Function references are lexical candidates only."
    ]
}

files = {
    "records.json": records,
    "field_index.json": dict(field_index),
    "callback_index.json": dict(callback_index),
    "function_bodies.json": function_bodies,
    "effect_index.json": dict(effect_index),
    "unclassified_records.json": unclassified,
    "unclassified_callbacks.json": dict(unknown_callbacks),
    "summary.json": summary
}

import shutil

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
            "sha256": sha256(stored)
        }

    (temporary / "manifest.json").write_text(
        json.dumps({
            "schema_version": 1,
            "generation": 4,
            "source_manifest_sha256": sha256(
                (root / "manifest.json").read_bytes()
            ),
            "files": hashes
        }, indent=2) + chr(10),
        encoding="utf-8"
    )

    temporary.rename(output)

except Exception:
    shutil.rmtree(temporary)
    raise

print("\n=== STRUCTURAL CLASSIFICATION SUMMARY ===")
print(json.dumps(summary, indent=2))

print("\n=== UNCLASSIFIED CALLBACK PATHS ===")

for key, value in sorted(unknown_callbacks.items()):
    print(key, len(value))

print("\n=== REPRESENTATIVE MECHANICS ===")

targets = {
    "moves:whirlpool",
    "moves:leechseed",
    "moves:thunderbolt",
    "conditions_raw:par",
    "conditions_raw:sandstorm",
    "conditions_raw:partiallytrapped",
    "abilities:liquidooze",
    "abilities:quickfeet",
    "items:bigroot"
}

for record in records:
    if record["id"] in targets:
        print(json.dumps({
            "id": record["id"],
            "tags": record["structural_tags"],
            "callbacks": record["callbacks"],
            "references": record["function_references"]
        }))

print("\n=== SAVED STRUCTURAL INDEX ===")
print("Files:", len(files) + 1)
print("Output:", output)
print("JSON validation: PASS")
print("STRUCTURAL CLASSIFICATION: PASS")
