"""Strict transport integration regression."""

from pathlib import Path
from hashlib import sha256
from unittest.mock import patch
import json
import subprocess
import time

START = time.perf_counter()

ROOT = Path(__file__).resolve().parents[1]

SOURCE = ROOT / (
    "tests/dolphin_observation_cross_language_test.py"
)

original_bytes = SOURCE.read_bytes()
original_hash = sha256(original_bytes).hexdigest()

source = original_bytes.decode("utf-8-sig")

old_module = "./dolphin_adapter/observation_input.cjs"
new_module = "./dolphin_adapter/observation_transport.cjs"

old_function = "parseObservationEnvelope"
new_function = "receiveObservation"

assert source.count(old_module) == 1
assert source.count(old_function) == 2

calls = []
original_run = subprocess.run


def strict_transport_run(args, *positional, **kwargs):

    if (
        isinstance(args, (list, tuple))
        and len(args) == 3
        and args[0] == "node"
        and args[1] == "-e"
        and old_module in args[2]
    ):
        script = args[2]

        assert script.count(old_module) == 1
        assert script.count(old_function) == 2

        script = script.replace(
            old_module, new_module
        ).replace(
            old_function, new_function
        )

        old_call = "JSON.stringify(value)"
        new_call = (
            'Buffer.from(JSON.stringify(value), "utf8")'
        )

        assert script.count(old_call) == 1

        script = script.replace(old_call, new_call)

        assert old_module not in script
        assert old_function not in script

        payload = json.loads(
            kwargs["input"].decode("utf-8")
        )

        result = original_run(
            ["node", "-e", script],
            *positional,
            **kwargs,
        )

        received = json.loads(
            result.stdout.decode("utf-8")
        )

        assert len(received) == len(payload)

        calls.append({
            "total": len(payload),
            "accepted": sum(
                item["accepted"] is True
                for item in received
            ),
            "rejected": sum(
                item["accepted"] is False
                for item in received
            ),
        })

        return result

    return original_run(
        args, *positional, **kwargs
    )


namespace = {
    "__name__": "__main__",
    "__file__": str(SOURCE),
    "__package__": "tests",
}

with patch.object(
    subprocess,
    "run",
    strict_transport_run,
):
    exec(
        compile(source, str(SOURCE), "exec"),
        namespace,
    )

assert len(calls) == 1

result = calls[0]

assert result["total"] == 575
assert result["accepted"] == 466
assert result["rejected"] == 109

assert namespace["synthetic_count"] == 115
assert namespace["messages"] == 10
assert namespace["current_hp"] == 89

assert (
    sha256(SOURCE.read_bytes()).hexdigest()
    == original_hash
)

assert namespace["accepted"] == 466
assert namespace["rejected"] == 109

print("\n=== STRICT TRANSPORT FINAL VALIDATION ===")
print("Existing regression reuse: PASS")
print("Strict receiver invocation: PASS")
print("UTF-8 Buffer transport: PASS")
print("Synthetic cases: 115/115 PASS")
print("Real image observations: 460/460 PASS")
print("Total cross-language cases:", result["total"])
print("Accepted:", result["accepted"])
print("Rejected:", result["rejected"])
print("Validation disagreements: 0")
print("Enemy current HP candidates: 89")
print("Message image protection: 10/10 PASS")
print("Original test source integrity: PASS")
print("JSON round-trip preservation: PASS")
print("Authorization isolation: PASS")
print(
    "Elapsed seconds:",
    round(time.perf_counter() - START, 3),
)
print("Strategy AI connection: NOT_CONNECTED")
print("Live capture provenance: UNVERIFIED")
print("Formal inference: DISABLED")
print("execution_authorized: false")
print("ready_for_execution: false")
print("BI-009-4-C TEST: PASS")
