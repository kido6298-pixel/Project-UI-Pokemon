from pathlib import Path
from collections import Counter, defaultdict
import hashlib
import json
import shutil

base = Path("data/pokemon_knowledge")
inventory = base / "gen4_inventory"
structure = base / "gen4_structure"
active = base / "gen4_active_effects"
engine = base / "gen4_engine_index"

output = base / "gen4_effective_mechanics"
temporary = output.with_name(output.name + ".tmp")

if output.exists() or temporary.exists():
    raise RuntimeError("Output already exists")

def digest(data):
    return hashlib.sha256(data).hexdigest()

def load(root, name):
    return json.loads(
        (root / name).read_text(encoding="utf-8")
    )

source_hashes = {}

for root in (inventory, structure, active, engine):
    manifest = load(root, "manifest.json")

    for name, info in manifest["files"].items():
        if digest((root / name).read_bytes()) != info["sha256"]:
            raise RuntimeError("Source hash mismatch: " + name)

    source_hashes[root.name] = digest(
        (root / "manifest.json").read_bytes()
    )

print("Source inventory verification: PASS")

records = load(active, "records.json")
references = load(engine, "identifier_references.json")
bodies = load(structure, "function_bodies.json")
source_files = load(engine, "source_files.json")

for filename, info in source_files.items():
    if digest(Path(filename).read_bytes()) != info["sha256"]:
        raise RuntimeError("Engine source changed: " + filename)

print("Engine source verification: PASS")

raw_entries = {}

for category in ("moves", "abilities", "items"):
    for entry in load(inventory, f"showdown_{category}.json"):
        entry_id = entry["id"]

        if category == "moves" and entry_id == "hiddenpower":
            if entry["name"] != "Hidden Power":
                entry_id += entry["type"].lower()

        raw_entries[f"{category}:{entry_id}"] = entry

for entry_id, entry in load(
    inventory, "showdown_conditions_raw.json"
).items():
    raw_entries[f"conditions_raw:{entry_id}"] = entry

for entry in load(
    inventory, "showdown_embedded_conditions.json"
):
    identity = (
        "embedded_conditions:"
        + entry["category"] + ":" + entry["id"]
    )

    raw_entries[identity] = entry["condition"]

later_generation_conditions = {
    "commanded", "commanding", "deltastream",
    "desolateland", "dynamax", "gem",
    "primordialsea", "silvally", "snowscape",
    "zacian", "zamazenta"
}

later_generation_fields = {
    "maxMove", "zMove", "isZ", "isMax",
    "zMovePower", "maxMovePower"
}

def later_field(path):
    return path.split(".", 1)[0] in later_generation_fields

def equivalent_secondary(raw):
    secondary = raw.get("secondary")
    secondaries = raw.get("secondaries")

    return (
        isinstance(secondary, dict)
        and "$kind" not in secondary
        and isinstance(secondaries, list)
        and len(secondaries) == 1
        and secondary == secondaries[0]
    )

def classify_effect(effect, raw):
    path = effect["path"]
    value = effect["value"]

    if later_field(path):
        return "OUT_OF_GENERATION_CANDIDATE"

    if path == "critRatio" and value == 1:
        return "DEFAULT_ATTRIBUTE"

    if path == "basePower":
        return "BASE_ATTRIBUTE"

    if equivalent_secondary(raw):
        if path == "secondary" or path.startswith("secondary."):
            return "DUPLICATE_ALIAS"

    if path == "condition":
        return "CONDITION_REFERENCE"

    return "EFFECT_CANDIDATE"

result = []
callback_tasks = defaultdict(list)
common_engine_tasks = []
review_tasks = []
counts = Counter()

