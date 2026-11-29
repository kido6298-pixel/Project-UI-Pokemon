from pathlib import Path
from collections import Counter
import hashlib
import json
import re
import shutil

base = Path("data/pokemon_knowledge")
source = base / "gen4_effective_mechanics"
output = base / "gen4_ai_audit"
temporary = output.with_name(output.name + ".tmp")

if output.exists() or temporary.exists():
    raise RuntimeError("Audit output already exists")

def digest(data):
    return hashlib.sha256(data).hexdigest()

def load(path):
    return json.loads(path.read_text(encoding="utf-8"))

manifest = load(source / "manifest.json")

for name, info in manifest["files"].items():
    assert digest(
        (source / name).read_bytes()
    ) == info["sha256"], name

records = load(source / "records.json")

assert len(records) == 930

groups = {
    "weather": [
        "sandstorm", "hail", "raindance",
        "sunnyday", "sandstream", "cloudnine",
        "airlock", "sandveil"
    ],
    "status": [
        "paralysis", "paralyzed", "burn",
        "poison", "toxic", "sleep", "freeze",
        "quickfeet", "magicguard", "earlybird",
        "brn", "par", "psn", "tox", "slp", "frz"
    ],
    "residual": [
        "residual", "leechseed", "leftovers",
        "blacksludge", "aquaring", "ingrain",
        "partiallytrapped", "whirlpool",
        "nightmare", "perishsong"
    ],
    "healing": [
        "heal", "recovery", "drain", "recoil",
        "liquidooze", "bigroot", "recover",
        "roost", "rest", "wish"
    ],
    "action_order": [
        "priority", "speed", "trickroom",
        "quickclaw", "laggingtail",
        "choiceScarf", "predictOrder"
    ],
    "action_restriction": [
        "taunt", "encore", "disable", "flinch",
        "confusion", "recharge", "trapped",
        "healblock", "torment"
    ],
    "field": [
        "stealthrock", "spikes", "toxicspikes",
        "reflect", "lightscreen", "gravity",
        "safeguard", "tailwind", "magnetrise"
    ],
    "damage": [
        "damage", "basepower", "critical",
        "multihit", "immunity", "typeeffectiveness",
        "fixedDamage", "seismictoss",
        "nightshade", "superfang"
    ],
    "inference": [
        "posterior", "likelihood", "belief",
        "evidence", "candidate", "contradiction"
    ],
    "observation_privacy": [
        "split", "getPlayerStreams", "public",
        "exactHP", "hp_range", "observation",
        "currently_observed"
    ]
}

def normalize(value):
    return re.sub(
        r"[^a-z0-9]",
        "",
        str(value).lower()
    )

files = []

for directory in (
    "src",
    "dolphin_adapter",
    "battle_information",
    "tests"
):
    for path in sorted(Path(directory).rglob("*")):
        if not path.is_file():
            continue

        if path.suffix not in (".js", ".py", ".ts"):
            continue

        if "__pycache__" in path.parts:
            continue

        if path.name.startswith("gen4_"):
            continue

        raw = path.read_bytes()
        lines = raw.decode("utf-8-sig").splitlines()

        files.append({
            "path": path.as_posix(),
            "sha256": digest(raw),
            "lines": lines,
            "normalized": [
                normalize(line) for line in lines
            ],
            "kind": (
                "TEST"
                if directory == "tests"
                else "IMPLEMENTATION"
            )
        })

print("Source files:", len(files))

group_hits = {}

for group, keywords in groups.items():
    hits = []

    for f in files:
        for index, line in enumerate(f["normalized"]):
            matched = [
                keyword for keyword in keywords
                if normalize(keyword) in line
            ]

            if matched:
                hits.append({
                    "file": f["path"],
                    "line": index + 1,
                    "kind": f["kind"],
                    "keywords": matched,
                    "text": f["lines"][index].strip()
                })

    group_hits[group] = hits

record_hits = []

for record in records:
    candidates = {
        normalize(record.get("original_entry_id", "")),
        normalize(record.get("name", ""))
    }

    candidates = {
        x for x in candidates if len(x) >= 3
    }

    references = []

    for f in files:
        for index, line in enumerate(f["normalized"]):
            if any(x in line for x in candidates):
                references.append({
                    "file": f["path"],
                    "line": index + 1,
                    "kind": f["kind"],
                    "text": f["lines"][index].strip()
                })

    implementation = sum(
        r["kind"] == "IMPLEMENTATION"
        for r in references
    )

    tests = sum(
        r["kind"] == "TEST"
        for r in references
    )

    record_hits.append({
        "id": record["id"],
        "implementation_references": implementation,
        "test_references": tests,
        "references": references,
        "review_status": "NOT_ASSESSED"
    })

summary = {
    "source_files": len(files),
    "source_lines": sum(
        len(f["lines"]) for f in files
    ),
    "records": len(record_hits),
    "records_with_implementation_references": sum(
        r["implementation_references"] > 0
        for r in record_hits
    ),
    "records_with_test_references": sum(
        r["test_references"] > 0
        for r in record_hits
    ),
    "records_without_direct_references": sum(
        not r["references"]
        for r in record_hits
    ),
    "groups": {
        key: {
            "references": len(hits),
            "files": len({
                h["file"] for h in hits
            }),
            "implementation": sum(
                h["kind"] == "IMPLEMENTATION"
                for h in hits
            ),
            "tests": sum(
                h["kind"] == "TEST"
                for h in hits
            )
        }
        for key, hits in group_hits.items()
    },
    "verified_ai_capabilities": 0,
    "notes": [
        "Lexical references are not proof of support.",
        "Missing references are not proof of missing support.",
        "Generic engine handling requires separate review.",
        "No project code was executed or imported."
    ]
}

payloads = {
    "record_references.json": record_hits,
    "group_references.json": group_hits,
    "source_files.json": [
        {
            "path": f["path"],
            "sha256": f["sha256"],
            "lines": len(f["lines"]),
            "kind": f["kind"]
        }
        for f in files
    ],
    "summary.json": summary
}

temporary.mkdir(parents=True)

try:
    hashes = {}

    for name, value in payloads.items():
        data = (
            json.dumps(
                value,
                ensure_ascii=False,
                indent=2
            ) + chr(10)
        ).encode("utf-8")

        (temporary / name).write_bytes(data)

        assert json.loads(data) == value

        hashes[name] = {
            "bytes": len(data),
            "sha256": digest(data)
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

print("\n=== AI AUDIT SUMMARY ===")
print(json.dumps(summary, indent=2))

print("\n=== KEY IMPLEMENTATION FILES ===")

for group, hits in group_hits.items():
    counts = Counter(
        h["file"] for h in hits
        if h["kind"] == "IMPLEMENTATION"
    )

    print("\n[" + group + "]")

    for name, count in counts.most_common(6):
        print(name, count)

print("\n=== SOURCE INTEGRITY ===")

for f in files:
    assert digest(
        Path(f["path"]).read_bytes()
    ) == f["sha256"]

print("Source hashes: UNCHANGED")
print("Output:", output)
print("AI CAPABILITY AUDIT: PASS")
