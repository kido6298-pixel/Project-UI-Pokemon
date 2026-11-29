from pathlib import Path
from collections import Counter
import hashlib
import json
import csv
import shutil

root = Path("data/pokemon_knowledge")
source = root / "gen4_effective_mechanics"
output = root / "gen4_coverage"
temporary = output.with_name(output.name + ".tmp")

if output.exists() or temporary.exists():
    raise RuntimeError("Coverage output already exists")

def digest(data):
    return hashlib.sha256(data).hexdigest()

def load(path):
    return json.loads(path.read_text(encoding="utf-8"))

manifest = load(source / "manifest.json")

for name, info in manifest["files"].items():
    if digest((source / name).read_bytes()) != info["sha256"]:
        raise RuntimeError("Source hash mismatch: " + name)

print("Source verification: PASS")

records = load(source / "records.json")

assert len(records) == 930
assert len({r["id"] for r in records}) == 930

dimensions = [
    "generation_validation",
    "semantic_validation",
    "event_order_validation",
    "external_validation",
    "showdown_validation",
    "calc_validation",
    "battle_revolution_validation",
    "ai_calculation",
    "ai_recognition",
    "ai_inference",
    "ai_strategy"
]

partial_runtime = {
    "moves:leechseed",
    "moves:whirlpool",
    "conditions_raw:par",
    "conditions_raw:sandstorm",
    "conditions_raw:partiallytrapped",
    "abilities:quickfeet",
    "abilities:magicguard",
    "abilities:liquidooze",
    "abilities:sandveil",
    "abilities:cloudnine",
    "items:bigroot",
    "items:gripclaw"
}

registry = []

for record in records:
    identity = record["id"]

    row = {
        "id": identity,
        "category": record["category"],
        "generation_candidate": record["generation_status"],
        "effect_count": len(record["effects"]),
        "callback_count": len(record["callbacks"]),
        "reference_count": record["reference_count"],
        "unresolved_field_count": len(
            record["unresolved_fields"]
        ),
        **{key: "NOT_ASSESSED" for key in dimensions},
        "test_references": [],
        "notes": []
    }

    if identity in partial_runtime:
        row["showdown_validation"] = "PARTIAL"

        row["test_references"].append(
            "tests/gen4_mechanics_test.js"
        )

        row["notes"].append(
            "Related runtime behavior tested. "
            "Full mechanic coverage not established."
        )

    if record["generation_status"] == "OUT_OF_GENERATION_CANDIDATE":
        row["notes"].append(
            "Generation exclusion requires confirmation."
        )

    registry.append(row)

found = {
    r["id"] for r in registry
    if r["showdown_validation"] == "PARTIAL"
}

assert found == partial_runtime

summary = {
    "records": len(registry),
    "dimensions": len(dimensions),
    "categories": dict(Counter(
        r["category"] for r in registry
    )),
    "generation_candidates": dict(Counter(
        r["generation_candidate"] for r in registry
    )),
    "coverage": {
        dimension: dict(Counter(
            r[dimension] for r in registry
        ))
        for dimension in dimensions
    },
    "related_runtime_records": len(found),
    "fully_verified_records": 0,
    "notes": [
        "Record coverage is not mechanic coverage.",
        "Partial runtime tests do not establish cartridge accuracy.",
        "No generation candidate is permanently excluded.",
        "Individual mechanic requirements must be tracked separately."
    ]
}

temporary.mkdir(parents=True, exist_ok=False)

try:
    files = {
        "registry.json": registry,
        "summary.json": summary
    }

    for name, value in files.items():
        path = temporary / name

        path.write_text(
            json.dumps(
                value,
                ensure_ascii=False,
                indent=2
            ) + chr(10),
            encoding="utf-8"
        )

        assert load(path) == value

    with (temporary / "registry.csv").open(
        "w",
        encoding="utf-8-sig",
        newline=""
    ) as f:
        writer = csv.DictWriter(
            f,
            fieldnames=list(registry[0])
        )

        writer.writeheader()

        for row in registry:
            writer.writerow({
                **row,
                "test_references": "; ".join(
                    row["test_references"]
                ),
                "notes": "; ".join(row["notes"])
            })

    with (temporary / "registry.csv").open(
        encoding="utf-8-sig",
        newline=""
    ) as f:
        assert len(list(csv.DictReader(f))) == 930

    hashes = {}

    for path in temporary.iterdir():
        hashes[path.name] = {
            "bytes": path.stat().st_size,
            "sha256": digest(path.read_bytes())
        }

    (temporary / "manifest.json").write_text(
        json.dumps({
            "schema_version": 1,
            "generation": 4,
            "source_manifest_sha256": digest(
                (source / "manifest.json").read_bytes()
            ),
            "files": hashes
        }, indent=2) + chr(10),
        encoding="utf-8"
    )

    temporary.rename(output)

except Exception:
    shutil.rmtree(temporary)
    raise

print("\n=== COVERAGE SUMMARY ===")
print(json.dumps(summary, indent=2))

print("\n=== COVERAGE VALIDATION ===")
print("Record preservation: PASS")
print("Unique identities: PASS")
print("Runtime test references:", len(found))
print("CSV validation: PASS")
print("Files:", len(list(output.iterdir())))
print("Output:", output)
print("MECHANICS COVERAGE REGISTRY: PASS")