for record in records:
    identity = record["id"]
    raw = raw_entries[identity]

    generation_status = "GEN4_CANDIDATE"

    if record["category"] == "conditions_raw":
        if record["original_entry_id"] in later_generation_conditions:
            generation_status = "OUT_OF_GENERATION_CANDIDATE"

    effects = []

    for effect in record["effects"]:
        classification = classify_effect(effect, raw)

        effects.append({
            **effect,
            "classification": classification
        })

        counts[classification] += 1

    callbacks = []

    for callback in record["callbacks"]:
        sha = callback["sha256"]

        if sha not in bodies:
            raise RuntimeError("Missing function body: " + sha)

        classification = (
            "OUT_OF_GENERATION_CANDIDATE"
            if later_field(callback["path"])
            else "CALLBACK_REVIEW_REQUIRED"
        )

        callbacks.append({
            **callback,
            "classification": classification
        })

        callback_tasks[sha].append({
            "record": identity,
            "path": callback["path"],
            "generation_status": generation_status,
            "classification": classification
        })

    refs = references.get(identity, [])

    shared_refs = [
        ref for ref in refs
        if ref["category"] == "showdown_simulator"
        or ref["category"] == "showdown_mod:gen4"
    ]

    if (
        record["category"] == "abilities"
        or not effects and not callbacks
    ):
        common_engine_tasks.append({
            "record": identity,
            "reference_count": len(refs),
            "shared_reference_count": len(shared_refs),
            "status": "REVIEW_REQUIRED"
        })

    review_tasks.append({
        "record": identity,
        "generation_status": generation_status,
        "unresolved_field_count": len(
            record["unresolved_fields"]
        ),
        "semantic_status": "UNVERIFIED",
        "external_validation": "NOT_STARTED",
        "implementation_status": "NOT_ASSESSED",
        "test_status": "NOT_STARTED"
    })

    result.append({
        **record,
        "generation_status": generation_status,
        "effects": effects,
        "callbacks": callbacks,
        "reference_count": len(refs),
        "shared_reference_count": len(shared_refs)
    })

assert len(result) == 930
assert len(raw_entries) == 930
assert len(callback_tasks) == len(bodies)
assert sum(counts.values()) == sum(
    len(r["effects"]) for r in records
)

assert sum(
    len(r["callbacks"]) for r in result
) == 1104

summary = {
    "records": len(result),
    "effect_classifications": dict(counts),
    "callback_occurrences": sum(
        len(r["callbacks"]) for r in result
    ),
    "unique_function_review_tasks": len(callback_tasks),
    "common_engine_review_tasks": len(common_engine_tasks),
    "generation_status": dict(Counter(
        r["generation_status"] for r in result
    )),
    "semantic_verified": 0,
    "external_verified": 0,
    "implementation_verified": 0,
    "notes": [
        "All original records are retained.",
        "Generation exclusions remain review candidates.",
        "Duplicate aliases are retained with annotations.",
        "Shared function bodies require context-specific review.",
        "Default attributes remain available for calculation."
    ]
}

files = {
    "records.json": result,
    "callback_review_tasks.json": dict(callback_tasks),
    "common_engine_review_tasks.json": common_engine_tasks,
    "coverage_review_tasks.json": review_tasks,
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

    (temporary / "manifest.json").write_text(
        json.dumps({
            "schema_version": 1,
            "generation": 4,
            "source_manifests": source_hashes,
            "files": hashes
        }, indent=2) + chr(10),
        encoding="utf-8"
    )

    temporary.rename(output)

except Exception:
    shutil.rmtree(temporary)
    raise

print("\n=== EFFECTIVE MECHANICS SUMMARY ===")
print(json.dumps(summary, indent=2))

print("\n=== REPRESENTATIVE CLASSIFICATIONS ===")

targets = {
    "moves:thunderbolt",
    "moves:whirlpool",
    "moves:leechseed",
    "abilities:levitate",
    "abilities:earlybird",
    "conditions_raw:par",
    "conditions_raw:sandstorm",
    "conditions_raw:dynamax"
}

for record in result:
    if record["id"] in targets:
        print(json.dumps({
            "id": record["id"],
            "generation_status": record["generation_status"],
            "effects": [
                {
                    "path": e["path"],
                    "classification": e["classification"]
                }
                for e in record["effects"]
            ],
            "callbacks": [
                c["path"] for c in record["callbacks"]
            ],
            "shared_references": record["shared_reference_count"]
        }))

print("\n=== SAVED EFFECTIVE INVENTORY ===")
print("Files:", len(files) + 1)
print("Output:", output)
print("Record preservation: PASS")
print("Callback preservation: PASS")
print("EFFECTIVE MECHANICS INVENTORY: PASS")
